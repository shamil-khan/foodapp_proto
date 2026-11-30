import { useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { Award, MapPin } from 'lucide-react';
import { apiQueries } from '@/api/endpoints.generated';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

interface BrandDetailPayload {
  id: string;
  name: string;
  handle: string;
  description: string | null;
  foodHygieneRating: number | null;
  branches: Array<{
    id: string;
    name: string;
    branchKey: string;
    city: string;
    cityKey: string;
    postcodeSector: string;
    kitchenType: string;
    operationalStatus: string;
    supportsDineIn: boolean;
    supportsTakeaway: boolean;
    supportsPlatformDelivery: boolean;
  }>;
}

export const Route = createFileRoute('/$brandHandle')({
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(
      apiQueries.getApiBrandsByBrand({
        path: {
          brand: params.brandHandle,
        },
      }),
    ),
  component: BrandHubPage,
});

function BrandHubPage() {
  const { brandHandle } = Route.useParams();
  const { data: response } = useSuspenseQuery(
    apiQueries.getApiBrandsByBrand({
      path: {
        brand: brandHandle,
      },
    }),
  );

  const brand = response.data as unknown as BrandDetailPayload | undefined;
  if (!brand) return null;

  return (
    <main className='mx-auto max-w-4xl space-y-6 p-6'>
      <header className='flex flex-wrap items-start justify-between gap-4 border-b border-border pb-5'>
        <div className='space-y-1'>
          <div className='flex items-center gap-2'>
            <h1 className='text-2xl font-bold'>{brand.name}</h1>
            {brand.foodHygieneRating !== null && (
              <Badge variant='secondary'>
                <Award className='size-3' />
                FHRS {brand.foodHygieneRating}/5
              </Badge>
            )}
          </div>
          <p className='text-sm text-muted-foreground'>
            {brand.description ?? `Choose a ${brand.name} location below to browse the live menu.`}
          </p>
        </div>
        <Link to='/' className='text-sm underline'>
          All Brands
        </Link>
      </header>

      <section className='space-y-3'>
        <h2 className='text-lg font-semibold'>Locations ({brand.branches?.length ?? 0})</h2>
        <div className='grid gap-4 sm:grid-cols-2'>
          {(brand.branches ?? []).map((branch) => (
            <Link
              key={branch.id}
              to='/$brandHandle/$city/$branch'
              params={{
                brandHandle: brand.handle,
                city: branch.cityKey,
                branch: branch.branchKey,
              }}
              className='group block rounded-4xl focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring'>
              <Card className='h-full transition group-hover:bg-muted/60'>
                <CardHeader>
                  <div className='flex items-center justify-between gap-2'>
                    <CardTitle>{branch.name}</CardTitle>
                    <Badge variant={branch.operationalStatus === 'OPEN' ? 'default' : 'secondary'}>
                      {branch.operationalStatus}
                    </Badge>
                  </div>
                  <CardDescription className='flex items-center gap-1'>
                    <MapPin className='size-3.5' />
                    {branch.city} • {branch.postcodeSector}
                  </CardDescription>
                </CardHeader>
                <CardContent className='flex flex-wrap gap-1.5'>
                  {branch.supportsDineIn && <Badge variant='outline'>Dine-In</Badge>}
                  {branch.supportsTakeaway && <Badge variant='outline'>Takeaway</Badge>}
                  {branch.supportsPlatformDelivery && <Badge variant='outline'>Delivery</Badge>}
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}
