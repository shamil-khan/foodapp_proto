import { useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowRight, Award, Search, Store } from 'lucide-react';
import { useState } from 'react';
import { apiQueries } from '@/api/endpoints.generated';
import { CustomerShell } from '@/components/storefront/customer-shell';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';

export const Route = createFileRoute('/search-restaurants')({
  loader: ({ context }) => context.queryClient.ensureQueryData(apiQueries.getApiBrands()),
  component: SearchRestaurantsPage,
});

function SearchRestaurantsPage() {
  const [query, setQuery] = useState('');

  const { data: response } = useSuspenseQuery(
    apiQueries.getApiBrands(
      query.trim()
        ? {
            query: {
              search: query.trim(),
            },
          }
        : undefined,
    ),
  );
  const brands = response.data?.brands ?? [];

  return (
    <CustomerShell>
      <div className='space-y-6'>
        <div className='space-y-2'>
          <h1 className='font-bold text-2xl'>Browse Brands &amp; Kitchens</h1>
          <p className='text-muted-foreground text-sm'>
            Explore single-location home kitchens and multi-branch UK brands.
          </p>
        </div>

        <div className='relative max-w-lg'>
          <Search className='pointer-events-none absolute top-3 left-3.5 size-4 text-muted-foreground' />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder='Filter by brand name or handle...'
            className='pl-10'
          />
        </div>

        <div className='grid gap-4 sm:grid-cols-2 lg:grid-cols-3'>
          {brands.map((brand) => (
            <Link
              key={brand.id}
              to='/$brandHandle'
              params={{
                brandHandle: brand.handle,
              }}
              className='flex items-center justify-between rounded-3xl border border-border bg-card p-5 transition hover:border-primary/50'>
              <div className='flex items-center gap-3'>
                <div className='flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary'>
                  <Store className='size-5' />
                </div>
                <div>
                  <div className='flex items-center gap-2'>
                    <p className='font-semibold text-base'>{brand.name}</p>
                    {brand.foodHygieneRating !== null && (
                      <Badge variant='secondary'>
                        <Award className='size-3' />
                        FHRS {brand.foodHygieneRating}/5
                      </Badge>
                    )}
                  </div>
                  <p className='text-muted-foreground text-xs'>@{brand.handle}</p>
                </div>
              </div>
              <ArrowRight className='size-4 text-muted-foreground' />
            </Link>
          ))}
        </div>
      </div>
    </CustomerShell>
  );
}
