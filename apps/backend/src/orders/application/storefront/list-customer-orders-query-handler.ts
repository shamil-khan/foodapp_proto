import { OrderTable, sqlSelect } from '@foodapp/db';
import type { AuthorizationPolicy } from '@/core/application/authorization';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import { DomainError } from '@/core/domain/result';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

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

// Lists recent storefront order history for an authenticated customer
export class ListCustomerOrdersQueryHandler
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
