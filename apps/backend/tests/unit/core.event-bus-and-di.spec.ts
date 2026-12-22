import { describe, expect, it } from 'vitest';
import { InMemoryEventBus } from '@/core/application/event-bus';
import {
  coreContainer,
  defineBoundedContext,
  installBoundedContextModule,
} from '@/core/di/core-container';
import { consumerScopedEventId } from '@/core/domain/domain-event';
import { CoreConfigurationError } from '@/core/errors';

describe('core.event-bus-and-di — EventBus Error Isolation, Idempotency Keys & Proxy Duplicate Token Guard', () => {
  it('isolates subscriber errors in InMemoryEventBus.publish so sibling listeners still execute', async () => {
    const bus = new InMemoryEventBus();
    const executed: string[] = [];

    bus.subscribe('OrderPlaced', async () => {
      executed.push('failing-listener');
      throw new Error('Simulated downstream failure');
    });
    bus.subscribe('OrderPlaced', async () => {
      executed.push('healthy-sibling-listener');
    });

    await expect(
      bus.publish([
        {
          eventId: 'evt-iso-1',
          aggregateId: 'agg-1',
          aggregateType: 'OrderAggregate',
          eventType: 'OrderPlaced',
          version: 1,
          occurredAt: new Date(),
          payload: {},
          metadata: {
            actorId: 'actor-1',
          },
        },
      ]),
    ).resolves.toBeUndefined();

    expect(executed).toEqual([
      'failing-listener',
      'healthy-sibling-listener',
    ]);
  });

  it('derives distinct, deterministic UUIDv4-formatted consumerScopedEventId values per consumer', () => {
    const baseEventId = '11111111-1111-4111-8111-111111111111';
    const claimA1 = consumerScopedEventId(baseEventId, 'ConsumerA');
    const claimA2 = consumerScopedEventId(baseEventId, 'ConsumerA');
    const claimB = consumerScopedEventId(baseEventId, 'ConsumerB');

    expect(claimA1).toBe(claimA2);
    expect(claimA1).not.toBe(claimB);
    expect(claimA1).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('detects duplicate DI tokens across bounded contexts including nested .use() slices', () => {
    const firstModule = defineBoundedContext({
      name: 'FirstContext',
      module: (container) =>
        container.use((sub) => sub.registerValue('sharedConflictToken', 'value-from-first')),
      commands: () => {},
      queries: () => {},
    });

    const collidingModule = defineBoundedContext({
      name: 'SecondContext',
      module: (container) => container.registerValue('sharedConflictToken', 'value-from-second'),
      commands: () => {},
      queries: () => {},
    });

    const withFirst = installBoundedContextModule(coreContainer as never, firstModule);

    expect(() => installBoundedContextModule(withFirst, collidingModule)).toThrowError(
      CoreConfigurationError,
    );
  });
});
