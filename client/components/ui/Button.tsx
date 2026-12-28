import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'accent' | 'danger' | 'ghost';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'sm' | 'md';
  loading?: boolean;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'bg-[#622599] text-white hover:bg-[#511E80] disabled:opacity-50',
  secondary: 'bg-[#0054A0] text-white hover:bg-[#004484] disabled:opacity-50',
  accent: 'bg-[#FCD116] text-[#1F1535] hover:bg-[#EAC112] disabled:opacity-50',
  danger: 'bg-[#C42F1C] text-white hover:bg-[#A82717] disabled:opacity-50',
  ghost:
    'bg-transparent text-[#1F1535] hover:bg-[#F4EEF9] border border-[#999999]/40 disabled:opacity-50',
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
    size === 'sm' ? 'min-h-[44px] px-3 py-2 text-sm' : 'min-h-[44px] px-4 py-2.5 text-sm';

  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 rounded-[12px] font-semibold whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#622599] cursor-pointer disabled:cursor-not-allowed ${sizeClass} ${VARIANT_CLASSES[variant]} ${className}`}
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
