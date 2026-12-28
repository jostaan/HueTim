import { getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { Type, type Schema } from '@google/genai';
import {
  MAX_AI_HISTORY,
  type WorkflowState,
  type AiHistoryEntry,
} from '../../../shared/content.ts';
import type { PronunciationEntry } from '../../../shared/pronunciation.ts';
import { normalizeNfc } from '../../../shared/vi.ts';
import {
  AUTOSAVE_DEBOUNCE_MS,
  MAX_OUTPUT_TOKENS,
  TEXT_CHAIN,
} from '../../config/ai.ts';
import type { GenreDefinition } from '../../data/genres.ts';
import type { StyleDefinition } from '../../data/styles.ts';
import { matchGlossary, type GlossaryEntry } from '../../utils/glossary.ts';
import {
  runWithTextJsonResilience,
  type GenerateJsonCandidateFn,
  type KeySlot,
  type ResilienceState,
} from '../../utils/resilience.ts';
import type { TextJobManager } from './jobManager.ts';
import {
  CORE_EDITORIAL_RULES,
  formatGenreBlock,
  formatGlossaryBlock,
  formatProfileBlock,
  formatPronunciationBlock,
  formatStyleBlock,
  type AuthorProfileInput,
} from './promptBuilder.ts';

export type WorkflowStepId = 'outline' | 'draft' | 'polish' | 'metadata';

export interface WorkflowOutlineResult {
  suggestedTitle: string;
  nuclearSentence: string;
  sections: Array<{
    heading: string;
    purpose: string;
    keyPoints: string[];
    transition?: string;
  }>;
  safeFromHarmCheck: {
    passed: boolean;
    note?: string;
  };
}

export interface WorkflowDraftResult {
  title: string;
  lead: string;
  body: string;
  signOff?: string;
}

export interface WorkflowPolishResult {
  critique: string[];
  polishedTitle: string;
  polishedText: string;
  changesMade: string[];
}

export interface WorkflowMetadataResult {
  title: string;
  summary: string;
  tags: string[];
  podcastSuggestions: {
    format: 'monologue' | 'dialogue';
    suggestedVoice?: string;
    suggestedSegments: Array<{
      speaker: string;
      description: string;
    }>;
  };
}

export const WORKFLOW_OUTLINE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    suggestedTitle: {
      type: Type.STRING,
      description: 'Tiêu đề đề xuất ngắn gọn, đúng ngữ pháp tiếng Việt, không Title Case',
    },
    nuclearSentence: {
      type: Type.STRING,
      description: 'Một câu hạt nhân duy nhất tóm trọn trục bài viết',
    },
    sections: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          heading: { type: Type.STRING, description: 'Tên mục hoặc tiêu đề phần' },
          purpose: { type: Type.STRING, description: 'Chức năng của phần này trong toàn bài' },
          keyPoints: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Các ý chính, dữ kiện hoặc hoạt động Hướng đạo cụ thể',
          },
          transition: { type: Type.STRING, description: 'Cầu nối tự nhiên sang phần tiếp theo' },
        },
        required: ['heading', 'purpose', 'keyPoints'],
      },
      description: 'Dàn ý gồm 3 đến 6 mục hợp lý',
    },
    safeFromHarmCheck: {
      type: Type.OBJECT,
      properties: {
        passed: {
          type: Type.BOOLEAN,
          description: 'true nếu ý tưởng an toàn, false nếu vi phạm chính sách Safe from Harm của HĐVN',
        },
        note: {
          type: Type.STRING,
          description: 'Ghi chú an toàn hoặc lý do từ chối nếu có nguy cơ',
        },
      },
      required: ['passed'],
    },
  },
  required: ['suggestedTitle', 'nuclearSentence', 'sections', 'safeFromHarmCheck'],
};

export const WORKFLOW_DRAFT_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING, description: 'Tiêu đề bài viết' },
    lead: { type: Type.STRING, description: 'Đoạn mở đầu / sapo dẫn dắt lôi cuốn' },
    body: {
      type: Type.STRING,
      description: 'Thân bài đầy đủ bằng Markdown chuẩn, các đoạn văn tách bạch tự nhiên, bám sát dàn ý',
    },
    signOff: {
      type: Type.STRING,
      description: 'Bút danh và đơn vị ký cuối bài nếu có, hoặc [BÚT DANH – ĐƠN VỊ]',
    },
  },
  required: ['title', 'lead', 'body'],
};

