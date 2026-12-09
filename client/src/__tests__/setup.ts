import '@testing-library/jest-dom/vitest';
import { vi } from 'vitest';

// Mock fetch cleanly in jsdom unit tests
if (!globalThis.fetch) {
  globalThis.fetch = vi.fn();
}

