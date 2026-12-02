import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  const isProd = mode === 'production';

  return {
    server: {
      port: 3000,
      host: '0.0.0.0',
      proxy: isProd
        ? undefined
        : {
            '/api': {
              target: 'http://localhost:8080',
              changeOrigin: true,
            },
            '/health': {
              target: 'http://localhost:8080',
              changeOrigin: true,
            },
          },
    },
    plugins: [react()],
    define: {
      // Supabase anon credentials for the browser client (authService.ts).
      // loadEnv picks them up from .env.local (dev) and from the build
      // environment (Railway Dockerfile ARGs) for production builds.
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(
        env.VITE_SUPABASE_URL || env.SUPABASE_URL || ''
      ),
      'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify(
        env.VITE_SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY || ''
      ),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
        '@shared': path.resolve(__dirname, 'server/src/shared'),
      },
    },
    optimizeDeps: {
      exclude: ['express', 'cors', 'multer', 'ioredis', 'sharp', 'ws', 'server'],
    },
    build: {
      chunkSizeWarningLimit: 600,
      rollupOptions: {
        external: ['express', 'cors', 'multer', 'ioredis', 'sharp', 'ws'],
        output: {
          manualChunks(id: string) {
            if (id.includes('node_modules/react') || id.includes('node_modules/react-dom')) {
              return 'vendor-react';
            }
            if (id.includes('node_modules/recharts')) {
              return 'vendor-charts';
            }
            if (id.includes('node_modules/pdfjs-dist')) {
              return 'vendor-pdf-viewer';
            }
            if (id.includes('node_modules/jspdf')) {
              return 'vendor-pdf-export';
            }
            if (id.includes('node_modules/exceljs')) {
              return 'vendor-excel';
            }
            if (
              id.includes('node_modules/lucide-react') ||
              id.includes('node_modules/react-markdown')
            ) {
              return 'vendor-utils';
            }
            return undefined;
          },
        },
      },
    },
  };
});
