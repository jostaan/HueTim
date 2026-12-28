import fs from 'node:fs';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { NextFunction, Request, Response } from 'express';
import { getAllowedEmails } from '../utils/allowlist.ts';

interface FirebaseAppletConfig {
  projectId?: string;
}

function loadFirebaseProjectId(): string {
  const configUrl = new URL('../../firebase-applet-config.json', import.meta.url);
  const raw = fs.readFileSync(configUrl, 'utf8');
  const parsed = JSON.parse(raw) as FirebaseAppletConfig;
  if (!parsed.projectId) {
    throw new Error('Thiếu projectId trong firebase-applet-config.json.');
  }
  return parsed.projectId;
}

const projectId = loadFirebaseProjectId();
const adminApp = getApps().length ? getApp() : initializeApp({ projectId });
const adminAuth = getAuth(adminApp);

export interface AuthenticatedUser {
  uid: string;
  email: string;
  name?: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.header('authorization') ?? '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    res.status(401).json({ error: 'Bạn cần đăng nhập bằng tài khoản Google hợp lệ.' });
    return;
  }

  const token = match[1].trim();
  if (!token) {
    res.status(401).json({ error: 'Thiếu mã xác thực phiên đăng nhập.' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email_verified || !decoded.email) {
      res.status(403).json({ error: 'Tài khoản Google chưa xác minh địa chỉ email.' });
      return;
    }

    const email = decoded.email.trim().toLowerCase();
    const allowlist = getAllowedEmails();
    if (allowlist.length === 0) {
      res.status(403).json({
        error: 'Danh sách email được phép (ALLOWED_EMAILS) chưa được cấu hình trên máy chủ.',
      });
      return;
    }

    if (!allowlist.includes(email)) {
      res.status(403).json({
        error: 'Tài khoản của bạn chưa nằm trong danh sách được phép truy cập Tòa soạn HUỆ TÍM.',
      });
      return;
    }

    req.user = {
      uid: decoded.uid,
      email,
      name: typeof decoded.name === 'string' ? decoded.name : undefined,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' });
  }
}
