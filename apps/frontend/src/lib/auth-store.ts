import type { Permission, PosStaffClaims } from '@/api/models.generated';
import { appStorage } from './storage';

export const ActorSource = {
  CUSTOMER: 'CUSTOMER',
  POS_STAFF: 'POS_STAFF',
  PLATFORM_STAFF: 'PLATFORM_STAFF',
} as const;

export type ActorSource = (typeof ActorSource)[keyof typeof ActorSource];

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
  brandId?: string;
  brandHandle?: string;
  currencyCode?: string;
  activeBranchId?: string;
  activeBranchKey?: string;
  roleId?: string;
  assignedBranches?: AssignedBranchSummary[];
  activeSupportTicketId?: string;
  activeSupportBrandId?: string;
}

export interface TerminalLock {
  isLocked: true;
  brandId: string;
  branchId: string;
  brandHandle: string;
  branchCount?: number;
  currencyCode?: string;
  mode: TerminalMode;
}

export interface LastPosContext {
  brandHandle: string;
  branchId?: string;
  branchCount?: number;
  mode: TerminalMode;
}

const SESSION_KEY = 'fapp_auth_session_v3';
const TERMINAL_LOCK_KEY = 'fapp_terminal_lock_v3';
const LAST_POS_CONTEXT_KEY = 'fapp_last_pos_context_v1';

let memorySession: AuthSession | null = null;
let memoryTerminalLock: TerminalLock | null = null;
let memoryLastPosContext: LastPosContext | null = null;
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
    const [rawSession, rawLock, rawLastPos] = await Promise.all([
      appStorage.getItem(SESSION_KEY),
      appStorage.getItem(TERMINAL_LOCK_KEY),
      appStorage.getItem(LAST_POS_CONTEXT_KEY),
    ]);

    memorySession = rawSession ? (JSON.parse(rawSession) as AuthSession) : null;
    memoryTerminalLock = rawLock ? (JSON.parse(rawLock) as TerminalLock) : null;
    memoryLastPosContext = rawLastPos ? (JSON.parse(rawLastPos) as LastPosContext) : null;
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

  getLastPosContext(): LastPosContext | null {
    return memoryLastPosContext;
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
    if (session.actorSource === ActorSource.POS_STAFF && session.brandHandle) {
      const nextLast: LastPosContext = {
        brandHandle: session.brandHandle,
        branchId: session.activeBranchId,
        branchCount: session.assignedBranches?.length ?? 1,
        mode: memoryTerminalLock?.mode ?? memoryLastPosContext?.mode ?? TerminalMode.POS,
      };
      memoryLastPosContext = nextLast;
      await appStorage.setItem(LAST_POS_CONTEXT_KEY, JSON.stringify(nextLast));
    }
    notifyListeners();
  },

  async setActiveSupportTicket(
    ticket: {
      ticketId: string;
      brandId: string;
    } | null,
  ): Promise<void> {
    if (!memorySession) return;
    const updated: AuthSession = {
      ...memorySession,
      activeSupportTicketId: ticket?.ticketId,
      activeSupportBrandId: ticket?.brandId,
    };
    await this.setSession(updated);
  },

  async clearSession(): Promise<void> {
    if (memorySession?.actorSource === ActorSource.POS_STAFF && memorySession.brandHandle) {
      const preserved: LastPosContext = {
        brandHandle: memorySession.brandHandle,
        branchId: memorySession.activeBranchId,
        branchCount: memorySession.assignedBranches?.length ?? 1,
        mode: memoryTerminalLock?.mode ?? memoryLastPosContext?.mode ?? TerminalMode.POS,
      };
      memoryLastPosContext = preserved;
      await appStorage.setItem(LAST_POS_CONTEXT_KEY, JSON.stringify(preserved));
    }
    memorySession = null;
    await appStorage.removeItem(SESSION_KEY);
    notifyListeners();
  },

  async lockTerminal(params: {
    brandId: string;
    branchId: string;
    brandHandle: string;
    branchCount?: number;
    currencyCode?: string;
    mode?: TerminalMode;
  }): Promise<void> {
    const mode = params.mode ?? TerminalMode.POS;
    const branchCount = params.branchCount ?? memorySession?.assignedBranches?.length ?? 1;
    const lock: TerminalLock = {
      isLocked: true,
      brandId: params.brandId,
      branchId: params.branchId,
      brandHandle: params.brandHandle,
      branchCount,
      currencyCode: params.currencyCode,
      mode,
    };
    const lastContext: LastPosContext = {
      brandHandle: params.brandHandle,
      branchId: params.branchId,
      branchCount,
      mode,
    };
    memoryTerminalLock = lock;
    memoryLastPosContext = lastContext;
    await Promise.all([
      appStorage.setItem(TERMINAL_LOCK_KEY, JSON.stringify(lock)),
      appStorage.setItem(LAST_POS_CONTEXT_KEY, JSON.stringify(lastContext)),
    ]);
    notifyListeners();
  },

  async unlockTerminal(): Promise<void> {
    memoryTerminalLock = null;
    await appStorage.removeItem(TERMINAL_LOCK_KEY);
    await this.clearSession();
  },
};