export const WORKFLOW_POLISH_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    critique: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        'Nhận xét tự phê bình: rà soát cấu trúc đề-thuyết, bóc tách sáo ngữ AI, rà soát thuật ngữ Hướng đạo, nhịp điệu',
    },
    polishedTitle: {
      type: Type.STRING,
      description: 'Tiêu đề sau khi được chau chuốt tinh tế',
    },
    polishedText: {
      type: Type.STRING,
      description:
        'Toàn văn bài viết đã được biên tập chau chuốt, giọng văn tự nhiên có hồn, không còn dấu vết sáo ngữ AI',
    },
    changesMade: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Tóm tắt các điểm quan trọng đã được cải thiện',
    },
  },
  required: ['critique', 'polishedTitle', 'polishedText', 'changesMade'],
};

export const WORKFLOW_METADATA_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING, description: 'Tiêu đề bài viết hoàn chỉnh' },
    summary: {
      type: Type.STRING,
      description: 'Tóm tắt ngắn gọn 2-3 câu (tối đa 300 ký tự) cho bài viết',
    },
    tags: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '3 đến 6 từ khóa / thẻ chủ đề liên quan đến Hướng đạo',
    },
    podcastSuggestions: {
      type: Type.OBJECT,
      properties: {
        format: {
          type: Type.STRING,
          enum: ['monologue', 'dialogue'],
          description: 'Định dạng kịch bản podcast phù hợp: độc thoại (monologue) hay đối thoại (dialogue)',
        },
        suggestedVoice: {
          type: Type.STRING,
          description: 'Mã hoặc tên giọng đọc gợi ý phù hợp nhất',
        },
        suggestedSegments: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              speaker: { type: Type.STRING, description: 'Tên nhân vật hoặc giọng đọc cho phân đoạn' },
              description: { type: Type.STRING, description: 'Mục tiêu hoặc nội dung phân đoạn' },
            },
            required: ['speaker', 'description'],
          },
          description: 'Đề xuất phân đoạn kịch bản podcast',
        },
      },
      required: ['format', 'suggestedSegments'],
    },
  },
  required: ['title', 'summary', 'tags', 'podcastSuggestions'],
};

export function computeTextHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i += 1) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= c + (i & 0xff);
    h2 = Math.imul(h2, 0x811c9dc5) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

export function parseJsonSafe<T>(rawText: string): T {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned) as T;
}

export function outlineToMarkdown(outline: WorkflowOutlineResult): string {
  const lines: string[] = [
    `# Tiêu đề đề xuất: ${outline.suggestedTitle}`,
    `**Câu hạt nhân:** ${outline.nuclearSentence}`,
    '',
    '## Dàn ý chi tiết:',
  ];
  for (let i = 0; i < outline.sections.length; i += 1) {
    const s = outline.sections[i];
    lines.push(`### ${i + 1}. ${s.heading}`);
    lines.push(`- *Chức năng:* ${s.purpose}`);
    for (const pt of s.keyPoints) {
      lines.push(`  - ${pt}`);
    }
    if (s.transition) {
      lines.push(`- *Cầu nối:* ${s.transition}`);
    }
    lines.push('');
  }
  return lines.join('\n').trim();
}

export class DebouncedContentWriter {
  private lastSavedTime = 0;
  private lastSavedHash = '';
  private readonly uid: string;
  private readonly contentId: string;
  private readonly debounceMs: number;
  private readonly sleepFn: (ms: number) => Promise<void>;

  constructor(
    uid: string,
    contentId: string,
    debounceMs = AUTOSAVE_DEBOUNCE_MS,
    sleepFn: (ms: number) => Promise<void> = (ms) =>
      new Promise((resolve) => setTimeout(resolve, ms))
  ) {
    this.uid = uid;
    this.contentId = contentId;
    this.debounceMs = debounceMs;
    this.sleepFn = sleepFn;
  }

