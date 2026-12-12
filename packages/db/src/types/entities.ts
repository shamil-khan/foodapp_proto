export interface AuditableEntity {
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
}

export interface Brand extends AuditableEntity {
  id: string;
  name: string;
  handle: string;
  countryCode: string;
  currencyCode: string;
  logoUrl: string | null;
  description: string | null;
  vatNumber: string | null;
  companyHouseNumber: string | null;
  foodHygieneRating: number | null;
  defaultPrepTimeMinutes: number;
  payoutFrequency: string;
  isActiveOverride: boolean;
  platformFeeRate: string;
}
