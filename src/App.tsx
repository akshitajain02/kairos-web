import { Suspense, lazy, useEffect } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { Skeleton } from './components/Skeleton';
import { useKairos } from './state/useKairos';

const Landing = lazy(() => import('./pages/Landing'));
const Resources = lazy(() => import('./pages/Resources'));
const Board = lazy(() => import('./pages/Board'));
const Activity = lazy(() => import('./pages/Activity'));
const Commons = lazy(() => import('./pages/Commons'));
const Steward = lazy(() => import('./pages/Steward'));

function PageFallback() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 space-y-4">
      <Skeleton className="h-10 w-64" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

export default function App() {
  const init = useKairos((s) => s.init);

  useEffect(() => {
    void init();
  }, [init]);

  return (
    <HashRouter>
      <AppShell>
        <Suspense fallback={<PageFallback />}>
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/resources" element={<Resources />} />
            <Route path="/board" element={<Board />} />
            <Route path="/activity" element={<Activity />} />
            <Route path="/commons" element={<Commons />} />
            <Route path="/steward" element={<Steward />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </AppShell>
    </HashRouter>
  );
}