  async saveProgress(
    patch: {
      workflowState: WorkflowState;
      aiHistory: AiHistoryEntry[];
      title?: string;
      outline?: string;
      currentText?: string;
    },
    signal?: AbortSignal
  ): Promise<void> {
    if (!this.uid || !this.contentId) {
      return;
    }

    const stateSig = `${patch.workflowState}:${patch.aiHistory.length}:${patch.aiHistory[patch.aiHistory.length - 1]?.textHash ?? ''}`;
    if (stateSig === this.lastSavedHash) {
      return;
    }

    const now = Date.now();
    const elapsed = now - this.lastSavedTime;
    if (elapsed < this.debounceMs) {
      const waitTime = this.debounceMs - elapsed;
      if (signal?.aborted) return;
      await this.sleepFn(waitTime);
      if (signal?.aborted) return;
    }

    try {
      const apps = getApps();
      if (apps.length > 0) {
        const db = getFirestore(apps[0]);
        const docRef = db
          .collection('users')
          .doc(this.uid)
          .collection('contents')
          .doc(this.contentId);

        const updateData: Record<string, unknown> = {
          workflowState: patch.workflowState,
          aiHistory: patch.aiHistory,
          updatedAt: Date.now(),
        };
        if (patch.title) updateData.title = patch.title;
        if (patch.outline) updateData.outline = patch.outline;
        if (patch.currentText) updateData.currentText = patch.currentText;

        await docRef.set(updateData, { merge: true });
        this.lastSavedTime = Date.now();
        this.lastSavedHash = stateSig;
      }
    } catch (err) {
      console.warn(
        `[workflowStore] Lưu Firestore doc ${this.contentId} thất bại (Starter Tier):`,
        (err as Error).message
      );
    }
  }
}

export interface WorkflowExecuteParams {
  jobId: string;
  uid: string;
  contentId: string;
  idea: string;
  genre: GenreDefinition;
  style: StyleDefinition;
  targetLength: string;
  title?: string;
  profile: AuthorProfileInput;
  glossary: GlossaryEntry[];
  pronunciation: PronunciationEntry[];
  personalKeys: readonly string[];
  allowSystemFallback: boolean;
  systemKey: string;
  signal: AbortSignal;
  jobManager: TextJobManager;
  state?: ResilienceState;
  generateJsonFn?: GenerateJsonCandidateFn;
  sleepFn?: (ms: number) => Promise<void>;
  onStepStart?: (event: {
    step: WorkflowStepId;
    stepIndex: number;
    totalSteps: number;
    workflowState: WorkflowState;
  }) => void;
  onStepComplete?: (event: {
    step: WorkflowStepId;
    stepIndex: number;
    totalSteps: number;
    workflowState: WorkflowState;
    data: unknown;
    aiHistory: AiHistoryEntry[];
    model?: string;
    keySlot?: KeySlot;
  }) => void;
  onCandidateActive?: (event: {
    model: string;
    keySlot: KeySlot;
    usedSystemFallback: boolean;
  }) => void;
}

export interface WorkflowExecuteResult {
  ok: boolean;
  code?: string;
  message?: string;
  retryable?: boolean;
  workflowState?: WorkflowState;
  fullText?: string;
  title?: string;
  summary?: string;
  tags?: string[];
  podcastSuggestions?: WorkflowMetadataResult['podcastSuggestions'];
  outlineResult?: WorkflowOutlineResult;
  draftResult?: WorkflowDraftResult;
  polishResult?: WorkflowPolishResult;
  metadataResult?: WorkflowMetadataResult;
  aiHistory: AiHistoryEntry[];
  model?: string;
  keySlot?: KeySlot;
  usedSystemFallback?: boolean;
}

