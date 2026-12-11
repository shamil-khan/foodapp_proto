import { useMutation } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { Lock } from 'lucide-react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { PosLoginBody } from '@/api/models.generated';
import { Badge } from '@/components/ui/badge';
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
  const existingLock = useSyncExternalStore(authStore.subscribe, authStore.getTerminalLock);
  const lastPos = useSyncExternalStore(authStore.subscribe, authStore.getLastPosContext);

  const rememberedHandle = existingLock?.brandHandle ?? lastPos?.brandHandle ?? '';
  const rememberedBranchId = existingLock?.branchId ?? lastPos?.branchId ?? '';
  const rememberedMode = existingLock?.mode ?? lastPos?.mode ?? TerminalMode.POS;
  const knownBranchCount = existingLock?.branchCount ?? lastPos?.branchCount;

  const [brandHandle, setBrandHandle] = useState(rememberedHandle);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [branchId, setBranchId] = useState(rememberedBranchId);
  const [mode, setMode] = useState<TerminalMode>(rememberedMode);

  useEffect(() => {
    if (rememberedHandle) {
      setBrandHandle(rememberedHandle);
    }
    if (rememberedBranchId) {
      setBranchId(rememberedBranchId);
    }
    setMode(rememberedMode);
  }, [
    rememberedHandle,
    rememberedBranchId,
    rememberedMode,
  ]);

  const showBranchInput =
    !existingLock?.isLocked && (knownBranchCount === undefined || knownBranchCount > 1);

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
      const branchCount = s.assignedBranches?.length ?? 1;

      await authStore.setSession({
        token: data.token,
        actorSource: ActorSource.POS_STAFF,
        actorId: s.staffId,
        name: s.name,
        email: s.email,
        role: s.roleName,
        permissions: s.permissions,
        brandId: s.brandId,
        brandHandle: s.brandHandle,
        activeBranchId: s.activeBranchId,
        activeBranchKey: s.activeBranchKey,
        roleId: s.roleId,
        assignedBranches: s.assignedBranches,
      });

      await authStore.lockTerminal({
        brandId: s.brandId,
        branchId: s.activeBranchId,
        brandHandle: s.brandHandle,
        branchCount,
        mode,
      });

      logger.info('POS terminal locked to brand {brandHandle} branch {branchId} in {mode} mode', {
        brandHandle: s.brandHandle,
        branchId: s.activeBranchId,
        mode,
      });

      await navigate({
        to: '/pos',
        replace: true,
      });
    },
  });

  const handleLogin = () => {
    const cleanId = identifier.trim();
    const effectiveBranchId =
      knownBranchCount !== undefined && knownBranchCount <= 1
        ? rememberedBranchId || undefined
        : branchId.trim() || undefined;

    loginMutation.mutate({
      brandHandle: brandHandle.trim().toLowerCase(),
      identifier: cleanId,
      email: cleanId.includes('@') ? cleanId : undefined,
      password,
      branchId: effectiveBranchId,
    });
  };

  return (
    <main className='mx-auto flex min-h-dvh max-w-md flex-col justify-center p-6'>
      <Card>
        <CardHeader>
          <div className='flex items-center justify-between gap-2'>
            <CardTitle>POS &amp; Brand Operations Sign In</CardTitle>
            {existingLock?.isLocked && (
              <Badge variant='secondary' className='gap-1'>
                <Lock className='size-3' />
                Locked
              </Badge>
            )}
          </div>
          <CardDescription>
            {existingLock?.isLocked
              ? `Terminal bound to @${existingLock.brandHandle}. Enter staff credentials to start a shift.`
              : 'Sign in with your brand handle and staff username or email to unlock this terminal.'}
          </CardDescription>
        </CardHeader>
        <CardContent className='space-y-4'>
          <div className='space-y-1.5'>
            <label className='font-medium text-xs' htmlFor='pos-brand'>
              Brand Handle
            </label>
            <Input
              id='pos-brand'
              value={brandHandle}
              readOnly={Boolean(existingLock?.isLocked)}
              onChange={(e) => setBrandHandle(e.target.value)}
              placeholder='your-brand-handle'
            />
          </div>

          <div className='space-y-1.5'>
            <label className='font-medium text-xs' htmlFor='pos-identifier'>
              Staff Username or Email
            </label>
            <Input
              id='pos-identifier'
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder='username or staff@brand.com'
            />
          </div>

          <div className='space-y-1.5'>
            <label className='font-medium text-xs' htmlFor='pos-password'>
              Password
            </label>
            <Input
              id='pos-password'
              type='password'
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder='••••••••'
            />
          </div>

          {showBranchInput && (
            <div className='space-y-1.5'>
              <label className='font-medium text-xs' htmlFor='pos-branch-id'>
                Branch UUID (optional — defaults to primary)
              </label>
              <Input
                id='pos-branch-id'
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                placeholder='Leave blank for primary branch'
              />
            </div>
          )}

          <div className='space-y-1.5'>
            <span className='font-medium text-xs'>Terminal Station Mode</span>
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
            <p className='text-destructive text-xs'>{loginMutation.error.message}</p>
          )}

          <Button
            className='w-full'
            onPress={handleLogin}
            isDisabled={
              !brandHandle.trim() || !identifier.trim() || !password || loginMutation.isPending
            }>
            {loginMutation.isPending ? 'Signing in...' : 'Start Shift & Lock Terminal'}
          </Button>

          {!existingLock?.isLocked && (
            <div className='flex justify-between pt-1 text-muted-foreground text-xs'>
              <Link to='/register-brand' className='underline'>
                Register New Brand
              </Link>
              <Link to='/' className='underline'>
                Customer Storefront
              </Link>
            </div>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
