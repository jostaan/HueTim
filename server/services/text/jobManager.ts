import crypto from 'node:crypto';
import { JOB_CHECKPOINT_MS } from '../../config/ai.ts';
import type { KeySlot } from '../../utils/resilience.ts';

export type TextTask = 'outline' | 'draft' | 'section' | 'script' | 'workflow';
export type JobStatus = 'running' | 'done' | 'error' | 'interrupted' | 'cancelled';

export interface TextJobRecord {
  id: string;
  uid: string;
  contentId: string;
  task: TextTask;
  status: JobStatus;
  partialText: string;
  result: string;
  model: string | null;
  keySlot: KeySlot | null;
  usedSystemFallback: boolean;
  workflowState?: string | null;
  step?: string | null;
  metadata?: Record<string, unknown> | null;
  aiHistory?: unknown[] | null;
  errorCode: string | null;
  errorMessage: string | null;
  retryable: boolean;
  createdAt: number;
  updatedAt: number;
  lastCheckpointAt: number;
  lastActivityAt: number;
}

interface InternalJobEntry {
  record: TextJobRecord;
  abortController: AbortController;
}

const MAX_CONCURRENT_PER_USER = 2;
const STALE_RUNNING_MS = 120_000;
const JOB_TTL_MS = 30 * 60_000;

export class TextJobManager {
  private readonly jobs = new Map<string, InternalJobEntry>();
  private readonly activeCountByUser = new Map<string, number>();

  canAcquireUserSlot(uid: string): boolean {
    const active = this.activeCountByUser.get(uid) ?? 0;
    return active < MAX_CONCURRENT_PER_USER;
  }

  getActiveCount(uid: string): number {
    return this.activeCountByUser.get(uid) ?? 0;
  }

