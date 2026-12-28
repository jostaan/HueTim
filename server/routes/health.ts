import { GoogleGenAI } from '@google/genai';
import { Router } from 'express';
import { REQUIRED_GEMINI_MODELS } from '../config/ai.ts';
import { requireAuth } from '../middleware/auth.ts';
import { getAllowedEmails } from '../utils/allowlist.ts';
import { redactKeysFromText } from '../utils/keyCrypto.ts';

export const healthRouter = Router();

healthRouter.get('/', requireAuth, async (_req, res) => {
  const systemKey = process.env.GEMINI_API_KEY?.trim() ?? '';
  const hasSystemKey = systemKey.length > 0;
  const allowlist = getAllowedEmails();

  let modelStatus: Array<{ id: string; available: boolean }> = REQUIRED_GEMINI_MODELS.map((id) => ({
    id,
    available: false,
  }));
  let modelsCheckError: string | null = null;

  if (hasSystemKey) {
    try {
      const ai = new GoogleGenAI({
        apiKey: systemKey,
        httpOptions: {
          headers: { 'User-Agent': 'aistudio-build' },
        },
      });
      const pager = await ai.models.list();
      const foundNames = new Set<string>();
      for await (const model of pager) {
        if (model.name) {
          foundNames.add(model.name.replace(/^models\//, ''));
        }
      }
      modelStatus = REQUIRED_GEMINI_MODELS.map((id) => ({
        id,
        available: foundNames.has(id),
      }));
    } catch (error) {
      const rawMsg = error instanceof Error ? error.message : String(error);
      modelsCheckError = redactKeysFromText(rawMsg, [systemKey]);
    }
  } else {
    modelsCheckError = 'Chưa cấu hình GEMINI_API_KEY trong Secrets của máy chủ.';
  }

  res.json({
    ok: true,
    hasSystemKey,
    allowlistCount: allowlist.length,
    allowlistSeeded: false,
    firestoreAdminStatus:
      'Starter Tier dùng Google-hosted IAM nên server chỉ xác thực ID token; không ghi Firestore bằng Admin SDK.',
    models: modelStatus,
    modelsCheckError,
  });
});
