import { createBrowserRouter, Navigate, Outlet, ScrollRestoration } from 'react-router';
import { RequireAuth } from '@/auth/RequireAuth';
import { Landing } from '@/pages/Landing';

/** The signed-in pages load on first visit, so the landing page doesn't carry the charts. */
export const router = createBrowserRouter([
  {
    element: (
      <>
        <ScrollRestoration />
        <Outlet />
      </>
    ),
    children: [
      { path: '/', element: <Landing /> },
      {
        element: <RequireAuth />,
        hydrateFallbackElement: (
          <div role="status" aria-label="Loading" className="mx-auto max-w-5xl p-6">
            <div className="h-8 w-48 animate-pulse rounded-lg bg-muted" />
          </div>
        ),
        children: [
          { path: '/dashboard', lazy: async () => ({ Component: (await import('@/pages/Dashboard')).Dashboard }) },
          { path: '/fillups', lazy: async () => ({ Component: (await import('@/pages/Fillups')).Fillups }) },
          { path: '/stations', lazy: async () => ({ Component: (await import('@/pages/Stations')).Stations }) },
          {
            path: '/vehicles/:id',
            lazy: async () => ({ Component: (await import('@/pages/VehicleDetail')).VehicleDetail }),
          },
          { path: '/import', lazy: async () => ({ Component: (await import('@/pages/Import')).Import }) },
        ],
      },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);
