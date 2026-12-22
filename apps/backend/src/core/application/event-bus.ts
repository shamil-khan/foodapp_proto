import type { DomainEvent } from '@/core/domain/domain-event';
import { AppLogger } from '@/logger';

export type DomainEventHandler<TEvent extends DomainEvent<unknown> = DomainEvent<unknown>> = (
  event: TEvent,
) => Promise<void>;

// Pure single-method EventHandler contract (subscription wired via DI in <ctx>-module.ts)
export interface EventHandler<TPayload = unknown> {
  execute(event: DomainEvent<TPayload>): Promise<void>;
}

export interface EventBus {
  subscribe(eventType: string, handler: DomainEventHandler): void;
  unsubscribe(eventType: string, handler: DomainEventHandler): void;
  publish(events: readonly DomainEvent<unknown>[]): Promise<void>;
}

/**
 * In-memory EventBus for modular monolith.
 * Uses Promise.allSettled per event so one throwing subscriber never starves sibling listeners.
 * Can be swapped for Redis Streams / RabbitMQ adapter when extracting microservices.
 */
export class InMemoryEventBus implements EventBus {
  private readonly handlers = new Map<string, DomainEventHandler[]>();
  private readonly log = new AppLogger('event-bus');

  subscribe(eventType: string, handler: DomainEventHandler): void {
    const existing = this.handlers.get(eventType) ?? [];
    existing.push(handler);
    this.handlers.set(eventType, existing);
  }

  unsubscribe(eventType: string, handler: DomainEventHandler): void {
    const existing = this.handlers.get(eventType);
    if (!existing) return;
    const next = existing.filter((h) => h !== handler);
    if (next.length === 0) {
      this.handlers.delete(eventType);
    } else {
      this.handlers.set(eventType, next);
    }
  }

  async publish(events: readonly DomainEvent<unknown>[]): Promise<void> {
    for (const event of events) {
      const subscribers = this.handlers.get(event.eventType) ?? [];
      if (subscribers.length === 0) continue;

      // Isolate subscriber failures so one throwing listener never blocks sibling listeners
      const results = await Promise.allSettled(subscribers.map((handler) => handler(event)));
      for (const res of results) {
        if (res.status === 'rejected') {
          this.log
            .error`Event subscriber failed for ${event.eventType} (${event.eventId}): ${res.reason}`;
        }
      }
    }
  }
}
