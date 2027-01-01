import { useMutation } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import type { Permission, PlatformAdminLoginBody } from '@/api/models.generated';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api-client';
import { ActorSource, authStore } from '@/lib/auth-store';

interface AdminLoginResponse {
  success: true;
  token: string;
  admin: {
    platformStaffId: string;
    email: string;
    name: string;
    permissions: Permission[];
  };
}

export const Route = createFileRoute('/platform/login')({
  component: PlatformAdminLoginPage,
});

function PlatformAdminLoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('john@example.com');
  const [password, setPassword] = useState('Password123!');

  const loginMutation = useMutation({
    mutationFn: async () => {
      const body: PlatformAdminLoginBody = {
        email: email.trim(),
        password,
      };
      const { data } = await api.POST('/api/admin/auth/login', {
        body,
      });
      if (!data) {
        throw new Error('Missing admin login response');
      }
      return data as unknown as AdminLoginResponse;
    },
    onSuccess: async (res) => {
      await authStore.setSession({
        token: res.token,
        actorSource: ActorSource.PLATFORM_STAFF,
        actorId: res.admin.platformStaffId,
        name: res.admin.name,
        email: res.admin.email,
        role: 'PLATFORM_ADMIN',
        permissions: res.admin.permissions ?? [],
      });
      await navigate({
        to: '/platform',
      });
    },
  });

  return (
    <main className='mx-auto flex min-h-dvh max-w-md flex-col justify-center p-6'>
      <Card>
        <CardHeader>
          <CardTitle>Platform Admin Sign In</CardTitle>
          <CardDescription>
            Sign in with platform-provisioned PLATFORM_ADMIN credentials to govern tenants and
            time-bound JIT support tickets.
          </CardDescription>
        </CardHeader>
        <CardContent className='space-y-4'>
          <div className='space-y-1.5'>
            <label className='text-xs font-medium' htmlFor='admin-email'>
              Admin Email
            </label>
            <Input
              id='admin-email'
              type='email'
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className='space-y-1.5'>
            <label className='text-xs font-medium' htmlFor='admin-pass'>
              Password
            </label>
            <Input
              id='admin-pass'
              type='password'
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          {loginMutation.isError && (
            <p className='text-xs text-destructive'>{loginMutation.error.message}</p>
          )}

          <Button
            className='w-full'
            onPress={() => loginMutation.mutate()}
            isDisabled={!email.trim() || !password || loginMutation.isPending}>
            {loginMutation.isPending ? 'Signing In...' : 'Sign In to Platform Console'}
          </Button>

          <div className='pt-1 text-center text-xs text-muted-foreground'>
            <Link to='/' className='underline'>
              Back to Customer Storefront
            </Link>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
