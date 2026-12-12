import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ANONYMOUS_ACTOR_ID } from '@foodapp/db';
import { describe, expect, it } from 'vitest';
import { BOUNDED_CONTEXTS, rootContainer } from '@/container';
import { AppLogger } from '@/logger';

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
    const violations: string[] = [
      ...findForbiddenImports(path.join(srcDir, 'core'), CONTEXT_NAMES),
    ];

    for (const ctx of CONTEXT_NAMES) {
      const forbidden = CONTEXT_NAMES.filter((other) => other !== ctx);
      violations.push(...findForbiddenImports(path.join(srcDir, ctx), forbidden));
    }

    expect(violations).toEqual([]);
  });

  it('resolves all bounded context controllers and buses from rootContainer', async () => {
    expect(BOUNDED_CONTEXTS).toHaveLength(7);

    const scope = rootContainer.createScope({
      request: {
        requestId: 'arch-test-1',
        actorId: ANONYMOUS_ACTOR_ID,
        actorSource: 'ANONYMOUS',
        permissions: [],
      },
      log: new AppLogger('arch-test-1'),
    });

    try {
      expect(scope.get('commandBus')).toBeDefined();
      expect(scope.get('queryBus')).toBeDefined();
      expect(scope.get('iamAuthController')).toBeDefined();
      expect(scope.get('iamStaffRoleController')).toBeDefined();
      expect(scope.get('customerIamController')).toBeDefined();
      expect(scope.get('posDeviceController')).toBeDefined();
      expect(scope.get('brandController')).toBeDefined();
      expect(scope.get('supportController')).toBeDefined();
      expect(scope.get('catalogController')).toBeDefined();
      expect(scope.get('loyaltyController')).toBeDefined();
      expect(scope.get('billingController')).toBeDefined();
      expect(scope.get('orderController')).toBeDefined();
    } finally {
      await scope.dispose();
    }
  });
});
