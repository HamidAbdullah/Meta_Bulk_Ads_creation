import { promises as fs } from 'fs';

/** Read only the first N bytes (magic-header checks for large media). */
export async function readLocalFileHead(filePath: string, bytes = 64): Promise<Buffer> {
  const fh = await fs.open(filePath, 'r');
  try {
    const buf = Buffer.alloc(bytes);
    const { bytesRead } = await fh.read(buf, 0, bytes, 0);
    return buf.subarray(0, bytesRead);
  } finally {
    await fh.close();
  }
}