  createJob(params: {
    uid: string;
    contentId: string;
    task: TextTask;
    now?: number;
  }): { job: TextJobRecord; abortController: AbortController } | null {
    this.pruneOldJobs(params.now ?? Date.now());

    if (!this.canAcquireUserSlot(params.uid)) {
      return null;
    }

    const now = params.now ?? Date.now();
    const id = `job_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const abortController = new AbortController();

    const record: TextJobRecord = {
      id,
      uid: params.uid,
      contentId: params.contentId,
      task: params.task,
      status: 'running',
      partialText: '',
      result: '',
      model: null,
      keySlot: null,
      usedSystemFallback: false,
      errorCode: null,
      errorMessage: null,
      retryable: false,
      createdAt: now,
      updatedAt: now,
      lastCheckpointAt: now,
      lastActivityAt: now,
    };

    this.jobs.set(id, { record, abortController });
    this.activeCountByUser.set(
      params.uid,
      (this.activeCountByUser.get(params.uid) ?? 0) + 1
    );

    return { job: { ...record }, abortController };
  }

  setCandidate(
    jobId: string,
    model: string,
    keySlot: KeySlot,
    usedSystemFallback: boolean,
    now = Date.now()
  ): void {
    const entry = this.jobs.get(jobId);
    if (!entry) {
      return;
    }
    entry.record.model = model;
    entry.record.keySlot = keySlot;
    entry.record.usedSystemFallback = usedSystemFallback;
    entry.record.lastActivityAt = now;
    entry.record.updatedAt = now;
  }

  appendChunk(jobId: string, text: string, now = Date.now()): void {
    const entry = this.jobs.get(jobId);
    if (!entry) {
      return;
    }
    entry.record.partialText += text;
    entry.record.lastActivityAt = now;
    if (now - entry.record.lastCheckpointAt >= JOB_CHECKPOINT_MS) {
      entry.record.lastCheckpointAt = now;
      entry.record.updatedAt = now;
    }
  }

  updateWorkflowProgress(
    jobId: string,
    params: {
      step?: string | null;
      workflowState?: string | null;
      partialText?: string;
      metadata?: Record<string, unknown> | null;
      aiHistory?: unknown[] | null;
      model?: string | null;
      keySlot?: KeySlot | null;
      usedSystemFallback?: boolean;
    },
    now = Date.now()
  ): void {
    const entry = this.jobs.get(jobId);
    if (!entry) {
      return;
    }
    if (params.step !== undefined) {
      entry.record.step = params.step;
    }
    if (params.workflowState !== undefined) {
      entry.record.workflowState = params.workflowState;
    }
    if (params.partialText !== undefined) {
      entry.record.partialText = params.partialText;
    }
    if (params.metadata !== undefined) {
      entry.record.metadata = params.metadata;
    }
    if (params.aiHistory !== undefined) {
      entry.record.aiHistory = params.aiHistory;
    }
    if (params.model !== undefined) {
      entry.record.model = params.model;
    }
    if (params.keySlot !== undefined) {
      entry.record.keySlot = params.keySlot;
    }
    if (params.usedSystemFallback !== undefined) {
      entry.record.usedSystemFallback = params.usedSystemFallback;
    }
    entry.record.lastActivityAt = now;
    entry.record.updatedAt = now;
  }

  completeJob(
    jobId: string,
    params: {
      model: string;
      keySlot: KeySlot;
      usedSystemFallback: boolean;
      result?: string;
      workflowState?: string;
      step?: string;
      metadata?: Record<string, unknown> | null;
      aiHistory?: unknown[] | null;
    },
    now = Date.now()
  ): TextJobRecord | null {
    const entry = this.jobs.get(jobId);
    if (!entry) {
      return null;
    }
    this.releaseUserSlot(entry.record.uid);
    entry.record.status = 'done';
    entry.record.result = params.result ?? entry.record.partialText;
    entry.record.model = params.model;
    entry.record.keySlot = params.keySlot;
    entry.record.usedSystemFallback = params.usedSystemFallback;
    if (params.workflowState !== undefined) {
      entry.record.workflowState = params.workflowState;
    }
    if (params.step !== undefined) {
      entry.record.step = params.step;
    }
    if (params.metadata !== undefined) {
      entry.record.metadata = params.metadata;
    }
    if (params.aiHistory !== undefined) {
      entry.record.aiHistory = params.aiHistory;
    }
    entry.record.updatedAt = now;
    entry.record.lastCheckpointAt = now;
    entry.record.lastActivityAt = now;
    return { ...entry.record };
  }

  failJob(
    jobId: string,
    params: {
      code: string;
      message: string;
      retryable: boolean;
      keySlot?: KeySlot;
      model?: string;
    },
    now = Date.now()
  ): TextJobRecord | null {
    const entry = this.jobs.get(jobId);
    if (!entry) {
      return null;
    }
    this.releaseUserSlot(entry.record.uid);
    entry.record.status =
      params.code === 'CANCELLED' ? 'cancelled' : 'error';
    entry.record.errorCode = params.code;
    entry.record.errorMessage = params.message;
    entry.record.retryable = params.retryable;
    if (params.keySlot !== undefined) {
      entry.record.keySlot = params.keySlot;
    }
    if (params.model !== undefined) {
      entry.record.model = params.model;
    }
    entry.record.updatedAt = now;
    entry.record.lastActivityAt = now;
    return { ...entry.record };
  }

  cancelJob(jobId: string, uid: string, now = Date.now()): TextJobRecord | null {
    const entry = this.jobs.get(jobId);
    if (!entry || entry.record.uid !== uid) {
      return null;
    }
    if (entry.record.status === 'running') {
      entry.abortController.abort();
      this.releaseUserSlot(uid);
      entry.record.status = 'cancelled';
      entry.record.errorCode = 'CANCELLED';
      entry.record.errorMessage = 'Đã dừng tạo nội dung.';
      entry.record.retryable = false;
      entry.record.updatedAt = now;
      entry.record.lastActivityAt = now;
    }
    return { ...entry.record };
  }

  getJob(jobId: string, uid: string, now = Date.now()): TextJobRecord | null {
    const entry = this.jobs.get(jobId);
    if (!entry || entry.record.uid !== uid) {
      return null;
    }
    if (
      entry.record.status === 'running' &&
      now - entry.record.lastActivityAt > STALE_RUNNING_MS
    ) {
      entry.abortController.abort();
      this.releaseUserSlot(uid);
      entry.record.status = 'interrupted';
      entry.record.errorCode = 'STALE_JOB';
      entry.record.errorMessage =
        'Phiên tạo nội dung bị gián đoạn quá 90 giây.';
      entry.record.retryable = true;
      entry.record.updatedAt = now;
    }
    return { ...entry.record };
  }

  private releaseUserSlot(uid: string): void {
    const current = this.activeCountByUser.get(uid) ?? 0;
    if (current <= 1) {
      this.activeCountByUser.delete(uid);
    } else {
      this.activeCountByUser.set(uid, current - 1);
    }
  }

  private pruneOldJobs(now: number): void {
    for (const [id, entry] of this.jobs.entries()) {
      if (
        entry.record.status !== 'running' &&
        now - entry.record.updatedAt > JOB_TTL_MS
      ) {
        this.jobs.delete(id);
      }
    }
  }

  clearAll(): void {
    for (const entry of this.jobs.values()) {
      if (entry.record.status === 'running') {
        entry.abortController.abort();
      }
    }
    this.jobs.clear();
    this.activeCountByUser.clear();
  }
}

export const defaultJobManager = new TextJobManager();
