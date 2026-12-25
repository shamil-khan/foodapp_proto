import type { SystemRoleName } from '@foodapp/db/types';

// Outbound contract for atomic brand RBAC role seeding and compensating rollback purges
export interface BrandBootstrap {
  seedBrandRolesAndOwner(params: {
    readonly eventId: string;
    readonly brandId: string;
    readonly branchId: string;
    readonly rolesToSeed: readonly SystemRoleName[];
    readonly ownerRoleName: SystemRoleName;
    readonly ownerStaffId: string;
    readonly ownerName: string;
    readonly ownerEmail: string;
    readonly ownerPhone?: string;
    readonly ownerPasswordHash: string;
    readonly actorId: string;
  }): Promise<string | null>;

  purgeBrandRecords(brandId: string, ownerStaffId: string): Promise<void>;
}
