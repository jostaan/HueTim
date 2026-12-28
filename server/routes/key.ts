import { GoogleGenAI } from '@google/genai';
import { Router } from 'express';
import { MAX_PERSONAL_KEYS, TEXT_CHAIN } from '../config/ai.ts';
import { requireAuth } from '../middleware/auth.ts';
import { parseGeminiKeys, type GeminiKeyRequest } from '../middleware/geminiKeys.ts';
import { redactKeysFromText } from '../utils/keyCrypto.ts';

export const keyRouter = Router();

function classifyKeyError(error: unknown, key: string): {
  status: 'invalid' | 'quota' | 'error';
  message: string;
} {
  const raw = error instanceof Error ? error.message : String(error);
  const clean = redactKeysFromText(raw, [key]);
  const upper = clean.toUpperCase();

  if (
    upper.includes('API_KEY_INVALID') ||
    upper.includes('PERMISSION_DENIED') ||
    upper.includes('401') ||
    upper.includes('403')
  ) {
    return {
      status: 'invalid',
      message: 'Key không hợp lệ hoặc chưa được cấp quyền dùng Gemini API.',
    };
  }

  if (upper.includes('429') || upper.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 'quota',
      message: 'Key này đang hết hạn mức hoặc bị giới hạn tốc độ (429).',
    };
  }

  return {
    status: 'error',
    message: `Không kiểm tra được key lúc này (${clean.slice(0, 140)}).`,
  };
}

keyRouter.post('/check', requireAuth, parseGeminiKeys, async (req: GeminiKeyRequest, res) => {
  const slotIndex = Number(req.body?.slotIndex);
  const personalKeys = req.geminiKeys?.personalKeys ?? [];

  if (
    !Number.isInteger(slotIndex) ||
    slotIndex < 0 ||
    slotIndex >= MAX_PERSONAL_KEYS ||
    slotIndex >= personalKeys.length
  ) {
    res.status(400).json({
      ok: false,
      status: 'error',
      message: 'Vị trí key cần kiểm tra không hợp lệ hoặc chưa có key.',
    });
    return;
  }

  const targetKey = personalKeys[slotIndex];
  const checkModel = TEXT_CHAIN[0].model;

  try {
    const ai = new GoogleGenAI({
      apiKey: targetKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });
    const result = await ai.models.countTokens({
      model: checkModel,
      contents: 'Kiểm tra kết nối API bằng countTokens.',
    });

    res.json({
      ok: true,
      status: 'valid',
      slotIndex,
      model: checkModel,
      totalTokens: result.totalTokens ?? 0,
      message: `Key số ${slotIndex + 1} hợp lệ.`,
    });
  } catch (error) {
    const classified = classifyKeyError(error, targetKey);
    res.status(200).json({
      ok: false,
      status: classified.status,
      slotIndex,
      model: checkModel,
      message: classified.message,
    });
  }
});
