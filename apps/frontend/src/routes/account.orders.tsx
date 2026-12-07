import { useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, Link, redirect } from '@tanstack/react-router';
import { apiQueries } from '@/api/endpoints.generated';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ActorSource, authStore } from '@/lib/auth-store';
import { formatPrice } from '@/lib/format';

interface CustomerOrderItem {
  id: string;
  branchId: string;
  currencyCode?: string;
  orderSource: string;
  status: string;
  paymentMethod: string;
  totalAmount: string;
  createdAt: string;
}

export const Route = createFileRoute('/account/orders')({
  beforeLoad: () => {
    const session = authStore.getSession();
    if (session?.actorSource !== ActorSource.CUSTOMER) {
      throw redirect({
        to: '/account/login',
      });
    }
  },
  loader: ({ context }) => context.queryClient.ensureQueryData(apiQueries.getApiOrdersMe()),
  component: CustomerOrdersPage,
});

function CustomerOrdersPage() {
  const { data: response } = useSuspenseQuery(apiQueries.getApiOrdersMe());
  const orders = (response.data?.orders ?? []) as unknown as CustomerOrderItem[];

  return (
    <main className='mx-auto max-w-3xl space-y-6 p-6'>
      <header className='flex items-center justify-between'>
        <h1 className='text-2xl font-bold'>My Orders</h1>
        <Link to='/' className='text-sm underline'>
          Browse Brands
        </Link>
      </header>

      {orders.length === 0 ? (
        <Card>
          <CardContent className='py-10 text-center text-sm text-muted-foreground'>
            No orders placed yet.
          </CardContent>
        </Card>
      ) : (
        <div className='space-y-3'>
          {orders.map((order) => (
            <Link
              key={order.id}
              to='/orders/$orderId'
              params={{
                orderId: order.id,
              }}
              className='block'>
              <Card size='sm' className='transition-colors hover:border-primary/40'>
                <CardHeader>
                  <div className='flex items-center justify-between'>
                    <CardTitle>Order #{order.id.slice(0, 8)}</CardTitle>
                    <Badge>{order.status}</Badge>
                  </div>
                </CardHeader>
                <CardContent className='flex items-center justify-between text-xs text-muted-foreground'>
                  <span>
                    {order.orderSource} • {new Date(order.createdAt).toLocaleString()}
                  </span>
                  <span className='font-semibold text-foreground'>
                    {formatPrice(order.totalAmount, order.currencyCode)}
                  </span>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
