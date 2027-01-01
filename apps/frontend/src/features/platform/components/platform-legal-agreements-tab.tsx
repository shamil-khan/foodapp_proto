import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileCheck2, Scale } from 'lucide-react';
import { useState } from 'react';
import { platformAdminQueries, publishPlatformLegalAgreement } from '@/api/modules/platform.api';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { platformAdminKeys } from '@/lib/api-routes';

const COUNTRIES = [
  'GB',
  'PK',
  'US',
  'CA',
  'AU',
] as const;

// Publishes versioned RegionalLegalAgreement records with automatic SHA-256 hashing and statutory notice caps
export function PlatformLegalAgreementsTab() {
  const qc = useQueryClient();
  const [countryCode, setCountryCode] = useState('GB');
  const [version, setVersion] = useState('2027.1');
  const [title, setTitle] = useState('Merchant Services Agreement');
  const [jurisdiction, setJurisdiction] = useState('England and Wales');
  const [venue, setVenue] = useState('London LCIA Arbitration');
  const [feeNoticeDays, setFeeNoticeDays] = useState('30');
  const [deactivationNoticeDays, setDeactivationNoticeDays] = useState('14');
  const [payoutHoldMaxDays, setPayoutHoldMaxDays] = useState('15');
  const [contentMarkdown, setContentMarkdown] = useState(
    '# Merchant Services Agreement\n\nAll commercial fees are locked for the selected commitment term.',
  );

  const agreementsQuery = useQuery(platformAdminQueries.legalAgreements(countryCode));

  const publishMutation = useMutation({
    mutationFn: () =>
      publishPlatformLegalAgreement({
        countryCode,
        agreementType: 'MERCHANT_SERVICE_AGREEMENT',
        version: version.trim(),
        locale: countryCode === 'PK' ? 'en-PK' : `en-${countryCode}`,
        title: title.trim(),
        contentMarkdown: contentMarkdown.trim(),
        governingLawJurisdiction: jurisdiction.trim(),
        disputeResolutionVenue: venue.trim(),
        feeChangeNoticeDays: Math.max(1, Number(feeNoticeDays) || 30),
        deactivationNoticeDays: Math.max(1, Number(deactivationNoticeDays) || 14),
        payoutHoldMaxDays: Math.max(1, Number(payoutHoldMaxDays) || 15),
        requiresExplicitScrollToBottom: true,
      }),
    onSuccess: () =>
      void qc.invalidateQueries({
        queryKey: platformAdminKeys.legalAgreements(countryCode),
      }),
  });

  return (
    <div className='space-y-4'>
      <div className='flex flex-wrap gap-1.5'>
        {COUNTRIES.map((code) => (
          <Button
            key={code}
            size='xs'
            variant={countryCode === code ? 'default' : 'outline'}
            onPress={() => setCountryCode(code)}>
            {code}
          </Button>
        ))}
      </div>

      {publishMutation.error && (
        <Alert variant='destructive'>
          <AlertDescription className='text-xs'>{publishMutation.error.message}</AlertDescription>
        </Alert>
      )}

      <Card size='sm'>
        <CardHeader>
          <CardTitle className='flex items-center gap-1.5 text-sm'>
            <Scale className='size-4 text-primary' />
            <span>Publish New Regional Legal Agreement ({countryCode})</span>
          </CardTitle>
        </CardHeader>
        <CardContent className='space-y-3'>
          <div className='grid gap-2 sm:grid-cols-4'>
            <Input
              value={version}
              onChange={(e) => setVersion(e.target.value)}
              placeholder='Version (2027.1)'
            />
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder='Agreement Title'
            />
            <Input
              value={jurisdiction}
              onChange={(e) => setJurisdiction(e.target.value)}
              placeholder='Governing Law'
            />
            <Input
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
              placeholder='Dispute Venue'
            />
          </div>

          <div className='grid gap-2 sm:grid-cols-3'>
            <Input
              type='number'
              value={feeNoticeDays}
              onChange={(e) => setFeeNoticeDays(e.target.value)}
              placeholder='Fee Change Notice Days'
            />
            <Input
              type='number'
              value={deactivationNoticeDays}
              onChange={(e) => setDeactivationNoticeDays(e.target.value)}
              placeholder='Deactivation Notice Days'
            />
            <Input
              type='number'
              value={payoutHoldMaxDays}
              onChange={(e) => setPayoutHoldMaxDays(e.target.value)}
              placeholder='Max Payout Hold Days'
            />
          </div>

          <Textarea
            rows={4}
            value={contentMarkdown}
            onChange={(e) => setContentMarkdown(e.target.value)}
            placeholder='Agreement Markdown body...'
          />

          <Button
            size='sm'
            className='gap-1.5'
            onPress={() => publishMutation.mutate()}
            isDisabled={
              version.trim().length < 2 ||
              contentMarkdown.trim().length < 20 ||
              publishMutation.isPending
            }>
            <FileCheck2 className='size-3.5' />
            <span>{publishMutation.isPending ? 'Publishing...' : 'Publish Version & Hash'}</span>
          </Button>
        </CardContent>
      </Card>

      <div className='space-y-2'>
        {(agreementsQuery.data ?? []).map((agr) => (
          <div
            key={agr.id}
            className='flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border px-3.5 py-3 text-xs'>
            <div className='space-y-0.5'>
              <p className='font-semibold'>
                {agr.title} — v{agr.version} ({agr.countryCode})
              </p>
              <p className='text-[11px] text-muted-foreground'>
                {agr.governingLawJurisdiction} • Notice {agr.feeChangeNoticeDays}d /{' '}
                {agr.deactivationNoticeDays}d • Max Hold {agr.payoutHoldMaxDays}d
              </p>
              <p className='font-mono text-[10px] text-muted-foreground break-all'>
                SHA-256: {agr.contentSha256}
              </p>
            </div>
            <Badge variant={agr.isActive ? 'default' : 'outline'}>
              {agr.isActive ? 'Active' : 'Archived'}
            </Badge>
          </div>
        ))}
      </div>
    </div>
  );
}
