import * as crypto from 'node:crypto';

export interface EventMetadata {
  readonly requestId?: string;
  readonly actorId: string;
  readonly brandId?: string;
}

export interface DomainEvent<TPayload = Record<string, unknown>> {
  readonly eventId: string;
  readonly aggregateId: string;
  readonly aggregateType: string;
  readonly eventType: string;
  readonly version: number;
  readonly occurredAt: Date;
  readonly payload: TPayload;
  readonly metadata: EventMetadata;
}

// Derives a deterministic UUIDv4-formatted claim ID scoped to consumerName so sibling listeners never collide
export function consumerScopedEventId(eventId: string, consumerName: string): string {
  const hex = crypto.createHash('sha256').update(`${eventId}:${consumerName}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
