import { defineConfig } from 'vite';

/** The court gate as one file with nothing to install beside it, for other agentified sites to copy. */
export default defineConfig({
  publicDir: false,
  build: {
    outDir: 'src/frontend/dist',
    emptyOutDir: false,
    lib: { entry: 'src/agentic/gate.ts', formats: ['es'], fileName: () => 'court-gate.js' },
    rolldownOptions: { output: { codeSplitting: false } },
  },
});
