import { Type, type Schema } from '@google/genai';
import { Router, type RequestHandler } from 'express';
import { normalizeNfc } from '../../shared/vi.ts';
import { MAX_OUTPUT_TOKENS } from '../config/ai.ts';
import { GENRES } from '../data/genres.ts';
import { IDEA_GROUPS, STATIC_IDEAS } from '../data/ideas.ts';
import { requireAuth } from '../middleware/auth.ts';
import {
  parseGeminiKeys,
  type GeminiKeyRequest,
} from '../middleware/geminiKeys.ts';
import { matchGlossary, type GlossaryEntry } from '../utils/glossary.ts';
import {
  deduplicateSuggestedIdeas,
  validateSuggestedIdeasPayload,
} from '../utils/ideaDedup.ts';
import {
  defaultResilienceState,
  runWithTextJsonResilience,
  type GenerateJsonCandidateFn,
  type ResilienceState,
} from '../utils/resilience.ts';

const VALID_GENRE_IDS = new Set(GENRES.map((g) => g.id));
const VALID_GROUP_IDS = new Set(IDEA_GROUPS.map((g) => g.id));
const STATIC_IDEA_TITLES = STATIC_IDEAS.map((i) => i.title);

const SUGGEST_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    ideas: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: {
            type: Type.STRING,
            description: 'Tên đề tài ngắn gọn, tối đa 90 ký tự',
          },
          description: {
            type: Type.STRING,
            description: 'Mô tả ngắn 1-2 câu, tối đa 240 ký tự',
          },
          mainMessage: {
            type: Type.STRING,
            description: 'Thông điệp chính muốn truyền tải, tối đa 160 ký tự',
          },
          audience: {
            type: Type.STRING,
            description: 'Đối tượng độc giả chính, tối đa 80 ký tự',
          },
          genreIds: {
            type: Type.ARRAY,
            items: {
              type: Type.STRING,
              enum: GENRES.map((g) => g.id),
            },
            description: 'Danh sách 1 đến 2 mã thể loại phù hợp nhất',
          },
          groupId: {
            type: Type.STRING,
            enum: IDEA_GROUPS.map((g) => g.id),
            description: 'Mã nhóm đề tài phù hợp nhất trong 10 nhóm',
          },
          angle: {
            type: Type.STRING,
            description: 'Hướng triển khai thực tế 1-2 câu, tối đa 200 ký tự',
          },
        },
        required: [
          'title',
          'description',
          'mainMessage',
          'audience',
          'genreIds',
          'groupId',
          'angle',
        ],
      },
    },
  },
  required: ['ideas'],
};

const SUGGEST_SYSTEM_INSTRUCTION = [
  `Bạn là biên tập viên chính của "Tòa soạn HUỆ TÍM" — tòa soạn báo chí và giáo dục Hướng đạo Việt Nam (HĐVN).`,
  `Hãy đề xuất đúng 5 ý tưởng bài viết/chuyên đề thực tế bằng tiếng Việt tự nhiên, dấu thanh đầy đủ (NFC).`,
  `NGUYÊN TẮC CỐT LÕI:
1. Không bịa ngày tháng, số liệu thống kê hay tên người/tổ chức cụ thể.
2. Đặt đoàn sinh (Ấu, Thiếu, Kha, Tráng) làm chủ thể hành động và trưởng thành; người lớn là người yểm trợ.
3. Dùng đúng thuật ngữ HĐVN (đoàn sinh, Hướng đạo sinh, Huynh trưởng, Đội/Đàn/Tuần/Toán, Hàng đội, Lễ Tuyên hứa, học bằng thực hành); tránh tuyệt đối từ quân sự hoặc trường học.
4. An toàn trên hết (Safe from Harm): không gợi ý đề tài khai thác sự cố, xâm hại, bắt nạt, tai nạn hay lộ thông tin riêng tư của trẻ em.
5. Tránh sáo ngữ chung chung; mỗi ý tưởng phải cụ thể, có góc tiếp cận báo chí rõ ràng và khác biệt nhau.`,
  `10 NHÓM ĐỀ TÀI HỢP LỆ (groupId):
${IDEA_GROUPS.map((g) => `- ${g.id}: ${g.name}`).join('\n')}`,
  `18 THỂ LOẠI HỢP LỆ (genreIds, chọn 1 hoặc 2):
${GENRES.map((g) => `- ${g.id}: ${g.name}`).join('\n')}`,
].join('\n\n');

