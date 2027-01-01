import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Layers, Percent, Plus } from 'lucide-react';
import { useState } from 'react';
import {
  platformAdminQueries,
  upsertPlatformBillingPlan,
  upsertPlatformDiscountPolicy,
} from '@/api/modules/platform.api';
import type { BrandType } from '@/api/types';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { platformAdminKeys } from '@/lib/api-routes';
import { formatPrice } from '@/lib/format';

const COUNTRIES = [
  {
    code: 'GB',
    currency: 'GBP',
  },
  {
    code: 'PK',
    currency: 'PKR',
  },
  {
    code: 'US',
    currency: 'USD',
  },
  {
    code: 'CA',
    currency: 'CAD',
  },
  {
    code: 'AU',
    currency: 'AUD',
  },
] as const;

const BRAND_TYPES: readonly BrandType[] = [
  'HOME_KITCHEN',
  'CLOUD_KITCHEN',
  'SINGLE_BRANCH',
  'MULTI_BRANCH',
];

// Manages regional BillingPlanPolicy tiers and Best-Discount-Wins BillingDiscountPolicy rules
export function PlatformBillingPoliciesTab() {
  const qc = useQueryClient();
  const [countryCode, setCountryCode] = useState('GB');
  const activeCurrency = COUNTRIES.find((c) => c.code === countryCode)?.currency ?? 'GBP';

  const [brandType, setBrandType] = useState<BrandType>('SINGLE_BRANCH');
  const [planCode, setPlanCode] = useState('');
  const [planName, setPlanName] = useState('');
  const [monthlyBaseFee, setMonthlyBaseFee] = useState('49.00');
  const [commissionRatePercent, setCommissionRatePercent] = useState('7.50');
  const [freeTurnoverShieldAmount, setFreeTurnoverShieldAmount] = useState('1500.00');

  const [discountName, setDiscountName] = useState('');
  const [halfYearlyPct, setHalfYearlyPct] = useState('10.00');
  const [yearlyPct, setYearlyPct] = useState('20.00');
  const [launchPromoPct, setLaunchPromoPct] = useState('50.00');
  const [launchPromoMonths, setLaunchPromoMonths] = useState('6');

  const policiesQuery = useQuery(platformAdminQueries.policies(countryCode));

  const invalidatePolicies = () =>
    qc.invalidateQueries({
      queryKey: platformAdminKeys.policies(countryCode),
    });

  const upsertPlanMutation = useMutation({
    mutationFn: () =>
      upsertPlatformBillingPlan({
        countryCode,
        currencyCode: activeCurrency,
        brandType,
        planCode: planCode.trim().toUpperCase(),
        name: planName.trim(),
        pricingModel: 'HYBRID',
        monthlyBaseFee: monthlyBaseFee.trim(),
        commissionRatePercent: commissionRatePercent.trim(),
        freeTurnoverShieldAmount: freeTurnoverShieldAmount.trim(),
        includedModuleKeys: [
          'ORDERS_ONLINE',
          'CATALOG',
        ],
      }),
    onSuccess: () => {
      setPlanCode('');
      setPlanName('');
      void invalidatePolicies();
    },
  });

  const upsertDiscountMutation = useMutation({
    mutationFn: () =>
      upsertPlatformDiscountPolicy({
        countryCode,
        currencyCode: activeCurrency,
        name: discountName.trim(),
        halfYearlyDiscountPercent: halfYearlyPct.trim(),
        yearlyDiscountPercent: yearlyPct.trim(),
        launchPromoPercent: launchPromoPct.trim(),
        launchPromoMonths: Math.max(0, Number(launchPromoMonths) || 0),
      }),
    onSuccess: () => {
      setDiscountName('');
      void invalidatePolicies();
    },
  });

  const data = policiesQuery.data;
  const errorMsg = upsertPlanMutation.error?.message ?? upsertDiscountMutation.error?.message;

  return (
    <div className='space-y-4'>
      <div className='flex flex-wrap gap-1.5'>
        {COUNTRIES.map((c) => (
          <Button
            key={c.code}
            size='xs'
            variant={countryCode === c.code ? 'default' : 'outline'}
            onPress={() => setCountryCode(c.code)}>
            {c.code} ({c.currency})
          </Button>
        ))}
      </div>

      {errorMsg && (
        <Alert variant='destructive'>
          <AlertDescription className='text-xs'>{errorMsg}</AlertDescription>
        </Alert>
      )}

      <Card size='sm'>
        <CardHeader>
          <CardTitle className='flex items-center gap-1.5 text-sm'>
            <Layers className='size-4 text-primary' />
            <span>Upsert Regional Billing Plan ({countryCode})</span>
          </CardTitle>
        </CardHeader>
        <CardContent className='space-y-3'>
          <div className='flex flex-wrap gap-1'>
            {BRAND_TYPES.map((bt) => (
              <Button
                key={bt}
                size='xs'
                variant={brandType === bt ? 'default' : 'outline'}
                onPress={() => setBrandType(bt)}>
                {bt.replace('_', ' ')}
              </Button>
            ))}
          </div>
          <div className='grid gap-2 sm:grid-cols-6'>
            <Input
              value={planCode}
              onChange={(e) => setPlanCode(e.target.value)}
              placeholder='Code (GB_PRO)'
            />
            <Input
              value={planName}
              onChange={(e) => setPlanName(e.target.value)}
              placeholder='Display Name'
            />
            <Input
              value={monthlyBaseFee}
              onChange={(e) => setMonthlyBaseFee(e.target.value)}
              placeholder='Monthly Fee'
            />
            <Input
              value={commissionRatePercent}
              onChange={(e) => setCommissionRatePercent(e.target.value)}
              placeholder='Comm %'
            />
            <Input
              value={freeTurnoverShieldAmount}
              onChange={(e) => setFreeTurnoverShieldAmount(e.target.value)}
              placeholder='0% Shield'
            />
            <Button
              size='sm'
              className='gap-1'
              onPress={() => upsertPlanMutation.mutate()}
              isDisabled={
                planCode.trim().length < 2 ||
                planName.trim().length < 2 ||
                upsertPlanMutation.isPending
              }>
              <Plus className='size-3.5' />
              <span>Save Plan</span>
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className='grid gap-2.5 sm:grid-cols-2'>
        {(data?.plans ?? []).map((p) => (
          <div
            key={p.id}
            className='flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border px-3.5 py-3 text-xs'>
            <div>
              <p className='font-semibold'>
                {p.name} <span className='font-mono text-muted-foreground'>({p.planCode})</span>
              </p>
              <p className='text-[11px] text-muted-foreground'>
                {p.brandType.replace('_', ' ')} • {formatPrice(p.monthlyBaseFee, p.currencyCode)}/mo
                + {p.commissionRatePercent}% • Shield{' '}
                {formatPrice(p.freeTurnoverShieldAmount, p.currencyCode)}
              </p>
            </div>
            <Badge variant='outline'>{p.pricingModel.replace('_', ' ')}</Badge>
          </div>
        ))}
      </div>

      <Card size='sm'>
        <CardHeader>
          <CardTitle className='flex items-center gap-1.5 text-sm'>
            <Percent className='size-4 text-primary' />
            <span>Upsert Best-Discount-Wins Policy ({countryCode})</span>
          </CardTitle>
        </CardHeader>
        <CardContent className='grid gap-2 sm:grid-cols-6'>
          <Input
            value={discountName}
            onChange={(e) => setDiscountName(e.target.value)}
            placeholder='Policy Name'
          />
          <Input
            value={halfYearlyPct}
            onChange={(e) => setHalfYearlyPct(e.target.value)}
            placeholder='6-Mo %'
          />
          <Input
            value={yearlyPct}
            onChange={(e) => setYearlyPct(e.target.value)}
            placeholder='Yearly %'
          />
          <Input
            value={launchPromoPct}
            onChange={(e) => setLaunchPromoPct(e.target.value)}
            placeholder='Launch %'
          />
          <Input
            type='number'
            value={launchPromoMonths}
            onChange={(e) => setLaunchPromoMonths(e.target.value)}
            placeholder='Promo Months'
          />
          <Button
            size='sm'
            onPress={() => upsertDiscountMutation.mutate()}
            isDisabled={discountName.trim().length < 2 || upsertDiscountMutation.isPending}>
            Save Discount
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
