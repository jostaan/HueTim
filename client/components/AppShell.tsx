import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  BookOpen,
  ChevronDown,
  Library,
  Lightbulb,
  LogOut,
  Moon,
  Newspaper,
  PenLine,
  Sun,
  UserCheck,
} from 'lucide-react';
import { APP_NAME, FOOTER_TEXT } from '../config/app.ts';
import { useGenerationState } from '../services/generationStore.ts';
import { OfflineBanner } from './ui/OfflineBanner.tsx';

export type AppRoute =
  | '/viet'
  | '/y-tuong'
  | '/thu-vien'
  | '/tin'
  | '/ca-nhan'
  | '/thuat-ngu';

interface NavTab {
  route: AppRoute;
  label: string;
  icon: typeof UserCheck;
}

const DESKTOP_NAV_TABS: readonly NavTab[] = [
  { route: '/viet', label: 'Tạo mới', icon: PenLine },
  { route: '/y-tuong', label: 'Ý tưởng', icon: Lightbulb },
  { route: '/thu-vien', label: 'Thư viện', icon: Library },
  { route: '/thuat-ngu', label: 'Thuật ngữ', icon: BookOpen },
  { route: '/tin', label: 'Tin mới', icon: Newspaper },
  { route: '/ca-nhan', label: 'Cá nhân', icon: UserCheck },
];

const MOBILE_NAV_TABS: readonly NavTab[] = [
  { route: '/thu-vien', label: 'Thư viện', icon: Library },
  { route: '/viet', label: 'Tạo mới', icon: PenLine },
  { route: '/thuat-ngu', label: 'Thuật ngữ', icon: BookOpen },
  { route: '/ca-nhan', label: 'Cá nhân', icon: UserCheck },
];

const THEME_STORAGE_KEY = 'huetim_theme_v1';

export interface AppShellProps {
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  userEmail: string;
  onSignOut: () => void;
  children: ReactNode;
}

