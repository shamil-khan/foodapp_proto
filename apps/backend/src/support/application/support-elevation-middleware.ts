import type { Permission } from '@foodapp/db';
import type { MiddlewareHandler } from 'hono';
import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '@/container';

/**
 * Support-context Hono middleware registered globally on `/api/*` via `supportModule.middlewares()`.
 * Runs immediately after `createInitDiScope` (`iam`) and before any route-level `guard(...)`.
 *
 * Lifecycle & Security Invariants:
 * 1. Fast no-op when `X-Support-Ticket-Id` is absent or `request.actorSource !== 'PLATFORM_STAFF'`.
 * 2. Validates the ticket against `SupportTicketRepository` (must be `APPROVED`, unexpired,
 *    assigned to `request.actorId`, and persisted into `SupportAccessAuditLog`).
 * 3. Elevates the request-scoped `RequestContext` in-place by setting `restaurantId`, optional
 *    `branchId`, and appending `grant.scopePermission` to `request.permissions`.
 * 4. Downstream route guards (`AuthPolicy.tenantOrElevatedPermission`), `AuthorizationPolicy`,
 *    and `ScopedRepository` enforce tenant/branch boundaries uniformly without knowing anything
 *    about support tickets.
 *
 * Microservice extraction strategy:
 * When `support` is extracted into a standalone service, replace this in-process middleware
 * with an API Gateway `ext_authz` check (or short-lived signed JWT issued by `support`) that
 * populates the exact same `restaurantId`, `branchId`, and `permissions` claims on `RequestContext`.
 */
export function supportElevationMiddleware(): MiddlewareHandler<AppEnv> {
  return createMiddleware<AppEnv>(async (c, next) => {
    const ticketId = c.req.header('X-Support-Ticket-Id')?.trim();
    if (!ticketId) {
      await next();
      return;
    }

    const request = c.var.di.get('request');
    if (request.actorSource !== 'PLATFORM_STAFF') {
      await next();
      return;
    }

    const grantRes = await c.var.di.get('supportTicketRepository').validateAndAuditTicket({
      ticketId,
      platformUserId: request.actorId,
      httpMethod: c.req.method,
      httpPath: c.req.path,
    });

    if (!grantRes.ok) {
      return c.json(
        {
          code: grantRes.error.code,
          error: grantRes.error.message,
        },
        grantRes.error.statusCode === 404 ? 404 : 403,
      );
    }

    const grant = grantRes.value;
    Object.assign(request, {
      restaurantId: grant.restaurantId,
      branchId: grant.branchId ?? request.branchId,
      permissions: [
        ...request.permissions,
        grant.scopePermission as Permission,
      ],
    });

    await next();
  });
}
