import { OrderMilestoneLogTable, OrderTable, sqlSelect } from '@foodapp/db';
import type { AuthorizationPolicy } from '@/core/application/authorization';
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

// Lists recent POS and storefront orders with latest milestone for a branch
export class GetBranchOrdersQueryHandler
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

    // Hydrate the most recent milestone string per order in a single batch query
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
