import type { Permission, PlatformSupportScope } from '@foodapp/db';
import type { MiddlewareHandler } from 'hono';
import { createMiddleware } from 'hono/factory';
import type { AppEnv, RequestContext } from '@/container';
import type { SupportTicketGrant } from '@/support/domain/support-ticket';
import { isValidPlatformSupportScope } from '@/support/domain/support-ticket';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function extractTargetResourceId(path: string): string | undefined {
  const segments = path.split('/').filter(Boolean);
  for (let i = segments.length - 1; i >= 0; i -= 1) {
    const seg = segments[i];
    if (seg && UUID_PATTERN.test(seg)) {
      return seg;
    }
  }
  return undefined;
}

// Mutates request scope in-place without spread operators to bind brandId, optional branchId, and granted support permission
function applyGrantedSupportScope(request: RequestContext, grant: SupportTicketGrant): void {
  const nextPermissions: Permission[] = Array.from(request.permissions);
  if (!nextPermissions.includes(grant.scopePermission)) {
    nextPermissions.push(grant.scopePermission);
  }

  Object.assign(request, {
    brandId: grant.brandId,
    branchId: grant.branchId ?? request.branchId,
    permissions: nextPermissions,
  });
}

// Elevates PLATFORM_STAFF requests carrying X-Support-Ticket-Id after validating & auditing the JIT ticket
export function supportElevationMiddleware(): MiddlewareHandler<AppEnv> {
  return createMiddleware<AppEnv>(async (c, next) => {
    const ticketId = c.req.header('X-Support-Ticket-Id')?.trim();
    if (!ticketId) {
      await next();
      return;
    }

    const request = c.var.di.get('request');
    if (request.actorSource !== 'PLATFORM_STAFF') {
      return c.json(
        {
          code: 'SUPPORT_TICKET_FORBIDDEN',
          error: 'Only authenticated PLATFORM_STAFF users may present X-Support-Ticket-Id.',
        },
        403,
      );
    }

    const requiredScopeHeader = c.req.header('X-Support-Scope')?.trim();
    let requiredScope: PlatformSupportScope | undefined;
    if (requiredScopeHeader) {
      if (!isValidPlatformSupportScope(requiredScopeHeader)) {
        return c.json(
          {
            code: 'INVALID_SUPPORT_SCOPE',
            error: 'Unrecognized X-Support-Scope header value.',
          },
          400,
        );
      }
      requiredScope = requiredScopeHeader;
    }

    const supportAccess = c.var.di.get('supportAccessPort');
    const decision = await supportAccess.validateAndAuditTicket({
      ticketId,
      platformUserId: request.actorId,
      requiredScope,
      expectedBrandId:
        c.req.header('X-Support-Brand-Id')?.trim() || c.req.query('brandId')?.trim() || undefined,
      expectedBranchId:
        c.req.header('X-Support-Branch-Id')?.trim() || c.req.query('branchId')?.trim() || undefined,
      httpMethod: c.req.method,
      httpPath: c.req.path,
      targetResourceId: extractTargetResourceId(c.req.path),
    });

    if (!decision.ok) {
      return c.json(
        {
          code: decision.error.code,
          error: decision.error.message,
        },
        decision.error.statusCode as 403 | 404,
      );
    }

    applyGrantedSupportScope(request, decision.value);
    await next();
  });
}
