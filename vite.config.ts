import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolveGitHubPagesBase } from './src/lib/deployment';

export default defineConfig({
  base: resolveGitHubPagesBase(process.env.GITHUB_ACTIONS === 'true', process.env.GITHUB_REPOSITORY),
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true
  }
});
