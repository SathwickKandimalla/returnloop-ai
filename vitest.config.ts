import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    projects: [
      {
        test: {
          name: 'server',
          environment: 'node',
          include: ['server/src/__tests__/**/*.test.ts']
        }
      },
      {
        extends: true,
        test: {
          name: 'client',
          environment: 'jsdom',
          include: ['client/src/__tests__/**/*.test.tsx'],
          setupFiles: ['./client/src/__tests__/setup.ts']
        }
      }
    ]
  }
});

