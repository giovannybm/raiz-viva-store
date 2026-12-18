import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    rolldownOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/@grafana/faro')) return 'vendor-faro';
          if (id.includes('node_modules/@reduxjs') || id.includes('node_modules/react-redux')) return 'vendor-redux';
          if (id.includes('node_modules/react-hook-form') || id.includes('node_modules/zod') || id.includes('node_modules/@hookform')) return 'vendor-forms';
          if (id.includes('node_modules/react-router')) return 'vendor-router';
          if (id.includes('node_modules/radix-ui') || id.includes('node_modules/lucide-react')) return 'vendor-ui';
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/collect': {
        target: 'http://127.0.0.1:12347',
        changeOrigin: true,
      },
      '/api': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: true,
      },
    },
  },
});
