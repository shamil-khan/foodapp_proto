import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, KeyRound, ShieldAlert, ShieldCheck, Smartphone } from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  PosDeviceContextResponse,
  RequestDevicePairingResponse,
  TerminalMode,
} from '@/api/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { SixDigitOtpInput } from '@/components/ui/six-digit-otp-input';
import { fetchStationAvailability } from '@/features/pos-team/api/pos-team-api';
import { validateStationNumberInput } from '@/features/pos-team/domain/permission-policy';
import { api } from '@/lib/api-client';
import { API_ROUTES } from '@/lib/api-routes';
import { authStore } from '@/lib/auth-store';
import { IS_DEV_DEBUG, inferPosSubdomainHandle } from '@/lib/dev-env';
import { collectTerminalTelemetry } from '@/lib/device-telemetry';
import { OTP_CODE_LENGTH, STATION_NUMBER_LENGTH, sanitizeDigits } from '@/lib/numeric-input';

function PairingStepOneForm(props: {
  readonly hasHostBrandHandle: boolean;
  readonly brandHandleInput: string;
  readonly onBrandHandleChange: (val: string) => void;
  readonly staffIdentifier: string;
  readonly onStaffIdentifierChange: (val: string) => void;
  readonly terminalLabel: string;
  readonly onTerminalLabelChange: (val: string) => void;
  readonly stationNumber: string;
  readonly onStationNumberChange: (val: string) => void;
  readonly stationStatusMessage: string | null;
  readonly isStationAvailable: boolean;
  readonly assetTag: string;
  readonly onAssetTagChange: (val: string) => void;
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
        <li>2. Confirm Station Name and 4-digit Station Number, then tap Send OTP.</li>
        <li>3. Enter the 6-digit approval code to bind this terminal.</li>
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

      <div className='grid grid-cols-2 gap-2.5'>
        <div className='space-y-1'>
          <label htmlFor='gate-station-num' className='font-medium text-xs'>
            Station # (0001–9999)
          </label>
          <Input
            id='gate-station-num'
            inputMode='numeric'
            maxLength={4}
            value={props.stationNumber}
            onChange={(e) =>
              props.onStationNumberChange(sanitizeDigits(e.target.value, STATION_NUMBER_LENGTH))
            }
            placeholder='0001'
            className='font-mono'
          />
          {props.stationStatusMessage && (
            <p
              className={`text-[11px] ${props.isStationAvailable ? 'text-emerald-600' : 'text-destructive'}`}>
              {props.stationStatusMessage}
            </p>
          )}
        </div>

        <div className='space-y-1'>
          <label htmlFor='gate-asset-tag' className='font-medium text-xs'>
            Asset Tag (Optional)
          </label>
          <Input
            id='gate-asset-tag'
            value={props.assetTag}
            onChange={(e) => props.onAssetTagChange(e.target.value)}
            placeholder='e.g. IPAD-FRONT-01'
          />
        </div>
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
        isDisabled={props.isRequestPending || !props.isStationAvailable}>
        <KeyRound className='size-4' />
        <span>{props.isRequestPending ? 'Sending OTP...' : 'Send Activation OTP'}</span>
      </Button>

      {IS_DEV_DEBUG && (
        <div className='space-y-2 border-t border-border pt-3'>
          <Button
            variant='secondary'
            size='sm'
            className='w-full gap-1.5'
            onPress={props.onDevPair}
            isDisabled={props.isDevPairPending || !props.isStationAvailable}>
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
          Branch: {props.session.branchName} • Station #{props.session.stationNumber} • Ref{' '}
          <span className='font-mono'>{props.session.pairingCode}</span>
        </p>
        {props.session.devOtpPreview && (
          <p className='font-mono text-primary'>Dev OTP Preview: {props.session.devOtpPreview}</p>
        )}
      </div>

      <div className='space-y-1.5'>
        <span className='block font-medium text-xs'>6-Digit Approval Code</span>
        <SixDigitOtpInput
          ariaLabel='6-Digit Approval Code'
          maxLength={OTP_CODE_LENGTH}
          showSeparator
          value={props.otpCode}
          onChange={props.onOtpCodeChange}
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

// 2-step terminal pairing gate with live 4-digit station number check, telemetry & InputOTP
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
  const detectedHandle = props.context.brandHandle ?? inferPosSubdomainHandle();
  const [brandHandleInput, setBrandHandleInput] = useState(detectedHandle);
  const [staffIdentifier, setStaffIdentifier] = useState('');
  const [terminalLabel, setTerminalLabel] = useState('Front Counter Till 1');
  const [stationNumber, setStationNumber] = useState('');
  const [assetTag, setAssetTag] = useState('');
  const [stationStatusMessage, setStationStatusMessage] = useState<string | null>(null);
  const [isStationAvailable, setIsStationAvailable] = useState(true);
  const [terminalMode, setTerminalMode] = useState<TerminalMode>('POS');
  const [pairingSession, setPairingSession] = useState<RequestDevicePairingResponse | null>(null);
  const [otpCode, setOtpCode] = useState('');

  const effectiveBrandHandle = (props.context.brandHandle ?? brandHandleInput).trim().toLowerCase();

  useEffect(() => {
    if (!effectiveBrandHandle || effectiveBrandHandle.length < 2) {
      setStationStatusMessage(null);
      setIsStationAvailable(true);
      return;
    }

    const localCheck = validateStationNumberInput(stationNumber);
    if (!localCheck.isValid) {
      setStationStatusMessage(localCheck.error);
      setIsStationAvailable(false);
      return;
    }

    const timer = window.setTimeout(() => {
      void fetchStationAvailability({
        brandHandle: props.context.brandHandle ? undefined : effectiveBrandHandle,
        stationNumber: stationNumber.trim() || undefined,
      })
        .then((res) => {
          if (!res) return;
          if (!stationNumber.trim()) {
            setStationNumber(res.nextAvailableStationNumber);
            setStationStatusMessage(`Next free: #${res.nextAvailableStationNumber}`);
            setIsStationAvailable(true);
            return;
          }
          setIsStationAvailable(res.isRequestedAvailable);
          setStationStatusMessage(
            res.isRequestedAvailable
              ? `Station #${stationNumber} is available`
              : `Station #${stationNumber} in use (try #${res.nextAvailableStationNumber})`,
          );
        })
        .catch(() => {
          setStationStatusMessage(null);
          setIsStationAvailable(true);
        });
    }, 300);

    return () => window.clearTimeout(timer);
  }, [
    effectiveBrandHandle,
    props.context.brandHandle,
    stationNumber,
  ]);
  const requestOtpMutation = useMutation({
    mutationFn: async () => {
      if (!effectiveBrandHandle) {
        throw new Error('Enter your Restaurant Handle (or open pos-{brand}.localhost:5173).');
      }
      if (!staffIdentifier.trim()) {
        throw new Error('Enter a manager username or numeric staff code.');
      }
      const telemetry = await collectTerminalTelemetry();
      const { data } = await api.POST(API_ROUTES.DEVICES.PAIR_REQUEST, {
        body: {
          brandHandle: props.context.brandHandle ? undefined : effectiveBrandHandle,
          staffIdentifier: staffIdentifier.trim(),
          stationNumber: stationNumber.trim() || undefined,
          terminalLabel: terminalLabel.trim() || 'Counter Terminal',
          terminalMode,
          hardwareId: telemetry.hardwareId,
          hardwarePlatform: telemetry.hardwarePlatform,
          deviceModel: telemetry.deviceModel,
          assetTag: assetTag.trim() || null,
        },
      });
      if (!data) throw new Error('Failed to create terminal pairing session.');
      return data;
    },
    onSuccess: (session) => {
      setPairingSession(session);
      setOtpCode(IS_DEV_DEBUG && session.devOtpPreview ? session.devOtpPreview : '');
    },
  });

  const verifyOtpMutation = useMutation({
    mutationFn: async () => {
      if (!pairingSession) throw new Error('No active pairing session.');
      const { data } = await api.POST(API_ROUTES.DEVICES.PAIR_VERIFY, {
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
      const telemetry = await collectTerminalTelemetry();
      const { data } = await api.POST(API_ROUTES.DEVICES.DEV_PAIR, {
        body: {
          brandHandle: props.context.brandHandle ? undefined : effectiveBrandHandle,
          staffIdentifier: staffIdentifier.trim() || '101',
          stationNumber: stationNumber.trim() || undefined,
          terminalLabel: terminalLabel.trim() || 'Dev Counter Terminal',
          terminalMode,
          hardwareId: telemetry.hardwareId,
          hardwarePlatform: telemetry.hardwarePlatform,
          deviceModel: telemetry.deviceModel,
          assetTag: assetTag.trim() || null,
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
      await api.POST(API_ROUTES.DEVICES.UNPAIR);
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
            stationNumber={stationNumber}
            onStationNumberChange={setStationNumber}
            stationStatusMessage={stationStatusMessage}
            isStationAvailable={isStationAvailable}
            assetTag={assetTag}
            onAssetTagChange={setAssetTag}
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
