import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createReadStream, promises as fs } from 'fs';
import * as path from 'path';
import { v4 as uuidv4 } from 'uuid';
import * as AWS from 'aws-sdk';

export type StorageProvider = 'local' | 's3';

@Injectable()
export class StorageService {
  private readonly provider: StorageProvider;
  private readonly localBasePath: string;
  private s3?: AWS.S3;
  private bucket?: string;

  constructor(private config: ConfigService) {
    this.provider = (config.get('STORAGE_PROVIDER', 'local') as StorageProvider) ?? 'local';
    this.localBasePath = config.get('STORAGE_LOCAL_PATH', './uploads');

    if (this.provider === 's3') {
      this.s3 = new AWS.S3({
        endpoint: config.get('S3_ENDPOINT'),
        accessKeyId: config.get('S3_ACCESS_KEY'),
        secretAccessKey: config.get('S3_SECRET_KEY'),
        s3ForcePathStyle: config.get('S3_FORCE_PATH_STYLE') === 'true',
        signatureVersion: 'v4',
        region: config.get('S3_REGION', 'us-east-1'),
      });
      this.bucket = config.getOrThrow('S3_BUCKET');
    }
  }

  async saveJobFolder(jobId: string, files: Express.Multer.File[]): Promise<string> {
    const baseKey = `jobs/${jobId}/${uuidv4()}`;
    if (this.provider === 'local') {
      const dest = path.join(this.localBasePath, baseKey);
      await fs.mkdir(dest, { recursive: true });
      for (const file of files) {
        const relative = file.originalname.replace(/\\/g, '/');
        const target = path.join(dest, relative);
        await fs.mkdir(path.dirname(target), { recursive: true });
        const data =
          file.buffer?.length ? file.buffer : file.path ? await fs.readFile(file.path) : null;
        if (!data?.length) {
          throw new Error(`Empty upload for ${relative}`);
        }
        await fs.writeFile(target, data);
      }
      return dest;
    }

    for (const file of files) {
      const key = `${baseKey}/${file.originalname.replace(/\\/g, '/')}`;
      await this.s3!.putObject({
        Bucket: this.bucket!,
        Key: key,
        Body: file.buffer,
        ContentType: file.mimetype,
      }).promise();
    }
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
      return createReadStream(path.join(storagePath, relativePath));
    }
    throw new Error('Use readFile for S3');
  }
}
