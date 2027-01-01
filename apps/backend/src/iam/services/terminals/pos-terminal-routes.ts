import type { OpenAPIHono } from '@hono/zod-openapi';
import type { AppEnv } from '@/container';
import { AuthPolicy, guard } from '@/core/services/auth-guards';
import {
  checkStationAvailabilityRoute,
  devPairPosDeviceRoute,
  forceUnpairPosTerminalRoute,
  getPosDeviceContextRoute,
  loginPosPinRoute,
  requestDevicePairingRoute,
  setStaffPinRoute,
  unpairCurrentPosDeviceRoute,
  verifyDevicePairingOtpRoute,
} from '@/iam/services/terminals/pos-terminal-pairing-schemas';
import {
  createDeviceProvisioningRequestRoute,
  fulfillDeviceProvisioningRequestRoute,
  listBranchDevicesRoute,
  listDeviceProvisioningRequestsRoute,
  revokePosDeviceRoute,
} from '@/iam/services/terminals/pos-terminal-request-schemas';

// Mounts POS terminal device gate, OTP pairing, fast PIN login, and hardware provisioning routes
export function mountPosTerminalRoutes(router: OpenAPIHono<AppEnv>): void {
  router.openapi(getPosDeviceContextRoute, (c) =>
    c.var.di.get('posTerminalController').getDeviceContext(c),
  );
  router.openapi(checkStationAvailabilityRoute, (c) =>
    c.var.di.get('posTerminalController').checkStationAvailability(c, c.req.valid('query')),
  );
  router.openapi(requestDevicePairingRoute, (c) =>
    c.var.di.get('posTerminalController').requestDevicePairing(c, c.req.valid('json')),
  );
  router.openapi(verifyDevicePairingOtpRoute, (c) =>
    c.var.di.get('posTerminalController').verifyDevicePairingOtp(c, c.req.valid('json')),
  );
  router.openapi(devPairPosDeviceRoute, (c) =>
    c.var.di.get('posTerminalController').devPairDevice(c, c.req.valid('json')),
  );

  router.post('/pos/device/unpair', guard(AuthPolicy.permission('pos:terminal:unpair')));
  router.post(
    '/pos/device/:deviceId/force-unpair',
    guard(AuthPolicy.permission('pos:terminal:force-unpair')),
  );
  router.openapi(unpairCurrentPosDeviceRoute, (c) =>
    c.var.di.get('posTerminalController').unpairCurrentDevice(c),
  );
  router.openapi(forceUnpairPosTerminalRoute, (c) =>
    c.var.di
      .get('posTerminalController')
      .forceUnpairPosTerminal(c, c.req.valid('param'), c.req.valid('json')),
  );
  router.openapi(loginPosPinRoute, (c) =>
    c.var.di.get('posTerminalController').loginPosPin(c, c.req.valid('json')),
  );

  router.patch('/pos/staff/:staffId/pin', guard(AuthPolicy.posStaff()));
  router.openapi(setStaffPinRoute, (c) =>
    c.var.di.get('posTerminalController').setStaffPin(c, c.req.valid('param'), c.req.valid('json')),
  );

  router.use('/pos/devices*', guard(AuthPolicy.moduleEnabled('TEAM_POS')));
  router.use('/pos/device-provisioning-requests*', guard(AuthPolicy.moduleEnabled('TEAM_POS')));
  router.use('/pos/devices', guard(AuthPolicy.permission('pos:terminal:read')));
  router.post('/pos/devices/:deviceId/revoke', guard(AuthPolicy.permission('pos:terminal:revoke')));
  router.openapi(listBranchDevicesRoute, (c) =>
    c.var.di.get('posTerminalController').listBranchDevices(c, c.req.valid('query')),
  );
  router.openapi(revokePosDeviceRoute, (c) =>
    c.var.di.get('posTerminalController').revokePosDevice(c, c.req.valid('param')),
  );

  router.post(
    '/pos/device-provisioning-requests',
    guard(AuthPolicy.permission('pos:terminal:pair')),
  );
  router.get(
    '/pos/device-provisioning-requests',
    guard(AuthPolicy.brandOrElevatedPermission('platform:terminal:create', 'pos:terminal:read')),
  );
  router.openapi(createDeviceProvisioningRequestRoute, (c) =>
    c.var.di.get('posTerminalController').createDeviceProvisioningRequest(c, c.req.valid('json')),
  );
  router.openapi(listDeviceProvisioningRequestsRoute, (c) =>
    c.var.di.get('posTerminalController').listDeviceProvisioningRequests(c, c.req.valid('query')),
  );

  router.post(
    '/admin/device-provisioning-requests/:requestId/fulfill',
    guard(AuthPolicy.permission('platform:terminal:create')),
  );
  router.openapi(fulfillDeviceProvisioningRequestRoute, (c) =>
    c.var.di
      .get('posTerminalController')
      .fulfillDeviceProvisioningRequest(c, c.req.valid('param'), c.req.valid('json')),
  );
}
