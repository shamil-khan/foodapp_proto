import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, FileSignature, Store } from 'lucide-react';
import { useState } from 'react';
import { activateBrandCustomQuote, issueBrandMandatoryNotice } from '@/api/modules/platform.api';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CollapsiblePanelCard } from '@/features/pos-team/components/collapsible-panel-card';
import { api } from '@/lib/api-client';
import { API_ROUTES, platformAdminKeys } from '@/lib/api-routes';

interface AdminBrandItem {
  readonly id: string;
  readonly name: string;
  readonly handle: string;
  readonly brandType: string;
  readonly countryCode: string;
  readonly currencyCode: string;
  readonly isActive: boolean;
}

// Manages Brand status (suspend/reactivate), custom enterprise quote activation, and statutory notices
export function PlatformBrandsTab() {
  const qc = useQueryClient();
  const [selectedBrandId, setSelectedBrandId] = useState('');
  const [monthlyBaseFee, setMonthlyBaseFee] = useState('499.00');
  const [commissionRatePercent, setCommissionRatePercent] = useState('3.50');
  const [freeTurnoverShieldAmount, setFreeTurnoverShieldAmount] = useState('10000.00');
  const [commitmentMonths, setCommitmentMonths] = useState('12');
  const [quoteAuditReason, setQuoteAuditReason] = useState('');
  const [noticeType, setNoticeType] = useState<'FEE_CHANGE' | 'DEACTIVATION'>('FEE_CHANGE');
  const [noticeReason, setNoticeReason] = useState('');

  const brandsQuery = useQuery({
    queryKey: platformAdminKeys.brands(),
    queryFn: async () => {
      const { data } = await api.GET(API_ROUTES.PLATFORM.BRANDS);
      return (
        (
          data as
            | {
                readonly brands?: readonly AdminBrandItem[];
              }
            | undefined
        )?.brands ?? []
      );
    },
  });

  const statusMutation = useMutation({
    mutationFn: async (params: { readonly brandId: string; readonly isActive: boolean }) => {
      await api.POST(API_ROUTES.PLATFORM.BRAND_STATUS, {
        params: {
          path: {
            brandId: params.brandId,
          },
        },
        body: {
          isActive: params.isActive,
        },
      });
    },
    onSuccess: () =>
      void qc.invalidateQueries({
        queryKey: platformAdminKeys.brands(),
      }),
  });

  const quoteMutation = useMutation({
    mutationFn: () =>
      activateBrandCustomQuote(activeBrandId, {
        monthlyBaseFee: monthlyBaseFee.trim(),
        commissionRatePercent: commissionRatePercent.trim(),
        freeTurnoverShieldAmount: freeTurnoverShieldAmount.trim(),
        commitmentMonths: Math.max(1, Number(commitmentMonths) || 12),
        auditReason: quoteAuditReason.trim(),
      }),
    onSuccess: () => setQuoteAuditReason(''),
  });

  const noticeMutation = useMutation({
    mutationFn: () =>
      issueBrandMandatoryNotice(activeBrandId, {
        noticeType,
        reason: noticeReason.trim(),
      }),
    onSuccess: () => setNoticeReason(''),
  });

  const brands = brandsQuery.data ?? [];
  const activeBrandId = selectedBrandId || brands[0]?.id || '';
  const activeBrand = brands.find((b) => b.id === activeBrandId);
  const errorMsg =
    statusMutation.error?.message ?? quoteMutation.error?.message ?? noticeMutation.error?.message;

  return (
    <div className='space-y-4'>
      {errorMsg && (
        <Alert variant='destructive'>
          <AlertDescription className='text-xs'>{errorMsg}</AlertDescription>
        </Alert>
      )}

      <div className='space-y-2'>
        {brands.map((b) => {
          const isSelected = b.id === activeBrandId;
          return (
            <div
              key={b.id}
              className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3.5 py-3 text-xs ${
                isSelected ? 'border-primary bg-primary/5' : 'border-border'
              }`}>
              <button
                type='button'
                onClick={() => setSelectedBrandId(b.id)}
                className='flex items-center gap-2 text-left'>
                <Store className='size-4 text-primary' />
                <div>
                  <p className='font-semibold'>
                    {b.name}{' '}
                    <span className='font-normal text-muted-foreground'>(@{b.handle})</span>
                  </p>
                  <p className='text-[11px] text-muted-foreground'>
                    {b.brandType.replace('_', ' ')} • {b.countryCode} ({b.currencyCode})
                  </p>
                </div>
              </button>

              <div className='flex items-center gap-1.5'>
                <Badge variant={b.isActive ? 'default' : 'destructive'}>
                  {b.isActive ? 'Active' : 'Suspended'}
                </Badge>
                <Button
                  size='xs'
                  variant='outline'
                  onPress={() =>
                    statusMutation.mutate({
                      brandId: b.id,
                      isActive: !b.isActive,
                    })
                  }
                  isDisabled={statusMutation.isPending}>
                  {b.isActive ? 'Suspend' : 'Reactivate'}
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      {activeBrand && (
        <>
          <CollapsiblePanelCard
            title={`Approve Custom Enterprise Quote — ${activeBrand.name}`}
            summary='Activate bespoke monthly base, commission rate, and Free Turnover Shield terms.'>
            <div className='grid gap-2.5 sm:grid-cols-4'>
              <Input
                value={monthlyBaseFee}
                onChange={(e) => setMonthlyBaseFee(e.target.value)}
                placeholder={`Monthly (${activeBrand.currencyCode})`}
              />
              <Input
                value={commissionRatePercent}
                onChange={(e) => setCommissionRatePercent(e.target.value)}
                placeholder='Commission %'
              />
              <Input
                value={freeTurnoverShieldAmount}
                onChange={(e) => setFreeTurnoverShieldAmount(e.target.value)}
                placeholder='0% Shield Amount'
              />
              <Input
                type='number'
                value={commitmentMonths}
                onChange={(e) => setCommitmentMonths(e.target.value)}
                placeholder='Commitment Months'
              />
            </div>
            <div className='flex flex-wrap items-center gap-2'>
              <Input
                value={quoteAuditReason}
                onChange={(e) => setQuoteAuditReason(e.target.value)}
                placeholder='Commercial approval audit reason (min 5 chars)'
                className='min-w-60 flex-1'
              />
              <Button
                size='sm'
                className='gap-1.5'
                onPress={() => quoteMutation.mutate()}
                isDisabled={quoteAuditReason.trim().length < 5 || quoteMutation.isPending}>
                <FileSignature className='size-3.5' />
                <span>{quoteMutation.isPending ? 'Activating...' : 'Activate Custom Quote'}</span>
              </Button>
            </div>
          </CollapsiblePanelCard>

          <CollapsiblePanelCard
            title={`Issue Statutory Notice — ${activeBrand.name}`}
            summary='Enforces regional legal notice periods (blocked during active fee lock).'>
            <div className='flex flex-wrap items-center gap-2'>
              {(
                [
                  'FEE_CHANGE',
                  'DEACTIVATION',
                ] as const
              ).map((nt) => (
                <Button
                  key={nt}
                  size='xs'
                  variant={noticeType === nt ? 'default' : 'outline'}
                  onPress={() => setNoticeType(nt)}>
                  {nt.replace('_', ' ')}
                </Button>
              ))}
              <Input
                value={noticeReason}
                onChange={(e) => setNoticeReason(e.target.value)}
                placeholder='Statutory notice justification (min 5 chars)'
                className='min-w-60 flex-1'
              />
              <Button
                size='sm'
                variant='destructive'
                className='gap-1.5'
                onPress={() => noticeMutation.mutate()}
                isDisabled={noticeReason.trim().length < 5 || noticeMutation.isPending}>
                <BellRing className='size-3.5' />
                <span>{noticeMutation.isPending ? 'Issuing...' : 'Issue Notice'}</span>
              </Button>
            </div>
          </CollapsiblePanelCard>
        </>
      )}
    </div>
  );
}
