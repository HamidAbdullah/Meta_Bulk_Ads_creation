#!/usr/bin/env node
/**
 * Waits for PostgreSQL to accept connections (used by local:setup).
 * Reads DATABASE_URL or defaults to docker-compose credentials.
 */
const net = require('net');

const DEFAULT_HOST = 'localhost';
const DEFAULT_PORT = 5432;
const MAX_ATTEMPTS = 30;
const DELAY_MS = 1000;

function parseHostPort() {
  const url = process.env.DATABASE_URL ?? process.env.DIRECT_DATABASE_URL;
  if (url) {
    try {
      const parsed = new URL(url);
      return {
        host: parsed.hostname || DEFAULT_HOST,
        port: Number(parsed.port || DEFAULT_PORT),
      };
    } catch {
      // fall through
    }
  }
  return { host: DEFAULT_HOST, port: DEFAULT_PORT };
}

function tryConnect(host, port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port }, () => {
      socket.end();
      resolve(true);
    });
    socket.on('error', () => resolve(false));
    socket.setTimeout(2000, () => {
      socket.destroy();
      resolve(false);
    });
  });
}

async function main() {
  const { host, port } = parseHostPort();
  process.stdout.write(`Waiting for PostgreSQL at ${host}:${port}`);

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    if (await tryConnect(host, port)) {
      console.log(' — ready');
      process.exit(0);
    }
    process.stdout.write('.');
    await new Promise((r) => setTimeout(r, DELAY_MS));
  }

  console.error(`\nPostgreSQL not reachable at ${host}:${port} after ${MAX_ATTEMPTS}s`);
  console.error('Start it with: pnpm db:up');
  process.exit(1);
}

main();
