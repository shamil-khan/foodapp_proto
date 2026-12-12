import type { OpenAPIHono } from '@hono/zod-openapi';
import type { AppEnv } from '@/container';
import { AuthPolicy, guard } from '@/core/services/auth-guards';
import {
  createDeviceProvisioningRequestRoute,
  devPairPosDeviceRoute,
  fulfillDeviceProvisioningRequestRoute,
  getPosDeviceContextRoute,
  listBranchDevicesRoute,
  listDeviceProvisioningRequestsRoute,
  loginPosPinRoute,
  requestDevicePairingRoute,
  revokePosDeviceRoute,
  setStaffPinRoute,
  unpairCurrentPosDeviceRoute,
  verifyDevicePairingOtpRoute,
} from '@/iam/services/pos-device-schemas';

export function mountPosDeviceRoutes(router: OpenAPIHono<AppEnv>): void {
  // Public terminal gate & pairing bootstrap endpoints (accessible before staff shift login)
  router.openapi(getPosDeviceContextRoute, (c) =>
    c.var.di.get('posDeviceController').getDeviceContext(c),
  );
  router.openapi(requestDevicePairingRoute, (c) =>
    c.var.di.get('posDeviceController').requestDevicePairing(c, c.req.valid('json')),
  );
  router.openapi(verifyDevicePairingOtpRoute, (c) =>
    c.var.di.get('posDeviceController').verifyDevicePairingOtp(c, c.req.valid('json')),
  );
  // Non-production dev/E2E shortcut (mounted before /pos/devices/* manager guard)
  router.openapi(devPairPosDeviceRoute, (c) =>
    c.var.di.get('posDeviceController').devPairDevice(c, c.req.valid('json')),
  );
  router.post('/pos/device/unpair', guard(AuthPolicy.permission('pos:devices:pair')));
  router.openapi(unpairCurrentPosDeviceRoute, (c) =>
    c.var.di.get('posDeviceController').unpairCurrentDevice(c),
  );
  router.openapi(loginPosPinRoute, (c) =>
    c.var.di.get('posDeviceController').loginPosPin(c, c.req.valid('json')),
  );

  // Self-PIN setup or manager PIN reset (Handler enforces staff:manage for non-self targets)
  router.patch('/pos/staff/:staffId/pin', guard(AuthPolicy.posStaff()));
  router.openapi(setStaffPinRoute, (c) =>
    c.var.di.get('posDeviceController').setStaffPin(c, c.req.valid('param'), c.req.valid('json')),
  );

  // Branch terminal management (requires pos:devices:pair)
  router.use('/pos/devices', guard(AuthPolicy.permission('pos:devices:pair')));
  router.post('/pos/devices/:deviceId/revoke', guard(AuthPolicy.permission('pos:devices:pair')));
  router.openapi(listBranchDevicesRoute, (c) =>
    c.var.di.get('posDeviceController').listBranchDevices(c, c.req.valid('query')),
  );
  router.openapi(revokePosDeviceRoute, (c) =>
    c.var.di.get('posDeviceController').revokePosDevice(c, c.req.valid('param')),
  );

  // Hardware pre-provisioning request & platform admin fulfillment
  router.post(
    '/pos/device-provisioning-requests',
    guard(AuthPolicy.permission('pos:devices:pair')),
  );
  router.get(
    '/pos/device-provisioning-requests',
    guard(AuthPolicy.tenantOrElevatedPermission('platform:devices:provision', 'pos:devices:pair')),
  );
  router.openapi(createDeviceProvisioningRequestRoute, (c) =>
    c.var.di.get('posDeviceController').createDeviceProvisioningRequest(c, c.req.valid('json')),
  );
  router.openapi(listDeviceProvisioningRequestsRoute, (c) =>
    c.var.di.get('posDeviceController').listDeviceProvisioningRequests(c, c.req.valid('query')),
  );

  router.post(
    '/admin/device-provisioning-requests/:requestId/fulfill',
    guard(AuthPolicy.permission('platform:devices:provision')),
  );
  router.openapi(fulfillDeviceProvisioningRequestRoute, (c) =>
    c.var.di
      .get('posDeviceController')
      .fulfillDeviceProvisioningRequest(c, c.req.valid('param'), c.req.valid('json')),
  );
}
