#!/usr/bin/env node
/** Free a TCP port before starting the API (avoids EADDRINUSE after hot reload / zombie processes). */
const { execSync } = require('child_process');

const port = process.argv[2];
if (!port || !/^\d+$/.test(port)) {
  console.error('Usage: node scripts/free-port.js <port>');
  process.exit(1);
}

try {
  const pids = execSync(`lsof -ti:${port}`, { encoding: 'utf8' }).trim();
  if (!pids) process.exit(0);
  for (const pid of pids.split('\n').filter(Boolean)) {
    try {
      process.kill(Number(pid), 'SIGTERM');
    } catch {
      /* already gone */
    }
  }
  console.log(`Freed port ${port} (stopped PID(s): ${pids.replace(/\n/g, ', ')})`);
} catch {
  /* nothing listening */
}
