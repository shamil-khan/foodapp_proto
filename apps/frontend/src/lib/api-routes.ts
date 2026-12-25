// Centralized OpenAPI endpoint path constants and TanStack Query key factories (Facade)
export const API_ROUTES = {
  AUTH: {
    ME: '/api/me',
    POS_LOGIN: '/api/pos/auth/login',
    POS_PIN_LOGIN: '/api/pos/auth/pin-login',
    POS_SWITCH_BRANCH: '/api/pos/auth/switch-branch',
    POS_LOGOUT: '/api/pos/auth/logout',
  },
  DEVICES: {
    CONTEXT: '/api/pos/device/context',
    PAIR_REQUEST: '/api/pos/device/pair/request',
    PAIR_VERIFY: '/api/pos/device/pair/verify',
    DEV_PAIR: '/api/pos/devices/dev-pair',
    UNPAIR: '/api/pos/device/unpair',
    STATION_AVAILABILITY: '/api/pos/devices/station-availability',
    LIST: '/api/pos/devices',
    REVOKE: '/api/pos/devices/{deviceId}/revoke',
    PROVISIONING_REQUESTS: '/api/pos/device-provisioning-requests',
  },
  TEAM_ROLES: {
    PERMISSIONS: '/api/pos/roles/permissions',
    ROLES: '/api/pos/roles',
    ROLE_BY_ID: '/api/pos/roles/{roleId}',
    STAFF: '/api/pos/staff',
    STAFF_BY_ID: '/api/pos/staff/{staffId}',
    STAFF_UPLOAD: '/api/pos/staff/upload',
    STAFF_BRANCH_ACCESS: '/api/pos/staff/{staffId}/branch-access',
    STAFF_SUSPEND: '/api/pos/staff/{staffId}/suspend',
    STAFF_REINSTATE: '/api/pos/staff/{staffId}/reinstate',
    STAFF_PIN: '/api/pos/staff/{staffId}/pin',
  },
} as const;

// Typed query key factory so cache reads and invalidations never drift
export const posTeamKeys = {
  all: [
    'pos-team',
  ] as const,
  permissions: () =>
    [
      ...posTeamKeys.all,
      'permissions',
    ] as const,
  roles: () =>
    [
      ...posTeamKeys.all,
      'roles',
    ] as const,
  staff: (includeSuspended = false) =>
    [
      ...posTeamKeys.all,
      'staff',
      includeSuspended,
    ] as const,
  devices: (branchId: string) =>
    [
      ...posTeamKeys.all,
      'devices',
      branchId,
    ] as const,
  provisioningRequests: () =>
    [
      ...posTeamKeys.all,
      'provisioning-requests',
    ] as const,
  stationAvailability: (brandHandle: string, branchId: string, stationNumber: string) =>
    [
      ...posTeamKeys.all,
      'station-availability',
      brandHandle,
      branchId,
      stationNumber,
    ] as const,
} as const;
