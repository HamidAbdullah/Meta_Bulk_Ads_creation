import { spawn } from 'child_process';
import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';

/**
 * Extract a JPEG thumbnail from a local video using ffmpeg (first usable frame ~1s).
 */
export async function extractVideoThumbnail(videoPath: string): Promise<Buffer> {
  const outPath = path.join(
    os.tmpdir(),
    `bulk-ads-thumb-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`,
  );

  try {
    await runFfmpeg([
      '-y',
      '-ss',
      '1',
      '-i',
      videoPath,
      '-frames:v',
      '1',
      '-q:v',
      '3',
      outPath,
    ]);
    const buffer = await fs.readFile(outPath);
    if (!buffer.length) {
      throw new Error('ffmpeg produced an empty thumbnail');
    }
    return buffer;
  } catch (firstError) {
    // Retry from start for very short clips
    await runFfmpeg([
      '-y',
      '-ss',
      '0',
      '-i',
      videoPath,
      '-frames:v',
      '1',
      '-q:v',
      '3',
      outPath,
    ]).catch(() => {
      throw firstError;
    });
    const buffer = await fs.readFile(outPath);
    if (!buffer.length) {
      throw new Error(`Failed to extract thumbnail from ${videoPath}`);
    }
    return buffer;
  } finally {
    await fs.unlink(outPath).catch(() => undefined);
  }
}

function runFfmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on('error', (err) => {
      reject(
        new Error(
          `ffmpeg is required for video thumbnails but failed to start: ${err.message}`,
        ),
      );
    });
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited with code ${code}: ${stderr.slice(-500)}`));
    });
  });
}
