#!/usr/bin/env node
/**
 * Custom Prisma output lives at src/generated/prisma. At runtime,
 * @prisma/client still resolves through Node to whatever
 * node_modules .prisma/client copy is found first (often a stale copy
 * under pnpm nested @prisma/client). Symlink every such location to the
 * generated client so Nest and scripts stay in sync.
 */
const fs = require('fs');
const path = require('path');

const apiRoot = path.join(__dirname, '..');
const repoRoot = path.join(apiRoot, '..', '..');
const generated = path.join(apiRoot, 'src', 'generated', 'prisma');

if (!fs.existsSync(generated)) {
  console.warn('[link-prisma-client] skip: generated client missing at', generated);
  process.exit(0);
}

function collectPrismaClientDirs(root, maxDepth = 12) {
  const found = [];
  function walk(dir, depth) {
    if (depth > maxDepth) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
      const full = path.join(dir, entry.name);
      if (entry.name === '.prisma') {
        found.push(path.join(full, 'client'));
        continue;
      }
      if (entry.name === 'src' || entry.name === 'dist' || entry.name === '.git') continue;
      // pnpm nests packages under .pnpm — must walk there or Nest keeps a stale client.
      if (
        entry.name === 'node_modules' ||
        entry.name === '.pnpm' ||
        entry.name.startsWith('@') ||
        entry.name.includes('prisma')
      ) {
        walk(full, depth + 1);
      }
    }
  }
  walk(root, 0);
  return found;
}

const targets = new Set([
  path.join(apiRoot, 'node_modules', '.prisma', 'client'),
  path.join(repoRoot, 'node_modules', '.prisma', 'client'),
  ...collectPrismaClientDirs(path.join(apiRoot, 'node_modules')),
  ...collectPrismaClientDirs(path.join(repoRoot, 'node_modules')),
]);

for (const target of targets) {
  const parent = path.dirname(target);
  fs.mkdirSync(parent, { recursive: true });
  try {
    if (fs.existsSync(target) || fs.lstatSync(target).isSymbolicLink()) {
      fs.rmSync(target, { recursive: true, force: true });
    }
  } catch {
    try {
      fs.rmSync(target, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
  try {
    fs.symlinkSync(generated, target, 'dir');
    console.log('[link-prisma-client] linked', target, '->', generated);
  } catch (error) {
    console.warn('[link-prisma-client] failed', target, error.message);
  }
}
