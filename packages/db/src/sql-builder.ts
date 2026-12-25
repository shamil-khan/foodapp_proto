// Parameterized SQL output produced by query builders for PgUnitOfWork and PgDbReader
export interface CompiledQuery<TResult = Record<string, unknown>> {
  readonly text: string;
  readonly params: unknown[];
  readonly _result: TResult;
}

// Structural contract satisfied by every generated table metadata object in schema.generated.ts
export interface AnyTable {
  readonly table: string;
  readonly cols: Record<string, string>;
  readonly _row?: unknown;
  readonly _insert?: unknown;
}

type RowOf<T extends AnyTable> = NonNullable<T['_row']>;

type InsertOf<T extends AnyTable> = NonNullable<T['_insert']>;

type ColKey<T extends AnyTable> = Extract<keyof T['cols'], string>;

type ColRef<T extends AnyTable> = T['cols'][ColKey<T>];

/**
 * Extracts the TypeScript property key from a quoted column reference (`'"brandId"'` -> `'brandId'`).
 */
type KeyFromColRef<T extends AnyTable, TRef extends ColRef<T>> = {
  [K in ColKey<T>]: T['cols'][K] extends TRef ? K : never;
}[ColKey<T>];

// Type-safe parameterized SELECT query builder supporting projection, filtering, sorting, and pagination
class SelectBuilder<T extends AnyTable, TSelected extends ColKey<T> = ColKey<T>> {
  private readonly meta: T;
  private selectedCols: ColRef<T>[] = [];
  private readonly conditions: string[] = [];
  private readonly params: unknown[] = [];
  private readonly orderClauses: string[] = [];
  private limitVal?: number;
  private offsetVal?: number;

  constructor(meta: T) {
    this.meta = meta;
  }

  // Narrows projected columns and updates the compiled result type via Pick<RowOf<T>, ...>
  select<TRef extends ColRef<T>>(
    columns: readonly TRef[],
  ): SelectBuilder<T, KeyFromColRef<T, TRef>> {
    const next = this as unknown as SelectBuilder<T, KeyFromColRef<T, TRef>>;
    next.selectedCols = Array.from(columns);
    return next;
  }

  // Appends an equality predicate (`"col" = $n`) with compile-time value type checking
  whereEq<TRef extends ColRef<T>>(colRef: TRef, value: RowOf<T>[KeyFromColRef<T, TRef>]): this {
    this.params.push(value);
    this.conditions.push(`${colRef} = $${this.params.length}`);
    return this;
  }

  // Appends an inequality predicate (`"col" <> $n`)
  whereNeq<TRef extends ColRef<T>>(colRef: TRef, value: RowOf<T>[KeyFromColRef<T, TRef>]): this {
    this.params.push(value);
    this.conditions.push(`${colRef} <> $${this.params.length}`);
    return this;
  }

  // Appends a strict greater-than predicate (`"col" > $n`) for cursor/version replay
  whereGt<TRef extends ColRef<T>>(colRef: TRef, value: RowOf<T>[KeyFromColRef<T, TRef>]): this {
    this.params.push(value);
    this.conditions.push(`${colRef} > $${this.params.length}`);
    return this;
  }

  // Appends a PostgreSQL array membership filter (`"col" = ANY($n)`), short-circuiting empty arrays safely
  whereIn<TRef extends ColRef<T>>(
    colRef: TRef,
    values: readonly RowOf<T>[KeyFromColRef<T, TRef>][],
  ): this {
    if (values.length === 0) {
      this.conditions.push('1 = 0');
      return this;
    }
    this.params.push(values);
    this.conditions.push(`${colRef} = ANY($${this.params.length})`);
    return this;
  }

  // Appends an `IS NULL` predicate
  whereNull(colRef: ColRef<T>): this {
    this.conditions.push(`${colRef} IS NULL`);
    return this;
  }

  // Appends an `IS NOT NULL` predicate
  whereNotNull(colRef: ColRef<T>): this {
    this.conditions.push(`${colRef} IS NOT NULL`);
    return this;
  }

