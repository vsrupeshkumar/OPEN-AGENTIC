import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

/**
 * Three entries that share one module graph. The runtime imports site-actions.js
 * by the name in agent-manifest.json, and it has to reach the same session the
 * page shows, so both come from this one build.
 */
const FIXED: Record<string, string> = {
  'site-actions': 'site-actions.js',
  'bridge-reads': 'bridge-reads.js',
};

export default defineConfig({
  root: 'src/frontend',
  plugins: [react()],
  base: '',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rolldownOptions: {
      input: {
        index: resolve(import.meta.dirname, 'src/frontend/index.html'),
        'site-actions': resolve(import.meta.dirname, 'src/agentic/siteActions.ts'),
        'bridge-reads': resolve(import.meta.dirname, 'src/agentic/bridgeActions.ts'),
      },
      // The runtime calls registerActions, so entry exports have to survive.
      preserveEntrySignatures: 'exports-only',
      output: { entryFileNames: (c) => FIXED[c.name] ?? 'assets/[name]-[hash].js' },
    },
  },
});
