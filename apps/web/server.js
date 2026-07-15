/**
 * Dev server with HTTP + WebSocket proxy to the Nest API.
 * Next.js rewrites do not reliably proxy /socket.io (no path segment) or WS upgrades.
 */
const { createServer } = require('http');
const { parse } = require('url');
const next = require('next');
const httpProxy = require('http-proxy');

const dev = process.env.NODE_ENV !== 'production';
const hostname = process.env.HOSTNAME || 'localhost';
const port = parseInt(process.env.PORT || '3000', 10);
const apiOrigin = process.env.API_PROXY_TARGET || 'http://localhost:4000';

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

const proxy = httpProxy.createProxyServer({
  target: apiOrigin,
  ws: true,
  changeOrigin: true,
});

proxy.on('error', (err, req, res) => {
  console.error('[api-proxy]', err.message);
  if (res && typeof res.writeHead === 'function' && !res.headersSent) {
    res.writeHead(502, { 'Content-Type': 'text/plain' });
    res.end('API proxy error');
  }
});

function normalizeProxyUrl(req) {
  const parsed = parse(req.url || '', true);
  const pathname = parsed.pathname || '';
  if (pathname === '/socket.io') {
    req.url = `/socket.io/${parsed.search || ''}`;
  }
  return pathname;
}

function shouldProxy(pathname) {
  return pathname.startsWith('/api/v1') || pathname.startsWith('/socket.io');
}

app.prepare().then(() => {
  const server = createServer((req, res) => {
    const pathname = normalizeProxyUrl(req);

    if (shouldProxy(pathname)) {
      proxy.web(req, res);
      return;
    }

    handle(req, res, parse(req.url || '', true));
  });

  server.on('upgrade', (req, socket, head) => {
    const pathname = normalizeProxyUrl(req);
    if (pathname.startsWith('/socket.io')) {
      proxy.ws(req, socket, head);
      return;
    }
    socket.destroy();
  });

  server.listen(port, () => {
    console.log(`> Web ready on http://${hostname}:${port}`);
    console.log(`> Proxying /api/v1 and /socket.io → ${apiOrigin}`);
  });
});
