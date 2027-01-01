import { useMutation, useQuery } from '@tanstack/react-query';
import { CheckCircle2, Eye, Globe, KeyRound, MapPin, ShieldCheck, Sparkles, Store } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  billingQueries,
  registerBrandWithOtp,
  requestBrandOnboardingOtp,
} from '@/api/modules/billing.api';
import type {
  BillingCycle,
  BrandType,
  OnboardingPlanOption,
  RegionalOnboardingOptionsResponse,
} from '@/api/types';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button, LinkButton } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { ReactNode } from 'react';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { SixDigitOtpInput } from '@/components/ui/six-digit-otp-input';
import { Skeleton } from '@/components/ui/skeleton';
import { LegalAgreementInline } from '@/features/onboarding/components/legal-agreement-inline';
import { api } from '@/lib/api-client';
import { authStore } from '@/lib/auth-store';
import { IS_DEV_DEBUG } from '@/lib/dev-env';
import { formatPrice } from '@/lib/format';
import { OTP_CODE_LENGTH } from '@/lib/numeric-input';

const BRAND_TYPES: readonly {
  readonly value: BrandType;
  readonly label: string;
  readonly hint: string;
}[] = [
  { value: 'HOME_KITCHEN', label: 'Home Kitchen', hint: 'Solo chef + drop-point privacy shield' },
  { value: 'CLOUD_KITCHEN', label: 'Cloud Kitchen', hint: 'Delivery-first dark kitchen' },
  { value: 'SINGLE_BRANCH', label: 'Single Branch', hint: 'Full dine-in, takeaway & POS' },
  { value: 'MULTI_BRANCH', label: 'Multi-Branch', hint: 'Multi-site governance & enterprise' },
];

function FormFieldBlock(props: {
  readonly id: string;
  readonly label: string;
  readonly helper: string;
  readonly children: ReactNode;
}) {
  return (
    <div className='space-y-1.5'>
      <label htmlFor={props.id} className='font-medium text-xs'>
        {props.label}
      </label>
      {props.children}
      <p className='text-[11px] text-muted-foreground'>{props.helper}</p>
    </div>
  );
}

const REGIONS = [
  { code: 'GB', name: 'United Kingdom', currency: 'GBP' },
  { code: 'PK', name: 'Pakistan', currency: 'PKR' },
  { code: 'US', name: 'United States', currency: 'USD' },
  { code: 'CA', name: 'Canada', currency: 'CAD' },
  { code: 'AU', name: 'Australia', currency: 'AUD' },
] as const;

function computeEffectiveMonthlyPreview(
  plan: OnboardingPlanOption | undefined,
  cycle: BillingCycle,
  discountPolicy: RegionalOnboardingOptionsResponse['discountPolicy'],
): {
  readonly baseMonthly: number;
  readonly cycleMonthly: number;
  readonly effectiveMonthly: number;
  readonly cycleDiscountPct: number;
  readonly appliedDiscountPct: number;
  readonly cycleMonths: number;
  readonly totalBilledUpfront: number;
} {
  const cycleMonths = cycle === 'YEARLY' ? 12 : cycle === 'HALF_YEARLY' ? 6 : 1;
  if (!plan || plan.pricingModel === 'CUSTOM_QUOTE') {
    return {
      baseMonthly: 0,
      cycleMonthly: 0,
      effectiveMonthly: 0,
      cycleDiscountPct: 0,
      appliedDiscountPct: 0,
      cycleMonths,
      totalBilledUpfront: 0,
    };
  }
  const base = Number(plan.monthlyBaseFee) || 0;
  const cyclePct = !discountPolicy
    ? 0
    : cycle === 'YEARLY'
      ? Number(discountPolicy.yearlyDiscountPercent) || 0
      : cycle === 'HALF_YEARLY'
        ? Number(discountPolicy.halfYearlyDiscountPercent) || 0
        : 0;
  const launchPct = discountPolicy ? Number(discountPolicy.launchPromoPercent) || 0 : 0;
  const bestPct = Math.max(cyclePct, launchPct);
  const cycleMonthly = Number((base * (1 - cyclePct / 100)).toFixed(2));
  const effectiveMonthly = Number((base * (1 - bestPct / 100)).toFixed(2));
  return {
    baseMonthly: base,
    cycleMonthly,
    effectiveMonthly,
    cycleDiscountPct: cyclePct,
    appliedDiscountPct: bestPct,
    cycleMonths,
    totalBilledUpfront: Number((effectiveMonthly * cycleMonths).toFixed(2)),
  };
}

