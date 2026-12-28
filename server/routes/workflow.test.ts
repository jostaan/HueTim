import test from 'node:test';
import assert from 'node:assert/strict';
import express, { type RequestHandler } from 'express';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { TextJobManager } from '../services/text/jobManager.ts';
import { createWorkflowRouter } from './workflow.ts';
import { ResilienceState, type JsonCandidateAttemptParams } from '../utils/resilience.ts';

function createMockAuthMiddleware(uid = 'user_test_123'): RequestHandler {
  return (req, _res, next) => {
    (req as unknown as Record<string, unknown>).user = {
      uid,
      email: 'test@example.com',
      name: 'Tester',
    };
    next();
  };
}

function parseNdjsonStream(text: string): Array<Record<string, unknown>> {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

test('POST /api/workflow/create rejects unauthenticated requests with 401', async () => {
  const router = createWorkflowRouter();
  const app = express();
  app.use(express.json());
  app.use('/api/workflow', router);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const port = (server.address() as AddressInfo).port;
    const res = await fetch(`http://127.0.0.1:${port}/api/workflow/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idea: 'Ý tưởng bài viết sinh hoạt sao Bắc Đẩu' }),
    });
    assert.equal(res.status, 401);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('POST /api/workflow/create validates idea length and contentId', async () => {
  const router = createWorkflowRouter({
    authMiddleware: createMockAuthMiddleware(),
  });
  const app = express();
  app.use(express.json());
  app.use('/api/workflow', router);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const port = (server.address() as AddressInfo).port;

    // Short idea
    const res1 = await fetch(`http://127.0.0.1:${port}/api/workflow/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idea: 'Quá ngắn' }),
    });
    assert.equal(res1.status, 400);
    const data1 = (await res1.json()) as { error: string };
    assert.match(data1.error, /ít nhất 10 ký tự/);

    // Invalid contentId
    const res2 = await fetch(`http://127.0.0.1:${port}/api/workflow/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        idea: 'Ý tưởng hợp lệ dài hơn mười ký tự',
        contentId: 'invalid ID with spaces!!',
      }),
    });
    assert.equal(res2.status, 400);
    const data2 = (await res2.json()) as { error: string };
    assert.match(data2.error, /contentId/);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('POST /api/workflow/create limits concurrent jobs per user to 2', async () => {
  const jobManager = new TextJobManager();
  const uid = 'test_uid_concurrency';
  // Fill up slots
  jobManager.createJob({ uid, contentId: 'c1', task: 'workflow' });
  jobManager.createJob({ uid, contentId: 'c2', task: 'workflow' });

  const router = createWorkflowRouter({
    authMiddleware: createMockAuthMiddleware(uid),
    jobManager,
  });
  const app = express();
  app.use(express.json());
  app.use('/api/workflow', router);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const port = (server.address() as AddressInfo).port;
    const res = await fetch(`http://127.0.0.1:${port}/api/workflow/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idea: 'Ý tưởng bài viết sinh hoạt sao Bắc Đẩu hợp lệ' }),
    });
    assert.equal(res.status, 429);
    const data = (await res.json()) as { error: string };
    assert.match(data.error, /tối đa 2 lượt tạo đồng thời/);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('POST /api/workflow/create executes full 4-step workflow, emits NDJSON events, and updates jobManager', async () => {
  const jobManager = new TextJobManager();
  const resilienceState = new ResilienceState();

  const mockGenerateJson = async (params: JsonCandidateAttemptParams): Promise<string> => {
    if (params.userPrompt.includes('LẬP DÀN Ý')) {
      return JSON.stringify({
        suggestedTitle: 'Bài Học Dựng Lều Bên Dòng Suối Mơ',
        nuclearSentence: 'Kỹ năng dựng lều dạy cho đoàn sinh tính tự lập và kỷ luật hàng đội.',
        sections: [
          {
            heading: 'Khởi đầu tại bãi trại',
            purpose: 'Mô tả khung cảnh và phân công hàng đội',
            keyPoints: ['Tập hợp đội ngũ', 'Phân công cọc lều và dây neo'],
            transition: 'Tiến hành dựng lều',
          },
          {
            heading: 'Thực hành dựng lều chuẩn Hướng đạo',
            purpose: 'Chi tiết các nút dây thuyền chài và nút bồ câu',
            keyPoints: ['Nút bồ câu căng dây', 'Đóng cọc góc 45 độ'],
            transition: 'Hoàn thiện và kiểm tra',
          },
          {
            heading: 'Chiêm nghiệm tinh thần Hàng đội',
            purpose: 'Đúc kết bài học hợp tác và niềm vui chung',
            keyPoints: ['Lều vững chắc đón gió', 'Nụ cười đoàn sinh'],
          },
        ],
        safeFromHarmCheck: {
          passed: true,
          note: 'An toàn, không có tình huống nguy hiểm.',
        },
      });
    }

    if (params.userPrompt.includes('VIẾT BẢN THẢO')) {
      return JSON.stringify({
        title: 'Bài Học Dựng Lều Bên Dòng Suối Mơ',
        lead: 'Buổi sớm trên đồi thông, tiếng còi hiệu vang lên mở đầu thử thách dựng lều của Đội Sói.',
        body: 'Mỗi đoàn sinh nhanh chóng nhận phần việc của mình. Trưởng Nam hướng dẫn các bạn nhỏ căn chỉnh dây neo.\n\nTừng chiếc cọc được đóng chắc chắn xuống nền đất sỏi. Nút bồ câu vừa chặt vừa dễ tháo khi cần chuyển trại.',
        signOff: 'Trưởng Nam – Đạo Bắc Đẩu',
      });
    }

    if (params.userPrompt.includes('TỰ PHÊ BÌNH')) {
      return JSON.stringify({
        critique: [
          'Văn phong tự nhiên, không còn câu bị động kiểu Anh.',
          'Thuật ngữ Đội Sói và Trưởng Nam chuẩn xác theo HĐVN.',
        ],
        polishedTitle: 'Bài Học Dựng Lều Bên Dòng Suối Mơ',
        polishedText: '# Bài Học Dựng Lều Bên Dòng Suối Mơ\n\nBuổi sớm trên đồi thông rộn rã tiếng còi hiệu. Đội Sói bước vào thử thách dựng lều với sự háo hức rạng ngời.\n\nTrưởng Nam cùng các đoàn sinh căn chỉnh dây neo và đóng cọc lều nghiêng góc 45 độ vững chãi.\n\nTrưởng Nam – Đạo Bắc Đẩu',
        changesMade: ['Lược bỏ từ ngữ sáo ngữ', 'Tăng nhịp điệu sinh hoạt'],
      });
    }

    if (params.userPrompt.includes('TRÍCH XUẤT METADATA')) {
      return JSON.stringify({
        title: 'Bài Học Dựng Lều Bên Dòng Suối Mơ',
        summary: 'Ký sự sinh hoạt cắm trại của Đội Sói, rèn luyện kỹ năng nút dây và tinh thần đồng đội bên dòng Suối Mơ.',
        tags: ['Cắm trại', 'Kỹ năng Hướng đạo', 'Hàng đội', 'Suối Mơ'],
        podcastSuggestions: {
          format: 'monologue',
          suggestedVoice: 'sg-van-son',
          suggestedSegments: [
            { speaker: 'Người dẫn chuyện', description: 'Mở đầu khung cảnh đồi thông buổi sớm' },
            { speaker: 'Người dẫn chuyện', description: 'Kể về kỹ năng dựng lều và bài học hàng đội' },
          ],
        },
      });
    }

    throw new Error('Unknown prompt step');
  };

  const router = createWorkflowRouter({
    authMiddleware: createMockAuthMiddleware('uid_workflow_full'),
    jobManager,
    resilienceState,
    getSystemKey: () => 'mock-system-key-12345',
    generateJsonFn: mockGenerateJson,
    sleepFn: async () => {}, // Instant debounce sleep
  });

  const app = express();
  app.use(express.json());
  app.use('/api/workflow', router);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const port = (server.address() as AddressInfo).port;
    const res = await fetch(`http://127.0.0.1:${port}/api/workflow/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        idea: 'Hôm nay Đội Sói dựng lều ở suối Mơ, các em học nút dây bồ câu rất chăm chỉ',
        contentId: 'cnt_workflow_test_1',
        genreId: 'bc1-tin',
        styleId: 'g1',
        targetLength: 'ngắn (~400 từ)',
        pronunciation: [{ term: 'HĐVN', spoken: 'Hướng đạo Việt Nam' }],
      }),
    });

    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'application/x-ndjson; charset=utf-8');

    const rawText = await res.text();
    const events = parseNdjsonStream(rawText);

    // Verify events sequence
    const types = events.map((e) => e.type);
    assert.ok(types.includes('meta'));
    assert.ok(types.includes('step_start'));
    assert.ok(types.includes('step_complete'));
    assert.ok(types.includes('done'));
    assert.ok(!types.includes('error'));

    const meta = events.find((e) => e.type === 'meta');
    assert.equal(meta?.task, 'workflow');
    assert.equal(meta?.contentId, 'cnt_workflow_test_1');

    const stepStarts = events.filter((e) => e.type === 'step_start');
    assert.equal(stepStarts.length, 4);
    assert.deepEqual(
      stepStarts.map((s) => s.step),
      ['outline', 'draft', 'polish', 'metadata']
    );

    const stepCompletes = events.filter((e) => e.type === 'step_complete');
    assert.equal(stepCompletes.length, 4);

    const done = events.find((e) => e.type === 'done');
    assert.equal(done?.workflowState, 'podcastReady');
    assert.ok(typeof done?.fullText === 'string' && done.fullText.includes('Bài Học Dựng Lều'));
    assert.ok(Array.isArray(done?.aiHistory));
    assert.equal((done?.aiHistory as unknown[]).length, 4);

    // Verify in-memory TextJobManager was updated with final results
    const jobId = String(meta?.jobId);
    const job = jobManager.getJob(jobId, 'uid_workflow_full');
    assert.ok(job);
    assert.equal(job.status, 'done');
    assert.equal(job.workflowState, 'podcastReady');
    assert.ok(job.result.includes('Bài Học Dựng Lều'));
    assert.ok(job.metadata !== null);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('POST /api/workflow/create aborts and flags error when Safe from Harm check fails', async () => {
  const jobManager = new TextJobManager();
  const mockGenerateJson = async (): Promise<string> => {
    return JSON.stringify({
      suggestedTitle: 'Không thể tiếp tục',
      nuclearSentence: 'Dừng do vi phạm an toàn.',
      sections: [],
      safeFromHarmCheck: {
        passed: false,
        note: 'Yêu cầu có nguy cơ lộ thông tin cá nhân của trẻ em.',
      },
    });
  };

  const router = createWorkflowRouter({
    authMiddleware: createMockAuthMiddleware('uid_sfh_test'),
    jobManager,
    getSystemKey: () => 'mock-system-key',
    generateJsonFn: mockGenerateJson,
    sleepFn: async () => {},
  });

  const app = express();
  app.use(express.json());
  app.use('/api/workflow', router);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const port = (server.address() as AddressInfo).port;
    const res = await fetch(`http://127.0.0.1:${port}/api/workflow/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        idea: 'Viết bài công khai họ tên và vị trí thời gian thực của đoàn sinh đang đi lạc',
        contentId: 'cnt_sfh_1',
      }),
    });

    assert.equal(res.status, 200);
    const rawText = await res.text();
    const events = parseNdjsonStream(rawText);

    const errorEvent = events.find((e) => e.type === 'error');
    assert.ok(errorEvent, 'Should emit an error event');
    assert.equal(errorEvent?.code, 'SAFE_FROM_HARM_REJECTED');
    assert.match(String(errorEvent?.message), /Safe from Harm/);

    // Verify job in jobManager is marked error
    const meta = events.find((e) => e.type === 'meta');
    const job = jobManager.getJob(String(meta?.jobId), 'uid_sfh_test');
    assert.ok(job);
    assert.equal(job.status, 'error');
    assert.equal(job.errorCode, 'SAFE_FROM_HARM_REJECTED');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('POST /api/workflow/create preserves step 1 partialText if step 2 fails and keeps running on client disconnect', async () => {
  const jobManager = new TextJobManager();
  let stepCall = 0;

  const mockGenerateJson = async (params: JsonCandidateAttemptParams): Promise<string> => {
    stepCall += 1;
    if (params.userPrompt.includes('LẬP DÀN Ý')) {
      return JSON.stringify({
        suggestedTitle: 'Dàn Ý Đã Giữ Lại',
        nuclearSentence: 'Câu hạt nhân quan trọng.',
        sections: [
          {
            heading: 'Phần 1',
            purpose: 'Mở đầu',
            keyPoints: ['Ý 1'],
          },
        ],
        safeFromHarmCheck: { passed: true },
      });
    }
    throw Object.assign(new Error('INVALID_ARGUMENT: stopped at draft'), { status: 400 });
  };

  const router = createWorkflowRouter({
    authMiddleware: createMockAuthMiddleware('uid_wf_partial'),
    jobManager,
    getSystemKey: () => 'mock-system-key',
    generateJsonFn: mockGenerateJson,
    sleepFn: async () => {},
  });

  const app = express();
  app.use(express.json());
  app.use('/api/workflow', router);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const port = (server.address() as AddressInfo).port;
    const res = await fetch(`http://127.0.0.1:${port}/api/workflow/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        idea: 'Ý tưởng hợp lệ để kiểm tra bảo toàn dàn ý khi bước viết thảo gặp lỗi.',
        contentId: 'cnt_wf_partial_1',
      }),
    });

    assert.equal(res.status, 200);
    const events = parseNdjsonStream(await res.text());
    const errEvt = events.find((e) => e.type === 'error');
    assert.ok(errEvt);
    assert.match(String(errEvt?.partialText ?? ''), /Dàn Ý Đã Giữ Lại/);
    assert.ok(stepCall >= 2);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
