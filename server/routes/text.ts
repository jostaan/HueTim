import { ThinkingLevel } from '@google/genai';
import { Router, type RequestHandler } from 'express';
import { MAX_OUTPUT_TOKENS } from '../config/ai.ts';
import { requireAuth } from '../middleware/auth.ts';
import {
  parseGeminiKeys,
  type GeminiKeyRequest,
} from '../middleware/geminiKeys.ts';
import {
  defaultJobManager,
  type TextJobManager,
} from '../services/text/jobManager.ts';
import {
  buildTextPrompt,
  validateTextStreamInput,
} from '../services/text/promptBuilder.ts';
import {
  RECOMMEND_VOICE_SCHEMA,
  RECOMMEND_VOICE_SYSTEM_INSTRUCTION,
  analyzeSpeakersForRecommendation,
  buildRecommendVoicePrompt,
  validateRecommendVoiceInput,
  validateRecommendVoiceOutput,
} from '../services/text/voiceRecommender.ts';
import {
  defaultResilienceState,
  runWithTextJsonResilience,
  runWithTextResilience,
  type GenerateJsonCandidateFn,
  type ResilienceState,
  type StreamCandidateFn,
} from '../utils/resilience.ts';

export interface TextRouterDeps {
  authMiddleware?: RequestHandler;
  jobManager?: TextJobManager;
  resilienceState?: ResilienceState;
  getSystemKey?: () => string;
  streamFn?: StreamCandidateFn;
  generateJsonFn?: GenerateJsonCandidateFn;
  pingIntervalMs?: number;
}

