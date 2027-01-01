import { useQuery } from '@tanstack/react-query';
import { CalendarClock, ShieldAlert, ShieldCheck, Sparkles } from 'lucide-react';
import { billingQueries } from '@/api/modules/billing.api';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress, ProgressLabel, ProgressValue } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { formatPrice } from '@/lib/format';

// Displays term-locked commercial contract, Free Turnover Shield progress bar, and active add-ons
export function BrandSubscriptionCard() {
  const subQuery = useQuery(billingQueries.subscription());

  if (subQuery.isLoading) {
    return (
      <Card>
        <CardContent className='space-y-3 py-5'>
          <Skeleton className='h-5 w-48' />
          <Skeleton className='h-4 w-full' />
          <Skeleton className='h-20 w-full' />
        </CardContent>
      </Card>
    );
  }

  if (subQuery.isError || !subQuery.data) {
    return (
      <Alert variant='destructive'>
        <AlertTitle className='text-xs'>Subscription Unavailable</AlertTitle>
        <AlertDescription className='text-xs'>
          {subQuery.error?.message ?? 'Unable to load commercial contract details.'}
        </AlertDescription>
      </Alert>
    );
  }

  const sub = subQuery.data;
  const shieldTotal = Math.max(0, Number(sub.lockedFreeTurnoverShieldAmount) || 0);
  const shieldUsed = Math.max(0, Number(sub.settledTurnoverUsed) || 0);
  const shieldRemaining = Math.max(0, Number(sub.freeTurnoverShieldRemaining) || 0);
  const shieldPct =
    shieldTotal > 0 ? Math.min(100, Math.round((shieldUsed / shieldTotal) * 100)) : 100;

  return (
    <Card>
      <CardHeader>
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <div>
            <div className='flex items-center gap-2'>
              <ShieldCheck className='size-4 text-primary' />
              <CardTitle>Commercial Subscription &amp; Turnover Shield</CardTitle>
            </div>
            <CardDescription className='text-xs'>
              Term-locked contract ({sub.billingCycle.replace('_', '-')}) • Legal Terms v
              {sub.acceptedLegalVersion}
            </CardDescription>
          </div>
          <div className='flex items-center gap-1.5'>
            <Badge variant={sub.subscriptionStatus === 'ACTIVE' ? 'default' : 'destructive'}>
              {sub.subscriptionStatus.replace(/_/g, ' ')}
            </Badge>
            <Badge variant='outline'>{sub.selectedGatewayCode}</Badge>
          </div>
        </div>
      </CardHeader>

      <CardContent className='space-y-4'>
        {sub.noticeEffectiveAt && (
          <Alert variant='destructive'>
            <ShieldAlert className='size-4' />
            <AlertTitle className='text-xs'>Statutory Notice Active</AlertTitle>
            <AlertDescription className='text-xs'>
              Effective date: {new Date(sub.noticeEffectiveAt).toLocaleDateString()}
            </AlertDescription>
          </Alert>
        )}

        <div className='grid gap-3 sm:grid-cols-4'>
          <div className='rounded-2xl border border-border/70 bg-muted/30 p-3'>
            <p className='text-[11px] text-muted-foreground'>Effective Monthly Base</p>
            <p className='mt-0.5 font-bold text-base'>
              {formatPrice(sub.effectiveMonthlyBaseFee, sub.currencyCode)}
            </p>
            {Number(sub.lockedDiscountPercent) > 0 && (
              <p className='text-[11px] text-emerald-700 dark:text-emerald-400'>
                -{sub.lockedDiscountPercent}% Best-Discount
              </p>
            )}
          </div>

          <div className='rounded-2xl border border-border/70 bg-muted/30 p-3'>
            <p className='text-[11px] text-muted-foreground'>Commission Rate</p>
            <p className='mt-0.5 font-bold text-base'>{sub.lockedCommissionRatePercent}%</p>
            <p className='text-[11px] text-muted-foreground'>After shield exhaustion</p>
          </div>

          <div className='rounded-2xl border border-border/70 bg-muted/30 p-3'>
            <p className='text-[11px] text-muted-foreground'>0% Shield Remaining</p>
            <p className='mt-0.5 font-bold text-base text-emerald-700 dark:text-emerald-400'>
              {formatPrice(shieldRemaining, sub.currencyCode)}
            </p>
            <p className='text-[11px] text-muted-foreground'>
              of {formatPrice(shieldTotal, sub.currencyCode)}
            </p>
          </div>

          <div className='rounded-2xl border border-border/70 bg-muted/30 p-3'>
            <p className='flex items-center gap-1 text-[11px] text-muted-foreground'>
              <CalendarClock className='size-3' />
              <span>Commitment Lock</span>
            </p>
            <p className='mt-0.5 font-bold text-sm'>
              {sub.commitmentEndsAt
                ? new Date(sub.commitmentEndsAt).toLocaleDateString()
                : 'No Lock'}
            </p>
          </div>
        </div>

        {shieldTotal > 0 && (
          <div className='rounded-2xl border border-border/60 bg-muted/20 p-3.5'>
            <Progress value={shieldPct} className='w-full'>
              <ProgressLabel className='text-xs'>
                0% Commission Free Turnover Shield Used ({formatPrice(shieldUsed, sub.currencyCode)}{' '}
                / {formatPrice(shieldTotal, sub.currencyCode)})
              </ProgressLabel>
              <ProgressValue className='text-xs' />
            </Progress>
          </div>
        )}

        {sub.addons.length > 0 && (
          <div className='flex flex-wrap items-center gap-1.5 text-xs'>
            <span className='font-medium text-muted-foreground'>Active Add-Ons:</span>
            {sub.addons.map((a) => (
              <Badge key={a.id} variant='secondary' className='gap-1'>
                <Sparkles className='size-3' />
                <span>
                  {a.moduleKey} ({formatPrice(a.lockedMonthlyFee, sub.currencyCode)}/mo +{' '}
                  {formatPrice(a.lockedPerOrderFee, sub.currencyCode)}/order)
                </span>
              </Badge>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
