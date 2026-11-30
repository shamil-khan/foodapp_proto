import { useMutation } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import type { PosLoginBody } from '@/api/models.generated';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api-client';
import { ActorSource, authStore, TerminalMode } from '@/lib/auth-store';
import { logger } from '@/logger';

export const Route = createFileRoute('/pos/login')({
  component: PosLoginPage,
});

function PosLoginPage() {
  const navigate = useNavigate();
  const existingLock = authStore.getTerminalLock();

  const [brandHandle, setBrandHandle] = useState(existingLock?.brandHandle ?? 'pizza-hut');
  const [identifier, setIdentifier] = useState('tom');
  const [password, setPassword] = useState('Password123!');
  const [branchId, setBranchId] = useState(existingLock?.branchId ?? '');
  const [mode, setMode] = useState<TerminalMode>(existingLock?.mode ?? TerminalMode.POS);

  const loginMutation = useMutation({
    mutationFn: async (body: PosLoginBody) => {
      const { data } = await api.POST('/api/pos/auth/login', {
        body,
      });
      if (!data) {
        throw new Error('Missing POS login response');
      }
      return data;
    },
    onSuccess: async (data) => {
      const s = data.staff;
      await authStore.setSession({
        token: data.token,
        actorSource: ActorSource.POS_STAFF,
        actorId: s.staffId,
        name: s.name,
        email: s.email,
        role: s.role,
        permissions: s.permissions,
        restaurantId: s.restaurantId,
        brandHandle: s.brandHandle,
        activeBranchId: s.activeBranchId,
        activeBranchKey: s.activeBranchKey,
        roleId: s.roleId,
        assignedBranches: s.assignedBranches,
      });

      await authStore.lockTerminal({
        restaurantId: s.restaurantId,
        branchId: s.activeBranchId,
        brandHandle: s.brandHandle,
        mode,
      });

      logger.info('POS terminal locked to brand {brandHandle} branch {branchId} in {mode} mode', {
        brandHandle: s.brandHandle,
        branchId: s.activeBranchId,
        mode,
      });

      await navigate({
        to: '/pos',
      });
    },
  });
  const handleLogin = () => {
    const cleanId = identifier.trim();
    loginMutation.mutate({
      brandHandle: brandHandle.trim().toLowerCase(),
      identifier: cleanId,
      email: cleanId.includes('@') ? cleanId : undefined,
      password,
      branchId: branchId.trim() || undefined,
    });
  };

  return (
    <main className='mx-auto flex min-h-dvh max-w-md flex-col justify-center p-6'>
      <Card>
        <CardHeader>
          <CardTitle>POS & Brand Operations Sign In</CardTitle>
          <CardDescription>
            Sign in with your brand handle and staff username or email to unlock this terminal.
          </CardDescription>
        </CardHeader>
        <CardContent className='space-y-4'>
          <div className='space-y-1.5'>
            <label className='text-xs font-medium' htmlFor='pos-brand'>
              Brand Handle
            </label>
            <Input
              id='pos-brand'
              value={brandHandle}
              onChange={(e) => setBrandHandle(e.target.value)}
              placeholder='pizza-hut'
            />
          </div>

          <div className='space-y-1.5'>
            <label className='text-xs font-medium' htmlFor='pos-identifier'>
              Staff Username or Email
            </label>
            <Input
              id='pos-identifier'
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder='tom or tom@pizza-hut.com'
            />
          </div>

          <div className='space-y-1.5'>
            <label className='text-xs font-medium' htmlFor='pos-password'>
              Password
            </label>
            <Input
              id='pos-password'
              type='password'
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <div className='space-y-1.5'>
            <label className='text-xs font-medium' htmlFor='pos-branch-id'>
              Branch UUID (optional — defaults to primary)
            </label>
            <Input
              id='pos-branch-id'
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              placeholder='Leave blank for primary branch'
            />
          </div>

          <div className='space-y-1.5'>
            <span className='text-xs font-medium'>Terminal Station Mode</span>
            <div className='flex gap-2'>
              {(
                [
                  TerminalMode.POS,
                  TerminalMode.KDS,
                  TerminalMode.KIOSK,
                ] as const
              ).map((item) => (
                <Button
                  key={item}
                  size='sm'
                  variant={mode === item ? 'default' : 'outline'}
                  onPress={() => setMode(item)}>
                  {item}
                </Button>
              ))}
            </div>
          </div>

          {loginMutation.isError && (
            <p className='text-xs text-destructive'>{loginMutation.error.message}</p>
          )}

          <Button
            className='w-full'
            onPress={handleLogin}
            isDisabled={
              !brandHandle.trim() || !identifier.trim() || !password || loginMutation.isPending
            }>
            {loginMutation.isPending ? 'Signing in...' : 'Start Shift & Lock Terminal'}
          </Button>

          <div className='flex justify-between pt-1 text-xs text-muted-foreground'>
            <Link to='/register-brand' className='underline'>
              Register New Brand
            </Link>
            <Link to='/' className='underline'>
              Customer Storefront
            </Link>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
