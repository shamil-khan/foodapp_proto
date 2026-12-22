import type { Pool, PoolClient, QueryResultRow } from 'pg';
import type { CompiledQuery } from './sql-builder.ts';

// Read-only database query port injected into CQRS ReadRepositories
export interface DbReader {
  queryOne<TResult>(query: CompiledQuery<TResult>): Promise<TResult | null>;
  queryMany<TResult>(query: CompiledQuery<TResult>): Promise<TResult[]>;
  exists(query: CompiledQuery<unknown>): Promise<boolean>;
}

// Transactional or standalone write/read database executor
export interface DbExecutor extends DbReader {
  execute(query: CompiledQuery<unknown>): Promise<number>;
  executeRaw(sql: string, params?: readonly unknown[]): Promise<number>;
}

// Unit of Work abstraction guaranteeing atomic BEGIN/COMMIT/ROLLBACK boundaries
export interface UnitOfWork extends DbExecutor {
  transaction<T>(work: (tx: DbExecutor) => Promise<T>): Promise<T>;
}

type QueryRunner = Pick<Pool, 'query'> | Pick<PoolClient, 'query'>;

// Executes compiled queries against either a connection Pool or a checked-out PoolClient
class PgQueryExecutor implements DbExecutor {
  protected readonly runner: QueryRunner;

  constructor(runner: QueryRunner) {
    this.runner = runner;
  }

  // Returns the first matching row or null
  async queryOne<TResult>(query: CompiledQuery<TResult>): Promise<TResult | null> {
    const res = await this.runner.query<TResult & QueryResultRow>(
      query.text,
      Array.from(query.params),
    );
    return res.rows[0] ?? null;
  }

  // Returns all matching rows as a typed array
  async queryMany<TResult>(query: CompiledQuery<TResult>): Promise<TResult[]> {
    const res = await this.runner.query<TResult & QueryResultRow>(
      query.text,
      Array.from(query.params),
    );
    return res.rows;
  }

  // Returns true when at least one row matches the query
  async exists(query: CompiledQuery<unknown>): Promise<boolean> {
    const res = await this.runner.query(query.text, Array.from(query.params));
    return (res.rowCount ?? res.rows.length) > 0;
  }

  // Executes a compiled INSERT/UPDATE/DELETE and returns the affected row count
  async execute(query: CompiledQuery<unknown>): Promise<number> {
    const res = await this.runner.query(query.text, Array.from(query.params));
    return res.rowCount ?? 0;
  }

  // Executes parameterized raw SQL (e.g., advisory locks or saga compensations)
  async executeRaw(sql: string, params: readonly unknown[] = []): Promise<number> {
    const res = await this.runner.query(sql, Array.from(params));
    return res.rowCount ?? 0;
  }
}

// Standalone read-only wrapper over the PostgreSQL connection pool
export class PgDbReader implements DbReader {
  private readonly executor: PgQueryExecutor;

  constructor(pool: Pool) {
    this.executor = new PgQueryExecutor(pool);
  }

  queryOne<TResult>(query: CompiledQuery<TResult>): Promise<TResult | null> {
    return this.executor.queryOne(query);
  }

  queryMany<TResult>(query: CompiledQuery<TResult>): Promise<TResult[]> {
    return this.executor.queryMany(query);
  }

  exists(query: CompiledQuery<unknown>): Promise<boolean> {
    return this.executor.exists(query);
  }
}

// PostgreSQL Unit of Work managing connection checkout and automatic rollback on failure
export class PgUnitOfWork extends PgQueryExecutor implements UnitOfWork {
  private readonly pool: Pool;

  constructor(pool: Pool) {
    super(pool);
    this.pool = pool;
  }

  // Checks out a single client, runs work inside BEGIN/COMMIT, and always releases the client
  async transaction<T>(work: (tx: DbExecutor) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const txExecutor = new PgQueryExecutor(client);
      const result = await work(txExecutor);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}
