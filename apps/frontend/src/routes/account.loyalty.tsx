import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, redirect } from '@tanstack/react-router';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { api } from '@/lib/api-client';
import { ActorSource, authStore } from '@/lib/auth-store';

interface CustomerLoyaltyPayload {
  userId: string;
  issuerScope: 'PLATFORM' | 'MERCHANT';
  availablePoints: number;
  heldPoints: number;
  pendingMaturationPoints: number;
  recentEntries: Array<{
    id: string;
    orderId: string | null;
    txType: string;
    sourceType: string;
    status: string;
    pointsDelta: number;
    createdAt: string;
  }>;
}

export const Route = createFileRoute('/account/loyalty')({
  beforeLoad: () => {
    const session = authStore.getSession();
    if (session?.actorSource !== ActorSource.CUSTOMER) {
      throw redirect({
        to: '/account/login',
      });
    }
  },
  component: CustomerLoyaltyPage,
});

function CustomerLoyaltyPage() {
  const [scope, setScope] = useState<'PLATFORM' | 'MERCHANT'>('PLATFORM');

  const { data, isLoading } = useQuery({
    queryKey: [
      'loyalty-me',
      scope,
    ],
    queryFn: async () => {
      const resp = await api.GET('/api/loyalty/me', {
        params: {
          query: {
            scope,
          },
        },
      });
      return resp.data as unknown as CustomerLoyaltyPayload;
    },
  });

  return (
    <main className='mx-auto max-w-3xl space-y-6 p-6'>
      <header className='flex items-center justify-between'>
        <h1 className='text-2xl font-bold'>Loyalty Rewards</h1>
        <Link to='/' className='text-sm underline'>
          Storefront
        </Link>
      </header>

      <div className='flex gap-2'>
        {(
          [
            'PLATFORM',
            'MERCHANT',
          ] as const
        ).map((s) => (
          <Button
            key={s}
            size='sm'
            variant={scope === s ? 'default' : 'outline'}
            onPress={() => setScope(s)}>
            {s} Wallet
          </Button>
        ))}
      </div>

      {isLoading || !data ? (
        <p className='text-sm text-muted-foreground'>Loading loyalty wallet...</p>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{data.availablePoints} pts available</CardTitle>
            <CardDescription>
              Held on Checkout: {data.heldPoints} pts • Pending Maturation:{' '}
              {data.pendingMaturationPoints} pts (£0.01/pt at checkout)
            </CardDescription>
          </CardHeader>
          <CardContent className='space-y-2'>
            {data.recentEntries.length === 0 ? (
              <p className='text-xs text-muted-foreground'>No loyalty transactions yet.</p>
            ) : (
              data.recentEntries.map((entry) => (
                <div
                  key={entry.id}
                  className='flex items-center justify-between rounded-2xl border border-border px-3 py-2 text-xs'>
                  <div className='flex items-center gap-2'>
                    <Badge variant='secondary'>{entry.txType}</Badge>
                    <span>{entry.status}</span>
                  </div>
                  <span className='font-semibold'>
                    {entry.pointsDelta > 0 ? `+${entry.pointsDelta}` : entry.pointsDelta} pts
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}
    </main>
  );
}
