import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, redirect } from '@tanstack/react-router';
import { apiQueries } from '@/api/endpoints.generated';
import { Badge } from '@/components/ui/badge';
import { LinkButton } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { authStore, TerminalMode } from '@/lib/auth-store';
import { formatPrice } from '@/lib/format';

export const Route = createFileRoute('/pos/_authenticated/')({
  beforeLoad: () => {
    const lock = authStore.getTerminalLock();
    if (lock?.mode === TerminalMode.KDS) {
      throw redirect({
        to: '/pos/kds',
      });
    }
    if (lock?.mode === TerminalMode.KIOSK) {
      throw redirect({
        to: '/pos/kiosk',
      });
    }
    const isOwnerOrManager = authStore.hasAnyPermission(
      'ledger:entry:read',
      'catalog:policy:update',
      'brand:branch:update',
    );
    if (!isOwnerOrManager) {
      if (authStore.hasPermission('orders:order:place')) {
        throw redirect({
          to: '/pos/register',
        });
      }
      throw redirect({
        to: '/pos/kds',
      });
    }
  },
  component: PosRoleAdaptiveHomePage,
});

function PosRoleAdaptiveHomePage() {
  const session = authStore.getSession();
  const canReadLedger = authStore.hasPermission('ledger:entry:read');

  const ordersQuery = useQuery(apiQueries.getApiPosOrders());
  const billingQuery = useQuery({
    ...apiQueries.getApiBillingMerchant(),
    enabled: canReadLedger,
  });

  const orders =
    (
      ordersQuery.data?.data as
        | {
            orders?: Array<{
              id: string;
              status: string;
            }>;
          }
        | undefined
    )?.orders ?? [];
  const activeOrdersCount = orders.filter(
    (o) => o.status !== 'COMPLETED' && o.status !== 'CANCELLED' && o.status !== 'REJECTED',
  ).length;
  const billing = billingQuery.data?.data as
    | {
        currencyCode?: string;
        unsettledOnlinePayable?: string;
        unsettledCashReceivable?: string;
      }
    | undefined;

  return (
    <main className='mx-auto max-w-5xl space-y-6 p-4'>
      <header className='flex flex-wrap items-center justify-between gap-3'>
        <div>
          <h1 className='text-2xl font-bold'>
            {canReadLedger ? 'Brand & Operations Overview' : 'Branch Operations Cockpit'}
          </h1>
          <p className='text-sm text-muted-foreground'>
            Signed in as {session?.name} ({session?.role}) • Active Branch{' '}
            {session?.activeBranchKey ?? session?.activeBranchId?.slice(0, 8)}
          </p>
        </div>
        <div className='flex gap-2'>
          <LinkButton href='/pos/register'>Open Register</LinkButton>
          <LinkButton href='/pos/kds' variant='outline'>
            Open KDS
          </LinkButton>
        </div>
      </header>

      <div className='grid gap-4 sm:grid-cols-3'>
        <Card size='sm'>
          <CardHeader>
            <CardTitle>Active Branch Orders</CardTitle>
            <CardDescription>Live queue requiring kitchen or counter action</CardDescription>
          </CardHeader>
          <CardContent className='flex items-center justify-between'>
            <span className='text-2xl font-bold'>{activeOrdersCount}</span>
            <Link to='/pos/orders' className='text-xs underline'>
              View Board
            </Link>
          </CardContent>
        </Card>

        <Card size='sm'>
          <CardHeader>
            <CardTitle>Assigned Locations</CardTitle>
            <CardDescription>Branches accessible on your shift token</CardDescription>
          </CardHeader>
          <CardContent className='flex items-center justify-between'>
            <span className='text-2xl font-bold'>{session?.assignedBranches?.length ?? 1}</span>
            <Link to='/pos/branches' className='text-xs underline'>
              Manage
            </Link>
          </CardContent>
        </Card>

        {canReadLedger && (
          <Card size='sm'>
            <CardHeader>
              <CardTitle>Unsettled Balance</CardTitle>
              <CardDescription>Platform payable / cash commission receivable</CardDescription>
            </CardHeader>
            <CardContent className='space-y-1 text-xs'>
              <div className='flex justify-between'>
                <span>Online Payable</span>
                <Badge variant='outline'>
                  {formatPrice(billing?.unsettledOnlinePayable ?? '0.00', billing?.currencyCode)}
                </Badge>
              </div>
              <div className='flex justify-between'>
                <span>Cash Receivable</span>
                <Badge variant='secondary'>
                  {formatPrice(billing?.unsettledCashReceivable ?? '0.00', billing?.currencyCode)}
                </Badge>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </main>
  );
}
