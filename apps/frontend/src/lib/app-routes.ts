// Centralized typed TanStack Router path registry to eliminate raw route string drift
export const APP_ROUTES = {
  PLATFORM: {
    HOME: '/platform',
    LOGIN: '/platform/login',
  },
  POS: {
    HOME: '/pos',
    LOGIN: '/pos/login',
    REGISTER: '/pos/register',
    ORDERS: '/pos/orders',
    KDS: '/pos/kds',
    KIOSK: '/pos/kiosk',
    BRANCHES: '/pos/branches',
    CATALOG: '/pos/catalog',
    BILLING: '/pos/billing',
    SUPPORT: '/pos/support',
    TEAM: {
      ROOT: '/pos/team',
      STAFF_NEW: '/pos/team/new',
      STAFF_DETAIL: '/pos/team/$staffId',
      ROLES: '/pos/team/roles',
      ROLE_NEW: '/pos/team/roles/new',
      ROLE_DETAIL: '/pos/team/roles/$roleId',
      TERMINALS: '/pos/team/terminals',
    },
  },
} as const;

export type PosStaticRoutePath =
  | typeof APP_ROUTES.POS.HOME
  | typeof APP_ROUTES.POS.LOGIN
  | typeof APP_ROUTES.POS.REGISTER
  | typeof APP_ROUTES.POS.ORDERS
  | typeof APP_ROUTES.POS.KDS
  | typeof APP_ROUTES.POS.KIOSK
  | typeof APP_ROUTES.POS.BRANCHES
  | typeof APP_ROUTES.POS.CATALOG
  | typeof APP_ROUTES.POS.BILLING
  | typeof APP_ROUTES.POS.SUPPORT
  | typeof APP_ROUTES.POS.TEAM.ROOT
  | typeof APP_ROUTES.POS.TEAM.STAFF_NEW
  | typeof APP_ROUTES.POS.TEAM.ROLES
  | typeof APP_ROUTES.POS.TEAM.ROLE_NEW
  | typeof APP_ROUTES.POS.TEAM.TERMINALS;
