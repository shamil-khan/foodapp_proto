import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';
import { apiQueries } from '@/api/endpoints.generated';
import type { RegisterBrandBody } from '@/api/models.generated';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api-client';

interface AdminBrandRow {
  id: string;
  name: string;
  handle: string;
  countryCode: string;
  currencyCode: string;
  isActiveOverride: boolean;
  platformFeeRate: string;
  branchCount: number;
}

export const Route = createFileRoute('/admin/_authenticated/')({
  loader: ({ context }) => context.queryClient.ensureQueryData(apiQueries.getApiAdminBrands()),
  component: PlatformAdminDashboardPage,
});

function PlatformAdminDashboardPage() {
  const qc = useQueryClient();
  const { data: resp } = useSuspenseQuery(apiQueries.getApiAdminBrands());
  const brands = (resp.data?.brands ?? []) as unknown as AdminBrandRow[];

  const [brandName, setBrandName] = useState('');
  const [handle, setHandle] = useState('');
  const [countryCode, setCountryCode] = useState('GB');
  const [currencyCode, setCurrencyCode] = useState('GBP');
  const [city, setCity] = useState('London');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [loyaltyReason, setLoyaltyReason] = useState('');

  const provisionBrandMutation = useMutation({
    mutationFn: async () => {
      const cleanHandle =
        handle.trim().toLowerCase() ||
        brandName
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-');
      const body: RegisterBrandBody = {
        brandName: brandName.trim(),
        handle: cleanHandle,
        countryCode: countryCode.trim().toUpperCase(),
        currencyCode: currencyCode.trim().toUpperCase(),
        kitchenType: 'BRAND_BRANCH',
        branchName: `${brandName.trim()} Central`,
        city: city.trim(),
        postcodeSector: 'W1D 3QU',
        streetAddress: '10 Oxford Street',
        contactPersonName: 'Brand Owner',
        contactPersonPhone: '+447700900333',
        ownerName: 'Brand Owner',
        ownerEmail: ownerEmail.trim(),
        ownerPassword: 'Password123!',
      };
      await api.POST('/api/admin/brands', {
        body,
      });
    },
    onSuccess: () => {
      setBrandName('');
      setHandle('');
      setOwnerEmail('');
      void qc.invalidateQueries({
        queryKey: [
          '/api/admin/brands',
        ],
      });
    },
  });

  const toggleStatusMutation = useMutation({
    mutationFn: async (params: { brandId: string; isActive: boolean }) => {
      await api.PATCH('/api/admin/brands/{brandId}/status', {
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
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: [
          '/api/admin/brands',
        ],
      });
    },
  });

  const loyaltyGovMutation = useMutation({
    mutationFn: async (status: 'ACTIVE' | 'PAUSED_REDEEM' | 'FROZEN') => {
      await api.PATCH('/api/loyalty/governance', {
        body: {
          issuerScope: 'PLATFORM',
          status,
          freezeExpiry: status === 'FROZEN',
          statusReason: loyaltyReason.trim() || `Platform admin set status ${status}`,
        },
      });
    },
  });

  return (
    <div className='mx-auto max-w-5xl space-y-6'>
      <h1 className='text-2xl font-bold'>Tenant Oversight & Platform Governance</h1>

      {(provisionBrandMutation.isError ||
        toggleStatusMutation.isError ||
        loyaltyGovMutation.isError) && (
        <p className='text-xs text-destructive'>
          {provisionBrandMutation.error?.message ??
            toggleStatusMutation.error?.message ??
            loyaltyGovMutation.error?.message}
        </p>
      )}

      <Card size='sm'>
        <CardHeader>
          <CardTitle>Platform Loyalty Circuit-Breaker</CardTitle>
          <CardDescription>
            Freeze or pause PLATFORM-issued loyalty points across all merchants
          </CardDescription>
        </CardHeader>
        <CardContent className='flex flex-wrap items-center gap-2'>
          <Input
            value={loyaltyReason}
            onChange={(e) => setLoyaltyReason(e.target.value)}
            placeholder='Governance audit reason (min 3 chars)'
            className='max-w-xs'
          />
          {(
            [
              'ACTIVE',
              'PAUSED_REDEEM',
              'FROZEN',
            ] as const
          ).map((st) => (
            <Button
              key={st}
              size='xs'
              variant={st === 'FROZEN' ? 'destructive' : 'outline'}
              onPress={() => loyaltyGovMutation.mutate(st)}
              isDisabled={loyaltyGovMutation.isPending}>
              {st}
            </Button>
          ))}
        </CardContent>
      </Card>

      <Card size='sm'>
        <CardHeader>
          <CardTitle>Provision New Merchant Brand</CardTitle>
        </CardHeader>
        <CardContent className='flex flex-wrap items-center gap-2'>
          <Input
            value={brandName}
            onChange={(e) => setBrandName(e.target.value)}
            placeholder='Brand name'
            className='max-w-44'
          />
          <Input
            value={handle}
            onChange={(e) => setHandle(e.target.value)}
            placeholder='handle (slug)'
            className='max-w-40'
          />
          <Input
            value={countryCode}
            onChange={(e) => setCountryCode(e.target.value.toUpperCase())}
            placeholder='Country (GB)'
            maxLength={2}
            className='w-24 uppercase'
          />
          <Input
            value={currencyCode}
            onChange={(e) => setCurrencyCode(e.target.value.toUpperCase())}
            placeholder='Currency (GBP)'
            maxLength={3}
            className='w-28 uppercase'
          />
          <Input
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder='City'
            className='max-w-32'
          />
          <Input
            type='email'
            value={ownerEmail}
            onChange={(e) => setOwnerEmail(e.target.value)}
            placeholder='Owner email'
            className='max-w-48'
          />
          <Button
            size='sm'
            onPress={() => provisionBrandMutation.mutate()}
            isDisabled={
              !brandName.trim() || !ownerEmail.trim() || provisionBrandMutation.isPending
            }>
            Provision Brand
          </Button>
        </CardContent>
      </Card>

      <div className='grid gap-3 md:grid-cols-2'>
        {brands.map((brand) => (
          <Card key={brand.id} size='sm'>
            <CardHeader>
              <div className='flex items-center justify-between'>
                <CardTitle>{brand.name}</CardTitle>
                <Badge variant={brand.isActiveOverride ? 'default' : 'destructive'}>
                  {brand.isActiveOverride ? 'ACTIVE' : 'SUSPENDED'}
                </Badge>
              </div>
              <CardDescription>
                @{brand.handle} • {brand.countryCode} ({brand.currencyCode}) • {brand.branchCount}{' '}
                branch(es) • Fee {brand.platformFeeRate}%
              </CardDescription>
            </CardHeader>
            <CardContent className='flex items-center justify-between text-xs'>
              <span className='font-mono text-muted-foreground'>{brand.id}</span>
              <Button
                size='xs'
                variant={brand.isActiveOverride ? 'destructive' : 'outline'}
                onPress={() =>
                  toggleStatusMutation.mutate({
                    brandId: brand.id,
                    isActive: !brand.isActiveOverride,
                  })
                }
                isDisabled={toggleStatusMutation.isPending}>
                {brand.isActiveOverride ? 'Suspend Tenant' : 'Activate Tenant'}
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