  // Appends a case-insensitive pattern match (`"col" ILIKE $n`)
  whereILike(colRef: ColRef<T>, pattern: string): this {
    this.params.push(pattern);
    this.conditions.push(`${colRef} ILIKE $${this.params.length}`);
    return this;
  }

  // Filters out soft-deleted rows automatically when the table defines a `deletedAt` column
  activeOnly(): this {
    if ('deletedAt' in this.meta.cols) {
      this.conditions.push(`${this.meta.cols.deletedAt} IS NULL`);
    }
    return this;
  }

  // Appends an ORDER BY clause for deterministic result ordering
  orderBy(colRef: ColRef<T>, direction: 'ASC' | 'DESC' = 'ASC'): this {
    this.orderClauses.push(`${colRef} ${direction}`);
    return this;
  }

  // Sets a non-negative SQL OFFSET
  skip(offset: number): this {
    this.offsetVal = Math.max(0, Math.floor(offset));
    return this;
  }

  // Sets a positive SQL LIMIT (minimum 1)
  take(limit: number): this {
    this.limitVal = Math.max(1, Math.floor(limit));
    return this;
  }

  // Converts 1-based page/pageSize arguments into OFFSET and LIMIT clauses
  paginate(page: number, pageSize: number): this {
    const safePage = Math.max(1, Math.floor(page));
    const safeSize = Math.max(1, Math.floor(pageSize));
    return this.skip((safePage - 1) * safeSize).take(safeSize);
  }

  // Compiles accumulated clauses into a parameterized SQL statement
  compile(): CompiledQuery<Pick<RowOf<T>, TSelected>> {
    const colsSql =
      this.selectedCols.length > 0
        ? this.selectedCols.join(', ')
        : Object.values(this.meta.cols).join(', ');

    const parts = [
      `SELECT ${colsSql}`,
      `FROM ${this.meta.table}`,
    ];

    if (this.conditions.length > 0) {
      parts.push(`WHERE ${this.conditions.join(' AND ')}`);
    }
    if (this.orderClauses.length > 0) {
      parts.push(`ORDER BY ${this.orderClauses.join(', ')}`);
    }
    if (this.limitVal !== undefined) {
      this.params.push(this.limitVal);
      parts.push(`LIMIT $${this.params.length}`);
    }
    if (this.offsetVal !== undefined) {
      this.params.push(this.offsetVal);
      parts.push(`OFFSET $${this.params.length}`);
    }

    return {
      text: `${parts.join(' ')};`,
      params: this.params,
    } as CompiledQuery<Pick<RowOf<T>, TSelected>>;
  }
}

// Type-safe parameterized INSERT builder supporting single/multi-row values, ON CONFLICT, and RETURNING
class InsertBuilder<T extends AnyTable, TReturning extends ColKey<T> = never> {
  private readonly meta: T;
  private rowsList: InsertOf<T>[] = [];
  private returningCols: ColRef<T>[] = [];
  private conflictTarget?: ColRef<T> | readonly ColRef<T>[];

  constructor(meta: T) {
    this.meta = meta;
  }

  // Sets a single row payload to insert; undefined properties are omitted at compile time
  values(data: InsertOf<T>): this {
    this.rowsList = [
      data,
    ];
    return this;
  }

  // Sets multiple row payloads for a single parameterized batch INSERT statement
  valuesMany(rows: readonly InsertOf<T>[]): this {
    this.rowsList = Array.from(rows);
    return this;
  }

  // Configures idempotent conflict handling on a single column or composite unique target
  onConflictDoNothing(targetColRef: ColRef<T> | readonly ColRef<T>[]): this {
    this.conflictTarget = targetColRef;
    return this;
  }

  // Specifies columns to return from the inserted row(s)
  returning<TRef extends ColRef<T>>(
    columns: readonly TRef[],
  ): InsertBuilder<T, KeyFromColRef<T, TRef>> {
    const next = this as unknown as InsertBuilder<T, KeyFromColRef<T, TRef>>;
    next.returningCols = Array.from(columns);
    return next;
  }

