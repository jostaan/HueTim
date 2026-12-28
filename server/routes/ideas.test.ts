import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import test from 'node:test';
import type { AddressInfo } from 'node:net';
import type { AuthenticatedRequest } from '../middleware/auth.ts';
import { STATIC_IDEAS } from '../data/ideas.ts';
import {
  ResilienceState,
  type GenerateJsonCandidateFn,
} from '../utils/resilience.ts';
import { createIdeasRouter } from './ideas.ts';

function validFiveJson(titles?: string[]): string {
  const list = titles ?? [
    'Góc bếp dã ngoại ngày mưa gió',
    'Chuyến đi bộ định hướng bằng địa bàn',
    'Một ngày làm đội trưởng trực nhật',
    'Cách ngành Ấu kể chuyện dưới tán cây',
    'Sổ tay hàng đội ghi điều gì mỗi tuần',
  ];
  return JSON.stringify({
    ideas: list.map((title) => ({
      title,
      description: 'Mô tả thực tế về sinh hoạt Hướng đạo tại đơn vị cuối tuần.',
      mainMessage: 'Đoàn sinh rèn tính tự lập qua thực hành.',
      audience: 'Huynh trưởng và đoàn sinh',
      genreIds: ['bc2-tuong-thuat-ghi-nhanh'],
      groupId: 'g03-sinh-hoat-thuc-dia',
      angle: 'Theo sát một đội trong suốt buổi sinh hoạt để ghi nhận chi tiết.',
    })),
  });
}

async function withIdeasTestServer(
  generateJsonFn: GenerateJsonCandidateFn,
  run: (baseUrl: string) => Promise<void>
): Promise<void> {
  const app = express();
  app.use(express.json());

  const fakeAuth: express.RequestHandler = (req, _res, next) => {
    (req as AuthenticatedRequest).user = {
      uid: 'test-ideas-user',
      email: 'jostaan@gmail.com',
    };
    next();
  };

  app.use(
    '/api/ideas',
    createIdeasRouter({
      authMiddleware: fakeAuth,
      resilienceState: new ResilienceState(),
      getSystemKey: () => 'AIzaFakeSystemKey00000000000',
      generateJsonFn,
    })
  );

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test('POST /api/ideas/suggest returns 5 validated ideas and includes exclude in prompt on retry', async () => {
  const seenPrompts: string[] = [];
  await withIdeasTestServer(
    async ({ userPrompt }) => {
      seenPrompts.push(userPrompt);
      return validFiveJson();
    },
    async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/ideas/suggest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: 'Sinh hoạt hàng đội',
          exclude: ['Ý tưởng đã gợi ý trước đó'],
          profile: { unit: 'Liên đoàn Non Nước', audience: 'Phụ huynh' },
          glossary: [
            {
              term: 'Hàng đội',
              definition: 'Hệ thống tổ chức theo nhóm nhỏ của Hướng đạo.',
              verified: true,
            },
          ],
        }),
      });
      assert.equal(res.status, 200);
      const data = (await res.json()) as {
        ok: boolean;
        ideas: unknown[];
        droppedDuplicates: number;
      };
      assert.equal(data.ok, true);
      assert.equal(data.ideas.length, 5);
      assert.equal(data.droppedDuplicates, 0);
      assert.match(seenPrompts[0], /Ý tưởng đã gợi ý trước đó/);
      assert.match(seenPrompts[0], /Liên đoàn Non Nước/);
      assert.match(seenPrompts[0], /Hàng đội/);
    }
  );
});

test('POST /api/ideas/suggest falls back on 429 across models without repeating cooled-down candidate', async () => {
  const attemptedModels: string[] = [];
  await withIdeasTestServer(
    async ({ candidate }) => {
      attemptedModels.push(candidate.model);
      if (
        candidate.model === 'gemini-helium' ||
        candidate.model === 'gemini-4-hydrogen'
      ) {
        const err = new Error('RESOURCE_EXHAUSTED 429') as Error & { status: number };
        err.status = 429;
        throw err;
      }
      return validFiveJson();
    },
    async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/ideas/suggest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic: 'Trại hè' }),
      });
      assert.equal(res.status, 200);
      const data = (await res.json()) as { model: string };
      assert.equal(data.model, 'gemini-3.8-flash');
      assert.deepEqual(attemptedModels, [
        'gemini-helium',
        'gemini-4-hydrogen',
        'gemini-3.8-flash',
      ]);
    }
  );
});

test('POST /api/ideas/suggest returns 502 parse_error with zero auto-retries when JSON is invalid', async () => {
  let callCount = 0;
  await withIdeasTestServer(
    async () => {
      callCount += 1;
      return '{bad-json';
    },
    async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/ideas/suggest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic: 'Kỹ năng trại' }),
      });
      assert.equal(res.status, 502);
      const data = (await res.json()) as { ok: boolean; code: string; error: string };
      assert.equal(data.ok, false);
      assert.equal(data.code, 'parse_error');
      assert.match(data.error, /Không đọc được gợi ý từ AI/);
      assert.equal(callCount, 1);
    }
  );
});

test('POST /api/ideas/suggest drops duplicates against static & user pools without auto-retrying', async () => {
  let callCount = 0;
  const staticTitle = STATIC_IDEAS[0].title;
  await withIdeasTestServer(
    async () => {
      callCount += 1;
      return validFiveJson([
        staticTitle,
        'Ý tưởng riêng đã lưu của người dùng',
        'Khám phá dấu đi đường bằng lá cây rừng',
        'Cách giữ lửa trại gọn sạch sau giờ bế mạc',
        'Phóng sự nhanh về buổi họp hội đồng đội',
      ]);
    },
    async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/ideas/suggest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: 'Thực địa',
          userIdeaTitles: ['Ý tưởng riêng đã lưu của người dùng'],
        }),
      });
      assert.equal(res.status, 200);
      const data = (await res.json()) as {
        ideas: Array<{ title: string }>;
        droppedDuplicates: number;
      };
      assert.equal(callCount, 1);
      assert.equal(data.droppedDuplicates, 2);
      assert.equal(data.ideas.length, 3);
    }
  );
});

test('POST /api/ideas/suggest limits concurrency to 1 request per user (429 when busy)', async () => {
  let releaseFirst: (() => void) | null = null;
  const firstStarted = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });

  await withIdeasTestServer(
    async () => {
      await firstStarted;
      return validFiveJson();
    },
    async (baseUrl) => {
      const reqInit = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic: 'Lễ tuyên hứa' }),
      };

      const p1 = fetch(`${baseUrl}/api/ideas/suggest`, reqInit);
      await new Promise((r) => setTimeout(r, 25));
      const r2 = await fetch(`${baseUrl}/api/ideas/suggest`, reqInit);
      assert.equal(r2.status, 429);

      releaseFirst?.();
      const r1 = await p1;
      assert.equal(r1.status, 200);
    }
  );
});
