import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BOUNDED_CONTEXTS } from '@/container';
import {
  BRAND_PERMISSION_REGISTRY,
  BRAND_TYPE_MODULES,
  FEATURE_MODULE_KEYS,
} from '@/core/domain/shared-types';
import { buildRequestContext } from '../helpers/test-fixtures';
import { withScopedServices } from '../helpers/test-harness';

const srcDir = fileURLToPath(new URL('../../src', import.meta.url));
const CONTEXT_NAMES = [
  'brand',
  'iam',
  'support',
  'catalog',
  'loyalty',
  'billing',
  'orders',
] as const;

function collectTsFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, {
    withFileTypes: true,
  });
  const out: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectTsFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      out.push(full);
    }
  }
  return out;
}

function findForbiddenImports(dir: string, forbiddenContexts: readonly string[]): string[] {
  const violations: string[] = [];
  for (const file of collectTsFiles(dir)) {
    const content = fs.readFileSync(file, 'utf-8');
    const relFile = path.relative(srcDir, file);
    for (const other of forbiddenContexts) {
      const pattern = new RegExp(`from\\s+['"]@/${other}/`, 'g');
      if (pattern.test(content)) {
        violations.push(`${relFile} imports from @/${other}/`);
      }
    }
  }
  return violations;
}

