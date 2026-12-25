import { useMutation, useQuery } from '@tanstack/react-query';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { Eye, KeyRound, Lock, ShieldCheck, UserCheck } from 'lucide-react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import type {
  PosDeviceContextResponse,
  PosLoginBody,
  PosLoginResponse,
} from '@/api/models.generated';
import { StaffPinKeypad } from '@/components/pos/auth/staff-pin-keypad';
import { TerminalActivationGate } from '@/components/pos/auth/terminal-activation-gate';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DevWipeButton } from '@/components/ui/dev-wipe-button';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api-client';
import { ActorSource, authStore, type TerminalLock, TerminalMode } from '@/lib/auth-store';
import { IS_DEV_DEBUG, inferPosSubdomainHandle } from '@/lib/dev-env';
import { logger } from '@/logger';

export const Route = createFileRoute('/pos/login')({
  component: PosLoginPage,
});

function buildInitialDeviceContext(
  existingLock: TerminalLock | null,
  subdomainHandle: string,
): PosDeviceContextResponse {
  if (existingLock?.isLocked && existingLock.deviceId) {
    return {
      status: 'PAIRED',
      deviceId: existingLock.deviceId,
      deviceCode: existingLock.deviceCode ?? 'POS-TERM',
      terminalLabel: existingLock.terminalLabel ?? 'POS Terminal',
      terminalMode: existingLock.mode,
      brandId: existingLock.brandId,
      brandHandle: existingLock.brandHandle,
      brandName: existingLock.brandName ?? existingLock.brandHandle,
      countryCode: 'GB',
      currencyCode: existingLock.currencyCode ?? 'GBP',
      branchId: existingLock.branchId,
      branchName: existingLock.branchName ?? existingLock.branchKey ?? 'Main Branch',
      branchKey: existingLock.branchKey ?? 'main',
      city: existingLock.cityKey ?? '',
      cityKey: existingLock.cityKey ?? 'main',
    };
  }
  return {
    status: 'UNPAIRED',
    brandHandle: subdomainHandle || null,
    reason: 'Terminal is not paired to any branch.',
  };
}

function buildLockPayload(params: {
  readonly staff: PosLoginResponse['staff'];
  readonly deviceCtx: PosDeviceContextResponse;
  readonly existingLock: TerminalLock | null;
  readonly fallbackMode: TerminalMode;
}) {
  const { staff, deviceCtx, existingLock, fallbackMode } = params;
  const paired = deviceCtx.status === 'PAIRED' ? deviceCtx : null;

  return {
    deviceId: paired?.deviceId ?? existingLock?.deviceId,
    deviceCode: paired?.deviceCode ?? existingLock?.deviceCode,
    terminalLabel: paired?.terminalLabel ?? existingLock?.terminalLabel,
    brandId: staff.brandId,
    branchId: staff.activeBranchId,
    brandHandle: staff.brandHandle,
    brandName: paired?.brandName ?? existingLock?.brandName,
    branchName: paired?.branchName ?? existingLock?.branchName,
    branchKey: staff.activeBranchKey,
    branchCount: staff.assignedBranches?.length ?? 1,
    currencyCode: paired?.currencyCode,
    mode: paired?.terminalMode ?? fallbackMode,
  };
}

function resolveLoginHeaderMeta(
  deviceCtx: PosDeviceContextResponse,
  existingLock: TerminalLock | null,
) {
  if (deviceCtx.status === 'PAIRED') {
    const citySuffix = deviceCtx.city ? ` (${deviceCtx.city})` : '';
    return {
      title: deviceCtx.brandName,
      subtitle: `${deviceCtx.branchName}${citySuffix} • ${deviceCtx.deviceCode}`,
      badgeLabel: deviceCtx.terminalLabel,
      badgeKind: 'PAIRED' as const,
    };
  }
  return {
    title: 'POS Shift Sign In',
    subtitle: 'Enter your staff credentials to start your shift.',
    badgeLabel: existingLock?.isLocked ? 'Locked' : null,
    badgeKind: 'LOCKED' as const,
  };
}

