import { MapPin } from 'lucide-react';
import { Input } from '@/components/ui/input';

export interface StaffAddressesDraft {
  readonly primaryAddress: string;
  readonly secondaryAddress: string;
}

export function StaffAddressesSection(props: {
  readonly value: StaffAddressesDraft;
  readonly onChange: (next: StaffAddressesDraft) => void;
}) {
  return (
    <section className='space-y-4 rounded-2xl border border-border/60 bg-muted/25 p-4'>
      <div className='space-y-1'>
        <h3 className='font-semibold text-foreground text-xs'>Residential Addresses</h3>
        <p className='text-[11px] text-muted-foreground leading-relaxed'>
          Current residence and permanent hometown address for HR records.
        </p>
      </div>

      <div className='max-w-xl space-y-4'>
        <div className='space-y-1.5'>
          <label
            htmlFor='staff-primary-address'
            className='flex items-center gap-1.5 font-medium text-xs'>
            <MapPin className='size-3.5 text-muted-foreground' />
            <span>Primary Address</span>
          </label>
          <Input
            id='staff-primary-address'
            value={props.value.primaryAddress}
            onChange={(e) =>
              props.onChange({
                ...props.value,
                primaryAddress: e.target.value,
              })
            }
            placeholder='e.g. Flat 4B, 42 Clifton Down Road, Bristol, BS8 4AH'
          />
          <p className='text-[11px] text-muted-foreground'>
            Current residential address used for commute planning and local branch assignment.
          </p>
        </div>

        <div className='space-y-1.5'>
          <label
            htmlFor='staff-secondary-address'
            className='flex items-center gap-1.5 font-medium text-xs'>
            <MapPin className='size-3.5 text-muted-foreground' />
            <span>Secondary / Permanent Address (Optional)</span>
          </label>
          <Input
            id='staff-secondary-address'
            value={props.value.secondaryAddress}
            onChange={(e) =>
              props.onChange({
                ...props.value,
                secondaryAddress: e.target.value,
              })
            }
            placeholder='e.g. 18 Deansgate, Manchester, M3 4LQ'
          />
          <p className='text-[11px] text-muted-foreground'>
            Permanent family address matching national ID records for HR compliance.
          </p>
        </div>
      </div>
    </section>
  );
}
