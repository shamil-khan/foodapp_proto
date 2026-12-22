import { DomainEventStoreTable, OrderTable, sqlSelect } from '@foodapp/db';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import { DomainError } from '@/core/domain/result';
import type { ReadRepository } from '@/core/infrastructure/read-repository';
import { assertOrderReadAccess } from '@/orders/application/pos/get-order-by-id-query-handler';

export interface OrderStreamEventDto {
  readonly eventId: string;
  readonly version: number;
  readonly eventType: string;
  readonly payload: Record<string, unknown>;
  readonly occurredAt: string;
}

export interface GetOrderEventsSinceQuery extends Query<OrderStreamEventDto[]> {
  readonly orderId: string;
  readonly afterVersion: number;
}

// Replays persisted domain events after a given SSE Last-Event-ID version in sequence order
export class GetOrderEventsSinceQueryHandler
  implements QueryHandler<GetOrderEventsSinceQuery, OrderStreamEventDto[]>
{
  private readonly readRepo: ReadRepository;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(readRepo: ReadRepository, authz: AuthorizationPolicy, request: RequestContext) {
    this.readRepo = readRepo;
    this.authz = authz;
    this.request = request;
  }

  async execute(query: GetOrderEventsSinceQuery): Promise<OrderStreamEventDto[]> {
    const oCols = OrderTable.cols;
    const order = await this.readRepo.findOne(
      sqlSelect(OrderTable)
        .select([
          oCols.branchId,
          oCols.customerId,
        ])
        .whereEq(oCols.id, query.orderId)
        .activeOnly()
        .compile(),
    );
    if (!order) {
      throw new DomainError('ORDER_NOT_FOUND', 'Order not found.', 404);
    }

    assertOrderReadAccess({
      request: this.request,
      authz: this.authz,
      order,
    });

    const eCols = DomainEventStoreTable.cols;
    const q = sqlSelect(DomainEventStoreTable)
      .select([
        eCols.id,
        eCols.version,
        eCols.eventType,
        eCols.payload,
        eCols.occurredAt,
      ])
      .whereEq(eCols.aggregateId, query.orderId)
      .whereGt(eCols.version, query.afterVersion)
      .orderBy(eCols.version, 'ASC')
      .compile();

    const rows = await this.readRepo.findMany(q);
    return rows.map((r) => ({
      eventId: r.id,
      version: r.version,
      eventType: r.eventType,
      payload: r.payload,
      occurredAt: new Date(r.occurredAt).toISOString(),
    }));
  }
}
