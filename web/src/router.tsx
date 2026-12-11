import { createBrowserRouter, Navigate } from 'react-router';
import { RequireAuth } from '@/auth/RequireAuth';
import { Dashboard } from '@/pages/Dashboard';
import { Import } from '@/pages/Import';
import { Landing } from '@/pages/Landing';

export const router = createBrowserRouter([
  { path: '/', element: <Landing /> },
  {
    element: <RequireAuth />,
    children: [
      { path: '/dashboard', element: <Dashboard /> },
      { path: '/import', element: <Import /> },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
]);
