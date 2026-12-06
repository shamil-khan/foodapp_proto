import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, redirect } from '@tanstack/react-router';
import { useState } from 'react';
import { apiQueries } from '@/api/endpoints.generated';
import type { CreateBranchBody } from '@/api/models.generated';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api-client';
import { authStore } from '@/lib/auth-store';

interface BrandBranchItem {
  id: string;
  name: string;
  branchKey: string;
  city: string;
  kitchenType: string;
  postcodeSector: string;
  streetAddress: string;
  operationalStatus: 'OPEN' | 'BUSY_PAUSED' | 'CLOSED' | 'HOLIDAY';
  supportsDineIn: boolean;
  supportsTakeaway: boolean;
  supportsPlatformDelivery: boolean;
}

export const Route = createFileRoute('/pos/_authenticated/branches')({
  beforeLoad: () => {
    if (!authStore.hasAnyPermission('branch:status:manage', 'brand:branches:create')) {
      throw redirect({
        to: '/pos',
      });
    }
  },
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(apiQueries.getApiPosBrandsBranches()),
  component: PosBranchesPage,
});

function PosBranchesPage() {
  const qc = useQueryClient();
  const { data: resp } = useSuspenseQuery(apiQueries.getApiPosBrandsBranches());
  const branches = (resp.data?.branches ?? []) as unknown as BrandBranchItem[];

  const [name, setName] = useState('');
  const [city, setCity] = useState('London');
  const [postcodeSector, setPostcodeSector] = useState('E1 6AN');
  const [streetAddress, setStreetAddress] = useState('12 Brick Lane');
  const [contactName, setContactName] = useState('Branch Lead');
  const [contactPhone, setContactPhone] = useState('+447700900222');

  const createBranchMutation = useMutation({
    mutationFn: async () => {
      const body: CreateBranchBody = {
        name: name.trim(),
        city: city.trim(),
        kitchenType: 'BRAND_BRANCH',
        postcodeSector: postcodeSector.trim(),
        streetAddress: streetAddress.trim(),
        contactPersonName: contactName.trim(),
        contactPersonPhone: contactPhone.trim(),
        supportsDineIn: true,
        supportsTakeaway: true,
        supportsPlatformDelivery: true,
      };
      await api.POST('/api/pos/brands/branches', {
        body,
      });
    },
    onSuccess: () => {
      setName('');
      void qc.invalidateQueries({
        queryKey: [
          '/api/pos/brands/branches',
        ],
      });
    },
  });

  const statusMutation = useMutation({
    mutationFn: async (params: {
      branchId: string;
      operationalStatus: BrandBranchItem['operationalStatus'];
    }) => {
      await api.PATCH('/api/pos/brands/branches/{branchId}/status', {
        params: {
          path: {
            branchId: params.branchId,
          },
        },
        body: {
          operationalStatus: params.operationalStatus,
        },
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: [
          '/api/pos/brands/branches',
        ],
      });
    },
  });

  const canCreate = authStore.hasPermission('brand:branches:create');
  const canStatus = authStore.hasPermission('branch:status:manage');

  return (
    <div className='mx-auto max-w-5xl space-y-6'>
      <h1 className='text-xl font-bold'>Brand Locations &amp; Live Status ({branches.length})</h1>

      {(createBranchMutation.isError || statusMutation.isError) && (
        <p className='text-xs text-destructive'>
          {createBranchMutation.error?.message ?? statusMutation.error?.message}
        </p>
      )}

      <div className='grid gap-4 md:grid-cols-2'>
        {branches.map((br) => (
          <Card key={br.id} size='sm'>
            <CardHeader>
              <div className='flex items-center justify-between'>
                <CardTitle>{br.name}</CardTitle>
                <Badge variant={br.operationalStatus === 'OPEN' ? 'default' : 'secondary'}>
                  {br.operationalStatus}
                </Badge>
              </div>
              <CardDescription>
                {br.city} • {br.postcodeSector} • {br.streetAddress}
              </CardDescription>
            </CardHeader>
            {canStatus && (
              <CardContent className='flex flex-wrap gap-1.5'>
                {(
                  [
                    'OPEN',
                    'BUSY_PAUSED',
                    'CLOSED',
                    'HOLIDAY',
                  ] as const
                ).map((st) => (
                  <Button
                    key={st}
                    size='xs'
                    variant={br.operationalStatus === st ? 'default' : 'outline'}
                    onPress={() =>
                      statusMutation.mutate({
                        branchId: br.id,
                        operationalStatus: st,
                      })
                    }
                    isDisabled={statusMutation.isPending}>
                    {st}
                  </Button>
                ))}
              </CardContent>
            )}
          </Card>
        ))}
      </div>

      {canCreate && (
        <Card size='sm'>
          <CardHeader>
            <CardTitle>Add New Brand Branch</CardTitle>
          </CardHeader>
          <CardContent className='space-y-3'>
            <div className='grid gap-3 sm:grid-cols-3'>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder='Branch name'
              />
              <Input value={city} onChange={(e) => setCity(e.target.value)} placeholder='City' />
              <Input
                value={postcodeSector}
                onChange={(e) => setPostcodeSector(e.target.value)}
                placeholder='Postcode'
              />
            </div>
            <div className='grid gap-3 sm:grid-cols-3'>
              <Input
                value={streetAddress}
                onChange={(e) => setStreetAddress(e.target.value)}
                placeholder='Street address'
              />
              <Input
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder='Contact name'
              />
              <Input
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder='Contact phone'
              />
            </div>
            <Button
              size='sm'
              onPress={() => createBranchMutation.mutate()}
              isDisabled={!name.trim() || createBranchMutation.isPending}>
              {createBranchMutation.isPending ? 'Creating...' : 'Create Branch'}
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
