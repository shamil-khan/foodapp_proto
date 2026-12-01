import type { Permission, PosStaffClaims } from '@/api/models.generated';
import { appStorage } from './storage';

export const ActorSource = {
  CUSTOMER: 'CUSTOMER',
  POS_STAFF: 'POS_STAFF',
  PLATFORM_STAFF: 'PLATFORM_STAFF',
} as const;

export type ActorSource = (typeof ActorSource)[keyof typeof ActorSource];

export const PosStaffRole = {
  OWNER: 'OWNER',
  ADMIN: 'ADMIN',
  MANAGER: 'MANAGER',
  ORDER_TAKER: 'ORDER_TAKER',
} as const;

export type PosStaffRole = (typeof PosStaffRole)[keyof typeof PosStaffRole];

export const TerminalMode = {
  POS: 'POS',
  KDS: 'KDS',
  KIOSK: 'KIOSK',
} as const;

export type TerminalMode = (typeof TerminalMode)[keyof typeof TerminalMode];

export type AssignedBranchSummary = PosStaffClaims['assignedBranches'][number];

export interface AuthSession {
  token: string;
  actorSource: ActorSource;
  actorId: string;
  name: string;
  email: string;
  phoneNumber?: string;
  role: string;
  permissions: Permission[];
  restaurantId?: string;
  brandHandle?: string;
  activeBranchId?: string;
  activeBranchKey?: string;
  roleId?: string;
  assignedBranches?: AssignedBranchSummary[];
  activeSupportTicketId?: string;
  activeSupportRestaurantId?: string;
}

export interface TerminalLock {
  isLocked: true;
  restaurantId: string;
  branchId: string;
  brandHandle: string;
  mode: TerminalMode;
}

const SESSION_KEY = 'fapp_auth_session_v2';
const TERMINAL_LOCK_KEY = 'fapp_terminal_lock_v2';

let memorySession: AuthSession | null = null;
let memoryTerminalLock: TerminalLock | null = null;
const listeners = new Set<() => void>();

function notifyListeners() {
  for (const listener of listeners) {
    listener();
  }
}

export const authStore = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },

  async hydrate(): Promise<{
    session: AuthSession | null;
    terminalLock: TerminalLock | null;
  }> {
    const [rawSession, rawLock] = await Promise.all([
      appStorage.getItem(SESSION_KEY),
      appStorage.getItem(TERMINAL_LOCK_KEY),
    ]);

    memorySession = rawSession ? (JSON.parse(rawSession) as AuthSession) : null;
    memoryTerminalLock = rawLock ? (JSON.parse(rawLock) as TerminalLock) : null;
    notifyListeners();

    return {
      session: memorySession,
      terminalLock: memoryTerminalLock,
    };
  },

  getSession(): AuthSession | null {
    return memorySession;
  },

  getTerminalLock(): TerminalLock | null {
    return memoryTerminalLock;
  },

  hasPermission(permission: Permission): boolean {
    if (!memorySession) return false;
    return memorySession.permissions.includes(permission);
  },

  hasAnyPermission(...permissions: readonly Permission[]): boolean {
    if (!memorySession) return false;
    return permissions.some((p) => memorySession?.permissions.includes(p));
  },

  async setSession(session: AuthSession): Promise<void> {
    memorySession = session;
    await appStorage.setItem(SESSION_KEY, JSON.stringify(session));
    notifyListeners();
  },

  async setActiveSupportTicket(
    ticket: {
      ticketId: string;
      restaurantId: string;
    } | null,
  ): Promise<void> {
    if (!memorySession) return;
    const updated: AuthSession = {
      ...memorySession,
      activeSupportTicketId: ticket?.ticketId,
      activeSupportRestaurantId: ticket?.restaurantId,
    };
    await this.setSession(updated);
  },

  async clearSession(): Promise<void> {
    memorySession = null;
    await appStorage.removeItem(SESSION_KEY);
    notifyListeners();
  },

  async lockTerminal(params: {
    restaurantId: string;
    branchId: string;
    brandHandle: string;
    mode?: TerminalMode;
  }): Promise<void> {
    const lock: TerminalLock = {
      isLocked: true,
      restaurantId: params.restaurantId,
      branchId: params.branchId,
      brandHandle: params.brandHandle,
      mode: params.mode ?? TerminalMode.POS,
    };
    memoryTerminalLock = lock;
    await appStorage.setItem(TERMINAL_LOCK_KEY, JSON.stringify(lock));
    notifyListeners();
  },

  async unlockTerminal(): Promise<void> {
    memoryTerminalLock = null;
    await appStorage.removeItem(TERMINAL_LOCK_KEY);
    await this.clearSession();
  },
};
