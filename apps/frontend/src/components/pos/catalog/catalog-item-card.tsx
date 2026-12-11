import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, CheckCircle2, Clock, Eye, EyeOff, Tag, X, XCircle } from 'lucide-react';
import { useState } from 'react';
import type { PosBranchCatalogResponse } from '@/api/models.generated';
import {
  CatalogItemEditorSheet,
  type PosCatalogItem,
} from '@/components/pos/catalog/catalog-item-editor-sheet';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api-client';
import { authStore } from '@/lib/auth-store';
import { formatPrice } from '@/lib/format';

function PendingOverrideBanner(props: {
  readonly pendingPrice: number;
  readonly currencyCode: string;
  readonly canApprovePrices: boolean;
  readonly reviewNote: string;
  readonly onReviewNoteChange: (val: string) => void;
  readonly onDecision: (decision: 'APPROVED' | 'REJECTED') => void;
  readonly isPending: boolean;
}) {
  return (
    <div className='space-y-2 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs'>
      <div className='flex items-center justify-between font-medium'>
        <span className='flex items-center gap-1'>
          <Clock className='size-3.5 text-amber-500' />
          Pending Price: {formatPrice(props.pendingPrice, props.currencyCode)}
        </span>
      </div>
      {props.canApprovePrices && (
        <div className='flex flex-wrap items-center gap-1.5'>
          <Input
            value={props.reviewNote}
            onChange={(e) => props.onReviewNoteChange(e.target.value)}
            placeholder='Note (optional)'
            className='h-7 min-w-0 flex-1 text-xs'
          />
          <Button
            size='xs'
            className='gap-1'
            onPress={() => props.onDecision('APPROVED')}
            isDisabled={props.isPending}>
            <Check className='size-3' />
            <span>Approve</span>
          </Button>
          <Button
            size='xs'
            variant='destructive'
            className='gap-1'
            onPress={() => props.onDecision('REJECTED')}
            isDisabled={props.isPending}>
            <X className='size-3' />
            <span>Reject</span>
          </Button>
        </div>
      )}
    </div>
  );
}

function OverrideControlsRow(props: {
  readonly isAvailable: boolean;
  readonly isIncluded: boolean;
  readonly priceDraft: string;
  readonly onPriceDraftChange: (val: string) => void;
  readonly onToggleAvailable: () => void;
  readonly onToggleIncluded: () => void;
  readonly onSubmitPrice: () => void;
  readonly isPending: boolean;
}) {
  return (
    <div className='flex flex-wrap items-center gap-1.5'>
      <Button
        size='xs'
        variant={props.isAvailable ? 'outline' : 'default'}
        className='gap-1'
        onPress={props.onToggleAvailable}
        isDisabled={props.isPending}>
        {props.isAvailable ? (
          <>
            <XCircle className='size-3' />
            <span>Sold Out</span>
          </>
        ) : (
          <>
            <CheckCircle2 className='size-3' />
            <span>Available</span>
          </>
        )}
      </Button>

      <Button
        size='xs'
        variant='outline'
        className='gap-1'
        onPress={props.onToggleIncluded}
        isDisabled={props.isPending}>
        {props.isIncluded ? (
          <>
            <EyeOff className='size-3' />
            <span>Hide</span>
          </>
        ) : (
          <>
            <Eye className='size-3' />
            <span>Include</span>
          </>
        )}
      </Button>

      <div className='flex items-center gap-1'>
        <Input
          type='number'
          step='0.50'
          value={props.priceDraft}
          onChange={(e) => props.onPriceDraftChange(e.target.value)}
          placeholder='Price'
          className='h-6 w-20 text-xs'
        />
        <Button
          size='xs'
          className='gap-1'
          onPress={props.onSubmitPrice}
          isDisabled={!props.priceDraft || props.isPending}>
          <Check className='size-3' />
          <span>Set</span>
        </Button>
      </div>
    </div>
  );
}

