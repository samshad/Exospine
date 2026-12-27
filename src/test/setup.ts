import '@testing-library/jest-dom/vitest';
import './browser-stubs';
import './layout-stubs';

import { cleanup, configure } from '@testing-library/react';
import { toast } from 'sonner';
import { afterEach } from 'vitest';

import { resetDeviceClock } from './mock-device-clock';
import { waitOutToastRemovals } from './toast-timers';
import { dropQueryNotificationsAtFileEnd } from './query-notifications';

dropQueryNotificationsAtFileEnd();

// The cold first render on a slow CI machine can take longer than the default 1 second.
configure({ asyncUtilTimeout: 5000 });

afterEach(() => {
  cleanup();
  resetDeviceClock();
  // Sonner keeps its toasts in module state; drop them so none leaks into the next test.
  toast.dismiss();
});

// Last, so its check runs before cleanup() (see toast-timers.ts).
waitOutToastRemovals();
