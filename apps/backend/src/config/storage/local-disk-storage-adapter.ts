import * as crypto from 'node:crypto';
import * as fsSync from 'node:fs';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { serveStatic } from '@hono/node-server/serve-static';
import type { OpenAPIHono } from '@hono/zod-openapi';
import {
  type FileStoragePort,
  type StorageDriver,
  type UploadedStaffAsset,
  validateStaffUploadFile,
} from '@/config/storage/file-storage-port';
import type { AppEnv } from '@/container';
import { ok, type Result } from '@/core/domain/result';

export interface LocalDiskStorageOptions {
  readonly localRootDir: string;
  readonly localPublicPrefix: string;
  readonly staffSubdir: string;
}

// GoF Concrete Strategy 1: Local filesystem storage for development with static HTTP mount
export class LocalDiskStorageAdapter implements FileStoragePort {
  public readonly driver: StorageDriver = 'local';
  private readonly rootDir: string;
  private readonly publicPrefix: string;
  private readonly staffSubdir: string;

  constructor(options: LocalDiskStorageOptions) {
    this.rootDir = options.localRootDir;
    this.publicPrefix = options.localPublicPrefix;
    this.staffSubdir = options.staffSubdir;
  }

  public get staffDirectory(): string {
    return path.join(this.rootDir, this.staffSubdir);
  }

  public resolvePublicUrl(storedFileName: string): string {
    return `${this.publicPrefix}/${this.staffSubdir}/${encodeURIComponent(storedFileName)}`;
  }

  public async uploadStaffFile(file: File): Promise<Result<UploadedStaffAsset>> {
    const valid = validateStaffUploadFile(file);
    if (!valid.ok) return valid;

    const storedName = `${crypto.randomUUID()}${valid.value.ext}`;
    const targetDir = this.staffDirectory;
    await fs.mkdir(targetDir, {
      recursive: true,
    });
    const bytes = new Uint8Array(await file.arrayBuffer());
    await fs.writeFile(path.join(targetDir, storedName), bytes);

    return ok({
      url: this.resolvePublicUrl(storedName),
      fileName: file.name,
      mimeType: file.type || 'application/octet-stream',
      sizeBytes: file.size,
    });
  }

  // Safely deletes an uploaded staff file inside staffDirectory (guards against path traversal)
  public async deleteStaffFile(publicUrl: string | null | undefined): Promise<void> {
    if (!publicUrl) return;
    const expectedPrefix = `${this.publicPrefix}/${this.staffSubdir}/`;
    if (!publicUrl.startsWith(expectedPrefix)) return;

    const rawName = decodeURIComponent(publicUrl.slice(expectedPrefix.length));
    const safeBase = path.basename(rawName);
    if (!safeBase || safeBase !== rawName) return;

    const targetPath = path.join(this.staffDirectory, safeBase);
    await fs.rm(targetPath, {
      force: true,
    });
  }

  public mountHttpRoutes(app: OpenAPIHono<AppEnv>): void {
    fsSync.mkdirSync(this.rootDir, {
      recursive: true,
    });
    const relativeRoot = path.relative(process.cwd(), this.rootDir) || '.';
    const prefix = this.publicPrefix;
    app.use(
      `${prefix}/*`,
      serveStatic({
        root: relativeRoot,
        rewriteRequestPath: (reqPath) =>
          reqPath.startsWith(prefix) ? reqPath.slice(prefix.length) || '/' : reqPath,
      }),
    );
  }
}