  // Compiles the INSERT statement and binds non-undefined values to positional parameters
  compile(): CompiledQuery<Pick<RowOf<T>, TReturning>> {
    if (this.rowsList.length === 0) {
      throw new Error(
        `sqlInsert(${this.meta.table}) requires .values(...) or .valuesMany(...) before .compile()`,
      );
    }

    const firstRow = this.rowsList[0] as Record<string, unknown>;
    const activeKeys = Object.keys(firstRow).filter(
      (k) => firstRow[k] !== undefined,
    ) as ColKey<T>[];
    const colNames = activeKeys.map((k) => this.meta.cols[k]);
    const params: unknown[] = [];
    const valueTuples: string[] = [];

    for (const row of this.rowsList) {
      const record = row as Record<string, unknown>;
      const rowPlaceholders: string[] = [];
      for (const key of activeKeys) {
        params.push(record[key] ?? null);
        rowPlaceholders.push(`$${params.length}`);
      }
      valueTuples.push(`(${rowPlaceholders.join(', ')})`);
    }

    const parts = [
      `INSERT INTO ${this.meta.table} (${colNames.join(', ')})`,
      `VALUES ${valueTuples.join(', ')}`,
    ];

    if (this.conflictTarget) {
      const targetSql = Array.isArray(this.conflictTarget)
        ? this.conflictTarget.join(', ')
        : this.conflictTarget;
      parts.push(`ON CONFLICT (${targetSql}) DO NOTHING`);
    }

    if (this.returningCols.length > 0) {
      parts.push(`RETURNING ${this.returningCols.join(', ')}`);
    }

    return {
      text: `${parts.join(' ')};`,
      params: params,
    } as CompiledQuery<Pick<RowOf<T>, TReturning>>;
  }
}

// Type-safe parameterized UPDATE builder with optimistic concurrency and audit column helpers
class UpdateBuilder<T extends AnyTable> {
  private readonly meta: T;
  private setValues?: Partial<RowOf<T>>;
  private bumpVersion = false;
  private readonly conditions: string[] = [];
  private readonly params: unknown[] = [];

  constructor(meta: T) {
    this.meta = meta;
  }

  // Sets the column values to update; undefined properties are skipped at compile time
  set(data: Partial<RowOf<T>>): this {
    this.setValues = Object.assign({}, data);
    return this;
  }

  // Records `updatedBy` and increments `rowVersion` + refreshes `updatedAt` upon compilation
  withAuditBump(actorId: string): this {
    this.bumpVersion = true;
    this.setValues = Object.assign({}, this.setValues ?? {}, {
      updatedBy: actorId,
    }) as Partial<RowOf<T>>;
    return this;
  }

  // Appends an equality predicate (`"col" = $n`) to the WHERE clause
  whereEq<TRef extends ColRef<T>>(colRef: TRef, value: RowOf<T>[KeyFromColRef<T, TRef>]): this {
    this.params.push(value);
    this.conditions.push(`${colRef} = $${this.params.length}`);
    return this;
  }

  // Appends an `IS NULL` predicate (typically `"deletedAt" IS NULL`) to the WHERE clause
  whereNull(colRef: ColRef<T>): this {
    this.conditions.push(`${colRef} IS NULL`);
    return this;
  }

  // Compiles the UPDATE statement with positional SET and WHERE parameters
  compile(): CompiledQuery {
    if (!this.setValues) {
      throw new Error(`sqlUpdate(${this.meta.table}) requires .set(...) before .compile()`);
    }

    const entries = Object.entries(this.setValues).filter(([, v]) => v !== undefined);
    const setClauses: string[] = [];

    for (const [k, v] of entries) {
      this.params.push(v);
      setClauses.push(`${this.meta.cols[k as ColKey<T>]} = $${this.params.length}`);
    }

    if (this.bumpVersion && 'rowVersion' in this.meta.cols && 'updatedAt' in this.meta.cols) {
      setClauses.push(`${this.meta.cols.rowVersion} = ${this.meta.cols.rowVersion} + 1`);
      setClauses.push(`${this.meta.cols.updatedAt} = CURRENT_TIMESTAMP`);
    }

    const parts = [
      `UPDATE ${this.meta.table}`,
      `SET ${setClauses.join(', ')}`,
    ];

    if (this.conditions.length > 0) {
      parts.push(`WHERE ${this.conditions.join(' AND ')}`);
    }

    return {
      text: `${parts.join(' ')};`,
      params: this.params,
    } as CompiledQuery;
  }
}

