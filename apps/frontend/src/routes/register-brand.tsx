import { useMutation } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useState } from 'react';
import type { RegisterBrandBody } from '@/api/models.generated';
import { CustomerShell } from '@/components/storefront/customer-shell';
import { Badge } from '@/components/ui/badge';
import { Button, LinkButton } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api-client';

export const Route = createFileRoute('/register-brand')({
  component: RegisterBrandPage,
});

type KitchenTypeOption = RegisterBrandBody['kitchenType'];

function RegisterBrandSuccessCard({
  brandName,
  createdHandle,
  ownerEmail,
}: {
  readonly brandName: string;
  readonly createdHandle: string;
  readonly ownerEmail: string;
}) {
  return (
    <CustomerShell>
      <div className='mx-auto flex max-w-lg flex-col justify-center py-8'>
        <Card>
          <CardHeader>
            <Badge className='w-fit'>Brand Provisioned</Badge>
            <CardTitle>Welcome to FoodApp, {brandName}!</CardTitle>
            <CardDescription>
              Your brand handle is <strong>@{createdHandle}</strong>. Sign into POS using handle{' '}
              <strong>{createdHandle}</strong> and email <strong>{ownerEmail}</strong>.
            </CardDescription>
          </CardHeader>
          <CardContent className='flex gap-3'>
            <LinkButton href='/pos/login'>Open POS Shift Login</LinkButton>
            <LinkButton href='/' variant='outline'>
              View Storefront
            </LinkButton>
          </CardContent>
        </Card>
      </div>
    </CustomerShell>
  );
}

