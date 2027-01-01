import { CheckCircle2, ChevronDown, FileText, Scale, ShieldCheck } from 'lucide-react';
import { useRef, useState } from 'react';
import type { OnboardingLegalAgreement } from '@/api/types';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';

// Inline collapsible legal agreement viewer enforcing scroll-to-bottom before acceptance (no modal)
export function LegalAgreementInline(props: {
  readonly agreement: OnboardingLegalAgreement;
  readonly accepted: boolean;
  readonly onAccept: (version: string) => void;
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [isOpen, setIsOpen] = useState(!props.accepted);
  const [hasScrolledBottom, setHasScrolledBottom] = useState(
    !props.agreement.requiresExplicitScrollToBottom || props.accepted,
  );

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el || hasScrolledBottom) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 12) {
      setHasScrolledBottom(true);
    }
  };

  return (
    <Collapsible
      isExpanded={isOpen}
      onExpandedChange={setIsOpen}
      className='rounded-3xl border border-border bg-muted/30 p-4'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div className='flex items-center gap-2 text-xs'>
          <Scale className='size-4 text-primary' />
          <span className='font-semibold text-foreground'>{props.agreement.title}</span>
          <Badge variant='outline'>v{props.agreement.version}</Badge>
        </div>

        <div className='flex items-center gap-2'>
          {props.accepted && (
            <Badge
              variant='outline'
              className='gap-1 border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'>
              <CheckCircle2 className='size-3' />
              <span>Accepted</span>
            </Badge>
          )}
          <CollapsibleTrigger className='inline-flex h-7 items-center gap-1 rounded-full border border-border bg-background px-3 font-medium text-xs transition-colors hover:bg-muted'>
            <FileText className='size-3' />
            <span>{isOpen ? 'Collapse Terms' : 'Read Terms'}</span>
            <ChevronDown
              className={`size-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`}
            />
          </CollapsibleTrigger>
        </div>
      </div>

      <CollapsibleContent className='mt-3 space-y-3 border-t border-border/60 pt-3 text-xs'>
        <div className='flex flex-wrap gap-1.5'>
          <Badge variant='secondary'>Law: {props.agreement.governingLawJurisdiction}</Badge>
          <Badge variant='outline'>Fee Notice: {props.agreement.feeChangeNoticeDays}d</Badge>
          <Badge variant='outline'>
            Deactivation Notice: {props.agreement.deactivationNoticeDays}d
          </Badge>
          <Badge variant='outline'>Max Hold: {props.agreement.payoutHoldMaxDays}d</Badge>
        </div>

        <div className='rounded-2xl border border-border bg-background/80 p-2.5 font-mono text-[11px] break-all'>
          <span className='flex items-center gap-1 font-sans font-semibold text-foreground'>
            <ShieldCheck className='size-3.5 text-primary' />
            Document SHA-256 Checksum
          </span>
          <span className='text-muted-foreground'>{props.agreement.contentSha256}</span>
        </div>

        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className='max-h-56 overflow-y-auto rounded-2xl border border-border bg-card p-3.5 leading-relaxed'>
          <pre className='whitespace-pre-wrap font-sans text-xs'>
            {props.agreement.contentMarkdown}
          </pre>
        </div>

        {!hasScrolledBottom && (
          <Alert>
            <AlertTitle className='text-xs'>Scroll to Bottom Required</AlertTitle>
            <AlertDescription className='text-[11px]'>
              Scroll through the full agreement text above to enable acceptance.
            </AlertDescription>
          </Alert>
        )}

        <div className='flex items-center justify-end gap-2'>
          <Button
            type='button'
            size='sm'
            variant={props.accepted ? 'secondary' : 'default'}
            isDisabled={!hasScrolledBottom}
            onPress={() => {
              props.onAccept(props.agreement.version);
              setIsOpen(false);
            }}>
            {props.accepted
              ? `Terms v${props.agreement.version} Accepted`
              : `I Agree to Terms v${props.agreement.version}`}
          </Button>
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
