import { Injectable } from '@nestjs/common';
import * as path from 'path';
import * as fs from 'fs/promises';
import {
  REQUIRED_FOLDERS,
  MEDIA_TYPES,
  VIDEO_EXTENSIONS,
  IMAGE_EXTENSIONS,
  buildValidationReport,
  collectFolderFilesFromPaths,
  resolveUploadRelativePaths,
  groupCreativesByIndex,
  parseUploadFilePath,
  parseCreativeIndex,
  normalizeFolderName,
  folderKeyToAssetType,
  hasReadableMediaHeader,
  type MediaTypeKey,
} from '@bulk-ads/shared';
import type { CreativeFolderKey, UnreadableAssetRef } from '@bulk-ads/shared';
import { readLocalFileHead } from '../../common/utils/read-file-head';

@Injectable()
export class ValidationService {
  async validateFromStorage(storagePath: string, mediaType: MediaTypeKey = MEDIA_TYPES.IMAGE) {
    const { folderFiles, pathMap } = await this.scanFolder(storagePath, mediaType);
    const unreadableAssets = await this.checkReadableFromStorage(
      storagePath,
      folderFiles,
      pathMap,
      mediaType,
    );
    return buildValidationReport(folderFiles, unreadableAssets, pathMap, { mediaType });
  }

  async validateFromUpload(
    files: Express.Multer.File[],
    pathOverrides?: string[],
    mediaType: MediaTypeKey = MEDIA_TYPES.IMAGE,
  ) {
    const relativePaths = resolveUploadRelativePaths(files, pathOverrides);
    files.forEach((file, i) => {
      file.originalname = relativePaths[i]!;
    });

    const { folderFiles, pathMap } = collectFolderFilesFromPaths(relativePaths, { mediaType });
    const unreadableAssets = await this.checkReadableFromUpload(files, mediaType);
    return buildValidationReport(folderFiles, unreadableAssets, pathMap, { mediaType });
  }

  /** Recursively find placement folders (size or name aliases) under any parent folder. */
  private async scanFolder(
    root: string,
    mediaType: MediaTypeKey = MEDIA_TYPES.IMAGE,
  ): Promise<{
    folderFiles: Record<string, string[]>;
    pathMap: Record<string, string>;
  }> {
    const folderFiles = Object.fromEntries(REQUIRED_FOLDERS.map((f) => [f, [] as string[]])) as Record<
      string,
      string[]
    >;
    const pathMap: Record<string, string> = {};
    const extPattern =
      mediaType === MEDIA_TYPES.VIDEO
        ? new RegExp(`\\.(${VIDEO_EXTENSIONS.map((e) => e.slice(1)).join('|')})$`, 'i')
        : new RegExp(`\\.(${IMAGE_EXTENSIONS.map((e) => e.slice(1)).join('|')})$`, 'i');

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
            for (const filename of files.filter((f) => extPattern.test(f))) {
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
    mediaType: MediaTypeKey = MEDIA_TYPES.IMAGE,
  ): Promise<UnreadableAssetRef[]> {
    const unreadable: UnreadableAssetRef[] = [];

    for (const folder of REQUIRED_FOLDERS) {
      for (const filename of folderFiles[folder] ?? []) {
        const idx = parseCreativeIndex(filename, mediaType);
        if (!idx) continue;

        const rel = pathMap[`${folder}/${filename}`] ?? `${folder}/${filename}`;
        const filePath = path.join(root, rel);

        try {
          const buffer = await readLocalFileHead(filePath, 64);
          if (!hasReadableMediaHeader(buffer, mediaType)) {
            unreadable.push({ index: idx, folder: folder as CreativeFolderKey, filename });
          }
        } catch {
          unreadable.push({ index: idx, folder: folder as CreativeFolderKey, filename });
        }
      }
    }

    return unreadable;
  }

  private async checkReadableFromUpload(
    files: Express.Multer.File[],
    mediaType: MediaTypeKey = MEDIA_TYPES.IMAGE,
  ): Promise<UnreadableAssetRef[]> {
    const unreadable: UnreadableAssetRef[] = [];

    for (const file of files) {
      const parsed = parseUploadFilePath(file.originalname, { mediaType });
      if (!parsed) continue;

      const idx = parseCreativeIndex(parsed.filename, mediaType);
      if (!idx) continue;

      try {
        const buffer = await this.readMulterFile(file);
        if (!hasReadableMediaHeader(buffer, mediaType)) {
          unreadable.push({ index: idx, folder: parsed.folder, filename: parsed.filename });
        }
      } catch {
        unreadable.push({ index: idx, folder: parsed.folder, filename: parsed.filename });
      }
    }

    return unreadable;
  }

  private async readMulterFile(file: Express.Multer.File): Promise<Buffer | null> {
    if (file.path) return readLocalFileHead(file.path, 64);
    if (file.buffer?.length) return file.buffer.subarray(0, Math.min(64, file.buffer.length));
    return null;
  }

  folderToAssetType(folder: string): 'SQUARE' | 'STORY' | 'LANDSCAPE' {
    return folderKeyToAssetType(folder as CreativeFolderKey);
  }

  async getGroupedCreativesFromStorage(
    storagePath: string,
    mediaType: MediaTypeKey = MEDIA_TYPES.IMAGE,
  ) {
    const { folderFiles, pathMap } = await this.scanFolder(storagePath, mediaType);
    return groupCreativesByIndex(folderFiles, pathMap, [], { mediaType });
  }
}