function RegisterBrandPage() {
  const [brandName, setBrandName] = useState('');
  const [handle, setHandle] = useState('');
  const [countryCode, setCountryCode] = useState('GB');
  const [currencyCode, setCurrencyCode] = useState('GBP');
  const [kitchenType, setKitchenType] = useState<KitchenTypeOption>('BRAND_BRANCH');
  const [branchName, setBranchName] = useState('Main Branch');
  const [city, setCity] = useState('London');
  const [postcodeSector, setPostcodeSector] = useState('W1D 3QU');
  const [streetAddress, setStreetAddress] = useState('14 Oxford Street');
  const [dropPointLabel, setDropPointLabel] = useState('');
  const [contactPersonName, setContactPersonName] = useState('');
  const [contactPersonPhone, setContactPersonPhone] = useState('+447700900111');
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('Password123!');
  const [createdHandle, setCreatedHandle] = useState<string | null>(null);

  const registerMutation = useMutation({
    mutationFn: async (body: RegisterBrandBody) => {
      const { data } = await api.POST('/api/brands/register', {
        body,
      });
      return data;
    },
    onSuccess: (_data, variables) => {
      setCreatedHandle(variables.handle);
    },
  });

  const handleBrandNameChange = (value: string) => {
    setBrandName(value);
    setHandle(
      value
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, ''),
    );
  };

  const handleSubmit = () => {
    const resolvedOwner = ownerName.trim();
    const resolvedContact =
      contactPersonName.trim().length >= 2 ? contactPersonName.trim() : resolvedOwner;
    registerMutation.mutate({
      brandName: brandName.trim(),
      handle: handle.trim().toLowerCase(),
      countryCode: countryCode.trim().toUpperCase(),
      currencyCode: currencyCode.trim().toUpperCase(),
      kitchenType,
      branchName: branchName.trim(),
      city: city.trim(),
      postcodeSector: postcodeSector.trim(),
      streetAddress: streetAddress.trim(),
      contactPersonName: resolvedContact,
      contactPersonPhone: contactPersonPhone.trim(),
      ownerName: resolvedOwner,
      ownerEmail: ownerEmail.trim(),
      ownerPassword,
      supportsDineIn: kitchenType === 'BRAND_BRANCH',
      supportsTakeaway: true,
      supportsPlatformDelivery: true,
      dropPointConfig:
        kitchenType === 'HOME_KITCHEN' && dropPointLabel.trim()
          ? {
              label: dropPointLabel.trim(),
              areaLocality: city.trim(),
            }
          : undefined,
    });
  };

  if (createdHandle) {
    return (
      <RegisterBrandSuccessCard
        brandName={brandName}
        createdHandle={createdHandle}
        ownerEmail={ownerEmail}
      />
    );
  }

  const contactTrimmed = contactPersonName.trim();
  const canSubmit =
    brandName.trim().length >= 2 &&
    handle.trim().length >= 2 &&
    countryCode.trim().length === 2 &&
    currencyCode.trim().length === 3 &&
    ownerName.trim().length >= 2 &&
    ownerEmail.trim().includes('@') &&
    (contactTrimmed.length === 0 || contactTrimmed.length >= 2);
  return (
    <CustomerShell>
      <div className='mx-auto max-w-2xl space-y-6'>
        <div className='flex items-center justify-between'>
          <div>
            <h1 className='font-bold text-2xl'>Register Your Food Brand</h1>
            <p className='text-muted-foreground text-sm'>
              Launch your storefront, first branch, and owner POS credentials in one step.
            </p>
          </div>
          <Link to='/' className='text-sm underline'>
            Back to Directory
          </Link>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Brand &amp; Kitchen Setup</CardTitle>
          </CardHeader>
          <CardContent className='space-y-4'>
            <div className='grid gap-4 sm:grid-cols-2'>
              <div className='space-y-1.5'>
                <label className='font-medium text-xs' htmlFor='reg-brand-name'>
                  Brand Name
                </label>
                <Input
                  id='reg-brand-name'
                  value={brandName}
                  onChange={(e) => handleBrandNameChange(e.target.value)}
                  placeholder='Soho Burger Co'
                />
              </div>
              <div className='space-y-1.5'>
                <label className='font-medium text-xs' htmlFor='reg-handle'>
                  URL Handle
                </label>
                <Input
                  id='reg-handle'
                  value={handle}
                  onChange={(e) => setHandle(e.target.value)}
                  placeholder='soho-burger-co'
                />
              </div>
            </div>

            <div className='grid gap-4 sm:grid-cols-2'>
              <div className='space-y-1.5'>
                <label className='font-medium text-xs' htmlFor='reg-country-code'>
                  Country Code (ISO-2)
                </label>
                <Input
                  id='reg-country-code'
                  value={countryCode}
                  onChange={(e) => setCountryCode(e.target.value.toUpperCase())}
                  placeholder='GB, US, PK, AE'
                  maxLength={2}
                  className='uppercase'
                />
              </div>
              <div className='space-y-1.5'>
                <label className='font-medium text-xs' htmlFor='reg-currency-code'>
                  Currency Code (ISO-4217)
                </label>
                <Input
                  id='reg-currency-code'
                  value={currencyCode}
                  onChange={(e) => setCurrencyCode(e.target.value.toUpperCase())}
                  placeholder='GBP, USD, PKR, AED'
                  maxLength={3}
                  className='uppercase'
                />
              </div>
            </div>

            <div className='space-y-1.5'>
              <span className='font-medium text-xs'>Kitchen Type</span>
              <div className='flex flex-wrap gap-2'>
                {(
                  [
                    'BRAND_BRANCH',
                    'CLOUD_KITCHEN',
                    'HOME_KITCHEN',
                  ] as const
                ).map((kt) => (
                  <Button
                    key={kt}
                    size='sm'
                    variant={kitchenType === kt ? 'default' : 'outline'}
                    onPress={() => setKitchenType(kt)}>
                    {kt.replace('_', ' ')}
                  </Button>
                ))}
              </div>
            </div>

            <div className='grid gap-4 sm:grid-cols-3'>
              <div className='space-y-1.5'>
                <label className='font-medium text-xs' htmlFor='reg-branch-name'>
                  Initial Branch Name
                </label>
                <Input
                  id='reg-branch-name'
                  value={branchName}
                  onChange={(e) => setBranchName(e.target.value)}
                />
              </div>
              <div className='space-y-1.5'>
                <label className='font-medium text-xs' htmlFor='reg-city'>
                  City
                </label>
                <Input id='reg-city' value={city} onChange={(e) => setCity(e.target.value)} />
              </div>
              <div className='space-y-1.5'>
                <label className='font-medium text-xs' htmlFor='reg-postcode'>
                  Postcode / Postal Code
                </label>
                <Input
                  id='reg-postcode'
                  value={postcodeSector}
                  onChange={(e) => setPostcodeSector(e.target.value)}
                />
              </div>
            </div>

            <div className='space-y-1.5'>
              <label className='font-medium text-xs' htmlFor='reg-street'>
                Street Address
              </label>
              <Input
                id='reg-street'
                value={streetAddress}
                onChange={(e) => setStreetAddress(e.target.value)}
              />
            </div>

            {kitchenType === 'HOME_KITCHEN' && (
              <div className='space-y-1.5'>
                <label className='font-medium text-xs' htmlFor='reg-drop-point'>
                  Public Collection Drop-Point Landmark (Privacy Shield)
                </label>
                <Input
                  id='reg-drop-point'
                  value={dropPointLabel}
                  onChange={(e) => setDropPointLabel(e.target.value)}
                  placeholder='e.g. Outside Main Corner Market'
                />
              </div>
            )}

            <div className='grid gap-4 sm:grid-cols-3'>
              <div className='space-y-1.5'>
                <label className='font-medium text-xs' htmlFor='reg-owner-name'>
                  Owner Full Name
                </label>
                <Input
                  id='reg-owner-name'
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                />
              </div>
              <div className='space-y-1.5'>
                <label className='font-medium text-xs' htmlFor='reg-contact-name'>
                  Branch Contact (Optional)
                </label>
                <Input
                  id='reg-contact-name'
                  value={contactPersonName}
                  onChange={(e) => setContactPersonName(e.target.value)}
                  placeholder='Defaults to Owner Name'
                />
              </div>
              <div className='space-y-1.5'>
                <label className='font-medium text-xs' htmlFor='reg-owner-phone'>
                  Owner Mobile Phone
                </label>
                <Input
                  id='reg-owner-phone'
                  value={contactPersonPhone}
                  onChange={(e) => setContactPersonPhone(e.target.value)}
                />
              </div>
            </div>

            <div className='grid gap-4 sm:grid-cols-2'>
              <div className='space-y-1.5'>
                <label className='font-medium text-xs' htmlFor='reg-owner-email'>
                  Owner Login Email
                </label>
                <Input
                  id='reg-owner-email'
                  type='email'
                  value={ownerEmail}
                  onChange={(e) => setOwnerEmail(e.target.value)}
                />
              </div>
              <div className='space-y-1.5'>
                <label className='font-medium text-xs' htmlFor='reg-owner-pass'>
                  Owner Password
                </label>
                <Input
                  id='reg-owner-pass'
                  type='password'
                  value={ownerPassword}
                  onChange={(e) => setOwnerPassword(e.target.value)}
                />
              </div>
            </div>

            {registerMutation.isError && (
              <p className='rounded-2xl bg-destructive/10 p-2.5 text-destructive text-xs'>
                {registerMutation.error.message}
              </p>
            )}

            <Button
              className='w-full'
              onPress={handleSubmit}
              isDisabled={registerMutation.isPending || !canSubmit}>
              {registerMutation.isPending ? 'Provisioning Brand...' : 'Complete Brand Registration'}
            </Button>
          </CardContent>
        </Card>
      </div>
    </CustomerShell>
  );
}
