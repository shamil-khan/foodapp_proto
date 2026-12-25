import { useMutation } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import type { CustomerPhoneLoginBody, Permission } from '@/api/models.generated';
import { CustomerShell } from '@/components/storefront/customer-shell';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api-client';
import { ActorSource, authStore } from '@/lib/auth-store';
import { env } from '@/lib/env';

interface CustomerPhoneLoginResponse {
  success: true;
  token: string;
  customer: {
    customerId: string;
    phoneNumber: string;
    name: string;
    permissions: Permission[];
  };
}

export const Route = createFileRoute('/account/login')({
  component: CustomerLoginPage,
});

function CustomerLoginPage() {
  const navigate = useNavigate();
  const [phoneNumber, setPhoneNumber] = useState('+447700900555');
  const [name, setName] = useState('');

  const loginMutation = useMutation({
    mutationFn: async () => {
      const body: CustomerPhoneLoginBody = {
        phoneNumber: phoneNumber.trim(),
        name: name.trim() || undefined,
      };
      const { data } = await api.POST('/api/auth/customer/phone-login', {
        body,
      });
      if (!data) {
        throw new Error('Missing customer login response');
      }
      return data as unknown as CustomerPhoneLoginResponse;
    },
    onSuccess: async (res) => {
      const digits = res.customer.phoneNumber.replace(/[^0-9]/g, '');
      await authStore.setSession({
        token: res.token,
        actorSource: ActorSource.CUSTOMER,
        actorId: res.customer.customerId,
        name: res.customer.name,
        email: `${digits}@phone.${env.syntheticEmailDomain}`,
        phoneNumber: res.customer.phoneNumber,
        role: 'CUSTOMER',
        permissions: res.customer.permissions ?? [],
      });
      await navigate({
        to: '/',
      });
    },
  });

  return (
    <CustomerShell>
      <div className='mx-auto flex max-w-md flex-col justify-center py-8'>
        <Card>
          <CardHeader>
            <CardTitle>Customer Sign In</CardTitle>
            <CardDescription>
              Sign in with your mobile number to manage your basket, checkout, and track live
              orders.
            </CardDescription>
          </CardHeader>
          <CardContent className='space-y-4'>
            <div className='space-y-1.5'>
              <label className='font-medium text-xs' htmlFor='cust-phone'>
                Mobile Number
              </label>
              <Input
                id='cust-phone'
                type='tel'
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder='+447700900555'
              />
            </div>
            <div className='space-y-1.5'>
              <label className='font-medium text-xs' htmlFor='cust-name'>
                Display Name (optional)
              </label>
              <Input
                id='cust-name'
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder='Alex Smith'
              />
            </div>

            {loginMutation.isError && (
              <p className='text-destructive text-xs'>{loginMutation.error.message}</p>
            )}

            <Button
              className='w-full'
              onPress={() => loginMutation.mutate()}
              isDisabled={phoneNumber.trim().length < 7 || loginMutation.isPending}>
              {loginMutation.isPending ? 'Signing In...' : 'Continue with Mobile Number'}
            </Button>

            <div className='pt-1 text-center text-muted-foreground text-xs'>
              <Link to='/' className='underline'>
                Back to Storefront Directory
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </CustomerShell>
  );
}
