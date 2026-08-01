import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { detectApi } from './scripts/detect-server.mjs';

export default defineConfig({ plugins: [react(), detectApi()], server: { port: 5173 } });