function PasswordShiftForm(props: {
  readonly isDevicePaired: boolean;
  readonly showBrandInput: boolean;
  readonly isBrandReadOnly: boolean;
  readonly brandHandle: string;
  readonly onBrandHandleChange: (val: string) => void;
  readonly identifier: string;
  readonly onIdentifierChange: (val: string) => void;
  readonly password: string;
  readonly onPasswordChange: (val: string) => void;
  readonly mode: TerminalMode;
  readonly onModeChange: (val: TerminalMode) => void;
  readonly errorMessage?: string;
  readonly isPending: boolean;
  readonly onSubmit: () => void;
}) {
  const [showPassword, setShowPassword] = useState(false);
  const canSubmit =
    Boolean(props.brandHandle.trim()) &&
    Boolean(props.identifier.trim()) &&
    Boolean(props.password) &&
    !props.isPending;

  return (
    <form
      className='space-y-3'
      onSubmit={(e) => {
        e.preventDefault();
        if (canSubmit) props.onSubmit();
      }}>
      {props.showBrandInput && (
        <div className='space-y-1.5'>
          <label className='font-medium text-xs' htmlFor='pos-brand'>
            Restaurant Handle
          </label>
          <Input
            id='pos-brand'
            value={props.brandHandle}
            readOnly={props.isBrandReadOnly}
            onChange={(e) => props.onBrandHandleChange(e.target.value)}
            placeholder='e.g. pizza-hut'
          />
        </div>
      )}

      <div className='space-y-1.5'>
        <label className='font-medium text-xs' htmlFor='pos-identifier'>
          Staff Username or Email
        </label>
        <Input
          id='pos-identifier'
          value={props.identifier}
          onChange={(e) => props.onIdentifierChange(e.target.value)}
          placeholder='username or staff@brand.com'
        />
      </div>

      <div className='space-y-1.5'>
        <div className='flex items-center justify-between gap-2'>
          <label className='font-medium text-xs' htmlFor='pos-password'>
            Password
          </label>
          <button
            type='button'
            aria-label='Hold to reveal password'
            onPointerDown={() => setShowPassword(true)}
            onPointerUp={() => setShowPassword(false)}
            onPointerLeave={() => setShowPassword(false)}
            onPointerCancel={() => setShowPassword(false)}
            onBlur={() => setShowPassword(false)}
            className='inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium text-[11px] text-muted-foreground transition-colors select-none hover:bg-muted hover:text-foreground'>
            <Eye className='size-3' />
            <span>{showPassword ? 'Showing' : 'Hold to Show'}</span>
          </button>
        </div>
        <Input
          id='pos-password'
          type={showPassword ? 'text' : 'password'}
          value={props.password}
          onChange={(e) => props.onPasswordChange(e.target.value)}
          placeholder='••••••••'
        />
      </div>

      {!props.isDevicePaired && (
        <div className='space-y-1.5'>
          <span className='font-medium text-xs'>Station Type</span>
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
                type='button'
                size='sm'
                variant={props.mode === item ? 'default' : 'outline'}
                onPress={() => props.onModeChange(item)}>
                {item}
              </Button>
            ))}
          </div>
        </div>
      )}

      {props.errorMessage && <p className='text-destructive text-xs'>{props.errorMessage}</p>}

      <Button type='submit' className='w-full' isDisabled={!canSubmit}>
        {props.isPending ? 'Signing in...' : 'Start Shift'}
      </Button>
    </form>
  );
}

