import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { feedRouter } from './server/routes/feed.ts';
import { healthRouter } from './server/routes/health.ts';
import { ideasRouter } from './server/routes/ideas.ts';
import { jobsRouter } from './server/routes/jobs.ts';
import { keyRouter } from './server/routes/key.ts';
import { metaRouter } from './server/routes/meta.ts';
import { textRouter } from './server/routes/text.ts';
import { ttsRouter } from './server/routes/tts.ts';
import { workflowRouter } from './server/routes/workflow.ts';
import { getAllowedEmails } from './server/utils/allowlist.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer(): Promise<void> {
  const app = express();

  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '1mb' }));

  // Warm allowlist parse on boot (never logs actual email addresses)
  const allowlist = getAllowedEmails();
  console.log(`[server] Đã nạp ${allowlist.length} email trong danh sách ALLOWED_EMAILS.`);

  app.use('/api/feed', feedRouter);
  app.use('/api/health', healthRouter);
  app.use('/api/ideas', ideasRouter);
  app.use('/api/key', keyRouter);
  app.use('/api/meta', metaRouter);
  app.use('/api/text', textRouter);
  app.use('/api/tts', ttsRouter);
  app.use('/api/jobs', jobsRouter);
  app.use('/api/workflow', workflowRouter);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Không tìm thấy endpoint API yêu cầu.' });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[server] Tòa soạn HUỆ TÍM đang chạy tại http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((error) => {
  console.error('[server] Lỗi khởi động:', error);
  process.exit(1);
});