// Type-safe parameterized hard-DELETE builder for saga compensations (requires at least one WHERE predicate)
class DeleteBuilder<T extends AnyTable> {
  private readonly meta: T;
  private readonly conditions: string[] = [];
  private readonly params: unknown[] = [];

  constructor(meta: T) {
    this.meta = meta;
  }

  // Appends an equality predicate (`"col" = $n`) to the WHERE clause
  whereEq<TRef extends ColRef<T>>(colRef: TRef, value: RowOf<T>[KeyFromColRef<T, TRef>]): this {
    this.params.push(value);
    this.conditions.push(`${colRef} = $${this.params.length}`);
    return this;
  }

  // Appends a PostgreSQL array membership predicate (`"col" = ANY($n)`), short-circuiting empty arrays safely
  whereIn<TRef extends ColRef<T>>(
    colRef: TRef,
    values: readonly RowOf<T>[KeyFromColRef<T, TRef>][],
  ): this {
    if (values.length === 0) {
      this.conditions.push('1 = 0');
      return this;
    }
    this.params.push(values);
    this.conditions.push(`${colRef} = ANY($${this.params.length})`);
    return this;
  }

  // Compiles a parameterized hard-DELETE statement and blocks un-scoped full-table deletes
  compile(): CompiledQuery {
    if (this.conditions.length === 0) {
      throw new Error(
        `sqlDelete(${this.meta.table}) requires at least one WHERE condition before .compile()`,
      );
    }

    return {
      text: `DELETE FROM ${this.meta.table} WHERE ${this.conditions.join(' AND ')};`,
      params: this.params,
    } as CompiledQuery;
  }
}

// Entrypoint factory for parameterized SELECT queries
export const sqlSelect = <T extends AnyTable>(meta: T) => new SelectBuilder(meta);

// Entrypoint factory for parameterized INSERT statements
export const sqlInsert = <T extends AnyTable>(meta: T) => new InsertBuilder(meta);

// Entrypoint factory for parameterized UPDATE statements
export const sqlUpdate = <T extends AnyTable>(meta: T) => new UpdateBuilder(meta);

// Entrypoint factory for parameterized hard-DELETE statements (used in saga compensations)
export const sqlDelete = <T extends AnyTable>(meta: T) => new DeleteBuilder(meta);

// Compiles or starts a soft-delete UPDATE setting deletedAt/deletedBy and bumping rowVersion
export function sqlSoftDelete<T extends AnyTable>(meta: T, actorId: string): UpdateBuilder<T>;

export function sqlSoftDelete<T extends AnyTable>(
  meta: T,
  id: string,
  actorId: string,
  expectedRowVersion?: number,
): CompiledQuery;

export function sqlSoftDelete<T extends AnyTable>(
  meta: T,
  idOrActorId: string,
  actorId?: string,
  expectedRowVersion?: number,
): UpdateBuilder<T> | CompiledQuery {
  const effectiveActor = actorId ?? idOrActorId;
  const builder = new UpdateBuilder(meta)
    .set({
      deletedAt: new Date(),
      deletedBy: effectiveActor,
    } as Partial<RowOf<T>>)
    .withAuditBump(effectiveActor)
    .whereNull(meta.cols.deletedAt as ColRef<T>);

  if (actorId === undefined) {
    return builder;
  }

  builder.whereEq(meta.cols.id as ColRef<T>, idOrActorId as RowOf<T>[KeyFromColRef<T, ColRef<T>>]);

  if (expectedRowVersion !== undefined) {
    builder.whereEq(
      meta.cols.rowVersion as ColRef<T>,
      expectedRowVersion as RowOf<T>[KeyFromColRef<T, ColRef<T>>],
    );
  }

  return builder.compile();
}
