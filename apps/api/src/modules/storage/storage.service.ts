import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createReadStream, createWriteStream, promises as fs } from 'fs';
import { pipeline } from 'stream/promises';
import * as os from 'os';
import * as path from 'path';
import { v4 as uuidv4 } from 'uuid';
import * as AWS from 'aws-sdk';
import { readLocalFileHead } from '../../common/utils/read-file-head';

export type StorageProvider = 'local' | 's3' | 'r2';

const COPY_CONCURRENCY = 16;

@Injectable()
export class StorageService {
  private readonly provider: StorageProvider;
  private readonly localBasePath: string;
  private s3?: AWS.S3;
  private bucket?: string;

  constructor(private config: ConfigService) {
    const configured = config.get('STORAGE_PROVIDER', 'local') as string;
    this.provider = (configured === 'r2' ? 'r2' : configured === 's3' ? 's3' : 'local') as StorageProvider;
    this.localBasePath = config.get('STORAGE_LOCAL_PATH', './uploads');

    if (this.provider === 's3' || this.provider === 'r2') {
      this.s3 = new AWS.S3({
        endpoint: config.get('S3_ENDPOINT') || config.get('R2_ENDPOINT'),
        accessKeyId: config.get('S3_ACCESS_KEY') || config.get('R2_ACCESS_KEY_ID'),
        secretAccessKey: config.get('S3_SECRET_KEY') || config.get('R2_SECRET_ACCESS_KEY'),
        s3ForcePathStyle: config.get('S3_FORCE_PATH_STYLE') === 'true' || this.provider === 'r2',
        signatureVersion: 'v4',
        region: config.get<string>('S3_REGION') ?? config.get<string>('R2_REGION') ?? 'auto',
      });
      this.bucket = config.get('S3_BUCKET') || config.getOrThrow('R2_BUCKET');
    }
  }

  isRemote(): boolean {
    return this.provider !== 'local';
  }

  /**
   * Persist uploaded creatives by streaming from Multer temp disk paths
   * (or buffers as a fallback). Avoids loading whole files into RAM.
   */
  async saveJobFolder(jobId: string, files: Express.Multer.File[]): Promise<string> {
    const baseKey = `jobs/${jobId}/${uuidv4()}`;
    if (this.provider === 'local') {
      const dest = path.join(this.localBasePath, baseKey);
      await fs.mkdir(dest, { recursive: true });
      await runWithConcurrency(files, COPY_CONCURRENCY, async (file) => {
        const relative = file.originalname.replace(/\\/g, '/');
        const target = path.join(dest, relative);
        await fs.mkdir(path.dirname(target), { recursive: true });
        await this.persistLocalFile(file, target);
      });
      return dest;
    }

    await runWithConcurrency(files, COPY_CONCURRENCY, async (file) => {
      const key = `${baseKey}/${file.originalname.replace(/\\/g, '/')}`;
      const body = file.path
        ? createReadStream(file.path)
        : file.buffer?.length
          ? file.buffer
          : null;
      if (!body) {
        throw new Error(`Empty upload for ${file.originalname}`);
      }
      await this.s3!.upload({
        Bucket: this.bucket!,
        Key: key,
        Body: body,
        ContentType: file.mimetype,
      }).promise();
    });
    return baseKey;
  }

  private async persistLocalFile(file: Express.Multer.File, target: string): Promise<void> {
    if (file.path) {
      try {
        await fs.rename(file.path, target);
        return;
      } catch {
        // Cross-device temp → uploads: stream copy then unlink
        await pipeline(createReadStream(file.path), createWriteStream(target));
        await fs.unlink(file.path).catch(() => undefined);
        return;
      }
    }
    if (file.buffer?.length) {
      await fs.writeFile(target, file.buffer);
      return;
    }
    throw new Error(`Empty upload for ${file.originalname}`);
  }

  async cleanupTempFiles(files: Express.Multer.File[]): Promise<void> {
    await Promise.all(
      files.map(async (file) => {
        if (!file.path) return;
        await fs.unlink(file.path).catch(() => undefined);
      }),
    );
  }

  /** Absolute local path for a stored creative file (local provider only). */
  resolveLocalAbsolutePath(storagePath: string, relativePath: string): string {
    const absoluteRoot = path.isAbsolute(storagePath)
      ? storagePath
      : path.resolve(process.cwd(), storagePath);
    return path.join(absoluteRoot, relativePath);
  }

