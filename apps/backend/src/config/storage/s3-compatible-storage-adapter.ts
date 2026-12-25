import * as crypto from 'node:crypto';
import type { OpenAPIHono } from '@hono/zod-openapi';
import {
  type FileStoragePort,
  type StorageDriver,
  type StorageEnvironmentOptions,
  type UploadedStaffAsset,
  validateStaffUploadFile,
} from '@/config/storage/file-storage-port';
import type { AppEnv } from '@/container';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface S3TransportClient {
  putObject(params: {
    readonly endpoint: string;
    readonly region: string;
    readonly bucket: string;
    readonly key: string;
    readonly body: Uint8Array;
    readonly contentType: string;
    readonly accessKeyId: string;
    readonly secretAccessKey: string;
  }): Promise<void>;
  deleteObject(params: {
    readonly endpoint: string;
    readonly region: string;
    readonly bucket: string;
    readonly key: string;
    readonly accessKeyId: string;
    readonly secretAccessKey: string;
  }): Promise<void>;
}

// GoF Concrete Strategy 2: Single S3-compatible object storage adapter for AWS, Vodafone, R2, or MinIO
export class S3CompatibleStorageAdapter implements FileStoragePort {
  public readonly driver: StorageDriver = 's3';
  private readonly options: StorageEnvironmentOptions;
  private readonly transport?: S3TransportClient;

  constructor(options: StorageEnvironmentOptions, transport?: S3TransportClient) {
    this.options = options;
    this.transport = transport;
  }

  public resolveObjectKey(storedFileName: string): string {
    return `${this.options.staffSubdir}/${storedFileName}`;
  }

  public resolvePublicUrl(key: string): string {
    const base = this.options.s3PublicBaseUrl.replace(/\/+$/, '');
    return `${base}/${key}`;
  }

  public async uploadStaffFile(file: File): Promise<Result<UploadedStaffAsset>> {
    const valid = validateStaffUploadFile(file);
    if (!valid.ok) return valid;

    if (!this.transport) {
      return err(
        new DomainError(
          'S3_TRANSPORT_NOT_CONFIGURED',
          'S3CompatibleStorageAdapter requires an S3 transport client when STORAGE_DRIVER=s3.',
          500,
        ),
      );
    }

    const storedName = `${crypto.randomUUID()}${valid.value.ext}`;
    const key = this.resolveObjectKey(storedName);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const contentType = file.type || 'application/octet-stream';

    await this.transport.putObject({
      endpoint: this.options.s3Endpoint,
      region: this.options.s3Region,
      bucket: this.options.s3Bucket,
      key,
      body: bytes,
      contentType,
      accessKeyId: this.options.s3AccessKeyId,
      secretAccessKey: this.options.s3SecretAccessKey,
    });

    return ok({
      url: this.resolvePublicUrl(key),
      fileName: file.name,
      mimeType: contentType,
      sizeBytes: file.size,
    });
  }

  public async deleteStaffFile(publicUrl: string | null | undefined): Promise<void> {
    if (!publicUrl || !this.transport) return;
    const base = `${this.options.s3PublicBaseUrl.replace(/\/+$/, '')}/`;
    if (!publicUrl.startsWith(base)) return;

    const key = publicUrl.slice(base.length);
    if (!key.startsWith(`${this.options.staffSubdir}/`)) return;

    await this.transport.deleteObject({
      endpoint: this.options.s3Endpoint,
      region: this.options.s3Region,
      bucket: this.options.s3Bucket,
      key,
      accessKeyId: this.options.s3AccessKeyId,
      secretAccessKey: this.options.s3SecretAccessKey,
    });
  }

  // Cloud object storage serves assets directly via CDN/bucket URLs; no local Hono route needed
  public mountHttpRoutes(_app: OpenAPIHono<AppEnv>): void {}
}