function PosShiftSignInCard(props: {
  readonly deviceCtx: PosDeviceContextResponse;
  readonly existingLock: TerminalLock | null;
  readonly subdomainHandle: string;
  readonly authTab: 'PIN' | 'PASSWORD';
  readonly onAuthTabChange: (tab: 'PIN' | 'PASSWORD') => void;
  readonly brandHandle: string;
  readonly onBrandHandleChange: (val: string) => void;
  readonly identifier: string;
  readonly onIdentifierChange: (val: string) => void;
  readonly password: string;
  readonly onPasswordChange: (val: string) => void;
  readonly mode: TerminalMode;
  readonly onModeChange: (val: TerminalMode) => void;
  readonly pinError?: string;
  readonly isPinPending: boolean;
  readonly onSubmitPin: (creds: { staffCode: string; pin: string }) => void;
  readonly passwordError?: string;
  readonly isPasswordPending: boolean;
  readonly onSubmitPassword: () => void;
}) {
  const isDevicePaired = props.deviceCtx.status === 'PAIRED';
  const effectiveTab = isDevicePaired ? props.authTab : 'PASSWORD';
  const header = resolveLoginHeaderMeta(props.deviceCtx, props.existingLock);

  return (
    <main className='mx-auto flex min-h-dvh max-w-md flex-col justify-center p-6'>
      <Card>
        <CardHeader>
          <div className='flex items-center justify-between gap-2'>
            <CardTitle>{header.title}</CardTitle>
            {header.badgeLabel && (
              <Badge variant='secondary' className='gap-1'>
                {header.badgeKind === 'PAIRED' ? (
                  <ShieldCheck className='size-3 text-emerald-600' />
                ) : (
                  <Lock className='size-3' />
                )}
                {header.badgeLabel}
              </Badge>
            )}
          </div>
          <CardDescription>{header.subtitle}</CardDescription>
        </CardHeader>

        <CardContent className='space-y-4'>
          {isDevicePaired && (
            <div className='grid grid-cols-2 gap-1.5 rounded-full bg-muted p-1'>
              <Button
                size='xs'
                variant={effectiveTab === 'PIN' ? 'default' : 'ghost'}
                className='gap-1'
                onPress={() => props.onAuthTabChange('PIN')}>
                <KeyRound className='size-3' />
                <span>Staff PIN Pad</span>
              </Button>
              <Button
                size='xs'
                variant={effectiveTab === 'PASSWORD' ? 'default' : 'ghost'}
                className='gap-1'
                onPress={() => props.onAuthTabChange('PASSWORD')}>
                <UserCheck className='size-3' />
                <span>Manager Password</span>
              </Button>
            </div>
          )}

          {effectiveTab === 'PIN' && isDevicePaired ? (
            <StaffPinKeypad
              isPending={props.isPinPending}
              errorMessage={props.pinError}
              onSubmitPin={props.onSubmitPin}
            />
          ) : (
            <PasswordShiftForm
              isDevicePaired={isDevicePaired}
              showBrandInput={!isDevicePaired && !props.subdomainHandle}
              isBrandReadOnly={Boolean(props.existingLock?.isLocked)}
              brandHandle={props.brandHandle}
              onBrandHandleChange={props.onBrandHandleChange}
              identifier={props.identifier}
              onIdentifierChange={props.onIdentifierChange}
              password={props.password}
              onPasswordChange={props.onPasswordChange}
              mode={props.mode}
              onModeChange={props.onModeChange}
              errorMessage={props.passwordError}
              isPending={props.isPasswordPending}
              onSubmit={props.onSubmitPassword}
            />
          )}

          {IS_DEV_DEBUG && (
            <div className='border-t border-border pt-3'>
              <DevWipeButton />
            </div>
          )}
        </CardContent>
      </Card>
    </main>
  );
}

