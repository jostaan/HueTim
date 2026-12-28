import crypto from 'node:crypto';
import { Router, type RequestHandler } from 'express';
import { normalizePronunciationEntries } from '../../shared/pronunciation.ts';
import { normalizeNfc } from '../../shared/vi.ts';
import { GENRES } from '../data/genres.ts';
import { STYLES } from '../data/styles.ts';
import { requireAuth } from '../middleware/auth.ts';
import {
  parseGeminiKeys,
  type GeminiKeyRequest,
} from '../middleware/geminiKeys.ts';
import {
  defaultJobManager,
  type TextJobManager,
} from '../services/text/jobManager.ts';
import type { AuthorProfileInput } from '../services/text/promptBuilder.ts';
import {
  runWorkflowOrchestrator,
  type WorkflowExecuteResult,
} from '../services/text/workflowOrchestrator.ts';
import type { GlossaryEntry } from '../utils/glossary.ts';
import {
  defaultResilienceState,
  type GenerateJsonCandidateFn,
  type ResilienceState,
} from '../utils/resilience.ts';

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

function cleanString(val: unknown): string {
  return typeof val === 'string' ? normalizeNfc(val).trim() : '';
}

export interface WorkflowRouterDeps {
  authMiddleware?: RequestHandler;
  jobManager?: TextJobManager;
  resilienceState?: ResilienceState;
  getSystemKey?: () => string;
  generateJsonFn?: GenerateJsonCandidateFn;
  sleepFn?: (ms: number) => Promise<void>;
  pingIntervalMs?: number;
}

