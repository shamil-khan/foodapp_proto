import {
  DomainEventStoreTable,
  OrderLineItemTable,
  OrderMilestoneLogTable,
  OrderTable,
  sqlSelect,
} from '@foodapp/db';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import { DomainError } from '@/core/domain/result';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

export interface PosOrderSummaryDto {
  readonly id: string;
  readonly branchId: string;
  readonly currencyCode: string;
  readonly diningTableId: string | null;
  readonly orderSource: string;
  readonly status: string;
  readonly stateMachineCode: string;
  readonly paymentMethod: string;
  readonly subtotal: string;
  readonly vatTotal: string;
  readonly tipAmount: string;
  readonly totalAmount: string;
  readonly posReceiptNumber: string | null;
  readonly rowVersion: number;
  readonly latestMilestone: string;
  readonly createdAt: Date;
}

export interface GetBranchOrdersQuery extends Query<PosOrderSummaryDto[]> {
  readonly branchId: string;
  readonly skip?: number;
  readonly take?: number;
}

export class GetBranchOrdersHandler
  implements QueryHandler<GetBranchOrdersQuery, PosOrderSummaryDto[]>
{
  private readonly readRepo: ReadRepository;
  private readonly authz: AuthorizationPolicy;

  constructor(readRepo: ReadRepository, authz: AuthorizationPolicy) {
    this.readRepo = readRepo;
    this.authz = authz;
  }

  async execute(query: GetBranchOrdersQuery): Promise<PosOrderSummaryDto[]> {
    const access = this.authz.assertBranchAccess(query.branchId, 'orders:read');
    if (!access.ok) {
      throw new DomainError(access.error.code, access.error.message, 403);
    }

    const { cols } = OrderTable;
    const ordersQuery = sqlSelect(OrderTable)
      .select([
        cols.id,
        cols.branchId,
        cols.currencyCode,
        cols.diningTableId,
        cols.orderSource,
        cols.status,
        cols.stateMachineCode,
        cols.paymentMethod,
        cols.subtotal,
        cols.vatTotal,
        cols.tipAmount,
        cols.totalAmount,
        cols.posReceiptNumber,
        cols.rowVersion,
        cols.createdAt,
      ])
      .whereEq(cols.branchId, query.branchId)
      .activeOnly()
      .orderBy(cols.createdAt, 'DESC')
      .skip(query.skip ?? 0)
      .take(query.take ?? 25)
      .compile();

    const orderRows = await this.readRepo.findMany(ordersQuery);
    if (orderRows.length === 0) return [];

    const mCols = OrderMilestoneLogTable.cols;
    const milestonesQuery = sqlSelect(OrderMilestoneLogTable)
      .select([
        mCols.orderId,
        mCols.milestone,
        mCols.createdAt,
      ])
      .whereIn(
        mCols.orderId,
        orderRows.map((o) => o.id),
      )
      .orderBy(mCols.createdAt, 'DESC')
      .compile();

    const milestoneRows = await this.readRepo.findMany(milestonesQuery);

    const latestByOrder = new Map<string, string>();
    for (const m of milestoneRows) {
      if (!latestByOrder.has(m.orderId)) latestByOrder.set(m.orderId, m.milestone);
    }

    return orderRows.map((o) => ({
      id: o.id,
      branchId: o.branchId,
      currencyCode: o.currencyCode,
      diningTableId: o.diningTableId,
      orderSource: o.orderSource,
      status: o.status,
      stateMachineCode: o.stateMachineCode,
      paymentMethod: o.paymentMethod,
      subtotal: o.subtotal,
      vatTotal: o.vatTotal,
      tipAmount: o.tipAmount,
      totalAmount: o.totalAmount,
      posReceiptNumber: o.posReceiptNumber,
      rowVersion: o.rowVersion,
      latestMilestone: latestByOrder.get(o.id) ?? 'PLACED',
      createdAt: o.createdAt,
    }));
  }
}

export interface OrderDetailDto {
  readonly id: string;
  readonly branchId: string;
  readonly currencyCode: string;
  readonly customerId: string | null;
  readonly orderSource: string;
  readonly status: string;
  readonly stateMachineCode: string;
  readonly paymentMethod: string;
  readonly subtotal: string;
  readonly vatTotal: string;
  readonly deliveryFee: string;
  readonly loyaltyDiscount: string;
  readonly totalAmount: string;
  readonly deliveryProviderCode: string | null;
  readonly externalDeliveryId: string | null;
  readonly providerPayloadSnapshot: Record<string, unknown> | null;
  readonly rowVersion: number;
  readonly items: readonly {
    readonly id: string;
    readonly menuItemId: string | null;
    readonly itemName: string;
    readonly quantity: number;
    readonly frozenPrice: string;
    readonly vatRateSnapshot: string;
    readonly vatAmountSnapshot: string;
    readonly allergenFlagsSnapshot: readonly string[];
    readonly modifiersSnapshot: unknown;
  }[];
}

export interface GetOrderByIdQuery extends Query<OrderDetailDto | null> {
  readonly orderId: string;
}

