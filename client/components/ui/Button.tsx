import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'accent' | 'danger' | 'ghost';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'sm' | 'md';
  loading?: boolean;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[#245C36] text-white hover:bg-[#1B4729] dark:bg-[#3A8C55] dark:hover:bg-[#47A164] disabled:opacity-50 shadow-xs',
  secondary:
    'bg-[#8A5200] text-white hover:bg-[#704300] dark:bg-[#B8720E] dark:hover:bg-[#CE8216] disabled:opacity-50 shadow-xs',
  accent:
    'bg-[#E8B931] text-[#1B241E] hover:bg-[#D9AA22] disabled:opacity-50 shadow-xs',
  danger:
    'bg-[#B42A1B] text-white hover:bg-[#962115] dark:bg-[#C93A2B] dark:hover:bg-[#D94E3E] disabled:opacity-50',
  ghost:
    'bg-transparent text-[var(--color-ink)] hover:bg-[var(--bg-subtle)] border border-[var(--color-hairline)] disabled:opacity-50',
};

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  className = '',
  type = 'button',
  children,
  ...rest
}: ButtonProps) {
  const sizeClass =
    size === 'sm' ? 'min-h-[44px] px-3.5 py-2 text-sm' : 'min-h-[46px] px-4.5 py-2.5 text-sm';

  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 rounded-[12px] font-semibold whitespace-nowrap shrink-0 transition-[background-color,transform,opacity] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#245C36] dark:focus-visible:outline-[#E8B931] cursor-pointer disabled:cursor-not-allowed ${sizeClass} ${VARIANT_CLASSES[variant]} ${className}`}
      {...rest}
    >
      {loading ? (
        <span
          className="inline-block w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin"
          aria-hidden="true"
        />
      ) : null}
      {children}
    </button>
  );
}
