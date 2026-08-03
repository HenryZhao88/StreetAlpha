import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { detectApi } from './scripts/detect-server.mjs';

export default defineConfig({
  plugins: [react(), detectApi()],
  server: { port: 5173 },
  // video/ holds the demo project and, once transcription has run, a checkout of
  // whisper.cpp that ships tests of its own. None of it belongs to this app.
  test: { include: ['src/**/*.test.{ts,tsx}'] },
});
