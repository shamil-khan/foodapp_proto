import fs from 'node:fs';
import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { pwaConfig } from './pwa.config.ts';

const isCapacitor = process.env.CAPACITOR_BUILD === 'true';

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
              // Ignore write failure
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
  // server: {
  //   port: 4411, // Change this to your preferred port
  //   strictPort: true, // Optional: if true, Vite will exit if the port is already taken
  // },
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
