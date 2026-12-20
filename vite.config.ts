import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'strip-heavy-inline-sourcemaps-dev',
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            if (!req.url || !req.url.startsWith('/src/')) return next();
            const origEnd = res.end.bind(res);
            const chunks: Buffer[] = [];
            (res as any).write = (chunk: any, encoding?: any) => {
              if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
              return true;
            };
            (res as any).end = (chunk?: any, encoding?: any, cb?: any) => {
              if (typeof chunk === 'function') {
                cb = chunk;
                chunk = undefined;
              } else if (typeof encoding === 'function') {
                cb = encoding;
                encoding = undefined;
              }
              if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
              const ct = String(res.getHeader('content-type') || '');
              if (chunks.length > 0 && (ct.includes('javascript') || ct.includes('ecmascript'))) {
                const rawStr = Buffer.concat(chunks).toString('utf8');
                const markerIdx = rawStr.lastIndexOf('\n//# sourceMappingURL=data:');
                if (markerIdx !== -1) {
                  const stripped = Buffer.from(rawStr.slice(0, markerIdx), 'utf8');
                  res.removeHeader('Content-Length');
                  return origEnd(stripped, cb);
                }
              }
              if (chunks.length > 0) {
                const full = Buffer.concat(chunks);
                res.removeHeader('Content-Length');
                return origEnd(full, cb);
              }
              return origEnd(cb);
            };
            return next();
          });
        },
      },
    ],
    css: {
      devSourcemap: false,
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      sourcemap: false,
      rollupOptions: {
        input: {
          main: path.resolve(__dirname, 'index.html'),
          legacy: path.resolve(__dirname, 'legacy.html'),
        },
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return;
            if (id.includes('jspdf')) return 'vendor-pdf';
            if (id.includes('xlsx')) return 'vendor-xlsx';
            if (id.includes('motion') || id.includes('framer-motion')) return 'vendor-motion';
            if (id.includes('lucide-react')) return 'vendor-icons';
            if (id.includes('react-virtuoso')) return 'vendor-virtuoso';
            if (id.includes('react')) return 'vendor-react';
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
