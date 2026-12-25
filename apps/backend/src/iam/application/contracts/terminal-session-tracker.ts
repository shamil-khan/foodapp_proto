export interface ActiveTerminalStaffSession {
  readonly staffId: string;
  readonly fullName: string;
  readonly roleName: string;
  readonly staffCode: string | null;
  readonly signedInAt: string;
}

// Outbound contract for tracking and querying active staff shift sessions bound to POS terminals
export interface TerminalSessionTracker {
  recordSignIn(deviceId: string, session: ActiveTerminalStaffSession): Promise<void>;
  clearDevice(deviceId: string): Promise<void>;
  getForDevices(deviceIds: readonly string[]): Promise<Map<string, ActiveTerminalStaffSession>>;
}
