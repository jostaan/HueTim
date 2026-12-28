import { Component, type ErrorInfo, type ReactNode } from 'react';
import { recordError } from '../services/errorLog.ts';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'Đã xảy ra lỗi hiển thị.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    recordError(
      'ErrorBoundary',
      'RENDER',
      `${error.message} | ${info.componentStack?.slice(0, 120) ?? ''}`
    );
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[100dvh] bg-[var(--bg-subtle)] flex items-center justify-center p-4">
          <div className="card-surface max-w-md w-full p-6 text-center">
            <h1 className="text-lg font-semibold text-[var(--color-ink)]">
              Ứng dụng gặp sự cố hiển thị
            </h1>
            <p className="text-sm text-[var(--color-muted)] mt-2">
              Vui lòng tải lại trang. Nếu lỗi lặp lại, hãy mở mục Cá nhân và sao
              chép nhật ký lỗi để kiểm tra.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 inline-flex items-center justify-center min-h-[44px] px-4 py-2 rounded-[12px] bg-[#245C36] dark:bg-[#3A8C55] text-white text-sm font-semibold cursor-pointer"
            >
              Tải lại trang
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
