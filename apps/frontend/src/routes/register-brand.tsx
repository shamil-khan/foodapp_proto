import { useMutation } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useState } from 'react';
import type { RegisterBrandBody } from '@/api/models.generated';
import { Badge } from '@/components/ui/badge';
import { Button, LinkButton } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api-client';

export const Route = createFileRoute('/register-brand')({
  component: RegisterBrandPage,
});

type KitchenTypeOption = RegisterBrandBody['kitchenType'];

function RegisterBrandPage() {
  const [brandName, setBrandName] = useState('');
  const [handle, setHandle] = useState('');
  const [kitchenType, setKitchenType] = useState<KitchenTypeOption>('RESTAURANT_BRANCH');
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
    registerMutation.mutate({
      brandName,
      handle,
      kitchenType,
      branchName,
      city,
      postcodeSector,
      streetAddress,
      contactPersonName: contactPersonName || ownerName,
      contactPersonPhone,
      ownerName,
      ownerEmail,
      ownerPassword,
      supportsDineIn: kitchenType === 'RESTAURANT_BRANCH',
      supportsTakeaway: true,
      supportsPlatformDelivery: true,
      dropPointConfig:
        kitchenType === 'HOME_KITCHEN' && dropPointLabel.trim()
          ? {
              label: dropPointLabel.trim(),
              areaLocality: city,
            }
          : null,
    });
  };
  if (createdHandle) {
    return (
      <main className='mx-auto flex min-h-dvh max-w-lg flex-col justify-center p-6'>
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
      </main>
    );
  }

  return (
    <main className='mx-auto max-w-2xl space-y-6 p-6'>
      <div className='flex items-center justify-between'>
        <div>
          <h1 className='text-2xl font-bold'>Register Your Food Brand</h1>
          <p className='text-sm text-muted-foreground'>
            Launch your storefront, first branch, and owner POS credentials in one step.
          </p>
        </div>
        <Link to='/' className='text-sm underline'>
          Back to Directory
        </Link>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Brand & Kitchen Setup</CardTitle>
        </CardHeader>
        <CardContent className='space-y-4'>
          <div className='grid gap-4 sm:grid-cols-2'>
            <div className='space-y-1.5'>
              <label className='text-xs font-medium' htmlFor='reg-brand-name'>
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
              <label className='text-xs font-medium' htmlFor='reg-handle'>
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

          <div className='space-y-1.5'>
            <span className='text-xs font-medium'>Kitchen Type</span>
            <div className='flex flex-wrap gap-2'>
              {(
                [
                  'RESTAURANT_BRANCH',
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
              <label className='text-xs font-medium' htmlFor='reg-branch-name'>
                Initial Branch Name
              </label>
              <Input
                id='reg-branch-name'
                value={branchName}
                onChange={(e) => setBranchName(e.target.value)}
              />
            </div>
            <div className='space-y-1.5'>
              <label className='text-xs font-medium' htmlFor='reg-city'>
                City
              </label>
              <Input id='reg-city' value={city} onChange={(e) => setCity(e.target.value)} />
            </div>
            <div className='space-y-1.5'>
              <label className='text-xs font-medium' htmlFor='reg-postcode'>
                UK Postcode Sector
              </label>
              <Input
                id='reg-postcode'
                value={postcodeSector}
                onChange={(e) => setPostcodeSector(e.target.value)}
              />
            </div>
          </div>

          <div className='space-y-1.5'>
            <label className='text-xs font-medium' htmlFor='reg-street'>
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
              <label className='text-xs font-medium' htmlFor='reg-drop-point'>
                Public Collection Drop-Point Landmark (Privacy Shield)
              </label>
              <Input
                id='reg-drop-point'
                value={dropPointLabel}
                onChange={(e) => setDropPointLabel(e.target.value)}
                placeholder='e.g. Outside Sainsbury’s Local Entrance'
              />
            </div>
          )}

          <div className='grid gap-4 sm:grid-cols-2'>
            <div className='space-y-1.5'>
              <label className='text-xs font-medium' htmlFor='reg-owner-name'>
                Owner Full Name
              </label>
              <Input
                id='reg-owner-name'
                value={ownerName}
                onChange={(e) => {
                  setOwnerName(e.target.value);
                  if (!contactPersonName) setContactPersonName(e.target.value);
                }}
              />
            </div>
            <div className='space-y-1.5'>
              <label className='text-xs font-medium' htmlFor='reg-owner-phone'>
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
              <label className='text-xs font-medium' htmlFor='reg-owner-email'>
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
              <label className='text-xs font-medium' htmlFor='reg-owner-pass'>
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
            <p className='text-sm text-destructive'>{registerMutation.error.message}</p>
          )}

          <Button
            className='w-full'
            onPress={handleSubmit}
            isDisabled={registerMutation.isPending || !brandName.trim() || !ownerEmail.trim()}>
            {registerMutation.isPending ? 'Provisioning Brand...' : 'Complete Brand Registration'}
          </Button>
        </CardContent>
      </Card>
    </main>
  );
}