function StickyContractSummaryCard(props: {
  readonly options: RegionalOnboardingOptionsResponse | undefined;
  readonly activePlan: OnboardingPlanOption | undefined;
  readonly billingCycle: BillingCycle;
  readonly selectedAddons: readonly string[];
  readonly selectedGatewayCode: string;
  readonly acceptedTermsVersion: string;
}) {
  const preview = computeEffectiveMonthlyPreview(
    props.activePlan,
    props.billingCycle,
    props.options?.discountPolicy,
  );
  const currency = props.options?.currencyCode ?? 'GBP';

  return (
    <Card className='lg:sticky lg:top-20'>
      <CardHeader>
        <CardTitle className='text-sm'>Contract &amp; Shield Summary</CardTitle>
        <CardDescription className='text-xs'>
          Term-locked upon OTP verification; Best-Discount-Wins applied automatically.
        </CardDescription>
      </CardHeader>
      <CardContent className='space-y-3 text-xs'>
        <div className='flex items-center justify-between'>
          <span className='text-muted-foreground'>Selected Plan</span>
          <span className='font-semibold'>{props.activePlan?.name ?? '—'}</span>
        </div>
        <div className='flex items-center justify-between'>
          <span className='text-muted-foreground'>Billing Cycle</span>
          <Badge variant='outline'>{props.billingCycle.replace('_', '-')}</Badge>
        </div>
        <div className='flex items-center justify-between'>
          <span className='text-muted-foreground'>Effective Base Fee</span>
          <span className='font-bold text-primary'>
            {props.activePlan?.pricingModel === 'CUSTOM_QUOTE'
              ? 'Custom Quote'
              : `${formatPrice(preview.effectiveMonthly, currency)}/mo`}
          </span>
        </div>
        {props.activePlan?.pricingModel !== 'CUSTOM_QUOTE' && (
          <>
            <div className='flex items-center justify-between'>
              <span className='text-muted-foreground'>Standard Cycle Rate</span>
              <span className='font-medium'>
                {formatPrice(preview.cycleMonthly, currency)}/mo
                {preview.cycleDiscountPct > 0 ? ` (-${preview.cycleDiscountPct}%)` : ''}
              </span>
            </div>
            <div className='flex items-center justify-between'>
              <span className='text-muted-foreground'>
                Total Billed ({preview.cycleMonths} {preview.cycleMonths === 1 ? 'mo' : 'mos'})
              </span>
              <span className='font-bold'>
                {formatPrice(preview.totalBilledUpfront, currency)}
              </span>
            </div>
          </>
        )}
        {preview.appliedDiscountPct > 0 && (
          <div className='flex items-center justify-between text-emerald-700 dark:text-emerald-400'>
            <span>Best-Discount Applied</span>
            <span className='font-semibold'>-{preview.appliedDiscountPct}%</span>
          </div>
        )}
        <div className='flex items-center justify-between'>
          <span className='text-muted-foreground'>Commission Rate</span>
          <span className='font-semibold'>{props.activePlan?.commissionRatePercent ?? '0'}%</span>
        </div>
        <div className='space-y-1 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-emerald-900 dark:text-emerald-200'>
          <div className='flex items-center justify-between gap-2'>
            <span className='flex items-center gap-1 font-semibold text-xs'>
              <ShieldCheck className='size-3.5 text-emerald-600 dark:text-emerald-400' />
              <span>0% Commission Shield</span>
            </span>
            <span className='font-bold text-sm'>
              {formatPrice(props.activePlan?.freeTurnoverShieldAmount ?? '0', currency)}
            </span>
          </div>
          <p className='text-[11px] leading-snug text-emerald-800/90 dark:text-emerald-300/90'>
            Pay <strong>0% order commission</strong> on your first{' '}
            {formatPrice(props.activePlan?.freeTurnoverShieldAmount ?? '0', currency)} in settled
            orders. The {props.activePlan?.commissionRatePercent ?? '0'}% rate only applies after
            this shield is used.
          </p>
        </div>
        <Separator />
        <div className='flex items-center justify-between'>
          <span className='text-muted-foreground'>Add-On Modules</span>
          <span>{props.selectedAddons.length > 0 ? props.selectedAddons.join(', ') : 'None'}</span>
        </div>
        <div className='flex items-center justify-between'>
          <span className='text-muted-foreground'>Settlement Gateway</span>
          <Badge variant='secondary'>{props.selectedGatewayCode || '—'}</Badge>
        </div>
        <div className='flex items-center justify-between'>
          <span className='text-muted-foreground'>Legal Agreement</span>
          <Badge variant={props.acceptedTermsVersion ? 'default' : 'outline'}>
            {props.acceptedTermsVersion ? `v${props.acceptedTermsVersion}` : 'Pending'}
          </Badge>
        </div>
      </CardContent>
    </Card>
  );
}
function OnboardingPlanAndGatewayFields(props: {
  readonly options: RegionalOnboardingOptionsResponse | undefined;
  readonly isLoading: boolean;
  readonly selectedPlanId: string;
  readonly onSelectPlan: (planId: string) => void;
  readonly billingCycle: BillingCycle;
  readonly onSelectCycle: (cycle: BillingCycle) => void;
  readonly selectedAddons: readonly string[];
  readonly onToggleAddon: (moduleKey: string) => void;
  readonly selectedGatewayCode: string;
  readonly onSelectGateway: (gatewayCode: string) => void;
}) {
  const { options } = props;
  if (props.isLoading || !options) {
    return (
      <div className='grid gap-3 sm:grid-cols-2'>
        <Skeleton className='h-24 w-full' />
        <Skeleton className='h-24 w-full' />
      </div>
    );
  }

  const activePlan = options.plans.find((p) => p.id === props.selectedPlanId) ?? options.plans[0];
  const cyclePreview = computeEffectiveMonthlyPreview(
    activePlan,
    props.billingCycle,
    options.discountPolicy,
  );
  const fullCycleListTotal = Number((cyclePreview.baseMonthly * cyclePreview.cycleMonths).toFixed(2));
  const totalCycleSavings = Number(
    (fullCycleListTotal - cyclePreview.totalBilledUpfront).toFixed(2),
  );

  return (
    <>
      <div className='space-y-2.5'>
        {options.plans.map((plan) => (
          <button
            key={plan.id}
            type='button'
            onClick={() => props.onSelectPlan(plan.id)}
            className={`block w-full rounded-2xl border p-3.5 text-left transition ${
              plan.id === (activePlan?.id ?? '')
                ? 'border-primary bg-primary/5 ring-2 ring-primary/20'
                : 'border-border'
            }`}>
            <div className='flex items-center justify-between gap-2'>
              <span className='font-semibold text-sm'>{plan.name}</span>
              <Badge variant='outline'>{plan.pricingModel.replace('_', ' ')}</Badge>
            </div>
            <p className='mt-1 font-bold text-sm'>
              {plan.pricingModel === 'CUSTOM_QUOTE'
                ? 'Custom Quote'
                : `${formatPrice(plan.monthlyBaseFee, plan.currencyCode)}/mo + ${plan.commissionRatePercent}%`}
            </p>
            <div className='mt-2 rounded-xl bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-800 dark:text-emerald-300'>
              <strong>0% Commission Shield:</strong> First{' '}
              {formatPrice(plan.freeTurnoverShieldAmount, plan.currencyCode)} in sales is
              commission-free.
            </div>
          </button>
        ))}
      </div>

      <div className='space-y-2.5 rounded-2xl border border-border/60 bg-muted/25 p-3.5 text-xs'>
        <div className='space-y-2'>
          <span className='block font-semibold'>Billing Cycle &amp; Upfront Total Breakdown</span>
          <div className='grid w-full grid-cols-3 gap-1.5'>
            {(['MONTHLY', 'HALF_YEARLY', 'YEARLY'] as const).map((cycle) => {
              const pct =
                cycle === 'YEARLY'
                  ? Number(options.discountPolicy?.yearlyDiscountPercent) || 0
                  : cycle === 'HALF_YEARLY'
                    ? Number(options.discountPolicy?.halfYearlyDiscountPercent) || 0
                    : 0;
              return (
                <Button
                  key={cycle}
                  type='button'
                  size='sm'
                  className='w-full'
                  variant={props.billingCycle === cycle ? 'default' : 'outline'}
                  onPress={() => props.onSelectCycle(cycle)}>
                  {cycle.replace('_', '-')}
                  {pct > 0 ? ` (-${pct}%)` : ''}
                </Button>
              );
            })}
          </div>
        </div>

        {activePlan && activePlan.pricingModel !== 'CUSTOM_QUOTE' && (
          <div className='space-y-1 border-t border-border/60 pt-2.5 text-[11px]'>
            <div className='flex items-center justify-between text-muted-foreground'>
              <span>
                Standard {cyclePreview.cycleMonths}-month list total (
                {formatPrice(cyclePreview.baseMonthly, options.currencyCode)} ×{' '}
                {cyclePreview.cycleMonths} {cyclePreview.cycleMonths === 1 ? 'mo' : 'mos'})
              </span>
              <span>{formatPrice(fullCycleListTotal, options.currencyCode)}</span>
            </div>
            {totalCycleSavings > 0 && (
              <div className='flex items-center justify-between text-emerald-700 dark:text-emerald-400'>
                <span>
                  Best-Discount savings (-{cyclePreview.appliedDiscountPct}% applied;{' '}
                  {cyclePreview.cycleDiscountPct}% cycle rate locked post-promo)
                </span>
                <span className='font-semibold'>
                  -{formatPrice(totalCycleSavings, options.currencyCode)}
                </span>
              </div>
            )}
            <div className='flex items-center justify-between pt-1 font-bold text-foreground text-xs'>
              <span>
                Total Billed for {props.billingCycle.replace('_', '-')} (
                {formatPrice(cyclePreview.effectiveMonthly, options.currencyCode)}/mo ×{' '}
                {cyclePreview.cycleMonths})
              </span>
              <span className='text-primary'>
                {formatPrice(cyclePreview.totalBilledUpfront, options.currencyCode)}
              </span>
            </div>
          </div>
        )}
      </div>

      {options.addons.length > 0 && (
        <div className='flex flex-wrap items-center gap-1.5'>
          {options.addons.map((addon) => {
            const checked = props.selectedAddons.includes(addon.moduleKey);
            return (
              <Button
                key={addon.id}
                type='button'
                size='xs'
                variant={checked ? 'default' : 'outline'}
                onPress={() => props.onToggleAddon(addon.moduleKey)}>
                <Sparkles className='size-3' />
                <span>
                  {addon.name} (+{formatPrice(addon.monthlyFee, addon.currencyCode)}/mo)
                </span>
              </Button>
            );
          })}
        </div>
      )}

      <div className='flex flex-wrap items-center gap-1.5'>
        {options.gateways.map((gw) => (
          <Button
            key={gw.id}
            type='button'
            size='xs'
            variant={props.selectedGatewayCode === gw.gatewayCode ? 'default' : 'outline'}
            onPress={() => props.onSelectGateway(gw.gatewayCode)}>
            {gw.displayName} ({gw.supportedMethods.join(', ')})
          </Button>
        ))}
      </div>
    </>
  );
}
export function BrandRegistrationForm() {
  const [brandName, setBrandName] = useState('');
  const [handle, setHandle] = useState('');
  const [countryCode, setCountryCode] = useState('GB');
  const [showCountryPicker, setShowCountryPicker] = useState(false);
  const [detectedLocationLabel, setDetectedLocationLabel] = useState<string | null>(null);
  const [brandType, setBrandType] = useState<BrandType>('SINGLE_BRANCH');
  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('YEARLY');
  const [selectedAddons, setSelectedAddons] = useState<string[]>([]);
  const [selectedGatewayCode, setSelectedGatewayCode] = useState('');
  const [acceptedTermsVersion, setAcceptedTermsVersion] = useState('');
  const [branchName, setBranchName] = useState('Main Branch');
  const [city, setCity] = useState('London');
  const [postcodeSector, setPostcodeSector] = useState('W1D 3QU');
  const [streetAddress, setStreetAddress] = useState('14 Oxford Street');
  const [dropPointLabel, setDropPointLabel] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [contactPersonPhone, setContactPersonPhone] = useState('+447700900111');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('Password123!');
  const [showOwnerPassword, setShowOwnerPassword] = useState(false);
  const [otpRequestId, setOtpRequestId] = useState<string | null>(null);
  const [devOtpPreview, setDevOtpPreview] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [createdHandle, setCreatedHandle] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const { data } = await api.GET('/api/geo/ip');
        if (!active || !data) return;
        if (data.city) setCity(data.city);
        if (data.postcodeSector) setPostcodeSector(data.postcodeSector);
        const geoCountry = (data as { readonly countryCode?: string }).countryCode?.toUpperCase();
        if (geoCountry && REGIONS.some((r) => r.code === geoCountry)) {
          setCountryCode(geoCountry);
        }
        setDetectedLocationLabel(
          [data.city, data.postcodeSector].filter(Boolean).join(', ') || null,
        );
      } catch {
        // Keep default GB opening location if IP lookup is offline
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const optionsQuery = useQuery(billingQueries.onboardingOptions(countryCode, brandType));
  const options = optionsQuery.data;

  useEffect(() => {
    if (!options) return;
    if (!options.plans.some((p) => p.id === selectedPlanId)) {
      setSelectedPlanId(options.plans[0]?.id ?? '');
    }
    if (!options.gateways.some((g) => g.gatewayCode === selectedGatewayCode)) {
      const defGw = options.gateways.find((g) => g.isDefaultForRegion) ?? options.gateways[0];
      setSelectedGatewayCode(defGw?.gatewayCode ?? '');
    }
    setAcceptedTermsVersion('');
  }, [options, selectedGatewayCode, selectedPlanId]);

  const requestOtpMutation = useMutation({
    mutationFn: () =>
      requestBrandOnboardingOtp({
        handle: handle.trim().toLowerCase(),
        ownerName: ownerName.trim(),
        ownerEmail: ownerEmail.trim(),
        countryCode,
        planId: selectedPlanId,
        selectedGatewayCode,
        termsAcceptedVersion: acceptedTermsVersion,
      }),
    onSuccess: (res) => {
      setOtpRequestId(res.otpRequestId);
      setDevOtpPreview(res.devOtpPreview ?? null);
      if (IS_DEV_DEBUG && res.devOtpPreview) setOtpCode(res.devOtpPreview);
    },
  });

  const registerMutation = useMutation({
    mutationFn: () => {
      if (!otpRequestId || !options) throw new Error('Request email OTP first');
      return registerBrandWithOtp({
        otpRequestId,
        otpCode: otpCode.trim(),
        brandName: brandName.trim(),
        handle: handle.trim().toLowerCase(),
        brandType,
        countryCode,
        currencyCode: options.currencyCode,
        planId: selectedPlanId,
        billingCycle,
        addonModuleKeys: selectedAddons,
        selectedGatewayCode,
        termsAcceptedVersion: acceptedTermsVersion,
        branchName: branchName.trim(),
        city: city.trim(),
        postcodeSector: postcodeSector.trim(),
        streetAddress: streetAddress.trim(),
        contactPersonName: ownerName.trim(),
        contactPersonPhone: contactPersonPhone.trim(),
        ownerName: ownerName.trim(),
        ownerEmail: ownerEmail.trim(),
        ownerPassword,
        supportsDineIn: brandType === 'SINGLE_BRANCH' || brandType === 'MULTI_BRANCH',
        supportsTakeaway: true,
        supportsPlatformDelivery: true,
        dropPointConfig:
          brandType === 'HOME_KITCHEN' && dropPointLabel.trim()
            ? { label: dropPointLabel.trim(), areaLocality: city.trim() }
            : undefined,
      });
    },
    onSuccess: (res) => {
      const nextHandle = res.brandHandle || handle.trim().toLowerCase();
      setCreatedHandle(nextHandle);
      void authStore.setLastPosBrandHandle(nextHandle);
    },
  });

  if (createdHandle) {
    return (
      <Card className='mx-auto max-w-lg'>
        <CardHeader>
          <Badge className='w-fit gap-1'>
            <CheckCircle2 className='size-3.5' />
            Contract Term-Locked &amp; Onboarded
          </Badge>
          <CardTitle>Welcome to FoodApp, {brandName}!</CardTitle>
          <CardDescription>
            Brand handle <strong>{createdHandle}</strong> is live. Sign in to POS with Restaurant
            Handle <strong>{createdHandle}</strong>, email <strong>{ownerEmail.trim().toLowerCase()}</strong>{' '}
            (or username <strong>{ownerEmail.trim().toLowerCase().split('@')[0]}</strong>), and your
            password.
          </CardDescription>
        </CardHeader>
        <CardContent className='flex gap-3'>
          <LinkButton href='/pos/login'>Open POS Shift Login</LinkButton>
          <LinkButton href='/' variant='outline'>
            View Storefront
          </LinkButton>
        </CardContent>
      </Card>
    );
  }

  const activePlan = options?.plans.find((p) => p.id === selectedPlanId) ?? options?.plans[0];
  const canSendOtp =
    brandName.trim().length >= 2 &&
    handle.trim().length >= 2 &&
    Boolean(selectedPlanId) &&
    Boolean(selectedGatewayCode) &&
    Boolean(acceptedTermsVersion) &&
    ownerName.trim().length >= 2 &&
    ownerEmail.trim().includes('@');
  const errorMessage = requestOtpMutation.error?.message ?? registerMutation.error?.message;

  return (
    <div className='grid gap-6 lg:grid-cols-[1fr_310px] lg:items-start'>
      <div className='space-y-5'>
        <Card>
          <CardHeader>
            <CardTitle>1. Owner Account Credentials</CardTitle>
          </CardHeader>
          <CardContent className='space-y-4'>
            <div className='space-y-4 rounded-2xl border border-border/60 bg-muted/25 p-4'>
              <div>
                <h3 className='font-semibold text-sm'>Primary Brand Owner</h3>
                <p className='text-[11px] text-muted-foreground'>
                  Creates your Brand Owner profile with full POS, billing, and team access.
                </p>
              </div>

              <FormFieldBlock
                id='reg-owner-name'
                label='Owner Full Name'
                helper='Legal name of the primary brand owner and initial POS administrator.'>
                <Input
                  id='reg-owner-name'
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder='e.g. Sarah Jenkins'
                />
              </FormFieldBlock>

              <FormFieldBlock
                id='reg-owner-phone'
                label='Owner Mobile Phone'
                helper='Used for urgent operational alerts and two-factor verification.'>
                <Input
                  id='reg-owner-phone'
                  value={contactPersonPhone}
                  onChange={(e) => setContactPersonPhone(e.target.value)}
                  placeholder='e.g. +447700900111'
                />
              </FormFieldBlock>

              <FormFieldBlock
                id='reg-owner-email'
                label='Owner Login Email'
                helper='Primary sign-in email for POS shift login (username before @ is also auto-created) and billing invoices.'>
                <Input
                  id='reg-owner-email'
                  type='email'
                  value={ownerEmail}
                  onChange={(e) => setOwnerEmail(e.target.value)}
                  placeholder='e.g. sarah@sohoburger.co.uk'
                />
              </FormFieldBlock>

              <div className='space-y-1.5'>
                <div className='flex items-center justify-between gap-2'>
                  <label htmlFor='reg-owner-password' className='font-medium text-xs'>
                    Owner Password
                  </label>
                  <button
                    type='button'
                    aria-label='Hold to reveal password'
                    onPointerDown={() => setShowOwnerPassword(true)}
                    onPointerUp={() => setShowOwnerPassword(false)}
                    onPointerLeave={() => setShowOwnerPassword(false)}
                    onPointerCancel={() => setShowOwnerPassword(false)}
                    onBlur={() => setShowOwnerPassword(false)}
                    className='inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium text-[11px] text-muted-foreground transition-colors select-none hover:bg-muted hover:text-foreground'>
                    <Eye className='size-3' />
                    <span>{showOwnerPassword ? 'Showing' : 'Hold to Show'}</span>
                  </button>
                </div>
                <Input
                  id='reg-owner-password'
                  type={showOwnerPassword ? 'text' : 'password'}
                  value={ownerPassword}
                  onChange={(e) => setOwnerPassword(e.target.value)}
                  placeholder='Minimum 8 characters'
                />
                <p className='text-[11px] text-muted-foreground'>
                  Minimum 8 characters used for POS manager password login.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className='flex items-center gap-2'>
              <Store className='size-5 text-primary' />
              <CardTitle>2. Brand &amp; Opening Location</CardTitle>
            </div>
          </CardHeader>
          <CardContent className='space-y-4'>
            <div className='space-y-2.5 rounded-2xl border border-border/60 bg-muted/25 p-3.5'>
              <div className='flex flex-wrap items-center justify-between gap-2 text-xs'>
                <div className='flex items-center gap-2'>
                  <MapPin className='size-4 text-primary' />
                  <div>
                    <p className='font-semibold'>
                      Opening Region:{' '}
                      {REGIONS.find((r) => r.code === countryCode)?.name ?? countryCode} (
                      {options?.currencyCode ??
                        REGIONS.find((r) => r.code === countryCode)?.currency ??
                        'GBP'}
                      )
                    </p>
                    <p className='text-[11px] text-muted-foreground'>
                      {detectedLocationLabel
                        ? `Auto-detected near ${detectedLocationLabel} via IP • Plans & taxes match this country`
                        : 'Commercial plans, tax rules, and payout gateways match your opening country.'}
                    </p>
                  </div>
                </div>
                <Button
                  type='button'
                  size='xs'
                  variant='outline'
                  className='gap-1'
                  onPress={() => setShowCountryPicker((v) => !v)}>
                  <Globe className='size-3' />
                  <span>{showCountryPicker ? 'Done' : 'Change Country'}</span>
                </Button>
              </div>

              {showCountryPicker && (
                <div className='flex flex-wrap gap-1.5 border-t border-border/60 pt-2.5'>
                  {REGIONS.map((r) => (
                    <Button
                      key={r.code}
                      type='button'
                      size='xs'
                      variant={countryCode === r.code ? 'default' : 'outline'}
                      onPress={() => {
                        setCountryCode(r.code);
                        setShowCountryPicker(false);
                      }}>
                      {r.name} ({r.currency})
                    </Button>
                  ))}
                </div>
              )}
            </div>

            <div className='space-y-4 rounded-2xl border border-border/60 bg-muted/25 p-4'>
              <FormFieldBlock
                id='reg-brand-name'
                label='Brand Name'
                helper='Public restaurant or kitchen name shown on storefronts, receipts, and POS headers.'>
                <Input
                  id='reg-brand-name'
                  value={brandName}
                  onChange={(e) => {
                    setBrandName(e.target.value);
                    setHandle(
                      e.target.value
                        .trim()
                        .toLowerCase()
                        .replace(/[^a-z0-9]+/g, '-')
                        .replace(/^-|-$/g, ''),
                    );
                  }}
                  placeholder='e.g. Soho Burger Co'
                />
              </FormFieldBlock>

              <FormFieldBlock
                id='reg-handle'
                label='Storefront URL Handle'
                helper='Lowercase URL slug (e.g. soho-burger-co) used to sign into POS terminals and access your storefront.'>
                <Input
                  id='reg-handle'
                  value={handle}
                  onChange={(e) => setHandle(e.target.value)}
                  placeholder='e.g. soho-burger-co'
                />
              </FormFieldBlock>

              <FormFieldBlock
                id='reg-branch-name'
                label='Initial Branch Name'
                helper='Display name for your primary location (e.g. Main Branch, Clifton Kitchen).'>
                <Input
                  id='reg-branch-name'
                  value={branchName}
                  onChange={(e) => setBranchName(e.target.value)}
                  placeholder='e.g. Main Branch'
                />
              </FormFieldBlock>

              <FormFieldBlock
                id='reg-city'
                label='City / Town'
                helper='City where this outlet operates for local customer discovery.'>
                <Input
                  id='reg-city'
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder='e.g. London'
                />
              </FormFieldBlock>

              <FormFieldBlock
                id='reg-postcode'
                label='Postcode / Postal Code'
                helper='Used for delivery radius matching and regional tax jurisdiction.'>
                <Input
                  id='reg-postcode'
                  value={postcodeSector}
                  onChange={(e) => setPostcodeSector(e.target.value)}
                  placeholder='e.g. W1D 3QU'
                />
              </FormFieldBlock>

              <FormFieldBlock
                id='reg-street'
                label='Street Address'
                helper='Full physical street address (redacted on public storefronts for Home Kitchens).'>
                <Input
                  id='reg-street'
                  value={streetAddress}
                  onChange={(e) => setStreetAddress(e.target.value)}
                  placeholder='e.g. 14 Oxford Street'
                />
              </FormFieldBlock>

              {brandType === 'HOME_KITCHEN' && (
                <FormFieldBlock
                  id='reg-droppoint'
                  label='Public Collection Drop-Point Landmark'
                  helper='Public handover spot shown to approved walk-in takeaway customers so your home address stays private.'>
                  <Input
                    id='reg-droppoint'
                    value={dropPointLabel}
                    onChange={(e) => setDropPointLabel(e.target.value)}
                    placeholder='e.g. Outside Soho Square Main Gate'
                  />
                </FormFieldBlock>
              )}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>3. Business Archetype &amp; Commercial Plan</CardTitle>
          </CardHeader>
          <CardContent className='space-y-4'>
            <div className='space-y-2'>
              {BRAND_TYPES.map((bt) => (
                <button
                  key={bt.value}
                  type='button'
                  onClick={() => setBrandType(bt.value)}
                  className={`block w-full rounded-2xl border p-3.5 text-left transition ${
                    brandType === bt.value ? 'border-primary bg-primary/5' : 'border-border'
                  }`}>
                  <p className='font-semibold text-xs'>{bt.label}</p>
                  <p className='text-[11px] text-muted-foreground'>{bt.hint}</p>
                </button>
              ))}
            </div>

            <OnboardingPlanAndGatewayFields
              options={options}
              isLoading={optionsQuery.isLoading}
              selectedPlanId={selectedPlanId}
              onSelectPlan={setSelectedPlanId}
              billingCycle={billingCycle}
              onSelectCycle={setBillingCycle}
              selectedAddons={selectedAddons}
              onToggleAddon={(mod) =>
                setSelectedAddons((prev) =>
                  prev.includes(mod) ? prev.filter((m) => m !== mod) : [...prev, mod],
                )
              }
              selectedGatewayCode={selectedGatewayCode}
              onSelectGateway={setSelectedGatewayCode}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>4. Legal Agreement &amp; Email Verification</CardTitle>
          </CardHeader>
          <CardContent className='space-y-4'>
            {options?.legalAgreement && (
              <LegalAgreementInline
                agreement={options.legalAgreement}
                accepted={acceptedTermsVersion === options.legalAgreement.version}
                onAccept={(v) => setAcceptedTermsVersion(v)}
              />
            )}

            {errorMessage && (
              <Alert variant='destructive'>
                <AlertTitle className='text-xs'>Verification Error</AlertTitle>
                <AlertDescription className='text-xs'>{errorMessage}</AlertDescription>
              </Alert>
            )}

            {!otpRequestId ? (
              <Button
                type='button'
                className='w-full gap-1.5'
                onPress={() => requestOtpMutation.mutate()}
                isDisabled={!canSendOtp || requestOtpMutation.isPending}>
                <KeyRound className='size-4' />
                <span>
                  {requestOtpMutation.isPending
                    ? 'Sending Verification OTP...'
                    : 'Send Owner Verification OTP'}
                </span>
              </Button>
            ) : (
              <div className='space-y-3 rounded-2xl border border-border bg-muted/40 p-3.5'>
                <p className='text-xs'>
                  Enter the 6-digit code sent to <strong>{ownerEmail}</strong>.
                  {devOtpPreview && (
                    <span className='ml-2 font-mono text-primary'>Dev OTP: {devOtpPreview}</span>
                  )}
                </p>
                <SixDigitOtpInput
                  ariaLabel='6-Digit Owner Verification OTP'
                  maxLength={OTP_CODE_LENGTH}
                  showSeparator
                  value={otpCode}
                  onChange={setOtpCode}
                />
                <div className='flex gap-2'>
                  <Button
                    type='button'
                    variant='outline'
                    size='sm'
                    onPress={() => {
                      setOtpRequestId(null);
                      setOtpCode('');
                    }}>
                    Edit Details
                  </Button>
                  <Button
                    type='button'
                    className='flex-1 gap-1.5'
                    onPress={() => registerMutation.mutate()}
                    isDisabled={otpCode.length !== OTP_CODE_LENGTH || registerMutation.isPending}>
                    <ShieldCheck className='size-4' />
                    <span>
                      {registerMutation.isPending
                        ? 'Onboarding Brand...'
                        : 'Verify OTP & Launch Brand'}
                    </span>
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <StickyContractSummaryCard
        options={options}
        activePlan={activePlan}
        billingCycle={billingCycle}
        selectedAddons={selectedAddons}
        selectedGatewayCode={selectedGatewayCode}
        acceptedTermsVersion={acceptedTermsVersion}
      />
    </div>
  );
}
