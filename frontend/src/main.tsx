import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router/dom';
import { Toaster } from 'sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { PwaUpdatePrompt } from '@/components/layout/pwa-update-prompt';
import { queryClient } from './app/query-client';
import { router } from './app/router';
import { bootstrapSession } from './features/auth/session';
import { useUiStore } from './stores/ui.store';
import './index.css';

function Root() {
  const theme = useUiStore((s) => s.theme);
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider delayDuration={300}>
        <RouterProvider router={router} />
        <Toaster position="top-right" richColors closeButton theme={theme} />
        <PwaUpdatePrompt />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

void bootstrapSession();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
