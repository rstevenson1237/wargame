import { execSync } from 'node:child_process';
import { defineConfig } from 'vite';
import { contentPlugin } from 'display-engine/content/vite';
import config from './content.config.ts';

// The content plugin compiles content/ at build start and, in development, sends changed content to the page.
// BASE_PATH is set by the Pages workflow, which serves the game under /<repo>/. The commit goes into bug reports.
function commit(): string {
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return 'unknown';
  }
}

export default defineConfig({
  base: process.env['BASE_PATH'] ?? '/',
  define: { __WARGAME_BUILD__: JSON.stringify(commit()) },
  build: { target: 'es2022', chunkSizeWarningLimit: 4096 },
  plugins: [contentPlugin(config)],
});
