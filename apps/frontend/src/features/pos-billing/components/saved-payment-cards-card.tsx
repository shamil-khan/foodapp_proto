import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CreditCard, Plus, Star, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
  addBrandPaymentCard,
  billingQueries,
  deleteBrandPaymentCard,
  setPrimaryBrandPaymentCard,
} from '@/api/modules/billing.api';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CollapsiblePanelCard } from '@/features/pos-team/components/collapsible-panel-card';
import { billingKeys } from '@/lib/api-routes';

// Manages tokenized B2B subscription & auto-debit payment cards for the brand
export function SavedPaymentCardsCard(props: {
  readonly canManageCards: boolean;
  readonly defaultGatewayCode?: string;
}) {
  const qc = useQueryClient();
  const cardsQuery = useQuery(billingQueries.cards());
  const [cardholderName, setCardholderName] = useState('');
  const [cardBrand, setCardBrand] = useState('VISA');
  const [last4, setLast4] = useState('');
  const [expiryMonth, setExpiryMonth] = useState('12');
  const [expiryYear, setExpiryYear] = useState(String(new Date().getFullYear() + 3));

  const invalidateCards = () =>
    qc.invalidateQueries({
      queryKey: billingKeys.cards(),
    });

  const addCardMutation = useMutation({
    mutationFn: () =>
      addBrandPaymentCard({
        gatewayCode: props.defaultGatewayCode ?? 'STRIPE',
        gatewayCustomerId: `cus_${crypto.randomUUID().slice(0, 12)}`,
        paymentMethodToken: `pm_${crypto.randomUUID().slice(0, 14)}`,
        cardholderName: cardholderName.trim(),
        cardBrand: cardBrand.trim().toUpperCase(),
        last4: last4.trim(),
        expiryMonth: Math.max(1, Math.min(12, Number(expiryMonth) || 12)),
        expiryYear: Math.max(new Date().getFullYear(), Number(expiryYear) || 2028),
        setAsPrimary: (cardsQuery.data?.length ?? 0) === 0,
      }),
    onSuccess: () => {
      setCardholderName('');
      setLast4('');
      void invalidateCards();
    },
  });

  const primaryMutation = useMutation({
    mutationFn: (cardId: string) => setPrimaryBrandPaymentCard(cardId),
    onSuccess: () => void invalidateCards(),
  });

  const deleteMutation = useMutation({
    mutationFn: (cardId: string) => deleteBrandPaymentCard(cardId),
    onSuccess: () => void invalidateCards(),
  });

  const cards = cardsQuery.data ?? [];
  const errorMsg =
    addCardMutation.error?.message ??
    primaryMutation.error?.message ??
    deleteMutation.error?.message;

  return (
    <CollapsiblePanelCard
      title='Saved B2B Billing Cards'
      summary='Tokenized cards used for recurring subscription & add-on settlement.'
      headerAction={<Badge variant='outline'>{cards.length} saved</Badge>}>
      {errorMsg && (
        <Alert variant='destructive'>
          <AlertDescription className='text-xs'>{errorMsg}</AlertDescription>
        </Alert>
      )}

      <div className='space-y-2'>
        {cards.length === 0 ? (
          <p className='text-muted-foreground text-xs'>No tokenized billing cards saved yet.</p>
        ) : (
          cards.map((card) => (
            <div
              key={card.id}
              className='flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border px-3.5 py-2.5 text-xs'>
              <div className='flex items-center gap-2.5'>
                <CreditCard className='size-4 text-primary' />
                <div>
                  <p className='font-semibold'>
                    {card.cardBrand} •••• {card.last4}{' '}
                    <span className='font-normal text-muted-foreground'>
                      ({card.cardholderName})
                    </span>
                  </p>
                  <p className='text-[11px] text-muted-foreground'>
                    Expires {String(card.expiryMonth).padStart(2, '0')}/{card.expiryYear} •{' '}
                    {card.gatewayCode}
                  </p>
                </div>
              </div>

              <div className='flex items-center gap-1.5'>
                {card.isPrimary ? (
                  <Badge className='gap-1'>
                    <Star className='size-3' />
                    <span>Primary</span>
                  </Badge>
                ) : (
                  props.canManageCards && (
                    <Button
                      size='xs'
                      variant='outline'
                      onPress={() => primaryMutation.mutate(card.id)}
                      isDisabled={primaryMutation.isPending}>
                      Set Primary
                    </Button>
                  )
                )}
                {props.canManageCards && (
                  <Button
                    size='icon-xs'
                    variant='ghost'
                    aria-label='Remove card'
                    onPress={() => deleteMutation.mutate(card.id)}
                    isDisabled={deleteMutation.isPending}>
                    <Trash2 className='size-3.5 text-destructive' />
                  </Button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {props.canManageCards && (
        <div className='flex flex-wrap items-center gap-2 border-t border-border/60 pt-3'>
          <div className='flex gap-1'>
            {(
              [
                'VISA',
                'MASTERCARD',
                'AMEX',
              ] as const
            ).map((b) => (
              <Button
                key={b}
                size='xs'
                variant={cardBrand === b ? 'default' : 'outline'}
                onPress={() => setCardBrand(b)}>
                {b}
              </Button>
            ))}
          </div>
          <Input
            value={cardholderName}
            onChange={(e) => setCardholderName(e.target.value)}
            placeholder='Cardholder Name'
            className='h-8 max-w-44 text-xs'
          />
          <Input
            inputMode='numeric'
            maxLength={4}
            value={last4}
            onChange={(e) => setLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
            placeholder='Last 4'
            className='h-8 w-20 font-mono text-xs'
          />
          <Input
            inputMode='numeric'
            maxLength={2}
            value={expiryMonth}
            onChange={(e) => setExpiryMonth(e.target.value)}
            placeholder='MM'
            className='h-8 w-14 font-mono text-xs'
          />
          <Input
            inputMode='numeric'
            maxLength={4}
            value={expiryYear}
            onChange={(e) => setExpiryYear(e.target.value)}
            placeholder='YYYY'
            className='h-8 w-16 font-mono text-xs'
          />
          <Button
            size='sm'
            className='gap-1'
            onPress={() => addCardMutation.mutate()}
            isDisabled={
              cardholderName.trim().length < 2 ||
              last4.trim().length !== 4 ||
              addCardMutation.isPending
            }>
            <Plus className='size-3.5' />
            <span>Add Card</span>
          </Button>
        </div>
      )}
    </CollapsiblePanelCard>
  );
}
