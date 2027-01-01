import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { MapPin, Plus } from 'lucide-react';
import { useState, useSyncExternalStore } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { BranchLifecyclePanel } from '@/features/pos-branches/components/branch-lifecycle-panel';
import { api } from '@/lib/api-client';
import { API_ROUTES } from '@/lib/api-routes';
import { authStore } from '@/lib/auth-store';
import { PERMISSIONS } from '@/lib/permissions';

export const Route = createFileRoute('/pos/_authenticated/branches')({
  component: PosBranchesPage,
});

function PosBranchesPage() {
  const qc = useQueryClient();
  const session = useSyncExternalStore(authStore.subscribe, authStore.getSession);
  const canCreate = authStore.hasPermission(PERMISSIONS.BRAND_BRANCHES_CREATE);
  const canManageStatus = authStore.hasPermission(PERMISSIONS.BRANCH_STATUS_MANAGE);
  const canRelocate = authStore.hasPermission(PERMISSIONS.BRAND_BRANCHES_RELOCATE);
  const canDeactivate = authStore.hasPermission(PERMISSIONS.BRAND_BRANCHES_DEACTIVATE);

  const [name, setName] = useState('');
  const [city, setCity] = useState('London');
  const [postcodeSector, setPostcodeSector] = useState('W1D 3QU');
  const [streetAddress, setStreetAddress] = useState('14 Oxford Street');
  const [contactPhone, setContactPhone] = useState('+447700900333');

  const branchesQuery = useQuery({
    queryKey: [
      'pos-branches',
      session?.brandId,
    ],
    enabled: Boolean(session?.brandId),
    queryFn: async () => {
      const { data } = await api.GET(API_ROUTES.BRAND.BRANCHES);
      return data as {
        readonly branches: readonly {
          readonly id: string;
          readonly name: string;
          readonly city: string;
          readonly postcodeSector: string;
          readonly streetAddress: string;
          readonly brandType: string;
          readonly status: string;
          readonly isAcceptingOrders: boolean;
        }[];
      };
    },
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      await api.POST(API_ROUTES.BRAND.BRANCHES, {
        body: {
          name: name.trim(),
          city: city.trim(),
          postcodeSector: postcodeSector.trim(),
          streetAddress: streetAddress.trim(),
          contactPersonName: session?.name ?? 'Branch Manager',
          contactPersonPhone: contactPhone.trim(),
          supportsDineIn: true,
          supportsTakeaway: true,
          supportsPlatformDelivery: true,
        },
      });
    },
    onSuccess: () => {
      setName('');
      void qc.invalidateQueries({
        queryKey: [
          'pos-branches',
        ],
      });
    },
  });

  const statusMutation = useMutation({
    mutationFn: async (params: {
      readonly branchId: string;
      readonly isAcceptingOrders: boolean;
    }) => {
      await api.PATCH(API_ROUTES.BRAND.BRANCH_STATUS, {
        params: {
          path: {
            branchId: params.branchId,
          },
        },
        body: {
          isAcceptingOrders: params.isAcceptingOrders,
        },
      });
    },
    onSuccess: () =>
      void qc.invalidateQueries({
        queryKey: [
          'pos-branches',
        ],
      }),
  });

  return (
    <div className='space-y-4'>
      <div>
        <h1 className='font-bold text-xl'>Branch Locations &amp; Lifecycle</h1>
        <p className='text-muted-foreground text-xs'>
          Open new outlets, pause order intake, relocate premises, or deactivate closed branches.
        </p>
      </div>

      {canCreate && (
        <Card>
          <CardHeader>
            <CardTitle>Open New Branch</CardTitle>
          </CardHeader>
          <CardContent className='grid gap-3 sm:grid-cols-5'>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder='Soho Branch'
            />
            <Input value={city} onChange={(e) => setCity(e.target.value)} placeholder='City' />
            <Input
              value={postcodeSector}
              onChange={(e) => setPostcodeSector(e.target.value)}
              placeholder='Postcode'
            />
            <Input
              value={streetAddress}
              onChange={(e) => setStreetAddress(e.target.value)}
              placeholder='Street Address'
            />
            <Button
              onPress={() => createMutation.mutate()}
              isDisabled={!name.trim() || createMutation.isPending}
              className='gap-1.5'>
              <Plus className='size-4' />
              <span>Add Branch</span>
            </Button>
          </CardContent>
        </Card>
      )}

      <div className='space-y-3'>
        {(branchesQuery.data?.branches ?? []).map((b) => (
          <Card key={b.id}>
            <CardHeader>
              <div className='flex flex-wrap items-center justify-between gap-2'>
                <div>
                  <CardTitle className='flex items-center gap-1.5 text-base'>
                    <MapPin className='size-4 text-primary' />
                    <span>{b.name}</span>
                  </CardTitle>
                  <CardDescription className='text-xs'>
                    {b.streetAddress}, {b.city} ({b.postcodeSector}) •{' '}
                    {b.brandType.replace('_', ' ')}
                  </CardDescription>
                </div>
                <div className='flex items-center gap-2'>
                  <Badge variant={b.isAcceptingOrders ? 'default' : 'destructive'}>
                    {b.isAcceptingOrders ? 'Accepting Orders' : 'Paused'}
                  </Badge>
                  {canManageStatus && (
                    <Button
                      size='xs'
                      variant='outline'
                      onPress={() =>
                        statusMutation.mutate({
                          branchId: b.id,
                          isAcceptingOrders: !b.isAcceptingOrders,
                        })
                      }>
                      {b.isAcceptingOrders ? 'Pause' : 'Resume'}
                    </Button>
                  )}
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <BranchLifecyclePanel
                branchId={b.id}
                branchName={b.name}
                currentCity={b.city}
                currentPostcodeSector={b.postcodeSector}
                currentStreetAddress={b.streetAddress}
                canRelocate={canRelocate}
                canDeactivate={canDeactivate}
              />
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
