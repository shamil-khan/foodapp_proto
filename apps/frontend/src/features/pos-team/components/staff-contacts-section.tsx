import { MessageCircle, Phone } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { sanitizePhoneInput } from '@/lib/numeric-input';

export interface StaffContactsDraft {
  readonly primaryPhone: string;
  readonly secondaryPhone: string;
  readonly whatsappNumber: string;
}

export function StaffContactsSection(props: {
  readonly value: StaffContactsDraft;
  readonly onChange: (next: StaffContactsDraft) => void;
}) {
  return (
    <section className='space-y-4 rounded-2xl border border-border/60 bg-muted/25 p-4'>
      <div className='space-y-1'>
        <h3 className='font-semibold text-foreground text-xs'>Contact Numbers</h3>
        <p className='text-[11px] text-muted-foreground leading-relaxed'>
          Phone numbers and messaging channels for branch coordination.
        </p>
      </div>

      <div className='max-w-xl space-y-4'>
        <div className='space-y-1.5'>
          <label
            htmlFor='staff-primary-phone'
            className='flex items-center gap-1.5 font-medium text-xs'>
            <Phone className='size-3.5 text-muted-foreground' />
            <span>Primary Phone</span>
          </label>
          <Input
            id='staff-primary-phone'
            type='tel'
            inputMode='tel'
            value={props.value.primaryPhone}
            onChange={(e) =>
              props.onChange({
                ...props.value,
                primaryPhone: sanitizePhoneInput(e.target.value),
              })
            }
            placeholder='+44 7700 900123'
          />
          <p className='text-[11px] text-muted-foreground'>
            Main mobile number for direct calls and urgent shift coverage.
          </p>
        </div>

        <div className='space-y-1.5'>
          <label
            htmlFor='staff-secondary-phone'
            className='flex items-center gap-1.5 font-medium text-xs'>
            <Phone className='size-3.5 text-muted-foreground' />
            <span>Secondary Phone (Optional)</span>
          </label>
          <Input
            id='staff-secondary-phone'
            type='tel'
            inputMode='tel'
            value={props.value.secondaryPhone}
            onChange={(e) =>
              props.onChange({
                ...props.value,
                secondaryPhone: sanitizePhoneInput(e.target.value),
              })
            }
            placeholder='+44 20 7946 0421'
          />
          <p className='text-[11px] text-muted-foreground'>
            Backup phone or emergency family contact number if the primary line is unreachable.
          </p>
        </div>

        <div className='space-y-1.5'>
          <label htmlFor='staff-whatsapp' className='flex items-center gap-1.5 font-medium text-xs'>
            <MessageCircle className='size-3.5 text-muted-foreground' />
            <span>WhatsApp Number (Optional)</span>
          </label>
          <Input
            id='staff-whatsapp'
            type='tel'
            inputMode='tel'
            value={props.value.whatsappNumber}
            onChange={(e) =>
              props.onChange({
                ...props.value,
                whatsappNumber: sanitizePhoneInput(e.target.value),
              })
            }
            placeholder='+44 7700 900123'
          />
          <p className='text-[11px] text-muted-foreground'>
            Used for automated weekly roster schedules and branch announcements.
          </p>
        </div>
      </div>
    </section>
  );
}