  /**
   * Resolve a path suitable for streaming uploads (ffmpeg / Meta Advideos).
   * Local provider returns the on-disk path; remote providers download to a temp file.
   * Caller must call `cleanup` when finished.
   */
  async materializeLocalFile(
    storagePath: string,
    relativePath: string,
  ): Promise<{ filePath: string; cleanup: () => Promise<void> }> {
    if (this.provider === 'local') {
      const filePath = this.resolveLocalAbsolutePath(storagePath, relativePath);
      return { filePath, cleanup: async () => undefined };
    }

    const buffer = await this.readFile(storagePath, relativePath);
    const tmp = path.join(
      os.tmpdir(),
      `bulk-ads-video-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${path.extname(relativePath)}`,
    );
    await fs.writeFile(tmp, buffer);
    return {
      filePath: tmp,
      cleanup: async () => {
        await fs.unlink(tmp).catch(() => undefined);
      },
    };
  }

  async readFile(storagePath: string, relativePath: string): Promise<Buffer> {
    if (this.provider === 'local') {
      const absoluteRoot = path.isAbsolute(storagePath)
        ? storagePath
        : path.resolve(process.cwd(), storagePath);
      const filePath = path.join(absoluteRoot, relativePath);
      const buffer = await fs.readFile(filePath);
      if (!buffer.length) {
        throw new Error(`Empty file at ${filePath}`);
      }
      return buffer;
    }
    const key = `${storagePath}/${relativePath}`;
    const result = await this.s3!.getObject({ Bucket: this.bucket!, Key: key }).promise();
    return result.Body as Buffer;
  }

  /** Read only the first N bytes (for magic-header validation of large videos). */
  async readFileHead(storagePath: string, relativePath: string, bytes = 64): Promise<Buffer> {
    if (this.provider === 'local') {
      const absoluteRoot = path.isAbsolute(storagePath)
        ? storagePath
        : path.resolve(process.cwd(), storagePath);
      return readLocalFileHead(path.join(absoluteRoot, relativePath), bytes);
    }
    const key = `${storagePath}/${relativePath}`;
    const result = await this.s3!.getObject({
      Bucket: this.bucket!,
      Key: key,
      Range: `bytes=0-${Math.max(0, bytes - 1)}`,
    }).promise();
    return result.Body as Buffer;
  }

  getReadStream(storagePath: string, relativePath: string) {
    if (this.provider === 'local') {
      const absoluteRoot = path.isAbsolute(storagePath)
        ? storagePath
        : path.resolve(process.cwd(), storagePath);
      return createReadStream(path.join(absoluteRoot, relativePath));
    }
    return this.s3!.getObject({ Bucket: this.bucket!, Key: `${storagePath}/${relativePath}` }).createReadStream();
  }

  async deleteJobStorage(storagePath: string): Promise<void> {
    if (this.provider === 'local') {
      const absoluteRoot = path.isAbsolute(storagePath)
        ? storagePath
        : path.resolve(process.cwd(), storagePath);
      await fs.rm(absoluteRoot, { recursive: true, force: true });
      return;
    }

    const prefix = storagePath.endsWith('/') ? storagePath : `${storagePath}/`;
    let token: string | undefined;
    do {
      const listed = await this.s3!.listObjectsV2({
        Bucket: this.bucket!,
        Prefix: prefix,
        ContinuationToken: token,
      }).promise();
      const keys = (listed.Contents ?? []).map((o) => ({ Key: o.Key! }));
      if (keys.length) {
        await this.s3!.deleteObjects({
          Bucket: this.bucket!,
          Delete: { Objects: keys },
        }).promise();
      }
      token = listed.IsTruncated ? listed.NextContinuationToken : undefined;
    } while (token);
  }

  async getPresignedUploadUrl(key: string, contentType: string, expiresSec = 3600): Promise<string> {
    if (!this.s3 || !this.bucket) {
      throw new Error('Presigned uploads require S3/R2 storage');
    }
    return this.s3.getSignedUrlPromise('putObject', {
      Bucket: this.bucket,
      Key: key,
      ContentType: contentType,
      Expires: expiresSec,
    });
  }
}

async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  let index = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) || 1 }, async () => {
    while (index < items.length) {
      const current = items[index++]!;
      await worker(current);
    }
  });
  await Promise.all(runners);
}
