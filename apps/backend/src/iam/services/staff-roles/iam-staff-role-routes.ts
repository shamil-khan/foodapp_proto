import type { OpenAPIHono } from '@hono/zod-openapi';
import type { AppEnv } from '@/container';
import { AuthPolicy, guard } from '@/core/services/auth-guards';
import {
  createStaffRoleRoute,
  deleteStaffRoleRoute,
  listAssignablePermissionsRoute,
  listStaffRolesRoute,
  updateStaffRoleRoute,
} from '@/iam/services/staff-roles/iam-role-schemas';
import {
  assignStaffBranchAccessRoute,
  createPosStaffRoute,
  deleteStaffDocumentRoute,
  listPosStaffRoute,
  offboardPosStaffRoute,
  reinstatePosStaffRoute,
  suspendPosStaffRoute,
  updatePosStaffProfileRoute,
  uploadStaffDocumentRoute,
} from '@/iam/services/staff-roles/iam-staff-schemas';

// Mounts PBAC role management, staff profile/ID proof uploads, and branch-access routes
export function mountIamStaffRoleRoutes(router: OpenAPIHono<AppEnv>): void {
  router.use('/pos/roles*', guard(AuthPolicy.moduleEnabled('TEAM_POS')));
  router.use('/pos/staff*', guard(AuthPolicy.moduleEnabled('TEAM_POS')));

  router.get(
    '/pos/roles/permissions',
    guard(AuthPolicy.anyPermission('staff:role:read', 'staff:member:update')),
  );
  router.use(
    '/pos/roles',
    guard(AuthPolicy.anyPermission('staff:role:read', 'staff:member:update')),
  );
  router.post('/pos/roles', guard(AuthPolicy.permission('staff:role:create')));
  router.patch('/pos/roles/:roleId', guard(AuthPolicy.permission('staff:role:update')));
  router.delete('/pos/roles/:roleId', guard(AuthPolicy.permission('staff:role:delete')));

  router.openapi(listAssignablePermissionsRoute, (c) =>
    c.var.di.get('iamStaffRoleController').listAssignablePermissions(c),
  );
  router.openapi(listStaffRolesRoute, (c) =>
    c.var.di.get('iamStaffRoleController').listStaffRoles(c, c.req.valid('query')),
  );
  router.openapi(createStaffRoleRoute, (c) =>
    c.var.di.get('iamStaffRoleController').createStaffRole(c, c.req.valid('json')),
  );
  router.openapi(updateStaffRoleRoute, (c) =>
    c.var.di
      .get('iamStaffRoleController')
      .updateStaffRole(c, c.req.valid('param'), c.req.valid('json')),
  );
  router.openapi(deleteStaffRoleRoute, (c) =>
    c.var.di.get('iamStaffRoleController').deleteStaffRole(c, c.req.valid('param')),
  );

  router.get('/pos/staff', guard(AuthPolicy.permission('staff:member:read')));
  router.post('/pos/staff', guard(AuthPolicy.permission('staff:member:create')));
  router.post(
    '/pos/staff/upload',
    guard(AuthPolicy.anyPermission('staff:member:create', 'staff:member:update')),
  );
  router.delete('/pos/staff/upload', guard(AuthPolicy.posStaff()));
  router.patch('/pos/staff/:staffId', guard(AuthPolicy.posStaff()));
  router.patch(
    '/pos/staff/:staffId/branch-access',
    guard(AuthPolicy.permission('staff:member:update')),
  );
  // Enforces staff:member:suspend / staff:member:offboard for brand staff or elevated JIT support scope for platform staff
  router.post(
    '/pos/staff/:staffId/suspend',
    guard(
      AuthPolicy.brandOrElevatedPermission('platform:brand:status-update', 'staff:member:suspend'),
    ),
  );
  router.post(
    '/pos/staff/:staffId/reinstate',
    guard(
      AuthPolicy.brandOrElevatedPermission(
        'platform:brand:status-update',
        'staff:member:reinstate',
      ),
    ),
  );
  router.delete(
    '/pos/staff/:staffId',
    guard(
      AuthPolicy.brandOrElevatedPermission('platform:brand:status-update', 'staff:member:offboard'),
    ),
  );

  router.openapi(listPosStaffRoute, (c) =>
    c.var.di.get('iamStaffRoleController').listPosStaff(c, c.req.valid('query')),
  );
  router.openapi(createPosStaffRoute, (c) =>
    c.var.di.get('iamStaffRoleController').createPosStaff(c, c.req.valid('json')),
  );
  router.openapi(uploadStaffDocumentRoute, (c) =>
    c.var.di.get('iamStaffRoleController').uploadStaffDocument(c),
  );
  router.openapi(deleteStaffDocumentRoute, (c) =>
    c.var.di.get('iamStaffRoleController').deleteStaffDocument(c, c.req.valid('json')),
  );
  router.openapi(updatePosStaffProfileRoute, (c) =>
    c.var.di
      .get('iamStaffRoleController')
      .updatePosStaffProfile(c, c.req.valid('param'), c.req.valid('json')),
  );
  router.openapi(assignStaffBranchAccessRoute, (c) =>
    c.var.di
      .get('iamStaffRoleController')
      .assignStaffBranchAccess(c, c.req.valid('param'), c.req.valid('json')),
  );
  router.openapi(suspendPosStaffRoute, (c) =>
    c.var.di
      .get('iamStaffRoleController')
      .suspendPosStaff(c, c.req.valid('param'), c.req.valid('json')),
  );
  router.openapi(reinstatePosStaffRoute, (c) =>
    c.var.di
      .get('iamStaffRoleController')
      .reinstatePosStaff(c, c.req.valid('param'), c.req.valid('json')),
  );
  router.openapi(offboardPosStaffRoute, (c) =>
    c.var.di.get('iamStaffRoleController').offboardPosStaff(c, c.req.valid('param')),
  );
}