function PosLoginPage() {
  const navigate = useNavigate();
  const existingLock = useSyncExternalStore(authStore.subscribe, authStore.getTerminalLock);
  const lastPos = useSyncExternalStore(authStore.subscribe, authStore.getLastPosContext);

  const [devSkipGate, setDevSkipGate] = useState(false);
  const [authTab, setAuthTab] = useState<'PIN' | 'PASSWORD'>('PIN');

  const subdomainHandle = inferPosSubdomainHandle();
  const rememberedHandle =
    existingLock?.brandHandle ?? lastPos?.brandHandle ?? subdomainHandle ?? '';
  const rememberedMode = existingLock?.mode ?? lastPos?.mode ?? TerminalMode.POS;

  const [brandHandle, setBrandHandle] = useState(rememberedHandle);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState(() => (IS_DEV_DEBUG ? 'Password123!' : ''));
  const [mode, setMode] = useState<TerminalMode>(rememberedMode);

  const initialContext = buildInitialDeviceContext(existingLock, subdomainHandle);

  const deviceContextQuery = useQuery({
    queryKey: [
      '/api/pos/device/context',
    ],
    initialData: initialContext,
    staleTime: 0,
    queryFn: async () => {
      const { data } = await api.GET('/api/pos/device/context');
      if (!data) return initialContext;
      await authStore.syncDeviceContext(data);
      return data;
    },
  });

  const deviceCtx = deviceContextQuery.data;

  useEffect(() => {
    if (deviceCtx.status === 'PAIRED') {
      setBrandHandle(deviceCtx.brandHandle);
      setMode(deviceCtx.terminalMode);
      setDevSkipGate(false);
      return;
    }
    setBrandHandle(deviceCtx.brandHandle ?? rememberedHandle);
    setMode(rememberedMode);
  }, [
    deviceCtx,
    rememberedHandle,
    rememberedMode,
  ]);

  const completeStaffShiftSignIn = async (data: PosLoginResponse) => {
    const s = data.staff;
    const lockPayload = buildLockPayload({
      staff: s,
      deviceCtx,
      existingLock,
      fallbackMode: mode,
    });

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
      currencyCode: lockPayload.currencyCode,
      activeBranchId: s.activeBranchId,
      activeBranchKey: s.activeBranchKey,
      roleId: s.roleId,
      assignedBranches: s.assignedBranches,
    });

    await authStore.lockTerminal(lockPayload);

    logger.info('POS shift started for {brandHandle} branch {branchId}', {
      brandHandle: s.brandHandle,
      branchId: s.activeBranchId,
    });

    await navigate({
      to: '/pos',
      replace: true,
    });
  };

  const pinLoginMutation = useMutation({
    mutationFn: async (params: { staffCode: string; pin: string }) => {
      const { data } = await api.POST('/api/pos/auth/pin-login', {
        body: params,
      });
      if (!data) throw new Error('Missing POS PIN login response');
      return data;
    },
    onSuccess: completeStaffShiftSignIn,
  });

  const passwordLoginMutation = useMutation({
    mutationFn: async (body: PosLoginBody) => {
      const { data } = await api.POST('/api/pos/auth/login', {
        body,
      });
      if (!data) throw new Error('Missing POS login response');
      return data;
    },
    onSuccess: completeStaffShiftSignIn,
  });

  const handlePasswordLogin = () => {
    const cleanId = identifier.trim();
    passwordLoginMutation.mutate({
      brandHandle: brandHandle.trim().toLowerCase(),
      identifier: cleanId,
      email: cleanId.includes('@') ? cleanId : undefined,
      password,
    });
  };

  if (deviceCtx.status !== 'PAIRED' && !devSkipGate) {
    return (
      <main className='mx-auto flex min-h-dvh max-w-md flex-col justify-center p-6'>
        <TerminalActivationGate
          context={deviceCtx}
          onPaired={async () => {
            await deviceContextQuery.refetch();
          }}
          onSkipToDevPasswordLogin={
            IS_DEV_DEBUG
              ? () => {
                  setDevSkipGate(true);
                  setAuthTab('PASSWORD');
                }
              : undefined
          }
        />
        <DevWipeButton className='mt-3 w-full text-destructive hover:bg-destructive/10' />
      </main>
    );
  }

  return (
    <PosShiftSignInCard
      deviceCtx={deviceCtx}
      existingLock={existingLock}
      subdomainHandle={subdomainHandle}
      authTab={authTab}
      onAuthTabChange={setAuthTab}
      brandHandle={brandHandle}
      onBrandHandleChange={setBrandHandle}
      identifier={identifier}
      onIdentifierChange={setIdentifier}
      password={password}
      onPasswordChange={setPassword}
      mode={mode}
      onModeChange={setMode}
      pinError={pinLoginMutation.error?.message}
      isPinPending={pinLoginMutation.isPending}
      onSubmitPin={(creds) => pinLoginMutation.mutate(creds)}
      passwordError={passwordLoginMutation.error?.message}
      isPasswordPending={passwordLoginMutation.isPending}
      onSubmitPassword={handlePasswordLogin}
    />
  );
}
