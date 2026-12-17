import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/** Development only: a running RoleProof UI server that answers /api (see README.md). */
const apiTarget = process.env.ROLEPROOF_API ?? 'http://127.0.0.1:4400';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: apiTarget,
        // The RoleProof server checks Host and Origin, so requests must look like its own.
        changeOrigin: true,
        configure(proxy) {
          proxy.on('proxyReq', (request) => {
            if (request.getHeader('origin') !== undefined) request.setHeader('origin', apiTarget);
          });
        },
      },
    },
  },
  build: {
    outDir: '../dist/ui',
    emptyOutDir: true,
  },
});