describe('architecture.context-isolation — Zero Cross-Bounded-Context Imports & Modular DI', () => {
  it('enforces zero cross-context imports inside every bounded context and core/', () => {
    const violations: string[] = Array.from(
      findForbiddenImports(path.join(srcDir, 'core'), CONTEXT_NAMES),
    );

    for (const ctx of CONTEXT_NAMES) {
      const forbidden = CONTEXT_NAMES.filter((other) => other !== ctx);
      violations.push(...findForbiddenImports(path.join(srcDir, ctx), forbidden));
    }

    expect(violations).toEqual([]);
  });

  function checkDomainFilePurity(srcDir: string, ctx: string, file: string): string[] {
    const body = fs.readFileSync(file, 'utf-8');
    const rel = path.relative(srcDir, file);
    const out: string[] = [];
    if (/from\s+['"]@foodapp\/db['"]/.test(body)) {
      out.push(`${rel}: domain/** must not import @foodapp/db (use @/core/domain/shared-types)`);
    }
    if (/from\s+['"]node:crypto['"]/.test(body)) {
      out.push(`${rel}: domain/** must not import node:crypto (move to infrastructure/)`);
    }
    if (/process\.env/.test(body)) {
      out.push(`${rel}: domain/** must not read process.env`);
    }
    if (new RegExp(`from\\s+['"]@/${ctx}/(application|infrastructure|services)/`).test(body)) {
      out.push(`${rel}: domain/** must not import outer rings`);
    }
    return out;
  }

  function checkContextOnionRings(srcDir: string, ctx: string): string[] {
    const violations: string[] = [];
    for (const file of collectTsFiles(path.join(srcDir, ctx, 'domain'))) {
      violations.push(...checkDomainFilePurity(srcDir, ctx, file));
    }
    const outerRe = new RegExp(`from\\s+['"]@/${ctx}/(infrastructure|services)/`);
    for (const file of collectTsFiles(path.join(srcDir, ctx, 'application'))) {
      const body = fs.readFileSync(file, 'utf-8');
      if (/SyntheticEmail/.test(body)) {
        const rel = path.relative(srcDir, file);
        violations.push(
          `${rel}: application/** must not instantiate Value Objects directly (use domain factories/builders)`,
        );
      }
      if (outerRe.test(body)) {
        const rel = path.relative(srcDir, file);
        violations.push(
          `${rel}: application/** must depend on application/contracts/*, not infrastructure/ or services/`,
        );
      }
    }
    return violations;
  }

  function checkFileUbiquitousLanguage(
    srcDir: string,
    file: string,
    allowlist: ReadonlySet<string>,
  ): string[] {
    let scrubbed = fs.readFileSync(file, 'utf-8');
    for (const allowed of allowlist) {
      scrubbed = scrubbed.replaceAll(allowed, '');
    }
    const rel = path.relative(srcDir, file);
    const out: string[] = [];
    if (/Governance/.test(scrubbed)) {
      out.push(`${rel}: forbidden word "Governance" (use "Policy" per docs/data-dictionary.md)`);
    }
    if (/\bTenant\b/.test(scrubbed)) {
      out.push(
        `${rel}: forbidden word "Tenant" (use "Brand" / "BrandOwner" per docs/data-dictionary.md)`,
      );
    }
    if (/['"]OWNER['"]/.test(scrubbed)) {
      out.push(
        `${rel}: forbidden standalone "OWNER" literal (use BRAND_OWNER_ROLE_NAME / "BRAND_OWNER")`,
      );
    }
    return out;
  }

  it('enforces Strict 4-Ring Onion Architecture (domain <- application <- infrastructure <- services) on purified contexts', () => {
    // TODO(onion-refactor-all-contexts): Move each remaining context from LEGACY_PENDING_ONION_CONTEXTS
    // into STRICT_ONION_CONTEXTS once its domain/** has zero @foodapp/db, node:crypto, process.env,
    // or outer-ring imports, and its application/** uses application/contracts/* instead of infrastructure/*.
    const STRICT_ONION_CONTEXTS = [
      'iam',
    ] as const;
    const _LEGACY_PENDING_ONION_CONTEXTS = [
      'brand',
      'support',
      'catalog',
      'loyalty',
      'billing',
      'orders',
    ] as const;

    const ringViolations = STRICT_ONION_CONTEXTS.flatMap((ctx) =>
      checkContextOnionRings(srcDir, ctx),
    );
    expect(ringViolations).toEqual([]);
  });

  it('enforces Ubiquitous Language from docs/data-dictionary.md (no Governance, Tenant, or standalone OWNER in purified contexts)', () => {
    // TODO(ubiquitous-language-all-contexts): Expand STRICT_LANGUAGE_CONTEXTS to brand, support,
    // catalog, loyalty, billing, and orders as each context is purified.
    const STRICT_LANGUAGE_CONTEXTS = [
      'iam',
    ] as const;
    const legacyWireAllowlist = new Set([
      'MISSING_TENANT',
      'TENANT_MISMATCH',
      'TENANT_SUSPENDED',
      'TENANT_FORBIDDEN',
      'loyalty-governance',
    ]);

    const languageViolations = STRICT_LANGUAGE_CONTEXTS.flatMap((ctx) =>
      [
        'domain',
        path.join('application', 'contracts'),
      ].flatMap((sub) =>
        collectTsFiles(path.join(srcDir, ctx, sub)).flatMap((file) =>
          checkFileUbiquitousLanguage(srcDir, file, legacyWireAllowlist),
        ),
      ),
    );
    expect(languageViolations).toEqual([]);
  });

  it('forbids direct process.env reads outside apps/backend/src/config/env.ts', () => {
    const allowedEnvFile = path.join('config', 'env.ts');
    const envViolations: string[] = [];

    for (const file of collectTsFiles(srcDir)) {
      const rel = path.relative(srcDir, file);
      if (rel === allowedEnvFile) continue;
      const body = fs.readFileSync(file, 'utf-8');
      if (/process\.env/.test(body)) {
        envViolations.push(
          `${rel}: direct process.env access is forbidden (inject CORE_TOKENS.ENV or import env from @/config/env)`,
        );
      }
    }

    expect(envViolations).toEqual([]);
  });

  it('resolves all bounded context controllers and buses from rootContainer', async () => {
    expect(BOUNDED_CONTEXTS).toHaveLength(7);

    await withScopedServices(buildRequestContext(), async (scope) => {
      expect(scope.get('commandBus')).toBeDefined();
      expect(scope.get('queryBus')).toBeDefined();
      expect(scope.get('iamAuthController')).toBeDefined();
      expect(scope.get('iamStaffRoleController')).toBeDefined();
      expect(scope.get('customerIamController')).toBeDefined();
      expect(scope.get('posTerminalController')).toBeDefined();
      expect(scope.get('brandController')).toBeDefined();
      expect(scope.get('supportController')).toBeDefined();
      expect(scope.get('catalogController')).toBeDefined();
      expect(scope.get('loyaltyController')).toBeDefined();
      expect(scope.get('billingSettlementController')).toBeDefined();
      expect(scope.get('billingSubscriptionController')).toBeDefined();
      expect(scope.get('orderStorefrontController')).toBeDefined();
      expect(scope.get('orderPosController')).toBeDefined();
    });
  });

  it('verifies singleton lifetime for controllers & CQRS buses and isolated per-request lifetime for scoped handlers', async () => {
    const controllerKeys = [
      'iamAuthController',
      'iamStaffRoleController',
      'customerIamController',
      'posTerminalController',
      'brandController',
      'supportController',
      'catalogController',
      'loyaltyController',
      'billingSettlementController',
      'billingSubscriptionController',
      'orderStorefrontController',
      'orderPosController',
    ] as const;

    const firstSnapshot = new Map<string, unknown>();
    await withScopedServices(
      buildRequestContext({
        requestId: 'req-di-1',
      }),
      async (scope1) => {
        firstSnapshot.set('commandBus', scope1.get('commandBus'));
        firstSnapshot.set('queryBus', scope1.get('queryBus'));
        firstSnapshot.set('authz', scope1.get('authz'));
        for (const key of controllerKeys) {
          firstSnapshot.set(key, scope1.get(key));
        }
      },
    );

    await withScopedServices(
      buildRequestContext({
        requestId: 'req-di-2',
      }),
      async (scope2) => {
        expect(scope2.get('commandBus')).toBe(firstSnapshot.get('commandBus'));
        expect(scope2.get('queryBus')).toBe(firstSnapshot.get('queryBus'));
        expect(scope2.get('authz')).not.toBe(firstSnapshot.get('authz'));
        for (const key of controllerKeys) {
          expect(scope2.get(key)).toBe(firstSnapshot.get(key));
        }
      },
    );
  });

  it('forbids hardcoded raw SQL queries across apps/backend/src and apps/backend/tests (must use @foodapp/db SQL builders)', () => {
    const rawSqlPattern =
      /\b(?:SELECT\s+.+?\s+FROM|INSERT\s+INTO|UPDATE\s+"[A-Za-z]+"\s+SET|DELETE\s+FROM)\b/i;
    const backendRoot = path.resolve(__dirname, '../..');
    const selfFile = path.resolve(__filename);
    const unitMockSqlAssertions = new Set([
      'tests/unit/billing.event-handlers.spec.ts',
      'tests/unit/loyalty.event-handlers.spec.ts',
      'tests/unit/shared.unit-of-work-read-repo.spec.ts',
    ]);

    const filesToScan = [
      ...collectTsFiles(path.resolve(__dirname, '../../src')),
      ...collectTsFiles(path.resolve(__dirname, '../../tests')),
    ].filter((filePath) => {
      if (path.resolve(filePath) === selfFile) return false;
      const relPath = path.relative(backendRoot, filePath).split(path.sep).join('/');
      return !unitMockSqlAssertions.has(relPath);
    });

    const violations = filesToScan
      .filter((filePath) => rawSqlPattern.test(fs.readFileSync(filePath, 'utf8')))
      .map((filePath) => path.relative(backendRoot, filePath).split(path.sep).join('/'));

    expect(violations).toEqual([]);
  });

  it('enforces single canonical FEATURE_MODULE_KEYS alignment across BrandType plans, permissions, and backend adapters', () => {
    const canonicalSet = new Set<string>(FEATURE_MODULE_KEYS);
    expect(canonicalSet.has('LOYALTY')).toBe(true);

    const planModules = Object.entries(BRAND_TYPE_MODULES).flatMap(([brandType, modules]) =>
      modules.map((mod) => ({
        source: `BRAND_TYPE_MODULES.${brandType}`,
        mod,
      })),
    );
    for (const entry of planModules) {
      expect(canonicalSet.has(entry.mod), `Unknown module ${entry.mod} in ${entry.source}`).toBe(
        true,
      );
    }

    for (const [perm, def] of Object.entries(BRAND_PERMISSION_REGISTRY)) {
      expect(
        canonicalSet.has(def.moduleKey),
        `Unknown moduleKey ${def.moduleKey} on permission ${perm}`,
      ).toBe(true);
    }

    const duplicateListViolations = collectTsFiles(srcDir)
      .map((filePath) => ({
        rel: path.relative(srcDir, filePath).split(path.sep).join('/'),
        body: fs.readFileSync(filePath, 'utf8'),
      }))
      .filter(
        ({ rel, body }) =>
          rel !== 'core/domain/shared-types.ts' &&
          body.includes("'ORDERS_ONLINE'") &&
          body.includes("'ORDERS_DINE_IN'") &&
          body.includes("'CATALOG'"),
      )
      .map(({ rel }) => rel);

    expect(duplicateListViolations).toEqual([]);
  });
});
