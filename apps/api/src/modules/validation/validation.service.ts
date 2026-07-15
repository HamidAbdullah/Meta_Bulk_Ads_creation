import { Injectable } from '@nestjs/common';
import * as path from 'path';
import * as fs from 'fs/promises';
import {
  REQUIRED_FOLDERS,
  buildValidationReport,
  collectFolderFilesFromPaths,
  resolveUploadRelativePaths,
  groupCreativesByIndex,
  parseUploadFilePath,
  parseCreativeIndex,
  normalizeFolderName,
  folderKeyToAssetType,
  hasReadableImageHeader,
} from '@bulk-ads/shared';
import type { CreativeFolderKey, UnreadableAssetRef } from '@bulk-ads/shared';

@Injectable()
export class ValidationService {
  async validateFromStorage(storagePath: string) {
    const { folderFiles, pathMap } = await this.scanFolder(storagePath);
    const unreadableAssets = await this.checkReadableFromStorage(storagePath, folderFiles, pathMap);
    return buildValidationReport(folderFiles, unreadableAssets, pathMap);
  }

  async validateFromUpload(files: Express.Multer.File[], pathOverrides?: string[]) {
    const relativePaths = resolveUploadRelativePaths(files, pathOverrides);
    files.forEach((file, i) => {
      file.originalname = relativePaths[i]!;
    });

    const { folderFiles, pathMap } = collectFolderFilesFromPaths(relativePaths);
    const unreadableAssets = await this.checkReadableFromUpload(files);
    return buildValidationReport(folderFiles, unreadableAssets, pathMap);
  }

  /** Recursively find 1080X1080 / 1080x1080 / etc. under any parent folder (e.g. Casuals/) */
  private async scanFolder(root: string): Promise<{
    folderFiles: Record<string, string[]>;
    pathMap: Record<string, string>;
  }> {
    const folderFiles = Object.fromEntries(REQUIRED_FOLDERS.map((f) => [f, [] as string[]])) as Record<
      string,
      string[]
    >;
    const pathMap: Record<string, string> = {};

    const walk = async (dir: string, relPrefix: string) => {
      let entries;
      try {
        entries = await fs.readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }

      for (const entry of entries) {
        const relPath = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
        const fullPath = path.join(dir, entry.name);

        if (entry.isDirectory()) {
          const folderKey = normalizeFolderName(entry.name);
          if (folderKey) {
            const files = await fs.readdir(fullPath);
            for (const filename of files.filter((f) => /\.(jpg|jpeg|png|webp)$/i.test(f))) {
              folderFiles[folderKey].push(filename);
              pathMap[`${folderKey}/${filename}`] = `${relPath}/${filename}`;
            }
          } else {
            await walk(fullPath, relPath);
          }
        }
      }
    };

    await walk(root, '');
    return { folderFiles, pathMap };
  }

  private async checkReadableFromStorage(
    root: string,
    folderFiles: Record<string, string[]>,
    pathMap: Record<string, string>,
  ): Promise<UnreadableAssetRef[]> {
    const unreadable: UnreadableAssetRef[] = [];

    for (const folder of REQUIRED_FOLDERS) {
      for (const filename of folderFiles[folder] ?? []) {
        const idx = parseCreativeIndex(filename);
        if (!idx) continue;

        const rel = pathMap[`${folder}/${filename}`] ?? `${folder}/${filename}`;
        const filePath = path.join(root, rel);

        try {
          const buffer = await fs.readFile(filePath);
          if (!hasReadableImageHeader(buffer)) {
            unreadable.push({ index: idx, folder: folder as CreativeFolderKey, filename });
          }
        } catch {
          unreadable.push({ index: idx, folder: folder as CreativeFolderKey, filename });
        }
      }
    }

    return unreadable;
  }

  private async checkReadableFromUpload(files: Express.Multer.File[]): Promise<UnreadableAssetRef[]> {
    const unreadable: UnreadableAssetRef[] = [];

    for (const file of files) {
      const parsed = parseUploadFilePath(file.originalname);
      if (!parsed) continue;

      const idx = parseCreativeIndex(parsed.filename);
      if (!idx) continue;

      try {
        const buffer = await this.readMulterFile(file);
        if (!hasReadableImageHeader(buffer)) {
          unreadable.push({ index: idx, folder: parsed.folder, filename: parsed.filename });
        }
      } catch {
        unreadable.push({ index: idx, folder: parsed.folder, filename: parsed.filename });
      }
    }

    return unreadable;
  }

  private async readMulterFile(file: Express.Multer.File): Promise<Buffer | null> {
    if (file.buffer?.length) return file.buffer;
    if (file.path) return fs.readFile(file.path);
    return null;
  }

  folderToAssetType(folder: string): 'SQUARE' | 'STORY' | 'LANDSCAPE' {
    return folderKeyToAssetType(folder as CreativeFolderKey);
  }

  async getGroupedCreativesFromStorage(storagePath: string) {
    const { folderFiles, pathMap } = await this.scanFolder(storagePath);
    return groupCreativesByIndex(folderFiles, pathMap);
  }
}
