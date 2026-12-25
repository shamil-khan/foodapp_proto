import fs from 'node:fs';
import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { pwaConfig } from './pwa.config.ts';

const isCapacitor = process.env.CAPACITOR_BUILD === 'true';

/**
 * Streams browser LogTape entries to local `./logs/dev-frontend.log` during Vite dev.
 */
function devFileLoggerPlugin(): Plugin {
  const logsDir = path.resolve(import.meta.dirname, './logs');
  const logFile = path.join(logsDir, 'dev-frontend.log');

  return {
    name: 'foodapp-dev-file-logger',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__dev_log', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end();
          return;
        }
        let body = '';
        req.on('data', (chunk: Buffer) => {
          body += chunk.toString('utf8');
        });
        req.on('end', () => {
          try {
            fs.mkdirSync(logsDir, {
              recursive: true,
            });
            const parsed = JSON.parse(body) as unknown;
            fs.appendFileSync(logFile, `${JSON.stringify(parsed, null, 2)}\n---\n`, 'utf8');
          } catch {
            try {
              fs.appendFileSync(logFile, `${body.trim()}\n---\n`, 'utf8');
            } catch {
              // Ignore log write errors in local dev
            }
          }
          res.statusCode = 204;
          res.end();
        });
      });
    },
  };
}

export default defineConfig({
  server: {
    // Bind wildcard hosts so `pos-{brand}.localhost:5173` resolves in local dev
    host: true,
    port: 5173,
    proxy: {
      // Preserve `Host: pos-{brand}.localhost:5173` so Hono resolves tenant subdomain & cookies
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: false,
      },
      '/uploads': {
        target: 'http://localhost:3000',
        changeOrigin: false,
      },
    },
  },
  plugins: [
    devFileLoggerPlugin(),
    tanstackRouter({
      target: 'react',
      autoCodeSplitting: true,
    }),
    react(),
    tailwindcss(),
    VitePWA({
      ...pwaConfig,
      disable: isCapacitor,
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
});
