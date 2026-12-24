import { defineConfig } from 'vite';

const entry: Record<string, string> = {
  'contextcourt-release': 'src/release/index.ts',
  'team-site': 'src/agentic/teamSite.ts',
};

/**
 * One file each, with nothing to install beside it: the release checker, and what
 * makes a team's page answer other sites. Built one at a time, named by the mode,
 * because two built together would share a third file.
 */
export default defineConfig(({ mode }) => {
  const file = entry[mode];
  if (!file) throw new Error(`Say which file to build: --mode ${Object.keys(entry).join(' or --mode ')}.`);
  return {
    publicDir: false,
    build: {
      outDir: 'src/frontend/dist',
      emptyOutDir: false,
      lib: { entry: { [mode]: file }, formats: ['es'] },
      rolldownOptions: { output: { entryFileNames: '[name].js' } },
    },
  };
});