interface ValidatedSuggestInput {
  topic: string;
  exclude: string[];
  userIdeaTitles: string[];
  audience: string;
  unit: string;
  glossary: GlossaryEntry[];
}

function cleanText(value: unknown): string {
  return typeof value === 'string' ? normalizeNfc(value).trim() : '';
}

function validateSuggestBody(
  rawBody: unknown
): { ok: true; data: ValidatedSuggestInput } | { ok: false; error: string } {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return { ok: false, error: 'Dữ liệu gửi lên không hợp lệ.' };
  }

  const body = rawBody as Record<string, unknown>;
  const topic = cleanText(body.topic);
  if (!topic) {
    return { ok: false, error: 'Vui lòng nhập chủ đề cần gợi ý.' };
  }
  if (topic.length > 120) {
    return { ok: false, error: 'Chủ đề không được vượt quá 120 ký tự.' };
  }

  const exclude: string[] = [];
  if (Array.isArray(body.exclude)) {
    for (const item of body.exclude.slice(0, 30)) {
      const cleaned = cleanText(item).slice(0, 300);
      if (cleaned) {
        exclude.push(cleaned);
      }
    }
  }

  const userIdeaTitles: string[] = [];
  if (Array.isArray(body.userIdeaTitles)) {
    for (const item of body.userIdeaTitles.slice(0, 200)) {
      const cleaned = cleanText(item).slice(0, 300);
      if (cleaned) {
        userIdeaTitles.push(cleaned);
      }
    }
  }

  const rawProfile =
    body.profile && typeof body.profile === 'object' && !Array.isArray(body.profile)
      ? (body.profile as Record<string, unknown>)
      : {};
  const audience = cleanText(rawProfile.audience).slice(0, 300);
  const unit = cleanText(rawProfile.unit).slice(0, 200);

  const glossary: GlossaryEntry[] = [];
  if (Array.isArray(body.glossary)) {
    for (const item of body.glossary.slice(0, 300)) {
      if (item && typeof item === 'object') {
        const rec = item as Record<string, unknown>;
        const term = cleanText(rec.term).slice(0, 200);
        const definition = cleanText(rec.definition).slice(0, 1000);
        if (term && definition) {
          glossary.push({
            term,
            definition,
            usage: cleanText(rec.usage).slice(0, 500),
            verified: Boolean(rec.verified),
          });
        }
      }
    }
  }

  return {
    ok: true,
    data: {
      topic,
      exclude,
      userIdeaTitles,
      audience,
      unit,
      glossary,
    },
  };
}

function buildSuggestUserPrompt(input: ValidatedSuggestInput): string {
  const parts: string[] = [`CHỦ ĐỀ NGƯỜI VIẾT MUỐN KHAI THÁC:\n${input.topic}`];

  if (input.unit || input.audience) {
    const profileLines: string[] = [];
    if (input.unit) {
      profileLines.push(`- Đơn vị: ${input.unit}`);
    }
    if (input.audience) {
      profileLines.push(`- Đối tượng độc giả ưu tiên: ${input.audience}`);
    }
    parts.push(`NGỮ CẢNH ĐƠN VỊ:\n${profileLines.join('\n')}`);
  }

  const matched = matchGlossary(input.topic, input.glossary, 15);
  if (matched.length > 0) {
    parts.push(
      `THUẬT NGỮ LIÊN QUAN:\n${matched
        .map((m) => `- ${m.term}: ${m.definition}`)
        .join('\n')}`
    );
  }

  if (input.exclude.length > 0) {
    parts.push(
      `KHÔNG LẶP LẠI HOẶC DIỄN ĐẠT LẠI CÁC Ý SAU:\n${input.exclude
        .map((title) => `- ${title}`)
        .join('\n')}`
    );
  }

  parts.push(
    `YÊU CẦU ĐẦU RA JSON:
Trả về đúng 5 phần tử trong mảng "ideas", tuân thủ nghiêm ngặt độ dài tối đa cho từng phần tử:
- title: ≤ 90 ký tự (không viết hoa kiểu Title Case, không dùng số liệu/ngày tháng bịa)
- description: ≤ 240 ký tự (1–2 câu nêu rõ tình huống hoặc vấn đề)
- mainMessage: ≤ 160 ký tự
- audience: ≤ 80 ký tự
- genreIds: 1–2 mã trong danh sách 18 thể loại
- groupId: 1 mã trong 10 nhóm đề tài
- angle: ≤ 200 ký tự (hướng triển khai thực tế 1–2 câu)`
  );

  return parts.join('\n\n');
}

