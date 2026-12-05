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
  readonly restaurantId?: string;
  readonly branchId?: string;
  readonly userId?: string;
}

/**
 * Base repository enforcing mandatory tenant (`restaurantId`), branch (`branchId`),
 * and consumer (`userId`) isolation at the persistence boundary.
 */
export class ScopedRepository {
  protected readonly request: RequestContext;

  constructor(request: RequestContext) {
    this.request = request;
  }

  protected resolveBranchScope(requestedBranchId?: string): TenantScopeFilter {
    // For PLATFORM_STAFF, `request.restaurantId` (and optional `branchId`) is only populated when
    // `supportElevationMiddleware` (or an API gateway) validates an approved JIT support ticket;
    // un-elevated platform admins have `restaurantId === undefined` and fall through to denial.
    if (this.request.actorSource === 'PLATFORM_STAFF' && this.request.restaurantId) {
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
        restaurantId: this.request.restaurantId,
        branchId: requestedBranchId ?? this.request.branchId,
      };
    }
    if (this.request.actorSource === 'POS_STAFF') {
      if (!this.request.branchId || !this.request.restaurantId) {
        throw new ForbiddenTenantScopeError('POS staff context lacks active branch scope.');
      }
      if (requestedBranchId && requestedBranchId !== this.request.branchId) {
        throw new ForbiddenTenantScopeError(
          `Cross-branch access denied: active branch is ${this.request.branchId}.`,
        );
      }
      return {
        unrestricted: false,
        restaurantId: this.request.restaurantId,
        branchId: this.request.branchId,
      };
    }
    throw new ForbiddenTenantScopeError(
      'Branch-scoped repository access requires POS staff or elevated tenant scope.',
    );
  }

  protected resolveRestaurantScope(requestedRestaurantId?: string): TenantScopeFilter {
    // Requires an active JIT support elevation (`request.restaurantId`) for PLATFORM_STAFF.
    if (this.request.actorSource === 'PLATFORM_STAFF' && this.request.restaurantId) {
      if (requestedRestaurantId && requestedRestaurantId !== this.request.restaurantId) {
        throw new ForbiddenTenantScopeError(
          'Elevated platform session is not scoped to target brand.',
        );
      }
      return {
        unrestricted: false,
        restaurantId: this.request.restaurantId,
      };
    }
    if (this.request.actorSource === 'POS_STAFF') {
      if (!this.request.restaurantId) {
        throw new ForbiddenTenantScopeError('POS staff context lacks brand scope.');
      }
      if (requestedRestaurantId && requestedRestaurantId !== this.request.restaurantId) {
        throw new ForbiddenTenantScopeError('Cross-brand access denied.');
      }
      return {
        unrestricted: false,
        restaurantId: this.request.restaurantId,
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
