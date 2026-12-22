import type { DbExecutor, UnitOfWork } from '@foodapp/db';

export interface FakeUowHandlers {
  readonly queryOne?: (compiled: { text: string; params?: unknown[] }) => Promise<unknown>;
  readonly queryMany?: (compiled: { text: string; params?: unknown[] }) => Promise<unknown[]>;
  readonly exists?: (compiled: { text: string; params?: unknown[] }) => Promise<boolean>;
  readonly execute?: (compiled: { text: string; params?: unknown[] }) => Promise<number>;
  readonly executeRaw?: (sql: string, params?: unknown[]) => Promise<number>;
}

// Lightweight in-memory UnitOfWork & DbExecutor stub for isolated unit tests
export function createFakeUnitOfWork(handlers: FakeUowHandlers = {}): UnitOfWork {
  const executor: DbExecutor = {
    queryOne: (handlers.queryOne ?? (async () => null)) as DbExecutor['queryOne'],
    queryMany: (handlers.queryMany ?? (async () => [])) as DbExecutor['queryMany'],
    exists: (handlers.exists ?? (async () => false)) as DbExecutor['exists'],
    execute: (handlers.execute ?? (async () => 1)) as DbExecutor['execute'],
    executeRaw: (handlers.executeRaw ?? (async () => 1)) as DbExecutor['executeRaw'],
  };

  return {
    ...executor,
    transaction: async <T>(work: (tx: DbExecutor) => Promise<T>): Promise<T> => work(executor),
  };
}
