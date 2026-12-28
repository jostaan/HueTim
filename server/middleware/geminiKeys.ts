import type { NextFunction, Response } from 'express';
import {
  ALLOW_SYSTEM_KEY_FALLBACK_DEFAULT,
  MAX_PERSONAL_KEYS,
} from '../config/ai.ts';
import { isValidKeyFormat } from '../utils/keyCrypto.ts';
import type { AuthenticatedRequest } from './auth.ts';

export interface RequestGeminiKeys {
  personalKeys: string[];
  allowSystemFallback: boolean;
}

export interface GeminiKeyRequest extends AuthenticatedRequest {
  geminiKeys?: RequestGeminiKeys;
}

function decodeBase64UrlJson(encoded: string): unknown {
  const normalized = encoded.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);
  const decoded = Buffer.from(padded, 'base64').toString('utf8');
  return JSON.parse(decoded);
}

export function parseGeminiKeys(
  req: GeminiKeyRequest,
  res: Response,
  next: NextFunction
): void {
  const rawKeysHeader = req.header('x-gemini-keys');
  let personalKeys: string[] = [];

  if (rawKeysHeader && rawKeysHeader.trim() !== '') {
    try {
      const parsed = decodeBase64UrlJson(rawKeysHeader.trim());
      if (!Array.isArray(parsed)) {
        res.status(400).json({ error: 'Định dạng danh sách key cá nhân không hợp lệ.' });
        return;
      }
      if (parsed.length > MAX_PERSONAL_KEYS) {
        res.status(400).json({
          error: `Chỉ cho phép tối đa ${MAX_PERSONAL_KEYS} key cá nhân.`,
        });
        return;
      }
      for (let i = 0; i < parsed.length; i += 1) {
        const item = parsed[i];
        if (typeof item !== 'string' || !isValidKeyFormat(item)) {
          res.status(400).json({
            error: `Key cá nhân ở vị trí số ${i + 1} không đúng định dạng.`,
          });
          return;
        }
        personalKeys.push(item.trim());
      }
    } catch {
      res.status(400).json({ error: 'Không giải mã được danh sách key cá nhân.' });
      return;
    }
  }

  const rawFallback = req.header('x-allow-system-key');
  let allowSystemFallback = ALLOW_SYSTEM_KEY_FALLBACK_DEFAULT;
  if (rawFallback !== undefined) {
    const normalized = rawFallback.trim().toLowerCase();
    if (normalized === 'false' || normalized === '0') {
      allowSystemFallback = false;
    } else if (normalized === 'true' || normalized === '1') {
      allowSystemFallback = true;
    }
  }

  req.geminiKeys = {
    personalKeys,
    allowSystemFallback,
  };
  next();
}