export function CatalogItemCard({
  branchId,
  item,
  categories,
  currencyCode,
  canEditItem,
  canApprovePrices,
}: {
  readonly branchId: string;
  readonly item: PosCatalogItem;
  readonly categories: PosBranchCatalogResponse['categories'];
  readonly currencyCode: string;
  readonly canEditItem: boolean;
  readonly canApprovePrices: boolean;
}) {
  const qc = useQueryClient();
  const [priceDraft, setPriceDraft] = useState('');
  const [reviewNote, setReviewNote] = useState('');

  const canUpdateOverride = authStore.hasAnyPermission(
    'catalog:price:update',
    'catalog:items:manage',
    'platform:support:catalog-override',
  );

  const invalidateCatalog = () =>
    qc.invalidateQueries({
      queryKey: [
        '/api/pos/catalog/branches/{branchId}/items',
        {
          path: {
            branchId,
          },
        },
      ],
    });

  const overrideMutation = useMutation({
    mutationFn: async (body: {
      isIncluded?: boolean;
      isAvailable?: boolean;
      proposedPrice?: number | null;
    }) => {
      await api.PUT('/api/pos/catalog/branches/{branchId}/menu/{itemId}', {
        params: {
          path: {
            branchId,
            itemId: item.id,
          },
        },
        body,
      });
    },
    onSuccess: () => {
      setPriceDraft('');
      void invalidateCatalog();
    },
  });

  const reviewMutation = useMutation({
    mutationFn: async (decision: 'APPROVED' | 'REJECTED') => {
      await api.POST('/api/pos/catalog/branches/{branchId}/menu/{itemId}/review', {
        params: {
          path: {
            branchId,
            itemId: item.id,
          },
        },
        body: {
          decision,
          reviewNote: reviewNote.trim() || undefined,
        },
      });
    },
    onSuccess: () => {
      setReviewNote('');
      void invalidateCatalog();
    },
  });

  const ov = item.override;
  const errorMsg = overrideMutation.error?.message ?? reviewMutation.error?.message;

  return (
    <Card size='sm' className={!item.isActive || !ov.isIncluded ? 'opacity-80' : ''}>
      <CardHeader>
        <div className='flex items-start justify-between gap-2'>
          <div className='min-w-0 space-y-0.5'>
            <CardTitle className='truncate'>{item.name}</CardTitle>
            <CardDescription className='truncate text-xs'>
              {item.categoryName} • Base {formatPrice(item.basePrice, currencyCode)}
            </CardDescription>
          </div>
          <div className='flex shrink-0 items-center gap-1.5'>
            <Badge variant='secondary'>{formatPrice(item.effectivePrice, currencyCode)}</Badge>
            {canEditItem && (
              <CatalogItemEditorSheet
                branchId={branchId}
                item={item}
                categories={categories}
                currencyCode={currencyCode}
              />
            )}
          </div>
        </div>
      </CardHeader>

      <CardContent className='space-y-3'>
        <div className='flex flex-wrap gap-1'>
          {item.isBranchLocal && <Badge variant='outline'>Local</Badge>}
          {!item.isActive && <Badge variant='destructive'>Inactive</Badge>}
          {!ov.isIncluded && <Badge variant='outline'>Excluded</Badge>}
          {!ov.isAvailable && <Badge variant='destructive'>Sold Out</Badge>}
          {item.modifiers.length > 0 && (
            <Badge variant='secondary'>+{item.modifiers.length} mods</Badge>
          )}
          {item.ingredientTags.slice(0, 2).map((tag) => (
            <Badge key={tag} variant='outline'>
              <Tag className='size-2.5' />
              {tag}
            </Badge>
          ))}
        </div>

        {errorMsg && <p className='text-destructive text-xs'>{errorMsg}</p>}

        {ov.approvalStatus === 'PENDING' && ov.pendingPriceOverride !== null && (
          <PendingOverrideBanner
            pendingPrice={ov.pendingPriceOverride}
            currencyCode={currencyCode}
            canApprovePrices={canApprovePrices}
            reviewNote={reviewNote}
            onReviewNoteChange={setReviewNote}
            onDecision={(d) => reviewMutation.mutate(d)}
            isPending={reviewMutation.isPending}
          />
        )}

        {canUpdateOverride && (
          <OverrideControlsRow
            isAvailable={ov.isAvailable}
            isIncluded={ov.isIncluded}
            priceDraft={priceDraft}
            onPriceDraftChange={setPriceDraft}
            onToggleAvailable={() =>
              overrideMutation.mutate({
                isAvailable: !ov.isAvailable,
              })
            }
            onToggleIncluded={() =>
              overrideMutation.mutate({
                isIncluded: !ov.isIncluded,
              })
            }
            onSubmitPrice={() =>
              overrideMutation.mutate({
                proposedPrice: Number(priceDraft),
              })
            }
            isPending={overrideMutation.isPending}
          />
        )}
      </CardContent>
    </Card>
  );
}
