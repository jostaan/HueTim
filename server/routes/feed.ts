import { Router, type RequestHandler } from 'express';
import { requireAuth } from '../middleware/auth.ts';
import {
  FeedCacheStore,
  defaultFeedCache,
  fetchFeedForSource,
  isValidFeedSource,
  type FetchTextFn,
} from '../services/feedService.ts';

export interface FeedRouterDeps {
  authMiddleware?: RequestHandler;
  cache?: FeedCacheStore;
  fetchFn?: FetchTextFn;
}

export function createFeedRouter(deps: FeedRouterDeps = {}): Router {
  const router = Router();
  const authMw = deps.authMiddleware ?? requireAuth;
  const cache = deps.cache ?? defaultFeedCache;

  router.get('/', authMw, async (req, res) => {
    const src = req.query.src;
    if (!isValidFeedSource(src)) {
      res.status(400).json({
        ok: false,
        error: 'Nguồn tin không hợp lệ. Chỉ hỗ trợ src=hdvn hoặc src=scout.',
      });
      return;
    }

    const forceRefresh = req.query.refresh === '1';

    try {
      const result = await fetchFeedForSource(src, {
        cache,
        fetchFn: deps.fetchFn,
        forceRefresh,
      });
      res.json({
        ok: true,
        ...result,
      });
    } catch (error) {
      res.status(502).json({
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : 'Không thể tải dòng tin từ nguồn đã chọn.',
      });
    }
  });

  return router;
}

export const feedRouter = createFeedRouter();