export function AppShell({
  activeRoute,
  onNavigate,
  userEmail,
  onSignOut,
  children,
}: AppShellProps) {
  const generation = useGenerationState();
  const isGenerating =
    generation.status === 'connecting' || generation.status === 'streaming';

  const [menuOpen, setMenuOpen] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return document.documentElement.classList.contains('dark');
    } catch {
      return false;
    }
  });
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) {
      return;
    }
    const baseline = window.innerHeight;
    const handleViewport = () => {
      const diff = baseline - vv.height;
      setKeyboardOpen(diff > 150);
    };
    vv.addEventListener('resize', handleViewport);
    return () => vv.removeEventListener('resize', handleViewport);
  }, []);

  const toggleTheme = () => {
    setIsDark((prev) => {
      const next = !prev;
      if (next) {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next ? 'dark' : 'light');
      } catch {
        // Ignore storage access errors
      }
      return next;
    });
  };

  const hideBottomBar = keyboardOpen;
  const mobileActiveRoute: AppRoute =
    activeRoute === '/y-tuong' || activeRoute === '/tin'
      ? '/thu-vien'
      : activeRoute;

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[var(--bg-page)] text-[var(--color-ink)] transition-colors duration-200">
      <header className="sticky top-0 z-40 h-[52px] bg-[#245C36] dark:bg-[#193F25] text-white px-3 md:px-5 flex items-center justify-between gap-2 shadow-sm border-b border-black/10">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => onNavigate('/thu-vien')}
            className="flex items-center gap-2 min-h-[44px] text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-white rounded-[10px] pr-1"
          >
            <span className="font-article-title text-[17px] font-bold tracking-tight whitespace-nowrap shrink-0">
              {APP_NAME}
            </span>
          </button>
          {isGenerating ? (
            <button
              type="button"
              onClick={() => onNavigate('/viet')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#E8B931] text-[#1B241E] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-transform active:scale-95"
            >
              <span
                className="w-2 h-2 rounded-full bg-[#245C36] animate-ping"
                aria-hidden="true"
              />
              <span>Đang viết…</span>
            </button>
          ) : null}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
            title={isDark ? 'Giao diện sáng' : 'Giao diện tối'}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-[10px] text-white/90 hover:text-white hover:bg-white/10 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-white"
          >
            {isDark ? (
              <Sun className="w-5 h-5" aria-hidden="true" />
            ) : (
              <Moon className="w-5 h-5" aria-hidden="true" />
            )}
          </button>

          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              className="min-h-[44px] px-2.5 flex items-center gap-1.5 rounded-[10px] text-sm font-medium text-white hover:bg-white/10 transition-colors focus-visible:outline-2 focus-visible:outline-white cursor-pointer"
            >
              <span className="max-w-[96px] sm:max-w-[140px] md:max-w-[220px] truncate">
                {userEmail}
              </span>
              <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
            </button>

            {menuOpen ? (
              <div
                role="menu"
                className="absolute right-0 mt-1.5 w-64 bg-[var(--bg-card)] text-[var(--color-ink)] rounded-[14px] shadow-xl border border-[var(--color-hairline)] py-1.5 z-50"
              >
                <div className="px-3.5 py-2 border-b border-[var(--color-hairline)]">
                  <p className="text-xs text-[var(--color-muted)]">Đang đăng nhập</p>
                  <p className="text-sm font-semibold truncate">{userEmail}</p>
                </div>

                <div className="md:hidden py-1 border-b border-[var(--color-hairline)]">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onNavigate('/y-tuong');
                    }}
                    className={`w-full min-h-[44px] px-3.5 py-2 flex items-center gap-2.5 text-sm font-medium transition-colors cursor-pointer ${
                      activeRoute === '/y-tuong'
                        ? 'bg-[var(--color-primary-soft)] text-[var(--color-primary)] font-semibold'
                        : 'hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    <Lightbulb className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Kho ý tưởng</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onNavigate('/tin');
                    }}
                    className={`w-full min-h-[44px] px-3.5 py-2 flex items-center gap-2.5 text-sm font-medium transition-colors cursor-pointer ${
                      activeRoute === '/tin'
                        ? 'bg-[var(--color-primary-soft)] text-[var(--color-primary)] font-semibold'
                        : 'hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    <Newspaper className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Tin mới</span>
                  </button>
                </div>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onSignOut();
                  }}
                  className="w-full min-h-[44px] px-3.5 py-2 flex items-center gap-2.5 text-sm font-medium text-[#B42A1B] dark:text-[#FF8A7A] hover:bg-[#B42A1B]/10 transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Đăng xuất</span>
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </header>

      <OfflineBanner />

      <div className="flex-1 flex flex-col md:flex-row">
        <aside
          aria-label="Điều hướng chính"
          className="hidden md:flex md:flex-col md:w-60 md:shrink-0 bg-[var(--bg-card)] border-r border-[var(--color-hairline)] p-3 gap-1.5"
        >
          {DESKTOP_NAV_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeRoute === tab.route;
            return (
              <button
                key={tab.route}
                type="button"
                onClick={() => onNavigate(tab.route)}
                aria-current={active ? 'page' : undefined}
                className={`min-h-[46px] px-3.5 py-2.5 rounded-[12px] flex items-center gap-3 text-sm font-medium transition-colors duration-150 cursor-pointer ${
                  active
                    ? 'bg-[#245C36] text-white dark:bg-[#3A8C55] dark:text-white shadow-sm'
                    : 'text-[var(--color-ink)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap">{tab.label}</span>
              </button>
            );
          })}
        </aside>

        <main className="flex-1 min-w-0 scroll-region px-3.5 py-4 md:p-6">
          <div className="max-w-4xl mx-auto">
            {children}

            <footer className="mt-10 pt-4 border-t border-[var(--color-hairline)] text-center text-xs text-[var(--color-muted)] leading-relaxed">
              {FOOTER_TEXT}
            </footer>
          </div>
        </main>
      </div>

      <nav
        aria-label="Thanh điều hướng di động"
        className={`md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--bg-nav)] backdrop-blur-md border-t border-[var(--color-hairline)] pb-[env(safe-area-inset-bottom,0px)] transition-transform duration-200 ${
          hideBottomBar ? 'translate-y-full' : 'translate-y-0'
        }`}
      >
        <div className="grid grid-cols-4 h-16 px-1">
          {MOBILE_NAV_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = mobileActiveRoute === tab.route;
            return (
              <button
                key={tab.route}
                type="button"
                onClick={() => onNavigate(tab.route)}
                aria-current={active ? 'page' : undefined}
                className={`relative min-h-[48px] px-1 flex flex-col items-center justify-center gap-1 rounded-[12px] text-[11px] transition-colors duration-150 cursor-pointer active:scale-95 ${
                  active
                    ? 'text-[#245C36] dark:text-[#7CD196] font-bold'
                    : 'text-[var(--color-muted)] font-medium hover:text-[var(--color-ink)]'
                }`}
              >
                <span
                  className={`flex items-center justify-center px-3 py-1 rounded-full transition-colors duration-150 ${
                    active ? 'bg-[#E4EFE6] dark:bg-[#245C36]/40' : ''
                  }`}
                >
                  <Icon className="w-5 h-5" aria-hidden="true" />
                </span>
                <span className="whitespace-nowrap truncate max-w-full leading-none">
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
