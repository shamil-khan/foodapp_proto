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
  listPosStaffRoute,
} from '@/iam/services/staff-roles/iam-staff-schemas';

// Mounts PBAC role management and POS staff provisioning/branch-access routes
export function mountIamStaffRoleRoutes(router: OpenAPIHono<AppEnv>): void {
  router.use('/pos/roles', guard(AuthPolicy.permission('staff:roles:manage')));
  router.use('/pos/roles/*', guard(AuthPolicy.permission('staff:roles:manage')));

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
  router.patch('/pos/staff/:staffId/branch-access', guard(AuthPolicy.permission('staff:manage')));

  router.openapi(listPosStaffRoute, (c) =>
    c.var.di.get('iamStaffRoleController').listPosStaff(c, c.req.valid('query')),
  );
  router.openapi(createPosStaffRoute, (c) =>
    c.var.di.get('iamStaffRoleController').createPosStaff(c, c.req.valid('json')),
  );
  router.openapi(assignStaffBranchAccessRoute, (c) =>
    c.var.di
      .get('iamStaffRoleController')
      .assignStaffBranchAccess(c, c.req.valid('param'), c.req.valid('json')),
  );
}
