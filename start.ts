// Ponto de entrada: abre a porta. O server.ts só monta o app, para os testes o importarem sem listen.
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { app, cronTick } from './server.ts';
import { PLATFORM_NAME } from './shared/brand.ts';

const PORT = Number(process.env.PORT) || 3000;

if (process.env.NODE_ENV !== 'production') {
  const { createServer: createViteServer } = await import('vite');
  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: 'spa',
  });
  app.use(vite.middlewares);
} else {
  const distPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'dist');
  app.use(express.static(distPath));
  // O /api já termina no 404 em JSON do server.ts; isto só atende as telas da SPA.
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distPath, 'index.html'));
  });
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`${PLATFORM_NAME} rodando em http://0.0.0.0:${PORT}`);
});

// Relógio interno (INTERNAL_CLOCK=1): a mesma rodada do POST /api/cron/tick, a cada 1 minuto.
if (process.env.INTERNAL_CLOCK === '1') {
  setInterval(() => {
    cronTick().catch((err) => console.error('Agendador (relógio): erro:', err instanceof Error ? err.message : err));
  }, 60_000).unref();
}
