import { OrderLineItemTable, OrderTable, sqlSelect } from '@foodapp/db';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import { DomainError } from '@/core/domain/result';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

export interface OrderDetailLineDto {
  readonly id: string;
  readonly catalogItemId: string | null;
  readonly itemName: string;
  readonly quantity: number;
  readonly frozenPrice: string;
  readonly vatRateSnapshot: string;
  readonly vatAmountSnapshot: string;
  readonly allergenFlagsSnapshot: readonly string[];
  readonly modifiersSnapshot: unknown;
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
  readonly items: readonly OrderDetailLineDto[];
}

export interface GetOrderByIdQuery extends Query<OrderDetailDto | null> {
  readonly orderId: string;
}

// Enforces actor-scoped read access across customer, POS branch staff, and platform admins
export function assertOrderReadAccess(params: {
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
    const access = params.authz.assertBranchAccess(params.order.branchId, 'orders:order:read');
    if (!access.ok) {
      throw new DomainError(access.error.code, access.error.message, 403);
    }
    return;
  }
  if (params.request.actorSource === 'PLATFORM_STAFF' && !params.authz.isPlatformAdmin()) {
    throw new DomainError('FORBIDDEN', 'Order access denied.', 403);
  }
}

// Fetches full order header and frozen line-item VAT/modifier snapshots by orderId
export class GetOrderByIdQueryHandler
  implements QueryHandler<GetOrderByIdQuery, OrderDetailDto | null>
{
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
        catalogItemId: l.catalogItemId,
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
