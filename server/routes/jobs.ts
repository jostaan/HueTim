import { Router, type RequestHandler } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import {
  defaultJobManager,
  type TextJobManager,
} from '../services/text/jobManager.ts';

export function createJobsRouter(
  jobManager: TextJobManager = defaultJobManager,
  authMiddleware: RequestHandler = requireAuth
): Router {
  const router = Router();

  router.get('/:id', authMiddleware, (req: AuthenticatedRequest, res) => {
    const uid = req.user?.uid;
    if (!uid) {
      res.status(401).json({ error: 'Bạn cần đăng nhập để tiếp tục.' });
      return;
    }

    const jobId = String(req.params.id ?? '').trim();
    const job = jobManager.getJob(jobId, uid);
    if (!job) {
      res.status(404).json({
        error: 'Không tìm thấy tác vụ tạo văn bản này trên máy chủ.',
      });
      return;
    }

    res.json({
      id: job.id,
      contentId: job.contentId,
      task: job.task,
      status: job.status,
      partialText: job.partialText,
      result: job.result,
      model: job.model,
      keySlot: job.keySlot,
      usedSystemFallback: job.usedSystemFallback,
      workflowState: job.workflowState ?? null,
      step: job.step ?? null,
      metadata: job.metadata ?? null,
      aiHistory: job.aiHistory ?? null,
      errorCode: job.errorCode,
      errorMessage: job.errorMessage,
      retryable: job.retryable,
      updatedAt: job.updatedAt,
    });
  });

  router.post('/:id/cancel', authMiddleware, (req: AuthenticatedRequest, res) => {
    const uid = req.user?.uid;
    if (!uid) {
      res.status(401).json({ error: 'Bạn cần đăng nhập để tiếp tục.' });
      return;
    }

    const jobId = String(req.params.id ?? '').trim();
    const job = jobManager.cancelJob(jobId, uid);
    if (!job) {
      res.status(404).json({
        error: 'Không tìm thấy tác vụ đang chạy để dừng.',
      });
      return;
    }

    res.json({
      ok: true,
      id: job.id,
      status: job.status,
    });
  });

  return router;
}

export const jobsRouter = createJobsRouter();
