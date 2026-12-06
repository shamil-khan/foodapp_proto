import type { RequestContext } from '@/core/application/authorization';
import { DomainError } from '@/core/domain/result';

export class ForbiddenTenantScopeError extends DomainError {
  constructor(message: string) {
    super('TENANT_SCOPE_VIOLATION', message, 403);
    this.name = 'ForbiddenTenantScopeError';
  }
}

export interface TenantScopeFilter {
  readonly unrestricted: boolean;
  readonly brandId?: string;
  readonly branchId?: string;
  readonly userId?: string;
}

/**
 * Base repository enforcing mandatory tenant (`brandId`), branch (`branchId`),
 * and consumer (`userId`) isolation at the persistence boundary.
 */
export class ScopedRepository {
  protected readonly request: RequestContext;

  constructor(request: RequestContext) {
    this.request = request;
  }

  protected resolveBranchScope(requestedBranchId?: string): TenantScopeFilter {
    // For PLATFORM_STAFF, `request.brandId` (and optional `branchId`) is only populated when
    // `supportElevationMiddleware` (or an API gateway) validates an approved JIT support ticket;
    // un-elevated platform admins have `brandId === undefined` and fall through to denial.
    if (this.request.actorSource === 'PLATFORM_STAFF' && this.request.brandId) {
      if (
        this.request.branchId &&
        requestedBranchId &&
        requestedBranchId !== this.request.branchId
      ) {
        throw new ForbiddenTenantScopeError(
          'Elevated platform session is not scoped to target branch.',
        );
      }
      return {
        unrestricted: false,
        brandId: this.request.brandId,
        branchId: requestedBranchId ?? this.request.branchId,
      };
    }
    if (this.request.actorSource === 'POS_STAFF') {
      if (!this.request.branchId || !this.request.brandId) {
        throw new ForbiddenTenantScopeError('POS staff context lacks active branch scope.');
      }
      if (requestedBranchId && requestedBranchId !== this.request.branchId) {
        throw new ForbiddenTenantScopeError(
          `Cross-branch access denied: active branch is ${this.request.branchId}.`,
        );
      }
      return {
        unrestricted: false,
        brandId: this.request.brandId,
        branchId: this.request.branchId,
      };
    }
    throw new ForbiddenTenantScopeError(
      'Branch-scoped repository access requires POS staff or elevated tenant scope.',
    );
  }

  protected resolveBrandScope(requestedBrandId?: string): TenantScopeFilter {
    // Requires an active JIT support elevation (`request.brandId`) for PLATFORM_STAFF.
    if (this.request.actorSource === 'PLATFORM_STAFF' && this.request.brandId) {
      if (requestedBrandId && requestedBrandId !== this.request.brandId) {
        throw new ForbiddenTenantScopeError(
          'Elevated platform session is not scoped to target brand.',
        );
      }
      return {
        unrestricted: false,
        brandId: this.request.brandId,
      };
    }
    if (this.request.actorSource === 'POS_STAFF') {
      if (!this.request.brandId) {
        throw new ForbiddenTenantScopeError('POS staff context lacks brand scope.');
      }
      if (requestedBrandId && requestedBrandId !== this.request.brandId) {
        throw new ForbiddenTenantScopeError('Cross-brand access denied.');
      }
      return {
        unrestricted: false,
        brandId: this.request.brandId,
      };
    }
    throw new ForbiddenTenantScopeError('Brand-scoped repository access denied.');
  }

  protected resolveUserScope(targetUserId: string): TenantScopeFilter {
    if (this.request.actorSource === 'CUSTOMER' && this.request.actorId === targetUserId) {
      return {
        unrestricted: false,
        userId: targetUserId,
      };
    }
    throw new ForbiddenTenantScopeError('Cross-user access denied.');
  }
}
