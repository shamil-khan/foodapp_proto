// Stateful in-memory Redis test double for isolated unit tests
export class FakeRedisClient {
  public isOpen = true;
  private readonly store = new Map<string, string>();

  async connect(): Promise<this> {
    this.isOpen = true;
    return this;
  }

  async quit(): Promise<string> {
    this.isOpen = false;
    return 'OK';
  }

  async get(key: string): Promise<string | null> {
    return this.store.get(key) ?? null;
  }

  async set(
    key: string,
    value: string,
    options?: {
      readonly NX?: boolean;
      readonly EX?: number;
    },
  ): Promise<string | null> {
    if (options?.NX && this.store.has(key)) {
      return null;
    }
    this.store.set(key, value);
    return 'OK';
  }

  async getDel(key: string): Promise<string | null> {
    const existing = this.store.get(key) ?? null;
    this.store.delete(key);
    return existing;
  }

  async del(key: string | readonly string[]): Promise<number> {
    const keys = Array.isArray(key)
      ? key
      : [
          key,
        ];
    let deleted = 0;
    for (const k of keys) {
      if (this.store.delete(k)) {
        deleted += 1;
      }
    }
    return deleted;
  }

  async incr(key: string): Promise<number> {
    const next = Number(this.store.get(key) ?? '0') + 1;
    this.store.set(key, String(next));
    return next;
  }

  async expire(_key: string, _seconds: number): Promise<number> {
    return 1;
  }

  // Supports atomic compare-and-delete lock scripts (KEYS[1] == ARGV[1])
  async eval(
    _script: string,
    options: {
      readonly keys: readonly string[];
      readonly arguments: readonly string[];
    },
  ): Promise<number> {
    const key = options.keys[0] ?? '';
    const expectedToken = options.arguments[0] ?? '';
    if (this.store.get(key) === expectedToken) {
      this.store.delete(key);
      return 1;
    }
    return 0;
  }

  clear(): void {
    this.store.clear();
  }
}

export function createFakeRedis(): FakeRedisClient {
  return new FakeRedisClient();
}