export function extractSuggestedTitle(outlineText: string): string | undefined {
  const lines = outlineText.split(/\r?\n/);
  for (const line of lines.slice(0, 6)) {
    const match = line.match(
      /^\s*(?:\*\*|#+\s*)?Tiêu đề đề xuất\s*:\s*(.+?)\s*(?:\*\*)?\s*$/i
    );
    if (match && match[1]) {
      return match[1].replace(/^["'“”]+|["'“”]+$/g, '').trim().slice(0, 300);
    }
  }
  return undefined;
}

export function createTextRouter(deps: TextRouterDeps = {}): Router {
  const router = Router();
  const authMw = deps.authMiddleware ?? requireAuth;
  const jobManager = deps.jobManager ?? defaultJobManager;
  const resilienceState = deps.resilienceState ?? defaultResilienceState;
  const getSystemKey =
    deps.getSystemKey ?? (() => process.env.GEMINI_API_KEY?.trim() ?? '');
  const pingIntervalMs = deps.pingIntervalMs ?? 10_000;
  const activeRecommendUsers = new Set<string>();

  router.post(
    '/stream',
    authMw,
    parseGeminiKeys,
    async (req: GeminiKeyRequest, res) => {
      const uid = req.user?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Bạn cần đăng nhập để tiếp tục.' });
        return;
      }

      const validated = validateTextStreamInput(req.body);
      if (!validated.ok) {
        res.status(400).json({ error: validated.error });
        return;
      }

      const created = jobManager.createJob({
        uid,
        contentId: validated.data.contentId,
        task: validated.data.task,
      });
      if (!created) {
        res.status(429).json({
          error: 'Đang bận, thử lại sau ít giây (tối đa 2 lượt tạo đồng thời).',
        });
        return;
      }

      const { job, abortController } = created;
      const prompt = buildTextPrompt(validated.data);

      res.status(200);
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders();

      let clientDisconnected = false;
      res.on('close', () => {
        if (!res.writableFinished) {
          clientDisconnected = true;
        }
      });

      const writeEvent = (payload: Record<string, unknown>) => {
        if (clientDisconnected || res.writableEnded || res.destroyed) {
          return;
        }
        res.write(`${JSON.stringify(payload)}\n`);
      };

      // Emit initial meta event immediately with jobId so client can recover on disconnect
      writeEvent({
        type: 'meta',
        jobId: job.id,
        model: null,
        keySlot: null,
        usedSystemFallback: false,
      });

      const pingTimer = setInterval(() => {
        writeEvent({ type: 'ping', ts: Date.now() });
      }, pingIntervalMs);

      const personalKeys = req.geminiKeys?.personalKeys ?? [];
      const allowSystemFallback =
        req.geminiKeys?.allowSystemFallback ?? true;
      const systemKey = getSystemKey();

      try {
        let lastAnnouncedCandidate = '';
        const result = await runWithTextResilience({
          personalKeys,
          allowSystemFallback,
          systemKey,
          systemInstruction: prompt.systemInstruction,
          userPrompt: prompt.userPrompt,
          maxOutputTokens: prompt.maxOutputTokens,
          thinkingLevelOverride: ThinkingLevel.LOW,
          signal: abortController.signal,
          state: resilienceState,
          streamFn: deps.streamFn,
          onStartCandidate: (candidate) => {
            const usedSystemFallback =
              candidate.isSystem && personalKeys.length > 0;
            jobManager.setCandidate(
              job.id,
              candidate.model,
              candidate.keySlot,
              usedSystemFallback
            );
            const sig = `${candidate.keySlot}:${candidate.model}`;
            if (sig !== lastAnnouncedCandidate) {
              lastAnnouncedCandidate = sig;
              writeEvent({
                type: 'meta',
                jobId: job.id,
                model: candidate.model,
                keySlot: candidate.keySlot,
                usedSystemFallback,
              });
            }
          },
          onChunk: (textChunk) => {
            jobManager.appendChunk(job.id, textChunk);
            writeEvent({
              type: 'delta',
              text: textChunk,
            });
          },
        });

        if (result.ok) {
          const completed = jobManager.completeJob(job.id, {
            model: result.model,
            keySlot: result.keySlot,
            usedSystemFallback: result.usedSystemFallback,
          });
          const fullText = completed?.result ?? '';
          const suggestedTitle =
            validated.data.task === 'outline'
              ? extractSuggestedTitle(fullText)
              : undefined;
          writeEvent({
            type: 'done',
            jobId: job.id,
            fullText,
            model: result.model,
            keySlot: result.keySlot,
            usedSystemFallback: result.usedSystemFallback,
            suggestedTitle: suggestedTitle ?? null,
          });
        } else {
          const failed = jobManager.failJob(job.id, {
            code: result.code,
            message: result.message,
            retryable: result.retryable,
            keySlot: result.keySlot,
            model: result.model,
          });
          writeEvent({
            type: 'error',
            jobId: job.id,
            code: result.code,
            message: result.message,
            retryable: result.retryable,
            partialText: failed?.partialText ?? '',
            keySlot: result.keySlot ?? failed?.keySlot ?? null,
            model: result.model ?? failed?.model ?? null,
          });
        }
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : 'Lỗi hệ thống khi tạo nội dung.';
        const failed = jobManager.failJob(job.id, {
          code: 'UNEXPECTED_ERROR',
          message,
          retryable: true,
        });
        writeEvent({
          type: 'error',
          jobId: job.id,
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

  router.post(
    '/recommend-voice',
    authMw,
    parseGeminiKeys,
    async (req: GeminiKeyRequest, res) => {
      const uid = req.user?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Bạn cần đăng nhập để tiếp tục.' });
        return;
      }

      if (activeRecommendUsers.has(uid)) {
        res.status(429).json({
          ok: false,
          code: 'BUSY',
          error: 'Đang phân tích gợi ý giọng đọc, vui lòng chờ giây lát.',
          retryable: true,
        });
        return;
      }

      const validated = validateRecommendVoiceInput(req.body);
      if (!validated.ok) {
        res.status(400).json({ ok: false, error: validated.error });
        return;
      }

      activeRecommendUsers.add(uid);
      const abortController = new AbortController();
      const onClose = () => {
        if (!res.writableFinished) {
          abortController.abort();
        }
      };
      res.on('close', onClose);

      try {
        const dialogue = analyzeSpeakersForRecommendation(validated.data.text);
        const userPrompt = buildRecommendVoicePrompt(validated.data, dialogue);
        const personalKeys = req.geminiKeys?.personalKeys ?? [];
        const allowSystemFallback =
          req.geminiKeys?.allowSystemFallback ?? true;
        const systemKey = getSystemKey();

        const aiResult = await runWithTextJsonResilience({
          personalKeys,
          allowSystemFallback,
          systemKey,
          systemInstruction: RECOMMEND_VOICE_SYSTEM_INSTRUCTION,
          userPrompt,
          responseSchema: RECOMMEND_VOICE_SCHEMA,
          maxOutputTokens: MAX_OUTPUT_TOKENS.recommend,
          signal: abortController.signal,
          state: resilienceState,
          generateJsonFn: deps.generateJsonFn,
        });

        if (!aiResult.ok) {
          const statusCode =
            aiResult.code === 'NO_KEYS' || aiResult.code === 'REQUEST_ERROR'
              ? 400
              : aiResult.code === 'TIMEOUT_BUDGET'
                ? 504
                : 503;
          res.status(statusCode).json({
            ok: false,
            code: aiResult.code,
            error: aiResult.message,
            retryable: aiResult.retryable,
            model: aiResult.model ?? null,
            keySlot: aiResult.keySlot ?? null,
          });
          return;
        }

        let parsed: unknown;
        try {
          const cleanedJson = aiResult.rawText
            .trim()
            .replace(/^```(?:json)?\s*/i, '')
            .replace(/\s*```$/i, '');
          parsed = JSON.parse(cleanedJson);
        } catch {
          res.status(502).json({
            ok: false,
            code: 'parse_error',
            error: 'Không đọc được gợi ý giọng từ AI, vui lòng thử lại.',
            retryable: true,
            model: aiResult.model,
            keySlot: aiResult.keySlot,
            usedSystemFallback: aiResult.usedSystemFallback,
          });
          return;
        }

        const checked = validateRecommendVoiceOutput(parsed, dialogue);
        if (!checked.ok) {
          res.status(502).json({
            ok: false,
            code: checked.code,
            error: checked.message,
            retryable: true,
            model: aiResult.model,
            keySlot: aiResult.keySlot,
            usedSystemFallback: aiResult.usedSystemFallback,
          });
          return;
        }

        res.json({
          ok: true,
          ...checked.data,
          model: aiResult.model,
          keySlot: aiResult.keySlot,
          usedSystemFallback: aiResult.usedSystemFallback,
        });
      } finally {
        res.off('close', onClose);
        activeRecommendUsers.delete(uid);
      }
    }
  );

  return router;
}

export const textRouter = createTextRouter();
