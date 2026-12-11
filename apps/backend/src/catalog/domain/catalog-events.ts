import type { MenuSelectionMode } from '@foodapp/db';
import type { DomainEvent } from '@/core/domain/domain-event';

export interface BranchCreatedCatalogPayload {
  readonly brandId: string;
  readonly brandName: string;
  readonly countryCode: string;
  readonly currencyCode: string;
  readonly branchId: string;
  readonly branchName: string;
  readonly postcodeSector: string;
  readonly menuSelectionMode: MenuSelectionMode;
}

export interface BranchSettingsUpdatedCatalogPayload {
  readonly brandId: string;
  readonly branchId: string;
  readonly menuSelectionMode?: MenuSelectionMode;
}

export interface BranchMenuUpdatedPayload {
  readonly branchId: string;
  readonly brandId?: string;
  readonly menuItemId?: string;
  readonly newBasePrice?: number;
  readonly causationEventId?: string;
}

export interface BrandMenuUpdatedPayload {
  readonly brandId: string;
  readonly categoryId?: string;
  readonly menuItemId?: string;
}

export type BranchCreatedCatalogEvent = DomainEvent<BranchCreatedCatalogPayload>;

export type BranchSettingsUpdatedCatalogEvent = DomainEvent<BranchSettingsUpdatedCatalogPayload>;

export type BranchMenuUpdatedEvent = DomainEvent<BranchMenuUpdatedPayload>;

export type BrandMenuUpdatedEvent = DomainEvent<BrandMenuUpdatedPayload>;
