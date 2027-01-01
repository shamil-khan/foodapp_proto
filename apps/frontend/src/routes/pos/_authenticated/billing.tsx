import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Banknote, CheckCircle2 } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import type { BrandBillingSummary } from '@/api/models.generated';
import { settleMerchantAccount } from '@/api/modules/billing.api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { BrandSubscriptionCard } from '@/features/pos-billing/components/brand-subscription-card';
import { SavedPaymentCardsCard } from '@/features/pos-billing/components/saved-payment-cards-card';
import { api } from '@/lib/api-client';
import { API_ROUTES, billingKeys } from '@/lib/api-routes';
import { authStore } from '@/lib/auth-store';
import { formatPrice } from '@/lib/format';
import { PERMISSIONS } from '@/lib/permissions';

export const Route = createFileRoute('/pos/_authenticated/billing')({
  component: PosBillingPage,
});

function PosBillingPage() {
  const qc = useQueryClient();
  const session = useSyncExternalStore(authStore.subscribe, authStore.getSession);
  const canReadBilling = authStore.hasPermission(PERMISSIONS.LEDGER_READ);
  const canReadCards = authStore.hasPermission(PERMISSIONS.LEDGER_SAVED_CARD_READ);
  const canManageCards = authStore.hasPermission(PERMISSIONS.LEDGER_SAVED_CARD_MANAGE);

  const billingQuery = useQuery({
    queryKey: billingKeys.merchant(),
    enabled: canReadBilling,
    queryFn: async () => {
      const { data } = await api.GET(API_ROUTES.BILLING.MERCHANT);
      return data as BrandBillingSummary | undefined;
    },
  });

  const settleMutation = useMutation({
    mutationFn: async () => {
      const brandId = billingQuery.data?.brandId ?? session?.brandId;
      if (!brandId) throw new Error('Brand ID missing');
      await settleMerchantAccount(brandId);
    },
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: billingKeys.merchant(),
      });
    },
  });

  if (!canReadBilling) {
    return (
      <Card>
        <CardContent className='py-8 text-center text-muted-foreground text-sm'>
          Your role does not include <code>{PERMISSIONS.LEDGER_READ}</code>.
        </CardContent>
      </Card>
    );
  }

  const summary = billingQuery.data;
  const currency = summary?.currencyCode ?? 'GBP';
  const journalLines = summary?.recentJournalLines ?? [];

  return (
    <div className='space-y-4'>
      <BrandSubscriptionCard />

      {(canReadCards || canManageCards) && (
        <SavedPaymentCardsCard canManageCards={canManageCards} />
      )}

      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div>
          <h1 className='font-bold text-xl'>Merchant Billing &amp; Double-Entry Ledger</h1>
          <p className='text-muted-foreground text-xs'>
            Review net proceeds, platform commissions, and trigger payouts.
          </p>
        </div>
        <Button
          size='sm'
          className='gap-1.5'
          onPress={() => settleMutation.mutate()}
          isDisabled={settleMutation.isPending}>
          <Banknote className='size-4' />
          <span>{settleMutation.isPending ? 'Settling...' : 'Settle Unpaid Balance'}</span>
        </Button>
      </div>

      {summary && (
        <div className='grid gap-3 sm:grid-cols-2'>
          <Card size='sm'>
            <CardHeader>
              <CardDescription className='text-xs'>Unsettled Online Payable</CardDescription>
              <CardTitle className='text-lg text-emerald-700 dark:text-emerald-400'>
                {formatPrice(summary.unsettledOnlinePayable, currency)}
              </CardTitle>
            </CardHeader>
          </Card>
          <Card size='sm'>
            <CardHeader>
              <CardDescription className='text-xs'>
                Unsettled Cash / COD Commission Receivable
              </CardDescription>
              <CardTitle className='text-lg'>
                {formatPrice(summary.unsettledCashReceivable, currency)}
              </CardTitle>
            </CardHeader>
          </Card>
        </div>
      )}

      {settleMutation.isSuccess && (
        <p className='flex items-center gap-1.5 rounded-2xl bg-emerald-500/10 p-3 text-emerald-600 text-xs'>
          <CheckCircle2 className='size-4' />
          <span>Settlement batch completed!</span>
        </p>
      )}
      {settleMutation.error && (
        <p className='rounded-2xl bg-destructive/10 p-3 text-destructive text-xs'>
          {settleMutation.error.message}
        </p>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Journal Lines</CardTitle>
          <CardDescription>{journalLines.length} recent ledger entries recorded</CardDescription>
        </CardHeader>
        <CardContent className='space-y-2'>
          {journalLines.length === 0 ? (
            <p className='text-muted-foreground text-xs'>No journal entries recorded yet.</p>
          ) : (
            journalLines.map((entry) => (
              <div
                key={entry.id}
                className='flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border px-3.5 py-2.5 text-xs'>
                <div>
                  <p className='font-semibold'>
                    {entry.accountCode} • {entry.description}
                    {entry.orderId ? ` (#${entry.orderId.slice(0, 8)})` : ''}
                  </p>
                  <p className='text-[11px] text-muted-foreground'>
                    {new Date(entry.createdAt).toLocaleString()}
                  </p>
                </div>
                <div className='flex items-center gap-2'>
                  <span className='font-bold'>{formatPrice(entry.amount, currency)}</span>
                  <Badge variant={entry.entryType === 'CREDIT' ? 'default' : 'outline'}>
                    {entry.entryType}
                  </Badge>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
