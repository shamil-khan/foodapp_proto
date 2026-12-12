import { useMutation, useQueryClient } from '@tanstack/react-query';
import { KeyRound } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { api } from '@/lib/api-client';

/**
 * Sheet dialog allowing a staff member (self) or a manager (`staff:manage`) to assign
 * or reset a numeric `staffCode` and 4–6 digit POS keypad `pin`.
 */
export function StaffPinDialog(props: {
  readonly staffId: string;
  readonly staffName: string;
  readonly existingStaffCode?: string | null;
  readonly triggerLabel?: string;
}) {
  const qc = useQueryClient();
  const [staffCode, setStaffCode] = useState(props.existingStaffCode ?? '');
  const [pin, setPin] = useState('');

  const savePinMutation = useMutation({
    mutationFn: async () => {
      await api.PATCH('/api/pos/staff/{staffId}/pin', {
        params: {
          path: {
            staffId: props.staffId,
          },
        },
        body: {
          staffCode: staffCode.trim() || undefined,
          pin: pin.trim(),
        },
      });
    },
    onSuccess: () => {
      setPin('');
      void qc.invalidateQueries({
        queryKey: [
          '/api/pos/staff',
        ],
      });
    },
  });

  const isCodeValid = !staffCode.trim() || /^[0-9]{2,12}$/.test(staffCode.trim());
  const isPinValid = /^[0-9]{4,6}$/.test(pin.trim());

  return (
    <SheetTrigger>
      <Button size='xs' variant='outline' className='gap-1'>
        <KeyRound className='size-3' />
        <span>{props.triggerLabel ?? 'Set PIN'}</span>
      </Button>
      <SheetContent side='right' className='w-full sm:max-w-sm'>
        <SheetHeader className='border-b border-border pb-4'>
          <SheetTitle>Configure POS Keypad PIN</SheetTitle>
          <SheetDescription>
            Assign a numeric staff code and 4–6 digit PIN for {props.staffName}.
          </SheetDescription>
        </SheetHeader>

        <div className='flex-1 space-y-4 px-5 py-4 text-xs'>
          {savePinMutation.isError && (
            <p className='text-destructive'>{savePinMutation.error.message}</p>
          )}
          {savePinMutation.isSuccess && (
            <p className='rounded-2xl bg-emerald-500/10 p-2.5 text-emerald-700 dark:text-emerald-300'>
              PIN credentials updated successfully.
            </p>
          )}

          <div className='space-y-1'>
            <label htmlFor={`pin-code-${props.staffId}`} className='font-medium'>
              Numeric Staff Code (2–12 digits)
            </label>
            <Input
              id={`pin-code-${props.staffId}`}
              inputMode='numeric'
              value={staffCode}
              onChange={(e) => setStaffCode(e.target.value.replace(/[^0-9]/g, ''))}
              placeholder='e.g. 102'
            />
          </div>

          <div className='space-y-1'>
            <label htmlFor={`pin-secret-${props.staffId}`} className='font-medium'>
              New 4–6 Digit PIN
            </label>
            <Input
              id={`pin-secret-${props.staffId}`}
              type='password'
              inputMode='numeric'
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/[^0-9]/g, ''))}
              placeholder='••••'
            />
          </div>
        </div>

        <SheetFooter className='border-t border-border pt-3'>
          <Button
            className='w-full'
            onPress={() => savePinMutation.mutate()}
            isDisabled={!isCodeValid || !isPinValid || savePinMutation.isPending}>
            {savePinMutation.isPending ? 'Saving PIN...' : 'Save PIN Credentials'}
          </Button>
        </SheetFooter>
      </SheetContent>
    </SheetTrigger>
  );
}
