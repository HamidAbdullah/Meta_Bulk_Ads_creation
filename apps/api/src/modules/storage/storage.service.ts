import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createReadStream, promises as fs } from 'fs';
import * as path from 'path';
import { v4 as uuidv4 } from 'uuid';
import * as AWS from 'aws-sdk';

export type StorageProvider = 'local' | 's3' | 'r2';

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

  async saveJobFolder(jobId: string, files: Express.Multer.File[]): Promise<string> {
    const baseKey = `jobs/${jobId}/${uuidv4()}`;
    if (this.provider === 'local') {
      const dest = path.join(this.localBasePath, baseKey);
      await fs.mkdir(dest, { recursive: true });
      await Promise.all(
        files.map(async (file) => {
          const relative = file.originalname.replace(/\\/g, '/');
          const target = path.join(dest, relative);
          await fs.mkdir(path.dirname(target), { recursive: true });
          const data =
            file.buffer?.length ? file.buffer : file.path ? await fs.readFile(file.path) : null;
          if (!data?.length) {
            throw new Error(`Empty upload for ${relative}`);
          }
          await fs.writeFile(target, data);
        }),
      );
      return dest;
    }

    await Promise.all(
      files.map(async (file) => {
        const key = `${baseKey}/${file.originalname.replace(/\\/g, '/')}`;
        await this.s3!.putObject({
          Bucket: this.bucket!,
          Key: key,
          Body: file.buffer,
          ContentType: file.mimetype,
        }).promise();
      }),
    );
    return baseKey;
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