export function createWorkflowRouter(deps: WorkflowRouterDeps = {}): Router {
  const router = Router();
  const authMw = deps.authMiddleware ?? requireAuth;
  const jobManager = deps.jobManager ?? defaultJobManager;
  const resilienceState = deps.resilienceState ?? defaultResilienceState;
  const getSystemKey =
    deps.getSystemKey ?? (() => process.env.GEMINI_API_KEY?.trim() ?? '');
  const pingIntervalMs = deps.pingIntervalMs ?? 10_000;

  router.post(
    '/create',
    authMw,
    parseGeminiKeys,
    async (req: GeminiKeyRequest, res) => {
      const uid = req.user?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Bạn cần đăng nhập để tiếp tục.' });
        return;
      }

      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const idea = cleanString(body.idea);
      if (!idea || idea.length < 10) {
        res.status(400).json({
          error: 'Vui lòng nhập ý tưởng thô ít nhất 10 ký tự để bắt đầu tạo bài.',
        });
        return;
      }
      if (idea.length > 4000) {
        res.status(400).json({
          error: 'Ý tưởng thô không được vượt quá 4.000 ký tự.',
        });
        return;
      }

      let contentId = cleanString(body.contentId);
      if (contentId) {
        if (!VALID_ID_REGEX.test(contentId)) {
          res.status(400).json({ error: 'Mã nội dung (contentId) không hợp lệ.' });
          return;
        }
      } else {
        contentId = `cnt_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
      }

      const rawGenreId = cleanString(body.genreId) || 'bc1-tin';
      const genre = GENRES.find((g) => g.id === rawGenreId) ?? GENRES[0];

      const rawStyleId = cleanString(body.styleId) || 'g1';
      const style = STYLES.find((s) => s.id === rawStyleId) ?? STYLES[0];

      const targetLength = cleanString(body.targetLength) || 'vừa (~800 từ)';
      const title = cleanString(body.title).slice(0, 300);

      const rawProfile =
        body.profile && typeof body.profile === 'object'
          ? (body.profile as Record<string, unknown>)
          : {};
      const profile: AuthorProfileInput = {
        penName: cleanString(rawProfile.penName).slice(0, 120),
        unit: cleanString(rawProfile.unit).slice(0, 200),
        role: cleanString(rawProfile.role).slice(0, 200),
        viewpoint: cleanString(rawProfile.viewpoint).slice(0, 500),
        audience: cleanString(rawProfile.audience).slice(0, 500),
        purpose: cleanString(rawProfile.purpose).slice(0, 500),
        tone: cleanString(rawProfile.tone).slice(0, 500),
      };

      const glossary: GlossaryEntry[] = [];
      if (Array.isArray(body.glossary)) {
        for (const item of body.glossary.slice(0, 400)) {
          if (item && typeof item === 'object') {
            const rec = item as Record<string, unknown>;
            const term = cleanString(rec.term).slice(0, 200);
            const definition = cleanString(rec.definition).slice(0, 2000);
            if (term && definition) {
              glossary.push({
                term,
                definition,
                usage: cleanString(rec.usage).slice(0, 1000),
                source: cleanString(rec.source).slice(0, 200),
                verified: Boolean(rec.verified),
              });
            }
          }
        }
      }

      const pronunciation = normalizePronunciationEntries(body.pronunciation);

      const created = jobManager.createJob({
        uid,
        contentId,
        task: 'workflow',
      });
      if (!created) {
        res.status(429).json({
          error: 'Đang bận, thử lại sau ít giây (tối đa 2 lượt tạo đồng thời).',
        });
        return;
      }

      const { job, abortController } = created;

      res.status(200);
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders();

      let clientDisconnected = false;
      res.on('close', () => {
        if (!res.writableFinished) {
          // Keep server workflow alive so reconnecting clients can recover progress via GET /api/jobs/:id.
          // Explicit cancellation must go through POST /api/jobs/:id/cancel.
          clientDisconnected = true;
        }
      });

      const writeEvent = (payload: Record<string, unknown>) => {
        if (clientDisconnected || res.writableEnded || res.destroyed) {
          return;
        }
        res.write(`${JSON.stringify(payload)}\n`);
      };

      writeEvent({
        type: 'meta',
        jobId: job.id,
        contentId,
        task: 'workflow',
        workflowState: 'idea',
        model: null,
        keySlot: null,
        usedSystemFallback: false,
      });

      const pingTimer = setInterval(() => {
        writeEvent({ type: 'ping', ts: Date.now() });
      }, pingIntervalMs);

      const personalKeys = req.geminiKeys?.personalKeys ?? [];
      const allowSystemFallback = req.geminiKeys?.allowSystemFallback ?? true;
      const systemKey = getSystemKey();

      try {
        const result: WorkflowExecuteResult = await runWorkflowOrchestrator({
          jobId: job.id,
          uid,
          contentId,
          idea,
          genre,
          style,
          targetLength,
          title,
          profile,
          glossary,
          pronunciation,
          personalKeys,
          allowSystemFallback,
          systemKey,
          signal: abortController.signal,
          jobManager,
          state: resilienceState,
          generateJsonFn: deps.generateJsonFn,
          sleepFn: deps.sleepFn,
          onStepStart: (evt) => {
            writeEvent({
              type: 'step_start',
              jobId: job.id,
              contentId,
              ...evt,
            });
          },
          onStepComplete: (evt) => {
            writeEvent({
              type: 'step_complete',
              jobId: job.id,
              contentId,
              ...evt,
            });
          },
          onCandidateActive: (cand) => {
            jobManager.setCandidate(
              job.id,
              cand.model,
              cand.keySlot,
              cand.usedSystemFallback
            );
            writeEvent({
              type: 'candidate',
              jobId: job.id,
              contentId,
              ...cand,
            });
          },
        });

        if (result.ok) {
          writeEvent({
            type: 'done',
            jobId: job.id,
            contentId,
            workflowState: result.workflowState,
            fullText: result.fullText,
            title: result.title,
            summary: result.summary,
            tags: result.tags,
            podcastSuggestions: result.podcastSuggestions,
            aiHistory: result.aiHistory,
            model: result.model,
            keySlot: result.keySlot,
            usedSystemFallback: result.usedSystemFallback,
          });
        } else {
          const failed = jobManager.failJob(job.id, {
            code: result.code || 'WORKFLOW_FAILED',
            message: result.message || 'Lỗi quy trình tạo bài viết.',
            retryable: result.retryable ?? true,
            keySlot: result.keySlot,
            model: result.model,
          });
          writeEvent({
            type: 'error',
            jobId: job.id,
            contentId,
            code: result.code,
            message: result.message,
            retryable: result.retryable,
            partialText: failed?.partialText ?? '',
            aiHistory: result.aiHistory,
            model: result.model,
            keySlot: result.keySlot,
          });
        }
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Lỗi hệ thống khi chạy quy trình.';
        const failed = jobManager.failJob(job.id, {
          code: 'UNEXPECTED_ERROR',
          message,
          retryable: true,
        });
        writeEvent({
          type: 'error',
          jobId: job.id,
          contentId,
          code: 'UNEXPECTED_ERROR',
          message,
          retryable: true,
          partialText: failed?.partialText ?? '',
        });
      } finally {
        clearInterval(pingTimer);
        if (!clientDisconnected && !res.writableEnded && !res.destroyed) {
          res.end();
        }
      }
    }
  );

  return router;
}

export const workflowRouter = createWorkflowRouter();
