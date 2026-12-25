import { type RawEnv, readStorageConfig } from '@/config/env';
import type {
  FileStoragePort,
  StorageEnvironmentOptions,
} from '@/config/storage/file-storage-port';
import { LocalDiskStorageAdapter } from '@/config/storage/local-disk-storage-adapter';
import {
  S3CompatibleStorageAdapter,
  type S3TransportClient,
} from '@/config/storage/s3-compatible-storage-adapter';

// Delegates storage env parsing to the centralized backend config registry
export function readStorageEnvironmentOptions(rawEnv?: RawEnv): StorageEnvironmentOptions {
  return readStorageConfig(rawEnv);
}

// Factory Function: Instantiates the active FileStoragePort strategy from environment configuration
export function createFileStoragePort(
  rawEnv?: RawEnv,
  s3Transport?: S3TransportClient,
): FileStoragePort {
  const options = readStorageEnvironmentOptions(rawEnv);
  if (options.driver === 's3') {
    return new S3CompatibleStorageAdapter(options, s3Transport);
  }
  return new LocalDiskStorageAdapter({
    localRootDir: options.localRootDir,
    localPublicPrefix: options.localPublicPrefix,
    staffSubdir: options.staffSubdir,
  });
}
