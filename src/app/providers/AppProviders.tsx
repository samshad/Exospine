import { QueryClientProvider } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { newQueryClient } from '@/db';
import { useMediaQuery } from '@/shared/hooks/use-media-query';
import { useSecondPressGuard } from '@/shared/hooks/use-second-press-guard';
import { WIDE_LAYOUT_QUERY } from '@/shared/lib/layout-queries';

const TOAST_INSET = { top: 'calc(1rem + env(safe-area-inset-top))' };
/** Narrow layouts: at the top, clear of the bottom bar and of the buttons that end a form. */
const NARROW_TOASTS = {
  position: 'top-center',
  offset: TOAST_INSET,
  mobileOffset: TOAST_INSET,
} as const;

interface AppProvidersProps {
  children: ReactNode;
}

export function AppProviders({ children }: AppProvidersProps) {
  const [queryClient] = useState(newQueryClient);
  const wide = useMediaQuery(WIDE_LAYOUT_QUERY);
  useSecondPressGuard();

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        {children}
        <Toaster {...(wide ? {} : NARROW_TOASTS)} />
      </TooltipProvider>
    </QueryClientProvider>
  );
}