function assertOrderReadAccess(params: {
  readonly request: RequestContext;
  readonly authz: AuthorizationPolicy;
  readonly order: {
    readonly branchId: string;
    readonly customerId: string | null;
  };
}): void {
  if (params.request.actorSource === 'ANONYMOUS') {
    throw new DomainError('UNAUTHORIZED', 'Authentication required.', 401);
  }
  if (params.request.actorSource === 'CUSTOMER') {
    if (params.order.customerId !== params.request.actorId) {
      throw new DomainError('FORBIDDEN', 'Order does not belong to current customer.', 403);
    }
    return;
  }
  if (params.request.actorSource === 'POS_STAFF') {
    const access = params.authz.assertBranchAccess(params.order.branchId, 'orders:read');
    if (!access.ok) {
      throw new DomainError(access.error.code, access.error.message, 403);
    }
    return;
  }
  if (params.request.actorSource === 'PLATFORM_STAFF' && !params.authz.isPlatformAdmin()) {
    throw new DomainError('FORBIDDEN', 'Order access denied.', 403);
  }
}

export class GetOrderByIdHandler implements QueryHandler<GetOrderByIdQuery, OrderDetailDto | null> {
  private readonly readRepo: ReadRepository;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(readRepo: ReadRepository, authz: AuthorizationPolicy, request: RequestContext) {
    this.readRepo = readRepo;
    this.authz = authz;
    this.request = request;
  }

  async execute(query: GetOrderByIdQuery): Promise<OrderDetailDto | null> {
    const oCols = OrderTable.cols;
    const oQ = sqlSelect(OrderTable).whereEq(oCols.id, query.orderId).activeOnly().compile();
    const order = await this.readRepo.findOne(oQ);
    if (!order) return null;

    assertOrderReadAccess({
      request: this.request,
      authz: this.authz,
      order,
    });

    const liCols = OrderLineItemTable.cols;
    const liQ = sqlSelect(OrderLineItemTable)
      .whereEq(liCols.orderId, order.id)
      .activeOnly()
      .compile();
    const lines = await this.readRepo.findMany(liQ);

    return {
      id: order.id,
      branchId: order.branchId,
      currencyCode: order.currencyCode,
      customerId: order.customerId,
      orderSource: order.orderSource,
      status: order.status,
      stateMachineCode: order.stateMachineCode,
      paymentMethod: order.paymentMethod,
      subtotal: order.subtotal,
      vatTotal: order.vatTotal,
      deliveryFee: order.deliveryFee,
      loyaltyDiscount: order.loyaltyDiscount,
      totalAmount: order.totalAmount,
      deliveryProviderCode: order.deliveryProviderCode,
      externalDeliveryId: order.externalDeliveryId,
      providerPayloadSnapshot: order.providerPayloadSnapshot,
      rowVersion: order.rowVersion,
      items: lines.map((l) => ({
        id: l.id,
        menuItemId: l.menuItemId,
        itemName: l.itemName,
        quantity: l.quantity,
        frozenPrice: l.frozenPrice,
        vatRateSnapshot: l.vatRateSnapshot,
        vatAmountSnapshot: l.vatAmountSnapshot,
        allergenFlagsSnapshot: l.allergenFlagsSnapshot ?? [],
        modifiersSnapshot: l.modifiersSnapshot,
      })),
    };
  }
}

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

export class GetOrderEventsSinceHandler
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

export interface CustomerOrderSummaryDto {
  readonly id: string;
  readonly branchId: string;
  readonly currencyCode: string;
  readonly orderSource: string;
  readonly status: string;
  readonly paymentMethod: string;
  readonly subtotal: string;
  readonly vatTotal: string;
  readonly deliveryFee: string;
  readonly loyaltyDiscount: string;
  readonly totalAmount: string;
  readonly createdAt: string;
}

export interface ListCustomerOrdersQuery extends Query<CustomerOrderSummaryDto[]> {
  readonly customerId: string;
}

export class ListCustomerOrdersHandler
  implements QueryHandler<ListCustomerOrdersQuery, CustomerOrderSummaryDto[]>
{
  private readonly readRepo: ReadRepository;
  private readonly authz: AuthorizationPolicy;

  constructor(readRepo: ReadRepository, authz: AuthorizationPolicy) {
    this.readRepo = readRepo;
    this.authz = authz;
  }

  async execute(query: ListCustomerOrdersQuery): Promise<CustomerOrderSummaryDto[]> {
    const access = this.authz.assertUserAccess(query.customerId, 'storefront:orders:read');
    if (!access.ok) {
      throw new DomainError(access.error.code, access.error.message, 403);
    }

    const oCols = OrderTable.cols;
    const rows = await this.readRepo.findMany(
      sqlSelect(OrderTable)
        .select([
          oCols.id,
          oCols.branchId,
          oCols.currencyCode,
          oCols.orderSource,
          oCols.status,
          oCols.paymentMethod,
          oCols.subtotal,
          oCols.vatTotal,
          oCols.deliveryFee,
          oCols.loyaltyDiscount,
          oCols.totalAmount,
          oCols.createdAt,
        ])
        .whereEq(oCols.customerId, query.customerId)
        .activeOnly()
        .orderBy(oCols.createdAt, 'DESC')
        .take(50)
        .compile(),
    );

    return rows.map((r) => ({
      id: r.id,
      branchId: r.branchId,
      currencyCode: r.currencyCode,
      orderSource: r.orderSource,
      status: r.status,
      paymentMethod: r.paymentMethod,
      subtotal: r.subtotal,
      vatTotal: r.vatTotal,
      deliveryFee: r.deliveryFee,
      loyaltyDiscount: r.loyaltyDiscount,
      totalAmount: r.totalAmount,
      createdAt: new Date(r.createdAt).toISOString(),
    }));
  }
}
