import { mkdir, readFile, writeFile } from 'fs/promises';
import path from 'path';
import { randomUUID } from 'crypto';
import type { LeadPayload, StoredLead } from './types';

function getLeadsDir() {
  return process.env.LEADS_DATA_DIR?.trim() || path.join(process.cwd(), 'data', 'leads');
}

async function ensureDir(dir: string) {
  await mkdir(dir, { recursive: true });
}

export async function storeLead(
  payload: LeadPayload,
  meta?: { ip?: string; userAgent?: string },
): Promise<StoredLead> {
  const dir = getLeadsDir();
  await ensureDir(dir);

  const record: StoredLead = {
    ...payload,
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    ip: meta?.ip,
    userAgent: meta?.userAgent,
  };

  const filePath = path.join(dir, `${record.type}-${record.id}.json`);
  await writeFile(filePath, JSON.stringify(record, null, 2), 'utf-8');

  const indexPath = path.join(dir, '_index.jsonl');
  await writeFile(
    indexPath,
    `${JSON.stringify({ id: record.id, type: record.type, email: record.email, createdAt: record.createdAt })}\n`,
    { flag: 'a' },
  );

  return record;
}

/** For future CRM/webhook integration */
export async function exportLeadsForSync(): Promise<StoredLead[]> {
  const dir = getLeadsDir();
  try {
    const { readdir } = await import('fs/promises');
    const files = await readdir(dir);
    const leads: StoredLead[] = [];
    for (const file of files) {
      if (!file.endsWith('.json') || file.startsWith('_')) continue;
      const raw = await readFile(path.join(dir, file), 'utf-8');
      leads.push(JSON.parse(raw) as StoredLead);
    }
    return leads.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  } catch {
    return [];
  }
}
