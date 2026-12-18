import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ command, mode }) => {
  const config = { root: 'frontend', plugins: [react()] };
  if (command === 'build') return config;

  const env = {
    ...parseEnv(readFileSync('config/defaults.env', 'utf8')),
    ...loadEnv(mode, process.cwd(), ['DEV_', 'APP_']),
  };
  const port = Number(env.DEV_PORT);
  if (!env.DEV_HOST || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Set a valid DEV_HOST and DEV_PORT in the environment or .env');
  }
  const target = new URL(env.DEV_PROXY_URL || `http://${env.APP_HOST}:${env.APP_PORT}`);
  if (!['http:', 'https:'].includes(target.protocol)) {
    throw new Error('DEV_PROXY_URL must be an HTTP or HTTPS URL');
  }
  const proxy = { target: target.href, changeOrigin: false };
  return {
    ...config,
    server: {
      host: env.DEV_HOST,
      port,
      strictPort: true,
      proxy: { '/api': proxy, '/health': proxy },
    },
  };
});