export async function runWorkflowOrchestrator(
  params: WorkflowExecuteParams
): Promise<WorkflowExecuteResult> {
  const {
    jobId,
    uid,
    contentId,
    idea,
    genre,
    style,
    targetLength,
    profile,
    glossary,
    pronunciation,
    personalKeys,
    allowSystemFallback,
    systemKey,
    signal,
    jobManager,
    state,
    generateJsonFn,
    sleepFn,
    onStepStart,
    onStepComplete,
    onCandidateActive,
  } = params;

  const contentStore = new DebouncedContentWriter(uid, contentId, AUTOSAVE_DEBOUNCE_MS, sleepFn);
  const aiHistory: AiHistoryEntry[] = [];

  const addAiHistory = (step: string, textToHash: string) => {
    const textHash = computeTextHash(textToHash);
    aiHistory.push({
      textHash,
      step,
      timestamp: Date.now(),
    });
    if (aiHistory.length > MAX_AI_HISTORY) {
      aiHistory.splice(0, aiHistory.length - MAX_AI_HISTORY);
    }
  };

  const searchSource = [idea, params.title, targetLength].filter(Boolean).join('\n');
  const matchedGlossary = matchGlossary(searchSource, glossary, 30);

  const baseSystemInstruction = [
    CORE_EDITORIAL_RULES,
    formatGenreBlock(genre),
    formatStyleBlock(style),
    formatPronunciationBlock(pronunciation),
    formatGlossaryBlock(matchedGlossary),
    formatProfileBlock(profile),
  ]
    .filter(Boolean)
    .join('\n\n---\n\n');

  let lastModel = TEXT_CHAIN[0].model;
  let lastKeySlot: KeySlot = 'sys';
  let lastUsedSystemFallback = false;

  const recordCandidate = (res: {
    model: string;
    keySlot: KeySlot;
    usedSystemFallback: boolean;
  }) => {
    lastModel = res.model;
    lastKeySlot = res.keySlot;
    lastUsedSystemFallback = res.usedSystemFallback;
    onCandidateActive?.({
      model: res.model,
      keySlot: res.keySlot,
      usedSystemFallback: res.usedSystemFallback,
    });
  };

  // STEP 1: OUTLINE
  onStepStart?.({
    step: 'outline',
    stepIndex: 1,
    totalSteps: 4,
    workflowState: 'outline',
  });
  jobManager.updateWorkflowProgress(jobId, {
    step: 'outline',
    workflowState: 'outline',
    aiHistory,
  });

  const outlineUserPrompt = [
    `Ý TƯỞNG / TƯ LIỆU THÔ:\n${idea}`,
    params.title ? `TIÊU ĐỀ DỰ KIẾN:\n${params.title}` : '',
    `ĐỘ DÀI MỤC TIÊU: ${targetLength}`,
    `NHIỆM VỤ: PHÂN TÍCH VÀ LẬP DÀN Ý MẠCH BÀI VIẾT (JSON)`,
    `- Sàng lọc Safe from Harm: nếu chạm ngưỡng đỏ/nguy hiểm cho trẻ em hoặc sự cố pháp lý/tranh chấp, trả passed = false kèm lý do note.`,
    `- Nếu an toàn: lập dàn ý logic (3-6 mục), tiêu đề đề xuất tự nhiên, câu hạt nhân định vị rõ trục bài.`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const outlineAiRes = await runWithTextJsonResilience({
    personalKeys,
    allowSystemFallback,
    systemKey,
    systemInstruction: baseSystemInstruction,
    userPrompt: outlineUserPrompt,
    responseSchema: WORKFLOW_OUTLINE_SCHEMA,
    maxOutputTokens: MAX_OUTPUT_TOKENS.outline,
    signal,
    state,
    generateJsonFn,
  });

  if (!outlineAiRes.ok) {
    return {
      ok: false,
      code: outlineAiRes.code,
      message: outlineAiRes.message,
      retryable: outlineAiRes.retryable,
      aiHistory,
      model: outlineAiRes.model,
      keySlot: outlineAiRes.keySlot,
    };
  }

  recordCandidate(outlineAiRes);

  let outlineResult: WorkflowOutlineResult;
  try {
    outlineResult = parseJsonSafe<WorkflowOutlineResult>(outlineAiRes.rawText);
  } catch {
    return {
      ok: false,
      code: 'PARSE_ERROR',
      message: 'Không giải mã được cấu trúc JSON dàn ý từ mô hình.',
      retryable: true,
      aiHistory,
      model: lastModel,
      keySlot: lastKeySlot,
    };
  }

  if (outlineResult.safeFromHarmCheck && !outlineResult.safeFromHarmCheck.passed) {
    const note = outlineResult.safeFromHarmCheck.note || 'Ý tưởng chạm ngưỡng Safe from Harm.';
    return {
      ok: false,
      code: 'SAFE_FROM_HARM_REJECTED',
      message: `Nội dung bị dừng theo quy định Safe from Harm HĐVN: ${note}`,
      retryable: false,
      aiHistory,
      model: lastModel,
      keySlot: lastKeySlot,
    };
  }

  const outlineMarkdown = outlineToMarkdown(outlineResult);
  addAiHistory('outline', outlineMarkdown);

  jobManager.updateWorkflowProgress(jobId, {
    step: 'outline',
    workflowState: 'outline',
    partialText: outlineMarkdown,
    aiHistory,
    model: lastModel,
    keySlot: lastKeySlot,
    usedSystemFallback: lastUsedSystemFallback,
  });

  await contentStore.saveProgress(
    {
      workflowState: 'outline',
      aiHistory,
      title: outlineResult.suggestedTitle,
      outline: outlineMarkdown,
    },
    signal
  );

  onStepComplete?.({
    step: 'outline',
    stepIndex: 1,
    totalSteps: 4,
    workflowState: 'outline',
    data: outlineResult,
    aiHistory,
    model: lastModel,
    keySlot: lastKeySlot,
  });

  if (signal.aborted) {
    return {
      ok: false,
      code: 'CANCELLED',
      message: 'Tác vụ đã bị dừng.',
      retryable: false,
      aiHistory,
    };
  }

  // STEP 2: DRAFT
  onStepStart?.({
    step: 'draft',
    stepIndex: 2,
    totalSteps: 4,
    workflowState: 'draft',
  });
  jobManager.updateWorkflowProgress(jobId, {
    step: 'draft',
    workflowState: 'draft',
    aiHistory,
  });

  const draftUserPrompt = [
    `Ý TƯỞNG GỐC:\n${idea}`,
    `DÀN Ý ĐÃ DUYỆT:\n${outlineMarkdown}`,
    `ĐỘ DÀI MỤC TIÊU: ${targetLength}`,
    `NHIỆM VỤ: VIẾT BẢN THẢO HOÀN CHỈNH BẰNG TIẾNG VIỆT (JSON)`,
    `- Viết liền mạch, bám sát dàn ý, đúng cấu trúc thể loại "${genre.name}" và giọng điệu "${style.name}".`,
    `- Trả về tiêu đề, đoạn mở đầu (lead), thân bài (body) đầy đủ định dạng Markdown sạch, và ký tên cuối bài (signOff) nếu có.`,
  ].join('\n\n');

  const draftAiRes = await runWithTextJsonResilience({
    personalKeys,
    allowSystemFallback,
    systemKey,
    systemInstruction: baseSystemInstruction,
    userPrompt: draftUserPrompt,
    responseSchema: WORKFLOW_DRAFT_SCHEMA,
    maxOutputTokens: MAX_OUTPUT_TOKENS.draft,
    signal,
    state,
    generateJsonFn,
  });

  if (!draftAiRes.ok) {
    return {
      ok: false,
      code: draftAiRes.code,
      message: draftAiRes.message,
      retryable: draftAiRes.retryable,
      aiHistory,
      model: draftAiRes.model,
      keySlot: draftAiRes.keySlot,
    };
  }

  recordCandidate(draftAiRes);

  let draftResult: WorkflowDraftResult;
  try {
    draftResult = parseJsonSafe<WorkflowDraftResult>(draftAiRes.rawText);
  } catch {
    return {
      ok: false,
      code: 'PARSE_ERROR',
      message: 'Không giải mã được cấu trúc JSON bản thảo từ mô hình.',
      retryable: true,
      aiHistory,
      model: lastModel,
      keySlot: lastKeySlot,
    };
  }

  const draftFullText = normalizeNfc(
    [
      `# ${draftResult.title}`,
      draftResult.lead ? `*${draftResult.lead}*` : '',
      draftResult.body,
      draftResult.signOff ? `\n${draftResult.signOff}` : '',
    ]
      .filter(Boolean)
      .join('\n\n')
  );

  addAiHistory('draft', draftFullText);

  jobManager.updateWorkflowProgress(jobId, {
    step: 'draft',
    workflowState: 'draft',
    partialText: draftFullText,
    aiHistory,
    model: lastModel,
    keySlot: lastKeySlot,
    usedSystemFallback: lastUsedSystemFallback,
  });

  await contentStore.saveProgress(
    {
      workflowState: 'draft',
      aiHistory,
      title: draftResult.title,
      currentText: draftFullText,
    },
    signal
  );

  onStepComplete?.({
    step: 'draft',
    stepIndex: 2,
    totalSteps: 4,
    workflowState: 'draft',
    data: draftResult,
    aiHistory,
    model: lastModel,
    keySlot: lastKeySlot,
  });

  if (signal.aborted) {
    return {
      ok: false,
      code: 'CANCELLED',
      message: 'Tác vụ đã bị dừng.',
      retryable: false,
      aiHistory,
    };
  }

  // STEP 3: POLISH & SELF-CRITIQUE
  onStepStart?.({
    step: 'polish',
    stepIndex: 3,
    totalSteps: 4,
    workflowState: 'polished',
  });
  jobManager.updateWorkflowProgress(jobId, {
    step: 'polish',
    workflowState: 'polished',
    aiHistory,
  });

  const polishUserPrompt = [
    `BẢN THẢO HIỆN TẠI CẦN BIÊN TẬP:\n${draftFullText}`,
    `ĐỘ DÀI MỤC TIÊU: ${targetLength}`,
    `NHIỆM VỤ: TỰ PHÊ BÌNH & BIÊN TẬP TOÀN BÀI (SELF-CRITIQUE & POLISH JSON)`,
    `- Tự rà soát kỹ lưỡng:`,
    `  1. Cấu trúc đề – thuyết tiếng Việt, loại bỏ văn dịch ("được/bị bởi", "với sự tham gia của").`,
    `  2. Loại bỏ sạch sẽ sáo ngữ AI ("không chỉ... mà còn...", "khoảnh khắc đáng nhớ", "trải nghiệm bổ ích và ý nghĩa", "lan tỏa").`,
    `  3. Rà soát chuẩn xác danh xưng Hướng đạo Việt Nam.`,
    `  4. Điều tiết nhịp câu, gieo-gặt mạch liên kết giữa các đoạn.`,
    `- Trả về danh sách critique (nhận xét tự soi), changesMade (điểm sửa), polishedTitle, và polishedText (bản văn hoàn chỉnh cuối cùng đã chau chuốt).`,
  ].join('\n\n');

  const polishAiRes = await runWithTextJsonResilience({
    personalKeys,
    allowSystemFallback,
    systemKey,
    systemInstruction: baseSystemInstruction,
    userPrompt: polishUserPrompt,
    responseSchema: WORKFLOW_POLISH_SCHEMA,
    maxOutputTokens: MAX_OUTPUT_TOKENS.draft,
    signal,
    state,
    generateJsonFn,
  });

  if (!polishAiRes.ok) {
    return {
      ok: false,
      code: polishAiRes.code,
      message: polishAiRes.message,
      retryable: polishAiRes.retryable,
      aiHistory,
      model: polishAiRes.model,
      keySlot: polishAiRes.keySlot,
    };
  }

  recordCandidate(polishAiRes);

  let polishResult: WorkflowPolishResult;
  try {
    polishResult = parseJsonSafe<WorkflowPolishResult>(polishAiRes.rawText);
  } catch {
    return {
      ok: false,
      code: 'PARSE_ERROR',
      message: 'Không giải mã được cấu trúc JSON biên tập từ mô hình.',
      retryable: true,
      aiHistory,
      model: lastModel,
      keySlot: lastKeySlot,
    };
  }

  const polishedFullText = normalizeNfc(polishResult.polishedText.trim());
  addAiHistory('polish', polishedFullText);

  jobManager.updateWorkflowProgress(jobId, {
    step: 'polish',
    workflowState: 'polished',
    partialText: polishedFullText,
    aiHistory,
    model: lastModel,
    keySlot: lastKeySlot,
    usedSystemFallback: lastUsedSystemFallback,
  });

  await contentStore.saveProgress(
    {
      workflowState: 'polished',
      aiHistory,
      title: polishResult.polishedTitle,
      currentText: polishedFullText,
    },
    signal
  );

  onStepComplete?.({
    step: 'polish',
    stepIndex: 3,
    totalSteps: 4,
    workflowState: 'polished',
    data: polishResult,
    aiHistory,
    model: lastModel,
    keySlot: lastKeySlot,
  });

  if (signal.aborted) {
    return {
      ok: false,
      code: 'CANCELLED',
      message: 'Tác vụ đã bị dừng.',
      retryable: false,
      aiHistory,
    };
  }

  // STEP 4: METADATA & PODCAST SEGMENTS
  onStepStart?.({
    step: 'metadata',
    stepIndex: 4,
    totalSteps: 4,
    workflowState: 'podcastReady',
  });
  jobManager.updateWorkflowProgress(jobId, {
    step: 'metadata',
    workflowState: 'podcastReady',
    aiHistory,
  });

  const metadataUserPrompt = [
    `BÀI VIẾT HOÀN THIỆN ĐÃ CHAU CHUỐT:\n${polishedFullText}`,
    `NHIỆM VỤ: TRÍCH XUẤT METADATA & ĐỀ XUẤT PHÂN ĐOẠN PODCAST (JSON)`,
    `- Đặt tiêu đề hoàn chỉnh ngắn gọn, chuẩn mực.`,
    `- Viết tóm tắt súc tích trong 2-3 câu ngắn (tối đa 300 ký tự).`,
    `- Trích 3-6 tags từ khóa Hướng đạo liên quan.`,
    `- Đề xuất cấu trúc podcast: chọn format 'monologue' hoặc 'dialogue', giọng đọc phù hợp, và danh sách phân đoạn (mỗi đoạn gồm vai đọc/speaker và mô tả nội dung).`,
  ].join('\n\n');

  const metadataAiRes = await runWithTextJsonResilience({
    personalKeys,
    allowSystemFallback,
    systemKey,
    systemInstruction: baseSystemInstruction,
    userPrompt: metadataUserPrompt,
    responseSchema: WORKFLOW_METADATA_SCHEMA,
    maxOutputTokens: MAX_OUTPUT_TOKENS.suggest,
    signal,
    state,
    generateJsonFn,
  });

  if (!metadataAiRes.ok) {
    return {
      ok: false,
      code: metadataAiRes.code,
      message: metadataAiRes.message,
      retryable: metadataAiRes.retryable,
      aiHistory,
      model: metadataAiRes.model,
      keySlot: metadataAiRes.keySlot,
    };
  }

  recordCandidate(metadataAiRes);

  let metadataResult: WorkflowMetadataResult;
  try {
    metadataResult = parseJsonSafe<WorkflowMetadataResult>(metadataAiRes.rawText);
  } catch {
    return {
      ok: false,
      code: 'PARSE_ERROR',
      message: 'Không giải mã được cấu trúc JSON metadata từ mô hình.',
      retryable: true,
      aiHistory,
      model: lastModel,
      keySlot: lastKeySlot,
    };
  }

  addAiHistory('metadata', JSON.stringify(metadataResult));

  jobManager.completeJob(jobId, {
    model: lastModel,
    keySlot: lastKeySlot,
    usedSystemFallback: lastUsedSystemFallback,
    result: polishedFullText,
    workflowState: 'podcastReady',
    step: 'metadata',
    metadata: metadataResult as unknown as Record<string, unknown>,
    aiHistory,
  });

  await contentStore.saveProgress(
    {
      workflowState: 'podcastReady',
      aiHistory,
      title: metadataResult.title || polishResult.polishedTitle,
      currentText: polishedFullText,
    },
    signal
  );

  onStepComplete?.({
    step: 'metadata',
    stepIndex: 4,
    totalSteps: 4,
    workflowState: 'podcastReady',
    data: metadataResult,
    aiHistory,
    model: lastModel,
    keySlot: lastKeySlot,
  });

  return {
    ok: true,
    workflowState: 'podcastReady',
    fullText: polishedFullText,
    title: metadataResult.title || polishResult.polishedTitle,
    summary: metadataResult.summary,
    tags: metadataResult.tags,
    podcastSuggestions: metadataResult.podcastSuggestions,
    outlineResult,
    draftResult,
    polishResult,
    metadataResult,
    aiHistory,
    model: lastModel,
    keySlot: lastKeySlot,
    usedSystemFallback: lastUsedSystemFallback,
  };
}
