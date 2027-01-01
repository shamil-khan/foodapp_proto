import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Percent, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
  brandCatalogQueries,
  createBrandDiscountPreset,
  deleteBrandDiscountPreset,
  updateBrandCommercialSettings,
  updateBrandDiscountPreset,
} from '@/api/modules/brand-catalog.api';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { catalogKeys } from '@/lib/api-routes';
import { formatPrice } from '@/lib/format';

// Manages brand-wide customer discount toggle and quick POS register floor discount presets
export function DiscountPresetsTab(props: {
  readonly currencyCode: string;
  readonly canManagePresets: boolean;
  readonly canUpdateBrandSettings: boolean;
}) {
  const qc = useQueryClient();
  const presetsQuery = useQuery(brandCatalogQueries.discountPresets());
  const [enableCustomerDiscounts, setEnableCustomerDiscounts] = useState(true);
  const [label, setLabel] = useState('');
  const [discountType, setDiscountType] = useState<'PERCENTAGE' | 'FIXED_AMOUNT'>('PERCENTAGE');
  const [discountValue, setDiscountValue] = useState('10');
  const [requiresReason, setRequiresReason] = useState(false);

  const invalidatePresets = () =>
    qc.invalidateQueries({
      queryKey: catalogKeys.discountPresets(),
    });

  const toggleCommercialMutation = useMutation({
    mutationFn: (enabled: boolean) =>
      updateBrandCommercialSettings({
        enableCustomerDiscounts: enabled,
      }),
    onSuccess: (_data, enabled) => setEnableCustomerDiscounts(enabled),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      createBrandDiscountPreset({
        label: label.trim(),
        discountType,
        discountValue: discountValue.trim(),
        requiresReason,
      }),
    onSuccess: () => {
      setLabel('');
      void invalidatePresets();
    },
  });

  const toggleActiveMutation = useMutation({
    mutationFn: (params: { readonly id: string; readonly isActive: boolean }) =>
      updateBrandDiscountPreset(params.id, {
        isActive: params.isActive,
      }),
    onSuccess: () => void invalidatePresets(),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteBrandDiscountPreset(id),
    onSuccess: () => void invalidatePresets(),
  });

  const presets = presetsQuery.data ?? [];
  const errorMsg =
    toggleCommercialMutation.error?.message ??
    createMutation.error?.message ??
    toggleActiveMutation.error?.message ??
    deleteMutation.error?.message;

  return (
    <div className='space-y-4'>
      {errorMsg && (
        <Alert variant='destructive'>
          <AlertDescription className='text-xs'>{errorMsg}</AlertDescription>
        </Alert>
      )}

      {props.canUpdateBrandSettings && (
        <Card size='sm'>
          <CardContent className='flex flex-wrap items-center justify-between gap-3 py-3'>
            <div>
              <p className='font-semibold text-xs'>
                Customer &amp; POS Floor Discounts Master Toggle
              </p>
              <p className='text-[11px] text-muted-foreground'>
                Enable or disable promotional and register floor discounts across all branches.
              </p>
            </div>
            <Switch
              isSelected={enableCustomerDiscounts}
              onChange={(checked) => toggleCommercialMutation.mutate(checked)}
              isDisabled={toggleCommercialMutation.isPending}
            />
          </CardContent>
        </Card>
      )}

      {props.canManagePresets && (
        <Card size='sm'>
          <CardHeader>
            <CardTitle className='text-sm'>Create Quick POS Discount Preset</CardTitle>
            <CardDescription className='text-xs'>
              Staff with discount authority can apply these presets in one tap at the register.
            </CardDescription>
          </CardHeader>
          <CardContent className='flex flex-wrap items-center gap-2'>
            <Input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder='Preset label (e.g. Staff Meal 20%)'
              className='max-w-52 text-xs'
            />
            <div className='flex gap-1'>
              {(
                [
                  'PERCENTAGE',
                  'FIXED_AMOUNT',
                ] as const
              ).map((dt) => (
                <Button
                  key={dt}
                  size='xs'
                  variant={discountType === dt ? 'default' : 'outline'}
                  onPress={() => setDiscountType(dt)}>
                  {dt === 'PERCENTAGE' ? '% Percent' : `Fixed (${props.currencyCode})`}
                </Button>
              ))}
            </div>
            <Input
              type='number'
              step='0.5'
              value={discountValue}
              onChange={(e) => setDiscountValue(e.target.value)}
              className='w-24 font-mono text-xs'
            />
            <Button
              size='xs'
              variant={requiresReason ? 'default' : 'outline'}
              onPress={() => setRequiresReason((v) => !v)}>
              Reason: {requiresReason ? 'Required' : 'Optional'}
            </Button>
            <Button
              size='sm'
              className='gap-1'
              onPress={() => createMutation.mutate()}
              isDisabled={label.trim().length < 2 || createMutation.isPending}>
              <Plus className='size-3.5' />
              <span>Add Preset</span>
            </Button>
          </CardContent>
        </Card>
      )}

      <div className='grid gap-2.5 sm:grid-cols-2'>
        {presets.map((preset) => (
          <div
            key={preset.id}
            className='flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border px-3.5 py-3 text-xs'>
            <div className='flex items-center gap-2'>
              <Percent className='size-4 text-primary' />
              <div>
                <p className='font-semibold'>{preset.label}</p>
                <p className='text-[11px] text-muted-foreground'>
                  {preset.discountType === 'PERCENTAGE'
                    ? `${preset.discountValue}% off`
                    : `${formatPrice(preset.discountValue, props.currencyCode)} off`}
                  {preset.requiresReason ? ' • Reason required' : ''}
                </p>
              </div>
            </div>

            <div className='flex items-center gap-1.5'>
              <Badge variant={preset.isActive ? 'default' : 'outline'}>
                {preset.isActive ? 'Active' : 'Paused'}
              </Badge>
              {props.canManagePresets && (
                <>
                  <Button
                    size='xs'
                    variant='outline'
                    onPress={() =>
                      toggleActiveMutation.mutate({
                        id: preset.id,
                        isActive: !preset.isActive,
                      })
                    }>
                    {preset.isActive ? 'Pause' : 'Enable'}
                  </Button>
                  <Button
                    size='icon-xs'
                    variant='ghost'
                    aria-label='Delete preset'
                    onPress={() => deleteMutation.mutate(preset.id)}>
                    <Trash2 className='size-3.5 text-destructive' />
                  </Button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
