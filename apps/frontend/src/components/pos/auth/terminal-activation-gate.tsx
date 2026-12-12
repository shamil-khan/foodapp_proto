import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, KeyRound, ShieldAlert, ShieldCheck, Smartphone } from 'lucide-react';
import { useState } from 'react';
import type {
  PosDeviceContextResponse,
  RequestDevicePairingResponse,
  TerminalMode,
} from '@/api/models.generated';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api-client';
import { authStore } from '@/lib/auth-store';

function inferSubdomainHandle(): string {
  if (typeof window === 'undefined') return '';
  const host = window.location.hostname.toLowerCase();
  const posMatch = /^pos-([a-z0-9-]+)\./.exec(host);
  if (posMatch?.[1]) return posMatch[1];
  if (import.meta.env.DEV && host.endsWith('.localhost')) {
    const sub = host.slice(0, -'.localhost'.length);
    if (sub && sub !== 'www' && sub !== 'admin') return sub;
  }
  return '';
}

function PairingStepOneForm(props: {
  readonly hasHostBrandHandle: boolean;
  readonly brandHandleInput: string;
  readonly onBrandHandleChange: (val: string) => void;
  readonly staffIdentifier: string;
  readonly onStaffIdentifierChange: (val: string) => void;
  readonly terminalLabel: string;
  readonly onTerminalLabelChange: (val: string) => void;
  readonly terminalMode: TerminalMode;
  readonly onTerminalModeChange: (val: TerminalMode) => void;
  readonly onRequestOtp: () => void;
  readonly isRequestPending: boolean;
  readonly onDevPair: () => void;
  readonly isDevPairPending: boolean;
  readonly onSkipToDevPasswordLogin?: () => void;
}) {
  return (
    <div className='space-y-3'>
      <ol className='space-y-1 rounded-2xl bg-muted/60 p-3 text-muted-foreground text-xs'>
        <li>1. Enter your Restaurant Handle and a Manager Username or Staff Code.</li>
        <li>2. Tap Send Activation OTP to message a 6-digit code to the manager.</li>
        <li>3. Enter the 6-digit code to permanently authorize this terminal.</li>
      </ol>

      {!props.hasHostBrandHandle && (
        <div className='space-y-1'>
          <label htmlFor='gate-brand-handle' className='font-medium text-xs'>
            Restaurant Handle
          </label>
          <Input
            id='gate-brand-handle'
            value={props.brandHandleInput}
            onChange={(e) => props.onBrandHandleChange(e.target.value)}
            placeholder='e.g. pizza-hut'
          />
        </div>
      )}

      <div className='space-y-1'>
        <label htmlFor='gate-staff-id' className='font-medium text-xs'>
          Manager Username or Staff Code
        </label>
        <Input
          id='gate-staff-id'
          value={props.staffIdentifier}
          onChange={(e) => props.onStaffIdentifierChange(e.target.value)}
          placeholder='e.g. tom or 101'
        />
      </div>

      <div className='space-y-1'>
        <label htmlFor='gate-terminal-label' className='font-medium text-xs'>
          Station Name
        </label>
        <Input
          id='gate-terminal-label'
          value={props.terminalLabel}
          onChange={(e) => props.onTerminalLabelChange(e.target.value)}
          placeholder='Front Counter Till 1'
        />
      </div>

      <div className='space-y-1'>
        <span className='block font-medium text-xs'>Station Type</span>
        <div className='flex gap-1.5'>
          {(
            [
              'POS',
              'KDS',
              'KIOSK',
            ] as const
          ).map((modeOption) => (
            <Button
              key={modeOption}
              size='xs'
              variant={props.terminalMode === modeOption ? 'default' : 'outline'}
              onPress={() => props.onTerminalModeChange(modeOption)}>
              {modeOption}
            </Button>
          ))}
        </div>
      </div>

      <Button
        className='w-full gap-1.5'
        onPress={props.onRequestOtp}
        isDisabled={props.isRequestPending}>
        <KeyRound className='size-4' />
        <span>{props.isRequestPending ? 'Sending OTP...' : 'Send Activation OTP'}</span>
      </Button>

      {import.meta.env.DEV && (
        <div className='space-y-2 border-t border-border pt-3'>
          <Button
            variant='secondary'
            size='sm'
            className='w-full gap-1.5'
            onPress={props.onDevPair}
            isDisabled={props.isDevPairPending}>
            <ShieldCheck className='size-4' />
            <span>
              {props.isDevPairPending
                ? 'Authorizing Terminal...'
                : 'Dev: Quick-Pair Terminal (Skip OTP)'}
            </span>
          </Button>
          {props.onSkipToDevPasswordLogin && (
            <Button
              variant='ghost'
              size='xs'
              className='w-full text-muted-foreground'
              onPress={props.onSkipToDevPasswordLogin}>
              Dev: Bypass Pairing &amp; Sign In with Password
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function PairingStepTwoForm(props: {
  readonly session: RequestDevicePairingResponse;
  readonly otpCode: string;
  readonly onOtpCodeChange: (val: string) => void;
  readonly onBack: () => void;
  readonly onVerify: () => void;
  readonly isVerifyPending: boolean;
}) {
  return (
    <div className='space-y-3'>
      <div className='space-y-1 rounded-2xl border border-border bg-muted/50 p-3 text-xs'>
        <p className='flex items-center gap-1.5 font-semibold'>
          <CheckCircle2 className='size-3.5 text-emerald-600' />
          <span>OTP Sent to {props.session.maskedDestination}</span>
        </p>
        <p className='text-muted-foreground'>
          Branch: {props.session.branchName} • Ref{' '}
          <span className='font-mono'>{props.session.pairingCode}</span>
        </p>
        {props.session.devOtpPreview && (
          <p className='font-mono text-primary'>Dev OTP Preview: {props.session.devOtpPreview}</p>
        )}
      </div>

      <div className='space-y-1'>
        <label htmlFor='gate-otp-input' className='font-medium text-xs'>
          6-Digit Approval Code
        </label>
        <Input
          id='gate-otp-input'
          inputMode='numeric'
          maxLength={6}
          value={props.otpCode}
          onChange={(e) => props.onOtpCodeChange(e.target.value.replace(/[^0-9]/g, ''))}
          placeholder='123456'
          className='text-center font-mono text-lg tracking-widest'
        />
      </div>

      <div className='flex gap-2'>
        <Button variant='outline' size='sm' onPress={props.onBack}>
          Back
        </Button>
        <Button
          className='flex-1'
          onPress={props.onVerify}
          isDisabled={props.otpCode.trim().length !== 6 || props.isVerifyPending}>
          {props.isVerifyPending ? 'Activating...' : 'Complete Pairing'}
        </Button>
      </div>
    </div>
  );
}

/**
 * Clean, zero-jargon 2-step terminal pairing gate:
 * Step 1: Enter Restaurant Handle (auto-detected from subdomain) + Manager Username/Code -> Send OTP.
 * Step 2: Enter the 6-digit OTP received by the manager to activate this terminal.
 */
export function TerminalActivationGate(props: {
  readonly context: Exclude<
    PosDeviceContextResponse,
    {
      status: 'PAIRED';
    }
  >;
  readonly onPaired: () => Promise<void>;
  readonly onSkipToDevPasswordLogin?: () => void;
}) {
  const detectedHandle = props.context.brandHandle ?? inferSubdomainHandle();
  const [brandHandleInput, setBrandHandleInput] = useState(detectedHandle);
  const [staffIdentifier, setStaffIdentifier] = useState('');
  const [terminalLabel, setTerminalLabel] = useState('Front Counter Till 1');
  const [terminalMode, setTerminalMode] = useState<TerminalMode>('POS');
  const [pairingSession, setPairingSession] = useState<RequestDevicePairingResponse | null>(null);
  const [otpCode, setOtpCode] = useState('');

  const effectiveBrandHandle = (props.context.brandHandle ?? brandHandleInput).trim().toLowerCase();

  const requestOtpMutation = useMutation({
    mutationFn: async () => {
      if (!effectiveBrandHandle) {
        throw new Error('Enter your Restaurant Handle (or open pos-{brand}.localhost:5173).');
      }
      if (!staffIdentifier.trim()) {
        throw new Error('Enter a manager username or numeric staff code.');
      }
      const { data } = await api.POST('/api/pos/device/pair/request', {
        body: {
          brandHandle: props.context.brandHandle ? undefined : effectiveBrandHandle,
          staffIdentifier: staffIdentifier.trim(),
          terminalLabel: terminalLabel.trim() || 'Counter Terminal',
          terminalMode,
        },
      });
      if (!data) throw new Error('Failed to create terminal pairing session.');
      return data;
    },
    onSuccess: (session) => {
      setPairingSession(session);
      setOtpCode('');
    },
  });

  const verifyOtpMutation = useMutation({
    mutationFn: async () => {
      if (!pairingSession) throw new Error('No active pairing session.');
      const { data } = await api.POST('/api/pos/device/pair/verify', {
        body: {
          pairingSessionId: pairingSession.pairingSessionId,
          otpCode: otpCode.trim(),
        },
      });
      if (!data) throw new Error('Failed to verify pairing OTP.');
      return data;
    },
    onSuccess: async () => {
      await props.onPaired();
    },
  });

  const devPairMutation = useMutation({
    mutationFn: async () => {
      if (!effectiveBrandHandle) {
        throw new Error('Enter a Restaurant Handle first (e.g. pizza-hut).');
      }
      const { data } = await api.POST('/api/pos/devices/dev-pair', {
        body: {
          brandHandle: props.context.brandHandle ? undefined : effectiveBrandHandle,
          staffIdentifier: staffIdentifier.trim() || '101',
          terminalLabel: terminalLabel.trim() || 'Dev Counter Terminal',
          terminalMode,
        },
      });
      if (!data) throw new Error('Dev terminal pairing failed.');
      return data;
    },
    onSuccess: async () => {
      await props.onPaired();
    },
  });

  const handleResetLocalCookie = async () => {
    try {
      await api.POST('/api/pos/device/unpair');
    } catch {
      // Ignore network errors when clearing stale local cookie
    }
    await authStore.unlockTerminal();
    setPairingSession(null);
    setOtpCode('');
  };

  const errorMessage =
    requestOtpMutation.error?.message ??
    verifyOtpMutation.error?.message ??
    devPairMutation.error?.message;

  const isStatusWarning = props.context.status !== 'UNPAIRED';

  return (
    <Card className='w-full max-w-md'>
      <CardHeader>
        <div className='flex items-center justify-between gap-2'>
          <div className='flex items-center gap-2'>
            <Smartphone className='size-5 text-primary' />
            <CardTitle>Pair POS Terminal</CardTitle>
          </div>
          <Badge variant={isStatusWarning ? 'destructive' : 'secondary'}>
            {pairingSession ? 'Step 2 of 2' : 'Step 1 of 2'}
          </Badge>
        </div>
        <CardDescription>
          {pairingSession
            ? 'Enter the 6-digit approval code sent to your branch manager.'
            : 'Link this device to your restaurant branch before staff can sign in.'}
        </CardDescription>
      </CardHeader>

      <CardContent className='space-y-4'>
        {isStatusWarning && (
          <div className='flex items-start gap-2 rounded-2xl border border-destructive/40 bg-destructive/10 p-3 text-destructive text-xs'>
            <ShieldAlert className='mt-0.5 size-4 shrink-0' />
            <div className='space-y-1.5'>
              <p>{props.context.reason}</p>
              <Button size='xs' variant='outline' onPress={() => void handleResetLocalCookie()}>
                Reset Terminal Token
              </Button>
            </div>
          </div>
        )}

        {errorMessage && (
          <p className='rounded-2xl bg-destructive/10 p-2.5 text-destructive text-xs'>
            {errorMessage}
          </p>
        )}

        {!pairingSession ? (
          <PairingStepOneForm
            hasHostBrandHandle={Boolean(props.context.brandHandle)}
            brandHandleInput={brandHandleInput}
            onBrandHandleChange={setBrandHandleInput}
            staffIdentifier={staffIdentifier}
            onStaffIdentifierChange={setStaffIdentifier}
            terminalLabel={terminalLabel}
            onTerminalLabelChange={setTerminalLabel}
            terminalMode={terminalMode}
            onTerminalModeChange={setTerminalMode}
            onRequestOtp={() => requestOtpMutation.mutate()}
            isRequestPending={requestOtpMutation.isPending}
            onDevPair={() => devPairMutation.mutate()}
            isDevPairPending={devPairMutation.isPending}
            onSkipToDevPasswordLogin={props.onSkipToDevPasswordLogin}
          />
        ) : (
          <PairingStepTwoForm
            session={pairingSession}
            otpCode={otpCode}
            onOtpCodeChange={setOtpCode}
            onBack={() => {
              setPairingSession(null);
              setOtpCode('');
            }}
            onVerify={() => verifyOtpMutation.mutate()}
            isVerifyPending={verifyOtpMutation.isPending}
          />
        )}
      </CardContent>
    </Card>
  );
}
