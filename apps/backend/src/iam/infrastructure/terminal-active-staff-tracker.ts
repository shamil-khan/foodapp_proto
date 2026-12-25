import type { RedisClientType } from '@/core/di/core-tokens';
import type {
  ActiveTerminalStaffSession,
  TerminalSessionTracker,
} from '@/iam/application/contracts/terminal-session-tracker';

export type { ActiveTerminalStaffSession };

//TODO: need to revise move out via settings/policy
const SHIFT_SESSION_TTL_SECONDS = 12 * 60 * 60;

export class TerminalActiveStaffTracker implements TerminalSessionTracker {
  private readonly redis: RedisClientType;

  constructor(redis: RedisClientType) {
    this.redis = redis;
  }

  private key(deviceId: string): string {
    return `pos:device:active-staff:${deviceId}`;
  }

  private async ensureOpen(): Promise<void> {
    if (!this.redis.isOpen) {
      await this.redis.connect();
    }
  }

  async recordSignIn(deviceId: string, session: ActiveTerminalStaffSession): Promise<void> {
    await this.ensureOpen();
    await this.redis.set(this.key(deviceId), JSON.stringify(session), {
      EX: SHIFT_SESSION_TTL_SECONDS,
    });
  }

  async clearDevice(deviceId: string): Promise<void> {
    await this.ensureOpen();
    await this.redis.del(this.key(deviceId));
  }

  async getForDevices(
    deviceIds: readonly string[],
  ): Promise<Map<string, ActiveTerminalStaffSession>> {
    const result = new Map<string, ActiveTerminalStaffSession>();
    if (deviceIds.length === 0) return result;
    await this.ensureOpen();
    const keys = deviceIds.map((id) => this.key(id));
    const values = await this.redis.mGet(keys);
    for (let i = 0; i < deviceIds.length; i += 1) {
      const id = deviceIds[i];
      const raw = values[i];
      if (id && raw) {
        try {
          result.set(id, JSON.parse(raw) as ActiveTerminalStaffSession);
        } catch {
          // Ignore malformed Redis entry
        }
      }
    }
    return result;
  }
}
