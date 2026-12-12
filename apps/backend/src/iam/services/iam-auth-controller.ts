import type { Context } from 'hono';
import type { AppEnv, RequestContext } from '@/container';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import type { DomainError, Result } from '@/core/domain/result';
import { mapDomainErrorToHttp } from '@/core/services/openapi-shared';
import type { ActiveActorProfileDto } from '@/iam/application/queries';
import type {
  CustomerSessionClaims,
  PlatformStaffSessionClaims,
  PosStaffSessionClaims,
} from '@/iam/domain/auth-actor';
import { resolvePosHostBrandHandle } from '@/iam/domain/device-pairing';
import { AppUserTokenService, PosTokenService } from '@/iam/infrastructure/pos-token-service';

/**
 * HTTP adapter for authentication, shift session issuance, branch switching,
 * and active actor introspection across POS staff, customers, and platform admins.
 */
export class IamAuthController {
  private readonly posTokenService = new PosTokenService();
  private readonly appUserTokenService = new AppUserTokenService();
  private readonly commandBus: CommandBus;
  private readonly queryBus: QueryBus;
  private readonly request: RequestContext;

  constructor(commandBus: CommandBus, queryBus: QueryBus, request: RequestContext) {
    this.commandBus = commandBus;
    this.queryBus = queryBus;
    this.request = request;
  }

  /**
   * Authenticates a customer via mobile phone number in non-production environments
   * and issues a CUSTOMER-scoped Bearer JWT.
   */
  async loginCustomerPhone(
    c: Context<AppEnv>,
    body: {
      phoneNumber: string;
      name?: string;
    },
  ) {
    const result = await this.commandBus.dispatch<Result<CustomerSessionClaims, DomainError>>(
      'LoginCustomerPhone',
      body,
    );
    if (!result.ok) return mapDomainErrorToHttp(c, result.error);

    const token = await this.appUserTokenService.issueUserToken({
      userId: result.value.customerId,
      actorSource: 'CUSTOMER',
      email: `${result.value.phoneNumber.replace(/[^0-9]/g, '')}@phone.foodapp.local`,
      name: result.value.name,
    });
    return c.json(
      {
        success: true as const,
        token,
        customer: {
          ...result.value,
          permissions: [
            ...result.value.permissions,
          ],
        },
      },
      200,
    );
  }

  /**
   * Authenticates a platform-provisioned PLATFORM_ADMIN user and issues an
   * elevated PLATFORM_STAFF Bearer JWT.
   */
  async loginPlatformAdmin(
    c: Context<AppEnv>,
    body: {
      email: string;
      password: string;
    },
  ) {
    const result = await this.commandBus.dispatch<Result<PlatformStaffSessionClaims, DomainError>>(
      'LoginPlatformAdmin',
      body,
    );
    if (!result.ok) return mapDomainErrorToHttp(c, result.error);

    const token = await this.appUserTokenService.issueUserToken({
      userId: result.value.platformStaffId,
      actorSource: 'PLATFORM_STAFF',
      email: result.value.email,
      name: result.value.name,
    });
    return c.json(
      {
        success: true as const,
        token,
        admin: {
          ...result.value,
          permissions: [
            ...result.value.permissions,
          ],
        },
      },
      200,
    );
  }

  /**
   * Authenticates POS staff credentials against the tenant resolved from the
   * `pos-{brandHandle}` host subdomain (or explicit fallback handle) and sets
   * an HttpOnly 12-hour `pos_staff_token` shift cookie.
   */
  async loginPosStaff(
    c: Context<AppEnv>,
    body: {
      brandHandle?: string;
      identifier?: string;
      email?: string;
      password: string;
      branchId?: string;
    },
  ) {
    const hostHeader = c.req.header('x-forwarded-host') ?? c.req.header('host') ?? null;
    const hostHandle = resolvePosHostBrandHandle(hostHeader);
    const resolvedBrandHandle = hostHandle ?? body.brandHandle?.trim().toLowerCase();

    if (!resolvedBrandHandle) {
      return c.json(
        {
          code: 'MISSING_TENANT',
          error: 'POS subdomain (pos-{brand}.localhost) or brandHandle is required.',
        },
        400,
      );
    }

    if (hostHandle && body.brandHandle && hostHandle !== body.brandHandle.trim().toLowerCase()) {
      return c.json(
        {
          code: 'TENANT_MISMATCH',
          error: 'Requested brandHandle does not match the POS subdomain.',
        },
        403,
      );
    }

    const result = await this.commandBus.dispatch<Result<PosStaffSessionClaims, DomainError>>(
      'LoginPosStaff',
      {
        ...body,
        brandHandle: resolvedBrandHandle,
      },
    );
    if (!result.ok) return mapDomainErrorToHttp(c, result.error);

    const token = await this.posTokenService.issueShiftSession(c, result.value);
    return c.json(
      {
        success: true as const,
        token,
        staff: {
          ...result.value,
          permissions: [
            ...result.value.permissions,
          ],
          assignedBranches: [
            ...result.value.assignedBranches,
          ],
        },
      },
      200,
    );
  }

  /**
   * Rotates the active `branchId` on the current POS shift session and refreshes
   * branch-scoped PBAC permissions in the issued shift cookie.
   */
  async switchPosBranch(
    c: Context<AppEnv>,
    body: {
      targetBranchId: string;
    },
  ) {
    const result = await this.commandBus.dispatch<Result<PosStaffSessionClaims, DomainError>>(
      'SwitchPosBranch',
      body,
    );
    if (!result.ok) return mapDomainErrorToHttp(c, result.error);

    const token = await this.posTokenService.issueShiftSession(c, result.value);
    return c.json(
      {
        success: true as const,
        token,
        staff: {
          ...result.value,
          permissions: [
            ...result.value.permissions,
          ],
          assignedBranches: [
            ...result.value.assignedBranches,
          ],
        },
      },
      200,
    );
  }

  /**
   * Clears the HttpOnly POS staff shift session cookie.
   */
  logoutPosStaff(c: Context<AppEnv>) {
    this.posTokenService.clearShiftSession(c);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  /**
   * Returns the resolved actor profile, active tenant/branch context, and live permissions.
   */
  async getCurrentActor(c: Context<AppEnv>) {
    const profile = await this.queryBus.ask<ActiveActorProfileDto | null>('GetCurrentActor', {});
    if (!profile) {
      return c.json(
        {
          error: 'Not authenticated',
        },
        401,
      );
    }

    return c.json(
      {
        actor: {
          ...profile,
          roleId: this.request.roleId,
          permissions: [
            ...this.request.permissions,
          ],
        },
      },
      200,
    );
  }
}
