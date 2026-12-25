import { ChevronDown, ChevronRight } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';

// Built-in React Aria Disclosure/Collapsible card using CardAction so header actions stay inline on the right
export function CollapsiblePanelCard(props: {
  readonly title: string;
  readonly summary?: string;
  readonly badgeLabel?: string;
  readonly defaultOpen?: boolean;
  readonly headerAction?: ReactNode;
  readonly children: ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(Boolean(props.defaultOpen));

  return (
    <Card size='sm'>
      <Collapsible isExpanded={isOpen} onExpandedChange={setIsOpen}>
        <CardHeader className='items-center'>
          <CollapsibleTrigger className='flex min-w-0 items-center gap-2 text-left outline-none'>
            {isOpen ? (
              <ChevronDown className='size-4 shrink-0 text-muted-foreground' />
            ) : (
              <ChevronRight className='size-4 shrink-0 text-muted-foreground' />
            )}
            <div className='min-w-0 flex-1'>
              <CardTitle className='truncate text-sm'>{props.title}</CardTitle>
              {!isOpen && props.summary && (
                <p className='truncate text-muted-foreground text-xs'>{props.summary}</p>
              )}
            </div>
          </CollapsibleTrigger>

          {(props.badgeLabel || props.headerAction) && (
            <CardAction className='flex items-center gap-2 self-center'>
              {props.badgeLabel && <Badge variant='outline'>{props.badgeLabel}</Badge>}
              {props.headerAction}
            </CardAction>
          )}
        </CardHeader>

        <CollapsibleContent>
          <CardContent className='mt-3 space-y-3 border-t border-border pt-3 text-xs'>
            {props.children}
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}
