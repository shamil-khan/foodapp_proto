import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, redirect } from '@tanstack/react-router';
import { apiQueries } from '@/api/endpoints.generated';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { api } from '@/lib/api-client';
import { authStore } from '@/lib/auth-store';
import { formatPrice } from '@/lib/format';

interface BillingSummaryPayload {
  brandId: string;
  currencyCode?: string;
  unsettledOnlinePayable: string;
  unsettledCashReceivable: string;
  recentJournalLines: Array<{
    id: string;
    orderId: string | null;
    accountCode: string;
    entryType: 'DEBIT' | 'CREDIT';
    amount: string;
    description: string;
  }>;
  settlements: Array<{
    id: string;
    netPayout: string;
    status: string;
    payoutReference: string | null;
  }>;
}

export const Route = createFileRoute('/pos/_authenticated/billing')({
  beforeLoad: () => {
    if (!authStore.hasPermission('ledger:read')) {
      throw redirect({
        to: '/pos',
      });
    }
  },
  loader: ({ context }) => context.queryClient.ensureQueryData(apiQueries.getApiBillingMerchant()),
  component: PosBillingPage,
});

function PosBillingPage() {
  const { session } = Route.useRouteContext();
  const qc = useQueryClient();
  const brandId = session.brandId ?? '';

  const { data: resp } = useSuspenseQuery(apiQueries.getApiBillingMerchant());
  const summary = resp.data as unknown as BillingSummaryPayload;

  const settleMutation = useMutation({
    mutationFn: async () => {
      await api.POST('/api/billing/merchants/{brandId}/settle', {
        params: {
          path: {
            brandId,
          },
        },
        body: {
          applyLoyaltyOffset: true,
          markPaidReference: `FPS-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        },
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: [
          '/api/billing/merchant',
        ],
      });
    },
  });

  return (
    <div className='mx-auto max-w-5xl space-y-6'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <div>
          <h1 className='text-xl font-bold'>Double-Entry Ledger &amp; B2B Payouts</h1>
          <p className='text-xs text-muted-foreground'>
            Online Payable: {formatPrice(summary.unsettledOnlinePayable, summary.currencyCode)} •
            Cash Commission Receivable:{' '}
            {formatPrice(summary.unsettledCashReceivable, summary.currencyCode)}
          </p>
        </div>
        <Button
          size='sm'
          onPress={() => settleMutation.mutate()}
          isDisabled={settleMutation.isPending}>
          {settleMutation.isPending ? 'Settling...' : 'Create B2B Settlement'}
        </Button>
      </div>

      {settleMutation.isError && (
        <p className='text-xs text-destructive'>{settleMutation.error.message}</p>
      )}

      <Card size='sm'>
        <CardHeader>
          <CardTitle>Recent Double-Entry Journal Lines</CardTitle>
          <CardDescription>Balanced GAAP debit &amp; credit postings</CardDescription>
        </CardHeader>
        <CardContent className='space-y-2'>
          {(summary.recentJournalLines ?? []).slice(0, 15).map((line) => (
            <div
              key={line.id}
              className='flex items-center justify-between rounded-2xl border border-border px-3 py-2 text-xs'>
              <div className='space-y-0.5'>
                <p className='font-mono font-semibold'>{line.accountCode}</p>
                <p className='text-muted-foreground'>{line.description}</p>
              </div>
              <Badge variant={line.entryType === 'DEBIT' ? 'outline' : 'secondary'}>
                {line.entryType} {formatPrice(line.amount, summary.currencyCode)}
              </Badge>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
