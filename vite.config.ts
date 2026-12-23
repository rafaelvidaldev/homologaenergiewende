/// <reference types="vitest/config" />
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function obterVersaoApp(): string {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf8')) as {
      version?: string;
    };
    return pkg.version || '0.1.0';
  } catch {
    return '0.1.0';
  }
}

function obterCommitCurto(): string {
  const vercelSha = process.env.VERCEL_GIT_COMMIT_SHA;
  if (vercelSha) return vercelSha.slice(0, 7);
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return 'local';
  }
}

export default defineConfig({
  envPrefix: ['VITE_', 'WHATSAPP_ENGENHEIRO'],
  plugins: [react(), tailwindcss()],
  define: {
    __APP_VERSION__: JSON.stringify(obterVersaoApp()),
    __APP_COMMIT__: JSON.stringify(obterCommitCurto()),
    __APP_BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
  },
});
