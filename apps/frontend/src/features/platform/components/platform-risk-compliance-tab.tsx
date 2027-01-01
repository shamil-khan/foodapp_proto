import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import {
  placePlatformRiskHold,
  platformAdminQueries,
  resolvePlatformRiskHold,
} from '@/api/modules/platform.api';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api-client';
import { API_ROUTES, platformAdminKeys } from '@/lib/api-routes';

const HOLD_SCOPES = [
  'PAYOUTS_ONLY',
  'NEW_ORDERS_AND_PAYOUTS',
  'FULL_BRAND_FREEZE',
] as const;
const SEVERITIES = [
  'LOW',
  'MEDIUM',
  'HIGH',
  'CRITICAL',
] as const;

// Manages multi-incident BrandRiskHold cases and displays immutable BillingComplianceAuditLog entries
export function PlatformRiskComplianceTab() {
  const qc = useQueryClient();
  const [targetBrandId, setTargetBrandId] = useState('');
  const [holdScope, setHoldScope] = useState<(typeof HOLD_SCOPES)[number]>('PAYOUTS_ONLY');
  const [severity, setSeverity] = useState<(typeof SEVERITIES)[number]>('MEDIUM');
  const [title, setTitle] = useState('');
  const [merchantVisibleReason, setMerchantVisibleReason] = useState('');
  const [resolutionOutcome, setResolutionOutcome] = useState('KYC & bank verification cleared.');

  const brandsQuery = useQuery({
    queryKey: platformAdminKeys.brands(),
    queryFn: async () => {
      const { data } = await api.GET(API_ROUTES.PLATFORM.BRANDS);
      return (
        (
          data as
            | {
                readonly brands?: readonly {
                  id: string;
                  name: string;
                }[];
              }
            | undefined
        )?.brands ?? []
      );
    },
  });

  const holdsQuery = useQuery(platformAdminQueries.riskHolds());
  const logsQuery = useQuery(platformAdminQueries.complianceLogs());

  const activeBrandId = targetBrandId || brandsQuery.data?.[0]?.id || '';

  const invalidateRisk = () => {
    void qc.invalidateQueries({
      queryKey: platformAdminKeys.riskHolds(),
    });
    void qc.invalidateQueries({
      queryKey: platformAdminKeys.complianceLogs(),
    });
  };

  const placeMutation = useMutation({
    mutationFn: () =>
      placePlatformRiskHold({
        brandId: activeBrandId,
        caseCategory: 'COMPLIANCE_KYC_TAX',
        severity,
        holdScope,
        title: title.trim(),
        merchantVisibleReason: merchantVisibleReason.trim(),
      }),
    onSuccess: () => {
      setTitle('');
      setMerchantVisibleReason('');
      invalidateRisk();
    },
  });

  const resolveMutation = useMutation({
    mutationFn: (params: {
      readonly holdId: string;
      readonly nextStatus: 'RESOLVED_CLEARED' | 'ESCALATED_DEACTIVATED';
    }) =>
      resolvePlatformRiskHold(params.holdId, {
        nextStatus: params.nextStatus,
        resolutionOutcome: resolutionOutcome.trim(),
      }),
    onSuccess: invalidateRisk,
  });

  const errorMsg = placeMutation.error?.message ?? resolveMutation.error?.message;

  return (
    <div className='space-y-4'>
      {errorMsg && (
        <Alert variant='destructive'>
          <AlertDescription className='text-xs'>{errorMsg}</AlertDescription>
        </Alert>
      )}

      <Card size='sm'>
        <CardHeader>
          <CardTitle className='flex items-center gap-1.5 text-sm'>
            <ShieldAlert className='size-4 text-destructive' />
            <span>Place Brand Risk / Compliance Hold</span>
          </CardTitle>
        </CardHeader>
        <CardContent className='space-y-3'>
          <div className='flex flex-wrap gap-1.5'>
            {(brandsQuery.data ?? []).map((b) => (
              <Button
                key={b.id}
                size='xs'
                variant={activeBrandId === b.id ? 'default' : 'outline'}
                onPress={() => setTargetBrandId(b.id)}>
                {b.name}
              </Button>
            ))}
          </div>

          <div className='flex flex-wrap gap-1.5'>
            {HOLD_SCOPES.map((sc) => (
              <Button
                key={sc}
                size='xs'
                variant={holdScope === sc ? 'default' : 'outline'}
                onPress={() => setHoldScope(sc)}>
                {sc.replace(/_/g, ' ')}
              </Button>
            ))}
            {SEVERITIES.map((sv) => (
              <Button
                key={sv}
                size='xs'
                variant={severity === sv ? 'destructive' : 'outline'}
                onPress={() => setSeverity(sv)}>
                {sv}
              </Button>
            ))}
          </div>

          <div className='grid gap-2 sm:grid-cols-3'>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder='Case Title (e.g. VAT Verification)'
            />
            <Input
              value={merchantVisibleReason}
              onChange={(e) => setMerchantVisibleReason(e.target.value)}
              placeholder='Merchant-visible notice (min 5 chars)'
            />
            <Button
              size='sm'
              variant='destructive'
              onPress={() => placeMutation.mutate()}
              isDisabled={
                !activeBrandId ||
                title.trim().length < 3 ||
                merchantVisibleReason.trim().length < 5 ||
                placeMutation.isPending
              }>
              {placeMutation.isPending ? 'Placing...' : 'Place Risk Hold'}
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className='space-y-2'>
        {(holdsQuery.data ?? []).map((hold) => {
          const isOpen = hold.status === 'ACTIVE_HOLD' || hold.status === 'UNDER_REVIEW';
          return (
            <div
              key={hold.id}
              className='flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border px-3.5 py-3 text-xs'>
              <div className='space-y-0.5'>
                <p className='font-semibold'>
                  {hold.caseReference} — {hold.title}
                </p>
                <p className='text-[11px] text-muted-foreground'>
                  {hold.holdScope.replace(/_/g, ' ')} • {hold.severity} • Expires{' '}
                  {new Date(hold.holdExpiresAt).toLocaleDateString()}
                </p>
                <p className='text-[11px] text-foreground/80'>{hold.merchantVisibleReason}</p>
              </div>

              <div className='flex flex-wrap items-center gap-1.5'>
                <Badge variant={isOpen ? 'destructive' : 'secondary'}>
                  {hold.status.replace(/_/g, ' ')}
                </Badge>
                {isOpen && (
                  <>
                    <Input
                      value={resolutionOutcome}
                      onChange={(e) => setResolutionOutcome(e.target.value)}
                      className='h-7 w-48 text-xs'
                    />
                    <Button
                      size='xs'
                      className='gap-1'
                      onPress={() =>
                        resolveMutation.mutate({
                          holdId: hold.id,
                          nextStatus: 'RESOLVED_CLEARED',
                        })
                      }>
                      <CheckCircle2 className='size-3' />
                      <span>Clear Hold</span>
                    </Button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <Card size='sm'>
        <CardHeader>
          <CardTitle className='text-sm'>
            Immutable Compliance Audit Log ({logsQuery.data?.length ?? 0})
          </CardTitle>
        </CardHeader>
        <CardContent className='space-y-1.5'>
          {(logsQuery.data ?? []).slice(0, 15).map((log) => (
            <div
              key={log.id}
              className='flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 px-3 py-2 text-[11px]'>
              <span>
                <strong>{log.eventType}</strong> — {log.reason}
              </span>
              <span className='text-muted-foreground'>
                {new Date(log.createdAt).toLocaleString()}
              </span>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
