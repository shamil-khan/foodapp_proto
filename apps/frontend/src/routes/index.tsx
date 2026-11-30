import { useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, Link, redirect } from '@tanstack/react-router';
import { Award, Search, ShieldCheck, Store, User } from 'lucide-react';
import { useState } from 'react';
import { apiQueries } from '@/api/endpoints.generated';
import { Badge } from '@/components/ui/badge';
import { LinkButton } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { ActorSource, authStore } from '@/lib/auth-store';

export const Route = createFileRoute('/')({
  beforeLoad: ({ context }) => {
    const lock = context.auth.getTerminalLock();
    if (lock?.isLocked) {
      throw redirect({
        to: '/pos',
      });
    }
  },
  loader: ({ context }) => context.queryClient.ensureQueryData(apiQueries.getApiBrands()),
  component: StorefrontDirectoryPage,
});

function StorefrontDirectoryPage() {
  const [search, setSearch] = useState('');
  const session = authStore.getSession();

  const { data: response } = useSuspenseQuery(
    apiQueries.getApiBrands(
      search.trim()
        ? {
            query: {
              search: search.trim(),
            },
          }
        : undefined,
    ),
  );
  const brands = response.data?.brands ?? [];

  return (
    <main className='mx-auto max-w-5xl space-y-6 p-6'>
      <header className='flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5'>
        <div>
          <h1 className='text-2xl font-bold tracking-tight'>FoodApp UK</h1>
          <p className='text-sm text-muted-foreground'>
            Order direct from local restaurants, cloud kitchens & verified home kitchens
          </p>
        </div>

        <div className='flex flex-wrap items-center gap-2'>
          {session?.actorSource === ActorSource.CUSTOMER ? (
            <>
              <LinkButton href='/account/orders' variant='outline' size='sm'>
                My Orders ({session.name})
              </LinkButton>
              <LinkButton href='/account/loyalty' variant='secondary' size='sm'>
                Loyalty Wallet
              </LinkButton>
            </>
          ) : (
            <LinkButton href='/account/login' variant='outline' size='sm'>
              <User className='size-4' />
              Customer Sign In
            </LinkButton>
          )}
          <LinkButton href='/register-brand' variant='secondary' size='sm'>
            <Store className='size-4' />
            Partner With Us
          </LinkButton>
          <LinkButton href='/pos/login' variant='ghost' size='sm'>
            Staff POS
          </LinkButton>
          <LinkButton href='/admin/login' variant='ghost' size='sm'>
            <ShieldCheck className='size-4' />
            Admin
          </LinkButton>
        </div>
      </header>
      <div className='relative max-w-md'>
        <Search className='pointer-events-none absolute top-2.5 left-3.5 size-4 text-muted-foreground' />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder='Search brands by name or handle...'
          className='pl-10'
          aria-label='Search brands'
        />
      </div>
      {brands.length === 0 ? (
        <div className='rounded-4xl border border-border bg-card p-10 text-center text-sm text-muted-foreground'>
          No active brands matched your search.
        </div>
      ) : (
        <div className='grid gap-4 sm:grid-cols-2 lg:grid-cols-3'>
          {brands.map((brand) => (
            <Link
              key={brand.id}
              to='/$brandHandle'
              params={{
                brandHandle: brand.handle,
              }}
              className='group block rounded-4xl focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring'>
              <Card className='h-full transition group-hover:bg-muted/60'>
                <CardHeader>
                  <div className='flex items-start justify-between gap-2'>
                    <CardTitle>{brand.name}</CardTitle>
                    {brand.foodHygieneRating !== null && (
                      <Badge variant='secondary'>
                        <Award className='size-3' />
                        FHRS {brand.foodHygieneRating}/5
                      </Badge>
                    )}
                  </div>
                  <CardDescription>@{brand.handle}</CardDescription>
                </CardHeader>
                <CardContent>
                  <p className='line-clamp-2 text-xs text-muted-foreground'>
                    {brand.description ?? 'Freshly prepared to order with live kitchen tracking.'}
                  </p>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
