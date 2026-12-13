import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {PLATFORM_NAME} from './shared/brand';

// Manifesto do app instalado: o nome vem de shared/brand.ts (servido no dev, gerado no build).
const manifest = JSON.stringify({
  name: PLATFORM_NAME,
  short_name: PLATFORM_NAME,
  description: `Calculadora de orçamento da ${PLATFORM_NAME}`,
  id: '/',
  start_url: '/',
  scope: '/',
  display: 'standalone',
  background_color: '#F3F6F7',
  theme_color: '#0C232B',
  lang: 'pt-BR',
  icons: [
    {src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable'},
    {src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable'},
  ],
}, null, 2);

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'platform-name',
        transformIndexHtml: {order: 'pre', handler: (html: string) => html.replaceAll('%PLATFORM_NAME%', PLATFORM_NAME)},
        configureServer(server) {
          server.middlewares.use('/manifest.webmanifest', (_req, res) => {
            res.setHeader('Content-Type', 'application/manifest+json');
            res.end(manifest);
          });
        },
        generateBundle() {
          this.emitFile({type: 'asset', fileName: 'manifest.webmanifest', source: manifest});
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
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
