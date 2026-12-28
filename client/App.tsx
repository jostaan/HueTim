import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { AppShell, type AppRoute } from './components/AppShell.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { LoginScreen } from './components/LoginScreen.tsx';
import { MiniPlayerBar } from './components/MiniPlayerBar.tsx';
import { Card } from './components/ui/Card.tsx';
import { Skeleton } from './components/ui/Skeleton.tsx';
import { ToastProvider, useToast } from './components/ui/Toast.tsx';
import { fetchGenresMeta, fetchHealthStatus } from './services/api.ts';
import { initGlobalErrorLogging } from './services/errorLog.ts';
import {
  auth,
  signOutUser,
  testFirestoreConnection,
} from './services/firebase.ts';
import { subscribeSystemFallbackNotice } from './services/generationStore.ts';
import { closeAndFreeGlobalPlayer } from './services/globalPlayer.ts';
import { openSavedContentInWriteTab } from './services/ideasCache.ts';
import type { ContentDoc } from './services/store.ts';

const WritePage = lazy(() => import('./pages/WritePage.tsx'));
const IdeasPage = lazy(() => import('./pages/IdeasPage.tsx'));
const LibraryPage = lazy(() => import('./pages/LibraryPage.tsx'));
const NewsPage = lazy(() => import('./pages/NewsPage.tsx'));
const PersonalizationPage = lazy(() => import('./pages/PersonalizationPage.tsx'));

function resolveRouteFromPath(pathname: string): AppRoute {
  if (pathname === '/y-tuong') {
    return '/y-tuong';
  }
  if (pathname === '/thu-vien') {
    return '/thu-vien';
  }
  if (pathname === '/tin') {
    return '/tin';
  }
  if (pathname === '/ca-nhan') {
    return '/ca-nhan';
  }
  if (pathname === '/thuat-ngu') {
    return '/thuat-ngu';
  }
  return '/viet';
}

function SystemFallbackNotifier() {
  const { showToast } = useToast();
  useEffect(() => {
    return subscribeSystemFallbackNotice((msg) => {
      showToast(msg, 'warning');
    });
  }, [showToast]);
  return null;
}

function AuthenticatedWorkspace({
  user,
  route,
  navigate,
  onSignOut,
}: {
  user: User;
  route: AppRoute;
  navigate: (nextRoute: AppRoute) => void;
  onSignOut: () => void;
}) {
  const { showToast } = useToast();
  const [genreList, setGenreList] = useState<Array<{ id: string; name: string }>>([]);

  useEffect(() => {
    let active = true;
    fetchGenresMeta()
      .then((list) => {
        if (active) setGenreList(list);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const genreNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of genreList) {
      map.set(g.id, g.name);
    }
    return map;
  }, [genreList]);

  const handleCreatePodcastFromQueue = (doc: ContentDoc) => {
    const res = openSavedContentInWriteTab(doc, { openPodcastPanel: true });
    if (!res.ok) {
      showToast(res.reason || 'Đang có lượt tạo văn bản.', 'warning');
      return;
    }
    navigate('/viet');
  };

  return (
    <>
      <AppShell
        activeRoute={route}
        onNavigate={navigate}
        userEmail={user.email ?? 'Tài khoản Google'}
        onSignOut={onSignOut}
      >
        <Suspense
          fallback={
            <Card>
              <div className="space-y-3">
                <Skeleton className="h-7 w-56" />
                <Skeleton className="h-24 w-full" />
              </div>
            </Card>
          }
        >
          {route === '/y-tuong' ? (
            <IdeasPage
              uid={user.uid}
              onNavigateToWrite={() => navigate('/viet')}
            />
          ) : route === '/thu-vien' ? (
            <LibraryPage
              uid={user.uid}
              initialSection="contents"
              onNavigateToWrite={() => navigate('/viet')}
            />
          ) : route === '/thuat-ngu' ? (
            <LibraryPage
              uid={user.uid}
              initialSection="glossary"
              onNavigateToWrite={() => navigate('/viet')}
            />
          ) : route === '/tin' ? (
            <NewsPage onNavigateToWrite={() => navigate('/viet')} />
          ) : route === '/ca-nhan' ? (
            <PersonalizationPage uid={user.uid} />
          ) : (
            <WritePage uid={user.uid} />
          )}
        </Suspense>
      </AppShell>

      <MiniPlayerBar
        genreNameMap={genreNameMap}
        onOpenCreatePodcastForDoc={handleCreatePodcastFromQueue}
      />
    </>
  );
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [route, setRoute] = useState<AppRoute>(() =>
    resolveRouteFromPath(window.location.pathname)
  );

  useEffect(() => {
    try {
      const savedTheme = window.localStorage.getItem('huetim_theme_v1');
      if (savedTheme === 'dark') {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
    } catch {
      // Ignore storage access errors
    }
    initGlobalErrorLogging();
    void testFirestoreConnection();

    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      if (!nextUser) {
        closeAndFreeGlobalPlayer();
        setUser(null);
        setAuthReady(true);
        return;
      }

      try {
        // Verify allowlist on server before allowing workspace access
        await fetchHealthStatus();
        setAuthError(null);
        setUser(nextUser);
      } catch (error) {
        const msg =
          error instanceof Error
            ? error.message
            : 'Tài khoản không được phép truy cập.';
        setAuthError(msg);
        await signOutUser();
        setUser(null);
      } finally {
        setAuthReady(true);
      }
    });

    const handlePopState = () => {
      setRoute(resolveRouteFromPath(window.location.pathname));
    };
    window.addEventListener('popstate', handlePopState);

    return () => {
      unsub();
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  const navigate = (nextRoute: AppRoute) => {
    setRoute(nextRoute);
    if (window.location.pathname !== nextRoute) {
      window.history.pushState(null, '', nextRoute);
    }
    window.scrollTo({ top: 0 });
  };

  const handleSignOut = async () => {
    closeAndFreeGlobalPlayer();
    setAuthError(null);
    await signOutUser();
  };

  if (!authReady) {
    return (
      <div className="min-h-[100dvh] bg-[var(--bg-page)] flex items-center justify-center p-4">
        <div className="w-full max-w-md">
          <Card>
            <div className="space-y-3">
              <Skeleton className="h-7 w-48" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-11 w-full" />
            </div>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <ErrorBoundary>
      <ToastProvider>
        <SystemFallbackNotifier />
        {!user ? (
          <LoginScreen authError={authError} />
        ) : (
          <AuthenticatedWorkspace
            user={user}
            route={route}
            navigate={navigate}
            onSignOut={handleSignOut}
          />
        )}
      </ToastProvider>
    </ErrorBoundary>
  );
}
