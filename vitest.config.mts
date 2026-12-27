import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // The real module needs a phone. Node's own generator returns the same kind of id.
      'expo-crypto': fileURLToPath(new URL('./tests/expoCryptoStub.ts', import.meta.url)),
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    // Date handling must be correct in the owner's time zone, not only in UTC.
    env: { TZ: 'Europe/Istanbul' },
  },
});
