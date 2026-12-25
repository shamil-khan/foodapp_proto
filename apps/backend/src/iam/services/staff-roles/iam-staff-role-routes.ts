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
  router.get(
    '/pos/roles/permissions',
    guard(AuthPolicy.anyPermission('staff:roles:manage', 'staff:manage')),
  );
  router.use('/pos/roles', guard(AuthPolicy.anyPermission('staff:roles:manage', 'staff:manage')));
  router.post('/pos/roles', guard(AuthPolicy.permission('staff:roles:manage')));
  router.patch('/pos/roles/:roleId', guard(AuthPolicy.permission('staff:roles:manage')));
  router.delete('/pos/roles/:roleId', guard(AuthPolicy.permission('staff:roles:manage')));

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

  router.use('/pos/staff', guard(AuthPolicy.permission('staff:manage')));
  router.post('/pos/staff/upload', guard(AuthPolicy.permission('staff:manage')));
  router.delete('/pos/staff/upload', guard(AuthPolicy.posStaff()));
  router.patch('/pos/staff/:staffId', guard(AuthPolicy.posStaff()));
  router.patch('/pos/staff/:staffId/branch-access', guard(AuthPolicy.permission('staff:manage')));
  // Allows POS staff with staff:manage or PLATFORM_STAFF; command handlers enforce rank & owner rules
  router.post(
    '/pos/staff/:staffId/suspend',
    guard(AuthPolicy.anyPermission('staff:manage', 'platform:brands:manage')),
  );
  router.post(
    '/pos/staff/:staffId/reinstate',
    guard(AuthPolicy.anyPermission('staff:manage', 'platform:brands:manage')),
  );
  router.delete(
    '/pos/staff/:staffId',
    guard(AuthPolicy.anyPermission('staff:manage', 'platform:brands:manage')),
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
