import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, loadEnv, type Plugin, type ViteDevServer } from 'vite';

/**
 * Serves api/<name>.ts at /api/<name> during `npm run dev`, the way Vercel runs them in production:
 * each file exports GET/POST handlers that take a Web Request and return a Response.
 * Reads SUPABASE_* and A7X_* from .env; without them, scores go to .data/scores.jsonl.
 */
function devApi(): Plugin {
  return {
    name: 'a7x-dev-api',
    apply: 'serve',
    configureServer(server: ViteDevServer) {
      for (const [k, val] of Object.entries(loadEnv('development', process.cwd(), ['SUPABASE_', 'A7X_']))) process.env[k] ??= val;
      server.middlewares.use('/api', async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
        const url = new URL(req.url ?? '/', 'http://localhost');
        const name = url.pathname.replace(/^\/+|\/+$/g, '');
        if (!/^[a-z]+$/.test(name)) return next();
        try {
          const mod = (await server.ssrLoadModule(`/api/${name}.ts`)) as Record<string, (r: Request) => Promise<Response>>;
          const handler = mod[req.method ?? 'GET'];
          if (!handler) {
            res.statusCode = 405;
            return res.end();
          }
          const chunks: Buffer[] = [];
          for await (const c of req) chunks.push(c as Buffer);
          const headers = new Headers({ 'x-real-ip': req.socket.remoteAddress ?? '' });
          for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
          const request = new Request(`http://${req.headers.host ?? 'localhost'}/api/${name}${url.search}`, {
            method: req.method,
            headers,
            body: chunks.length && req.method !== 'GET' ? Buffer.concat(chunks) : undefined,
          });
          const response = await handler(request);
          res.statusCode = response.status;
          response.headers.forEach((val, k) => res.setHeader(k, val));
          res.end(Buffer.from(await response.arrayBuffer()));
        } catch (e) {
          if ((e as { code?: string }).code === 'ERR_LOAD_URL') return next();
          server.config.logger.error(`[api/${name}] ${(e as Error).stack ?? e}`);
          res.statusCode = 500;
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify({ error: 'server', message: 'Something went wrong' }));
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [devApi()],
  build: {
    rollupOptions: { input: ['index.html', 'admin.html'] },
    target: 'es2022',
    assetsInlineLimit: 0,
  },
  server: { host: true, watch: { ignored: ['**/.data/**'] } },
});
