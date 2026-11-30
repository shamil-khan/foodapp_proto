import { useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, Outlet, redirect, useNavigate } from '@tanstack/react-router';
import { ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ActorSource, authStore } from '@/lib/auth-store';

export const Route = createFileRoute('/admin/_authenticated')({
  beforeLoad: ({ context }) => {
    const session = context.auth.getSession();
    if (!session || session.actorSource !== ActorSource.PLATFORM_STAFF) {
      throw redirect({
        to: '/admin/login',
      });
    }
    return {
      session,
    };
  },
  component: AdminAuthenticatedLayout,
});

function AdminAuthenticatedLayout() {
  const { session } = Route.useRouteContext();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [ticketIdInput, setTicketIdInput] = useState(session.activeSupportTicketId ?? '');
  const [restaurantIdInput, setRestaurantIdInput] = useState(
    session.activeSupportRestaurantId ?? '',
  );

  const handleAttachTicket = async () => {
    const cleanTicket = ticketIdInput.trim();
    const cleanRest = restaurantIdInput.trim();
    if (!cleanTicket || !cleanRest) {
      await authStore.setActiveSupportTicket(null);
    } else {
      await authStore.setActiveSupportTicket({
        ticketId: cleanTicket,
        restaurantId: cleanRest,
      });
    }
    await qc.invalidateQueries();
  };

  const handleSignOut = async () => {
    await authStore.clearSession();
    await navigate({
      to: '/admin/login',
    });
  };

  return (
    <div className='flex min-h-dvh flex-col'>
      <header className='sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted px-4 py-3'>
        <div className='flex items-center gap-2'>
          <ShieldCheck className='size-4' />
          <Link to='/admin' className='text-sm font-bold'>
            FoodApp Platform Admin
          </Link>
          <Badge variant='secondary'>{session.email}</Badge>
        </div>

        <div className='flex flex-wrap items-center gap-2'>
          <Input
            value={ticketIdInput}
            onChange={(e) => setTicketIdInput(e.target.value)}
            placeholder='JIT Ticket UUID'
            className='h-7 w-44 text-xs'
          />
          <Input
            value={restaurantIdInput}
            onChange={(e) => setRestaurantIdInput(e.target.value)}
            placeholder='Target Brand UUID'
            className='h-7 w-44 text-xs'
          />
          <Button size='xs' variant='outline' onPress={() => void handleAttachTicket()}>
            {ticketIdInput.trim() ? 'Attach Support Grant' : 'Clear Grant'}
          </Button>
          <Button size='xs' variant='ghost' onPress={() => void handleSignOut()}>
            Sign Out
          </Button>
        </div>
      </header>

      <main className='flex-1 p-6'>
        <Outlet />
      </main>
    </div>
  );
}
