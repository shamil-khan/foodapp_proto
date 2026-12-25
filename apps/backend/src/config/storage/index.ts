export {
  createFileStoragePort,
  readStorageEnvironmentOptions,
} from '@/config/storage/create-file-storage-port';

export type {
  FileStoragePort,
  StorageDriver,
  StorageEnvironmentOptions,
  UploadedStaffAsset,
} from '@/config/storage/file-storage-port';

export {
  LocalDiskStorageAdapter,
  type LocalDiskStorageOptions,
} from '@/config/storage/local-disk-storage-adapter';

export {
  S3CompatibleStorageAdapter,
  type S3TransportClient,
} from '@/config/storage/s3-compatible-storage-adapter';
