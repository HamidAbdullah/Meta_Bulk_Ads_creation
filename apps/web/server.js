/**
 * Dev server with HTTP + WebSocket proxy to the Nest API.
 * Next.js rewrites do not reliably proxy /socket.io (no path segment) or WS upgrades.
 * Multipart creative uploads stream through to the API without buffering in the proxy.
 */
const { createServer } = require('http');
const { parse } = require('url');
const next = require('next');
const httpProxy = require('http-proxy');

const dev = process.env.NODE_ENV !== 'production';
const hostname = process.env.WEB_HOST || process.env.HOST || 'localhost';
const port = parseInt(process.env.WEB_PORT || process.env.NEXT_PORT || '3000', 10);
const apiOrigin = process.env.API_PROXY_TARGET || 'http://localhost:4000';

const app = next({ dev, hostname, port, dir: __dirname });
const handle = app.getRequestHandler();

const proxy = httpProxy.createProxyServer({
  target: apiOrigin,
  ws: true,
  changeOrigin: true,
  // Large creative uploads — do not time out quickly; stream body through.
  proxyTimeout: 3_600_000,
  timeout: 3_600_000,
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
  const handleUpgrade = app.getUpgradeHandler();
  const server = createServer((req, res) => {
    const pathname = normalizeProxyUrl(req);

    if (shouldProxy(pathname)) {
      proxy.web(req, res);
      return;
    }

    handle(req, res, parse(req.url || '', true));
  });

  // Avoid Node default request timeouts aborting multi-GB folder uploads.
  server.requestTimeout = 0;
  server.headersTimeout = 0;
  server.timeout = 0;

  server.on('upgrade', (req, socket, head) => {
    const pathname = normalizeProxyUrl(req);
    if (pathname.startsWith('/socket.io')) {
      proxy.ws(req, socket, head);
      return;
    }
    if (pathname.startsWith('/_next/webpack-hmr')) {
      handleUpgrade(req, socket, head);
      return;
    }
    socket.destroy();
  });

  server.listen(port, hostname, () => {
    console.log(`> Web ready on http://${hostname}:${port}`);
    console.log(`> Proxying /api/v1 and /socket.io → ${apiOrigin}`);
  });
});
