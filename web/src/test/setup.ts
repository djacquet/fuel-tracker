import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

/** jsdom has no ResizeObserver; Radix's checkbox measures itself with one inside a form. */
class NoopResizeObserver {
  disconnect(): void {}
  observe(): void {}
  unobserve(): void {}
}

globalThis.ResizeObserver ??= NoopResizeObserver;

afterEach(() => {
  cleanup();
});
