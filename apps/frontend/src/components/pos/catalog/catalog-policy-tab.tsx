import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Save, ShieldAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { PricingPolicyResponse } from '@/api/models.generated';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api-client';
import { authStore } from '@/lib/auth-store';

type MenuPricingMode = PricingPolicyResponse['menuPricingMode'];

const PRICING_MODES: readonly {
  readonly value: MenuPricingMode;
  readonly label: string;
  readonly hint: string;
}[] = [
  {
    value: 'CENTRAL_LOCKED',
    label: 'Central Locked',
    hint: 'Only brand-level managers can change prices.',
  },
  {
    value: 'BRANCH_DIRECT',
    label: 'Branch Direct',
    hint: 'Branches apply local price overrides immediately.',
  },
  {
    value: 'BRANCH_APPROVAL_REQUIRED',
    label: 'Approval Required',
    hint: 'All branch price overrides queue for approval.',
  },
  {
    value: 'THRESHOLD_HYBRID',
    label: 'Threshold Hybrid',
    hint: 'Auto-approve within delta %; queue larger changes.',
  },
];

export function CatalogPolicyTab({
  brandId,
  branchId,
  currencyCode,
  policy,
}: {
  readonly brandId: string;
  readonly branchId: string;
  readonly currencyCode: string;
  readonly policy: PricingPolicyResponse;
}) {
  const qc = useQueryClient();
  const canEditPolicy = authStore.hasPermission('pricing:policy:manage');

  const [scope, setScope] = useState<'BRAND' | 'BRANCH'>('BRAND');
  const [mode, setMode] = useState<MenuPricingMode>(policy.menuPricingMode);
  const [deltaPct, setDeltaPct] = useState(String(policy.maxDirectPriceDeltaPercent));
  const [allowLocal, setAllowLocal] = useState(policy.allowBranchLocalItems);
  const [discountPct, setDiscountPct] = useState(String(policy.maxDirectOrderDiscountPercent));
  const [allowComp, setAllowComp] = useState(policy.allowFullCompWaiveOff);
  const [requireReason, setRequireReason] = useState(policy.requireReasonForCompOrDiscount);
  const [refundCap, setRefundCap] = useState(String(policy.maxDirectRefundAmount));

  useEffect(() => {
    setMode(policy.menuPricingMode);
    setDeltaPct(String(policy.maxDirectPriceDeltaPercent));
    setAllowLocal(policy.allowBranchLocalItems);
    setDiscountPct(String(policy.maxDirectOrderDiscountPercent));
    setAllowComp(policy.allowFullCompWaiveOff);
    setRequireReason(policy.requireReasonForCompOrDiscount);
    setRefundCap(String(policy.maxDirectRefundAmount));
  }, [
    policy,
  ]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      await api.PUT('/api/pos/catalog/pricing-policy', {
        body: {
          brandId,
          branchId: scope === 'BRANCH' ? branchId : null,
          menuPricingMode: mode,
          maxDirectPriceDeltaPercent: Math.max(0, Math.min(100, Number(deltaPct) || 0)),
          allowBranchLocalItems: allowLocal,
          maxDirectOrderDiscountPercent: Math.max(0, Math.min(100, Number(discountPct) || 0)),
          allowFullCompWaiveOff: allowComp,
          requireReasonForCompOrDiscount: requireReason,
          maxDirectRefundAmount: Math.max(0, Number(refundCap) || 0),
        },
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: [
          '/api/pos/catalog/branches/{branchId}/items',
        ],
      });
    },
  });

  return (
    <Card size='sm'>
      <CardHeader>
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <div>
            <CardTitle>Menu Pricing &amp; Floor Control Policy</CardTitle>
            <CardDescription>
              Configure branch price autonomy, local dish creation, and POS discount/refund caps.
            </CardDescription>
          </div>
          <Badge variant='outline'>{policy.menuPricingMode}</Badge>
        </div>
      </CardHeader>
      <CardContent className='space-y-4'>
        {saveMutation.isError && (
          <p className='flex items-center gap-1.5 text-destructive text-xs'>
            <ShieldAlert className='size-3.5 shrink-0' />
            <span>{saveMutation.error.message}</span>
          </p>
        )}

        {canEditPolicy && (
          <div className='flex flex-wrap items-center gap-2'>
            <span className='font-medium text-xs'>Target Scope:</span>
            {(
              [
                'BRAND',
                'BRANCH',
              ] as const
            ).map((sc) => (
              <Button
                key={sc}
                size='xs'
                variant={scope === sc ? 'default' : 'outline'}
                onPress={() => setScope(sc)}>
                {sc === 'BRAND' ? 'Brand Default' : 'This Branch Override'}
              </Button>
            ))}
          </div>
        )}

        <div className='grid gap-2 sm:grid-cols-2'>
          {PRICING_MODES.map((item) => (
            <button
              key={item.value}
              type='button'
              disabled={!canEditPolicy}
              onClick={() => setMode(item.value)}
              className={`rounded-2xl border p-3 text-left transition ${
                mode === item.value
                  ? 'border-primary bg-primary/5'
                  : 'border-border hover:bg-muted/50'
              }`}>
              <p className='font-semibold text-xs'>{item.label}</p>
              <p className='text-[11px] text-muted-foreground'>{item.hint}</p>
            </button>
          ))}
        </div>

        <div className='grid gap-3 sm:grid-cols-3'>
          <div className='space-y-1'>
            <label htmlFor='pol-delta' className='font-medium text-xs'>
              Max Direct Price Delta (%)
            </label>
            <Input
              id='pol-delta'
              type='number'
              min={0}
              max={100}
              disabled={!canEditPolicy}
              value={deltaPct}
              onChange={(e) => setDeltaPct(e.target.value)}
            />
          </div>
          <div className='space-y-1'>
            <label htmlFor='pol-disc' className='font-medium text-xs'>
              Max POS Discount (%)
            </label>
            <Input
              id='pol-disc'
              type='number'
              min={0}
              max={100}
              disabled={!canEditPolicy}
              value={discountPct}
              onChange={(e) => setDiscountPct(e.target.value)}
            />
          </div>
          <div className='space-y-1'>
            <label htmlFor='pol-refund' className='font-medium text-xs'>
              Max Direct Refund ({currencyCode})
            </label>
            <Input
              id='pol-refund'
              type='number'
              min={0}
              disabled={!canEditPolicy}
              value={refundCap}
              onChange={(e) => setRefundCap(e.target.value)}
            />
          </div>
        </div>

        <div className='flex flex-wrap gap-2'>
          <Button
            size='xs'
            variant={allowLocal ? 'default' : 'outline'}
            isDisabled={!canEditPolicy}
            onPress={() => setAllowLocal((v) => !v)}>
            Branch Local Items: {allowLocal ? 'Allowed' : 'Blocked'}
          </Button>
          <Button
            size='xs'
            variant={allowComp ? 'default' : 'outline'}
            isDisabled={!canEditPolicy}
            onPress={() => setAllowComp((v) => !v)}>
            Full Comp Waive-Off: {allowComp ? 'Allowed' : 'Blocked'}
          </Button>
          <Button
            size='xs'
            variant={requireReason ? 'default' : 'outline'}
            isDisabled={!canEditPolicy}
            onPress={() => setRequireReason((v) => !v)}>
            Require Reason: {requireReason ? 'Yes' : 'No'}
          </Button>
        </div>

        {canEditPolicy && (
          <Button
            size='sm'
            className='gap-1.5'
            onPress={() => saveMutation.mutate()}
            isDisabled={saveMutation.isPending}>
            <Save className='size-3.5' />
            <span>{saveMutation.isPending ? 'Saving...' : 'Save Pricing Policy'}</span>
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
