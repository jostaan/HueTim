import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ChevronDown,
  Library,
  Lightbulb,
  LogOut,
  Newspaper,
  PenLine,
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

const NAV_TABS: readonly NavTab[] = [
  { route: '/viet', label: 'Viết', icon: PenLine },
  { route: '/y-tuong', label: 'Ý tưởng', icon: Lightbulb },
  { route: '/thu-vien', label: 'Thư viện', icon: Library },
  { route: '/tin', label: 'Tin', icon: Newspaper },
  { route: '/ca-nhan', label: 'Cá nhân', icon: UserCheck },
];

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

  const hideBottomBar = keyboardOpen;
  const resolvedTabRoute: AppRoute =
    activeRoute === '/thuat-ngu' ? '/thu-vien' : activeRoute;

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[#F4EEF9] text-[#1F1535]">
      <header className="sticky top-0 z-40 h-12 bg-[#622599] text-white px-3 md:px-5 flex items-center justify-between gap-2 shadow-sm">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-base font-bold tracking-tight whitespace-nowrap shrink-0">
            {APP_NAME}
          </span>
          {isGenerating ? (
            <button
              type="button"
              onClick={() => onNavigate('/viet')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#FCD116] text-[#1F1535] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span
                className="w-2 h-2 rounded-full bg-[#622599] animate-ping"
                aria-hidden="true"
              />
              <span>Đang tạo…</span>
            </button>
          ) : null}
        </div>

        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            className="min-h-[44px] px-2.5 flex items-center gap-1.5 rounded-[10px] text-sm font-medium text-white hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white cursor-pointer"
          >
            <span className="max-w-[120px] md:max-w-[220px] truncate">
              {userEmail}
            </span>
            <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
          </button>

          {menuOpen ? (
            <div
              role="menu"
              className="absolute right-0 mt-1 w-60 bg-white text-[#1F1535] rounded-[12px] shadow-lg border border-[#999999]/25 py-1 z-50"
            >
              <div className="px-3 py-2 border-b border-[#999999]/20">
                <p className="text-xs text-[#5A5A5A]">Đang đăng nhập</p>
                <p className="text-sm font-medium truncate">{userEmail}</p>
              </div>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onSignOut();
                }}
                className="w-full min-h-[44px] px-3 py-2 flex items-center gap-2 text-sm font-medium text-[#C42F1C] hover:bg-[#F4EEF9] cursor-pointer"
              >
                <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Đăng xuất</span>
              </button>
            </div>
          ) : null}
        </div>
      </header>

      <OfflineBanner />

      <div className="flex-1 flex flex-col md:flex-row">
        <aside
          aria-label="Điều hướng chính"
          className="hidden md:flex md:flex-col md:w-56 md:shrink-0 bg-white border-r border-[#999999]/20 p-3 gap-1"
        >
          {NAV_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = resolvedTabRoute === tab.route;
            return (
              <button
                key={tab.route}
                type="button"
                onClick={() => onNavigate(tab.route)}
                aria-current={active ? 'page' : undefined}
                className={`min-h-[44px] px-3 py-2 rounded-[12px] flex items-center gap-3 text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#622599] text-white'
                    : 'text-[#1F1535] hover:bg-[#F4EEF9]'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap">{tab.label}</span>
              </button>
            );
          })}
        </aside>

        <main className="flex-1 min-w-0 scroll-region px-3 py-4 md:p-6">
          <div className="max-w-4xl mx-auto">
            {children}

            <footer className="mt-8 pt-4 border-t border-[#999999]/25 text-center text-xs text-[#5A5A5A]">
              {FOOTER_TEXT}
            </footer>
          </div>
        </main>
      </div>

      <nav
        aria-label="Thanh điều hướng di động"
        className={`md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-[#999999]/25 pb-[env(safe-area-inset-bottom,0px)] transition-transform duration-150 ${
          hideBottomBar ? 'translate-y-full' : 'translate-y-0'
        }`}
      >
        <div className="grid grid-cols-5 h-14">
          {NAV_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = resolvedTabRoute === tab.route;
            return (
              <button
                key={tab.route}
                type="button"
                onClick={() => onNavigate(tab.route)}
                aria-current={active ? 'page' : undefined}
                className={`min-h-[44px] px-1 flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer ${
                  active ? 'text-[#622599] font-semibold' : 'text-[#5A5A5A]'
                }`}
              >
                <Icon className="w-5 h-5" aria-hidden="true" />
                <span className="whitespace-nowrap truncate max-w-full">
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
