import { Injectable } from '@nestjs/common';
import * as path from 'path';
import * as fs from 'fs/promises';
import sharp from 'sharp';
import {
  REQUIRED_FOLDERS,
  CREATIVE_DIMENSIONS,
  CREATIVE_FOLDERS,
  buildValidationReport,
  isImageFile,
  parseCreativeIndex,
} from '@bulk-ads/shared';
import type { CreativeFolderKey } from '@bulk-ads/shared';

@Injectable()
export class ValidationService {
  async validateFromStorage(storagePath: string) {
    const folderFiles = await this.scanFolder(storagePath);
    const dimensionChecks = await this.checkDimensions(storagePath, folderFiles);
    return buildValidationReport(folderFiles, dimensionChecks);
  }

  async validateFromUpload(files: Express.Multer.File[]) {
    const folderFiles: Record<string, string[]> = {};
    for (const folder of REQUIRED_FOLDERS) {
      folderFiles[folder] = [];
    }

    for (const file of files) {
      const normalized = file.originalname.replace(/\\/g, '/');
      const parts = normalized.split('/');
      if (parts.length < 2) continue;
      const folder = parts[parts.length - 2];
      const filename = parts[parts.length - 1];
      if (REQUIRED_FOLDERS.includes(folder as typeof REQUIRED_FOLDERS[number]) && isImageFile(filename)) {
        folderFiles[folder].push(filename);
      }
    }

    const dimensionChecks = await this.checkDimensionsFromBuffers(files);
    return buildValidationReport(folderFiles, dimensionChecks);
  }

  private async scanFolder(root: string): Promise<Record<string, string[]>> {
    const result: Record<string, string[]> = {};
    for (const folder of REQUIRED_FOLDERS) {
      result[folder] = [];
      const folderPath = path.join(root, folder);
      try {
        const entries = await fs.readdir(folderPath);
        result[folder] = entries.filter(isImageFile);
      } catch {
        result[folder] = [];
      }
    }
    return result;
  }

  private async checkDimensions(
    root: string,
    folderFiles: Record<string, string[]>,
  ): Promise<
    Record<string, Partial<Record<CreativeFolderKey, { width: number; height: number; valid: boolean }>>>
  > {
    const checks: Record<string, Partial<Record<CreativeFolderKey, { width: number; height: number; valid: boolean }>>> = {};
    const indexMap = new Map<string, Map<CreativeFolderKey, string>>();

    for (const folder of REQUIRED_FOLDERS) {
      for (const file of folderFiles[folder] ?? []) {
        const idx = parseCreativeIndex(file);
        if (!idx) continue;
        if (!indexMap.has(idx)) indexMap.set(idx, new Map());
        indexMap.get(idx)!.set(folder as CreativeFolderKey, file);
      }
    }

    for (const [idx, files] of indexMap) {
      checks[idx] = {};
      for (const [folder, filename] of files) {
        const filePath = path.join(root, folder, filename);
        try {
          const meta = await sharp(filePath).metadata();
          const expected = CREATIVE_DIMENSIONS[folder];
          const valid =
            meta.width === expected.width && meta.height === expected.height;
          checks[idx][folder] = {
            width: meta.width ?? 0,
            height: meta.height ?? 0,
            valid,
          };
        } catch {
          checks[idx][folder] = { width: 0, height: 0, valid: false };
        }
      }
    }
    return checks;
  }

  private async checkDimensionsFromBuffers(files: Express.Multer.File[]) {
    const checks: Record<string, Partial<Record<CreativeFolderKey, { width: number; height: number; valid: boolean }>>> = {};

    for (const file of files) {
      const normalized = file.originalname.replace(/\\/g, '/');
      const parts = normalized.split('/');
      if (parts.length < 2) continue;
      const folder = parts[parts.length - 2] as CreativeFolderKey;
      const filename = parts[parts.length - 1];
      const idx = parseCreativeIndex(filename);
      if (!idx || !REQUIRED_FOLDERS.includes(folder)) continue;

      try {
        const meta = await sharp(file.buffer).metadata();
        const expected = CREATIVE_DIMENSIONS[folder];
        if (!checks[idx]) checks[idx] = {};
        checks[idx][folder] = {
          width: meta.width ?? 0,
          height: meta.height ?? 0,
          valid: meta.width === expected.width && meta.height === expected.height,
        };
      } catch {
        if (!checks[idx]) checks[idx] = {};
        checks[idx][folder] = { width: 0, height: 0, valid: false };
      }
    }
    return checks;
  }

  folderToAssetType(folder: string): 'SQUARE' | 'STORY' | 'LANDSCAPE' {
    switch (folder) {
      case CREATIVE_FOLDERS.SQUARE:
        return 'SQUARE';
      case CREATIVE_FOLDERS.STORY:
        return 'STORY';
      default:
        return 'LANDSCAPE';
    }
  }
}
