import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router/dom';
import { AgentChatProvider } from '@/agent/AgentChatProvider';
import { AuthProvider } from '@/auth/AuthProvider';
import { RealtimeProvider } from '@/realtime/RealtimeProvider';
import { router } from '@/router';
import { ThemeProvider } from '@/theme/ThemeProvider';

const queryClient = new QueryClient();

const root = document.getElementById('root');
if (!root) {
  throw new Error('Missing #root element');
}

createRoot(root).render(
  <StrictMode>
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <RealtimeProvider>
            <AgentChatProvider>
              <RouterProvider router={router} />
            </AgentChatProvider>
          </RealtimeProvider>
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  </StrictMode>,
);
