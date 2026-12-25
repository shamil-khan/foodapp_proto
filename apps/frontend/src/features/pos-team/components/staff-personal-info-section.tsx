import { Maximize2, Pencil, Trash2, X } from 'lucide-react';
import { type ChangeEvent, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  useDeleteStaffAssetMutation,
  useUploadStaffAssetMutation,
} from '@/features/pos-team/api/pos-team-api';
import { resolveAssetUrl } from '@/lib/api-client';

export interface StaffPersonalInfoDraft {
  readonly fullName: string;
  readonly preferredName: string;
  readonly designation: string;
  readonly email: string;
  readonly avatarUrl: string;
}

export function StaffPersonalInfoSection(props: {
  readonly value: StaffPersonalInfoDraft;
  readonly onChange: (next: StaffPersonalInfoDraft) => void;
  readonly onAvatarChange?: (nextAvatarUrl: string) => void;
  readonly previewOpen?: boolean;
  readonly onClosePreview?: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const [localPreviewOpen, setLocalPreviewOpen] = useState(false);

  const uploadMutation = useUploadStaffAssetMutation();
  const deleteMutation = useDeleteStaffAssetMutation();

  const resolvedAvatarSrc = resolveAssetUrl(props.value.avatarUrl);
  const hasValidImage = Boolean(resolvedAvatarSrc) && failedUrl !== resolvedAvatarSrc;
  const initials = (props.value.preferredName || props.value.fullName || 'ST')
    .slice(0, 2)
    .toUpperCase();
  const isPreviewVisible = Boolean(props.previewOpen) || localPreviewOpen;

  const handleFileSelected = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const prevUrl = props.value.avatarUrl;
    uploadMutation.mutate(file, {
      onSuccess: (uploaded) => {
        if (prevUrl.startsWith('/uploads/')) {
          deleteMutation.mutate(prevUrl);
        }
        setFailedUrl(null);
        props.onChange({
          ...props.value,
          avatarUrl: uploaded.url,
        });
        props.onAvatarChange?.(uploaded.url);
      },
      onError: (err) => {
        toast.error(err.message);
      },
    });
  };

  const handleRemoveAvatar = () => {
    const prevUrl = props.value.avatarUrl;
    setLocalPreviewOpen(false);
    props.onClosePreview?.();
    props.onChange({
      ...props.value,
      avatarUrl: '',
    });
    props.onAvatarChange?.('');
    if (prevUrl.startsWith('/uploads/')) {
      deleteMutation.mutate(prevUrl);
    }
  };

  return (
    <section className='space-y-4 rounded-2xl border border-border/60 bg-muted/25 p-4'>
      <div className='space-y-1'>
        <h3 className='font-semibold text-foreground text-xs'>Identity &amp; Floor Display</h3>
        <p className='text-[11px] text-muted-foreground leading-relaxed'>
          Manage legal identity details and how this team member appears on POS terminals.
        </p>
      </div>

      {isPreviewVisible && hasValidImage && (
        <div className='space-y-2.5 rounded-2xl border border-border bg-background p-3.5'>
          <div className='flex items-center justify-between gap-2'>
            <span className='font-semibold text-xs'>
              {props.value.fullName || 'Staff Profile Photo'}
            </span>
            <div className='flex items-center gap-2'>
              <a
                href={resolvedAvatarSrc}
                target='_blank'
                rel='noreferrer'
                className='text-primary text-xs underline'>
                Open Full Image
              </a>
              <Button
                size='icon-xs'
                variant='ghost'
                onPress={() => {
                  setLocalPreviewOpen(false);
                  props.onClosePreview?.();
                }}>
                <X className='size-3.5' />
              </Button>
            </div>
          </div>
          <img
            src={resolvedAvatarSrc}
            alt={props.value.fullName || 'Full profile photo'}
            className='mx-auto max-h-80 w-auto rounded-2xl border border-border object-contain'
          />
        </div>
      )}

      {/* GitHub Settings two-column layout: identity fields on the left, circular Profile picture + Edit pill on the right */}
      <div className='flex flex-col-reverse gap-6 md:flex-row md:items-start md:justify-between'>
        <div className='min-w-0 max-w-xl flex-1 space-y-4'>
          <div className='space-y-1.5'>
            <label htmlFor='staff-full-name' className='block font-medium text-xs'>
              Full Name
            </label>
            <Input
              id='staff-full-name'
              value={props.value.fullName}
              onChange={(e) =>
                props.onChange({
                  ...props.value,
                  fullName: e.target.value,
                })
              }
              placeholder='e.g. Oliver James Bennett'
            />
            <p className='text-[11px] text-muted-foreground'>
              Legal name matching national ID or passport records for payroll and HR compliance.
            </p>
          </div>

          <div className='space-y-1.5'>
            <label htmlFor='staff-preferred-name' className='block font-medium text-xs'>
              Preferred Name (Optional)
            </label>
            <Input
              id='staff-preferred-name'
              value={props.value.preferredName}
              onChange={(e) =>
                props.onChange({
                  ...props.value,
                  preferredName: e.target.value,
                })
              }
              placeholder='e.g. Ollie'
            />
            <p className='text-[11px] text-muted-foreground'>
              Short display name shown on POS till headers, shift switchers, and customer receipts.
            </p>
          </div>

          <div className='space-y-1.5'>
            <label htmlFor='staff-designation' className='block font-medium text-xs'>
              Job Designation / Title (Optional)
            </label>
            <Input
              id='staff-designation'
              maxLength={80}
              value={props.value.designation}
              onChange={(e) =>
                props.onChange({
                  ...props.value,
                  designation: e.target.value,
                })
              }
              placeholder='e.g. Head Chef, Evening Floor Lead, Barista'
            />
            <p className='text-[11px] text-muted-foreground'>
              Operational title shown in the team directory; independent of PBAC security
              permissions.
            </p>
          </div>

          <div className='space-y-1.5'>
            <label htmlFor='staff-email' className='block font-medium text-xs'>
              Work Email (Optional)
            </label>
            <Input
              id='staff-email'
              type='email'
              value={props.value.email}
              onChange={(e) =>
                props.onChange({
                  ...props.value,
                  email: e.target.value,
                })
              }
              placeholder='oliver@brand.co.uk'
            />
            <p className='text-[11px] text-muted-foreground'>
              Used for password recovery, shift summaries, and official HR notifications.
            </p>
          </div>
        </div>

        <div className='flex shrink-0 flex-col items-start gap-2.5 md:w-52'>
          <span className='font-semibold text-foreground text-xs'>Profile picture</span>

          <input
            ref={fileInputRef}
            type='file'
            accept='image/jpeg,image/png,image/webp'
            className='hidden'
            onChange={handleFileSelected}
          />

          <div className='relative'>
            {hasValidImage ? (
              <button
                type='button'
                aria-label='View full profile photo'
                onClick={() => setLocalPreviewOpen((open) => !open)}
                className='group relative block size-40 overflow-hidden rounded-full border border-border bg-background shadow-sm outline-none transition-transform hover:scale-[1.01]'>
                <img
                  src={resolvedAvatarSrc}
                  alt={props.value.fullName || 'Staff profile picture'}
                  onError={() => setFailedUrl(resolvedAvatarSrc)}
                  className='size-full object-cover'
                />
                <span className='absolute inset-0 flex items-center justify-center bg-black/35 opacity-0 transition-opacity group-hover:opacity-100'>
                  <Maximize2 className='size-5 text-white' />
                </span>
              </button>
            ) : (
              <button
                type='button'
                aria-label='Upload profile photo'
                disabled={uploadMutation.isPending}
                onClick={() => fileInputRef.current?.click()}
                className='flex size-40 items-center justify-center rounded-full border-2 border-dashed border-border bg-background font-semibold text-2xl text-muted-foreground shadow-xs transition-colors hover:bg-muted/60 disabled:opacity-50'>
                {initials}
              </button>
            )}

            <div className='absolute right-1 bottom-1 flex items-center gap-1.5'>
              <button
                type='button'
                aria-label='Change profile photo'
                title='Change profile photo'
                disabled={uploadMutation.isPending}
                onClick={() => fileInputRef.current?.click()}
                className='flex size-8 items-center justify-center rounded-full border border-border bg-background text-foreground shadow-sm transition-colors hover:bg-muted disabled:opacity-50'>
                <Pencil className='size-3.5' />
              </button>
              {hasValidImage && (
                <button
                  type='button'
                  aria-label='Remove profile photo'
                  title='Remove profile photo'
                  onClick={handleRemoveAvatar}
                  className='flex size-8 items-center justify-center rounded-full border border-border bg-background text-destructive shadow-sm transition-colors hover:bg-destructive/10'>
                  <Trash2 className='size-3.5' />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
