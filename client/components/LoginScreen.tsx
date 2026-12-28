import { useState } from 'react';
import { Copy, ExternalLink, LogIn, ShieldAlert } from 'lucide-react';
import { APP_NAME, FOOTER_TEXT } from '../config/app.ts';
import { signInWithGoogle } from '../services/firebase.ts';
import { isEmbeddedWebView } from '../utils/vi.ts';
import { Button } from './ui/Button.tsx';
import { Card } from './ui/Card.tsx';
import { useToast } from './ui/Toast.tsx';

export function LoginScreen({ authError }: { authError?: string | null }) {
  const [signingIn, setSigningIn] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const { showToast } = useToast();
  const inEmbeddedWebView = isEmbeddedWebView();

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast('Đã sao chép liên kết ứng dụng.', 'success');
    } catch {
      showToast('Không sao chép tự động được, hãy chép từ thanh địa chỉ.', 'warning');
    }
  };

  const handleGoogleLogin = async () => {
    setLocalError(null);
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user') {
        setLocalError('Bạn đã đóng cửa sổ đăng nhập trước khi hoàn tất.');
      } else {
        setLocalError('Không thể đăng nhập lúc này. Vui lòng thử lại.');
      }
    } finally {
      setSigningIn(false);
    }
  };

  const displayError = authError || localError;

  return (
    <div className="min-h-[100dvh] bg-[var(--bg-page)] text-[var(--color-ink)] flex flex-col justify-between px-4 py-8">
      <main className="flex-1 flex items-center justify-center">
        <div className="w-full max-w-md">
          <div className="text-center mb-7">
            <img
              src="/icon.svg"
              alt={APP_NAME}
              className="w-16 h-16 mx-auto rounded-[16px] shadow-md mb-4 ring-1 ring-[var(--color-hairline)]"
            />
            <h1 className="font-article-title text-[30px] font-bold text-[#245C36] dark:text-[#7CD196] leading-tight">
              {APP_NAME}
            </h1>
            <p className="text-sm text-[var(--color-muted)] mt-2.5 leading-relaxed">
              Công cụ viết báo và làm podcast dành cho Hướng đạo Việt Nam
            </p>
          </div>

          <Card>
            {inEmbeddedWebView ? (
              <div className="space-y-4">
                <div className="flex items-start gap-3 p-3.5 rounded-[14px] bg-[#FDF3DF] dark:bg-[#3A2B14] border border-[#8A5200]/25 text-[var(--color-ink)]">
                  <ExternalLink
                    className="w-5 h-5 text-[#8A5200] dark:text-[#F0B85A] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="text-sm leading-relaxed">
                    <p className="font-semibold text-[#8A5200] dark:text-[#F0B85A]">
                      Mở bằng Chrome hoặc Safari
                    </p>
                    <p className="mt-1">
                      Google không cho phép đăng nhập bên trong trình duyệt nhúng
                      (Zalo, Facebook, Instagram…). Hãy sao chép liên kết bên dưới
                      và mở bằng Chrome hoặc Safari.
                    </p>
                  </div>
                </div>
                <Button
                  variant="primary"
                  className="w-full min-h-[50px]"
                  onClick={handleCopyUrl}
                >
                  <Copy className="w-4 h-4" aria-hidden="true" />
                  Sao chép liên kết
                </Button>
              </div>
            ) : (
              <div className="space-y-5">
                <p className="text-sm text-[var(--color-ink)] leading-relaxed">
                  Đăng nhập bằng tài khoản Google đã được cấp quyền để truy cập
                  tòa soạn và dữ liệu riêng của bạn.
                </p>

                {displayError ? (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 p-3.5 rounded-[12px] bg-[#B42A1B]/10 border border-[#B42A1B]/35 text-sm text-[#B42A1B] dark:text-[#FF8A7A]"
                  >
                    <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{displayError}</span>
                  </div>
                ) : null}

                <Button
                  variant="primary"
                  className="w-full min-h-[50px] text-base"
                  loading={signingIn}
                  onClick={handleGoogleLogin}
                >
                  <LogIn className="w-4 h-4" aria-hidden="true" />
                  Đăng nhập bằng Google
                </Button>
              </div>
            )}
          </Card>
        </div>
      </main>

      <footer className="text-center text-xs text-[var(--color-muted)] pt-6 pb-[env(safe-area-inset-bottom,0px)] leading-relaxed">
        {FOOTER_TEXT}
      </footer>
    </div>
  );
}