export interface IdeasRouterDeps {
  authMiddleware?: RequestHandler;
  resilienceState?: ResilienceState;
  getSystemKey?: () => string;
  generateJsonFn?: GenerateJsonCandidateFn;
}

export function createIdeasRouter(deps: IdeasRouterDeps = {}): Router {
  const router = Router();
  const authMw = deps.authMiddleware ?? requireAuth;
  const resilienceState = deps.resilienceState ?? defaultResilienceState;
  const getSystemKey =
    deps.getSystemKey ?? (() => process.env.GEMINI_API_KEY?.trim() ?? '');
  const activeUsers = new Set<string>();

  router.post(
    '/suggest',
    authMw,
    parseGeminiKeys,
    async (req: GeminiKeyRequest, res) => {
      const uid = req.user?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Bạn cần đăng nhập để tiếp tục.' });
        return;
      }

      if (activeUsers.has(uid)) {
        res.status(429).json({
          ok: false,
          code: 'BUSY',
          error: 'Đang gợi ý ý tưởng, vui lòng chờ lượt hiện tại hoàn tất.',
          retryable: true,
        });
        return;
      }

      const validated = validateSuggestBody(req.body);
      if (!validated.ok) {
        res.status(400).json({ ok: false, error: validated.error });
        return;
      }

      activeUsers.add(uid);
      const abortController = new AbortController();
      const onClose = () => {
        if (!res.writableFinished) {
          abortController.abort();
        }
      };
      res.on('close', onClose);

      try {
        const personalKeys = req.geminiKeys?.personalKeys ?? [];
        const allowSystemFallback =
          req.geminiKeys?.allowSystemFallback ?? true;
        const systemKey = getSystemKey();

        const aiResult = await runWithTextJsonResilience({
          personalKeys,
          allowSystemFallback,
          systemKey,
          systemInstruction: SUGGEST_SYSTEM_INSTRUCTION,
          userPrompt: buildSuggestUserPrompt(validated.data),
          responseSchema: SUGGEST_RESPONSE_SCHEMA,
          maxOutputTokens: MAX_OUTPUT_TOKENS.suggest,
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
          parsed = JSON.parse(aiResult.rawText.trim());
        } catch {
          res.status(502).json({
            ok: false,
            code: 'parse_error',
            error: 'Không đọc được gợi ý từ AI, thử lại.',
            retryable: true,
            model: aiResult.model,
            keySlot: aiResult.keySlot,
            usedSystemFallback: aiResult.usedSystemFallback,
          });
          return;
        }

        const checked = validateSuggestedIdeasPayload(
          parsed,
          VALID_GENRE_IDS,
          VALID_GROUP_IDS
        );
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

        const deduped = deduplicateSuggestedIdeas(checked.ideas, {
          staticTitles: STATIC_IDEA_TITLES,
          userTitles: validated.data.userIdeaTitles,
          excludeTitles: validated.data.exclude,
        });

        res.json({
          ok: true,
          topic: validated.data.topic,
          ideas: deduped.kept,
          droppedDuplicates: deduped.droppedDuplicates,
          model: aiResult.model,
          keySlot: aiResult.keySlot,
          usedSystemFallback: aiResult.usedSystemFallback,
        });
      } finally {
        res.off('close', onClose);
        activeUsers.delete(uid);
      }
    }
  );

  return router;
}

export const ideasRouter = createIdeasRouter();
