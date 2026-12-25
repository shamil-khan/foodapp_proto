import * as path from 'node:path';
import type { OpenAPIHono } from '@hono/zod-openapi';
import type { AppEnv } from '@/container';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export type StorageDriver = 'local' | 's3';

export interface UploadedStaffAsset {
  readonly url: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
}

export interface StorageEnvironmentOptions {
  readonly driver: StorageDriver;
  readonly localRootDir: string;
  readonly localPublicPrefix: string;
  readonly staffSubdir: string;
  readonly s3Endpoint: string;
  readonly s3Region: string;
  readonly s3Bucket: string;
  readonly s3AccessKeyId: string;
  readonly s3SecretAccessKey: string;
  readonly s3PublicBaseUrl: string;
}

// GoF Strategy / Port interface decoupling IAM & HTTP routes from local disk vs. cloud object storage
export interface FileStoragePort {
  readonly driver: StorageDriver;
  uploadStaffFile(file: File): Promise<Result<UploadedStaffAsset>>;
  deleteStaffFile(publicUrl: string | null | undefined): Promise<void>;
  mountHttpRoutes(app: OpenAPIHono<AppEnv>): void;
}

const ALLOWED_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.pdf',
]);
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

// Shared upload validation enforced across all FileStoragePort implementations
export function validateStaffUploadFile(file: File): Result<{
  readonly ext: string;
}> {
  if (file.size === 0) {
    return err(new DomainError('EMPTY_FILE', 'Uploaded file is empty.', 400));
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return err(new DomainError('FILE_TOO_LARGE', 'Maximum upload size is 10 MB.', 400));
  }
  const ext = path.extname(file.name || '').toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return err(
      new DomainError(
        'UNSUPPORTED_FILE_TYPE',
        'Only JPG, PNG, WEBP, and PDF files are permitted.',
        400,
      ),
    );
  }
  return ok({
    ext,
  });
}
