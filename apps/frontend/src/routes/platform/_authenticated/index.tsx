import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Plus, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PlatformBillingPoliciesTab } from '@/features/platform/components/platform-billing-policies-tab';
import { PlatformBrandsTab } from '@/features/platform/components/platform-brands-tab';
import { PlatformLegalAgreementsTab } from '@/features/platform/components/platform-legal-agreements-tab';
import { PlatformRiskComplianceTab } from '@/features/platform/components/platform-risk-compliance-tab';
import { PlatformStaffRolesTab } from '@/features/platform/components/platform-staff-roles-tab';
import { api } from '@/lib/api-client';
import { API_ROUTES, platformAdminKeys } from '@/lib/api-routes';

export const Route = createFileRoute('/platform/_authenticated/')({
  component: PlatformOperationsPage,
});

function PlatformOperationsPage() {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('Password123!');

  const createBrandMutation = useMutation({
    mutationFn: async () => {
      await api.POST(API_ROUTES.PLATFORM.BRANDS, {
        body: {
          name: name.trim(),
          handle: handle.trim().toLowerCase(),
          brandType: 'SINGLE_BRANCH',
          countryCode: 'GB',
          currencyCode: 'GBP',
          ownerName: `${name.trim()} Owner`,
          ownerEmail: ownerEmail.trim(),
          ownerPassword,
          branchName: 'Flagship Branch',
          city: 'London',
          postcodeSector: 'W1D 3QU',
          streetAddress: '20 Soho Square',
          contactPersonName: `${name.trim()} Owner`,
          contactPersonPhone: '+447700900555',
        },
      });
    },
    onSuccess: () => {
      setName('');
      setHandle('');
      setOwnerEmail('');
      void qc.invalidateQueries({
        queryKey: platformAdminKeys.brands(),
      });
    },
  });

  return (
    <div className='space-y-5'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div>
          <h1 className='flex items-center gap-2 font-bold text-xl'>
            <ShieldCheck className='size-5 text-primary' />
            <span>Platform Operations Console</span>
          </h1>
          <p className='text-muted-foreground text-xs'>
            Manage Brands, regional billing policies, legal agreements, risk holds, and staff RBAC.
          </p>
        </div>
      </div>

      <Card size='sm'>
        <CardHeader>
          <CardTitle className='text-sm'>Quick-Create Brand Account (Operator Bypass)</CardTitle>
        </CardHeader>
        <CardContent className='grid gap-2 sm:grid-cols-5'>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder='Brand Name' />
          <Input value={handle} onChange={(e) => setHandle(e.target.value)} placeholder='handle' />
          <Input
            type='email'
            value={ownerEmail}
            onChange={(e) => setOwnerEmail(e.target.value)}
            placeholder='owner@brand.com'
          />
          <Input
            type='password'
            value={ownerPassword}
            onChange={(e) => setOwnerPassword(e.target.value)}
            placeholder='Temp Password'
          />
          <Button
            size='sm'
            className='gap-1'
            onPress={() => createBrandMutation.mutate()}
            isDisabled={!name.trim() || !handle.trim() || createBrandMutation.isPending}>
            <Plus className='size-3.5' />
            <span>Create Brand</span>
          </Button>
        </CardContent>
      </Card>

      <Tabs defaultValue='brands'>
        <TabsList>
          <TabsTrigger value='brands'>Brands &amp; Quotes</TabsTrigger>
          <TabsTrigger value='policies'>Billing Policies</TabsTrigger>
          <TabsTrigger value='legal'>Legal Agreements</TabsTrigger>
          <TabsTrigger value='risk'>Risk Holds &amp; Audit</TabsTrigger>
          <TabsTrigger value='rbac'>Staff &amp; Roles</TabsTrigger>
        </TabsList>

        <TabsContent value='brands'>
          <PlatformBrandsTab />
        </TabsContent>

        <TabsContent value='policies'>
          <PlatformBillingPoliciesTab />
        </TabsContent>

        <TabsContent value='legal'>
          <PlatformLegalAgreementsTab />
        </TabsContent>

        <TabsContent value='risk'>
          <PlatformRiskComplianceTab />
        </TabsContent>

        <TabsContent value='rbac'>
          <PlatformStaffRolesTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
