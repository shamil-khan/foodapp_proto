import { Camera, Maximize2, Trash2 } from 'lucide-react';
import { type ChangeEvent, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  useDeleteStaffAssetMutation,
  useUploadStaffAssetMutation,
} from '@/features/pos-team/api/pos-team-api';
import { resolveAssetUrl } from '@/lib/api-client';

// Compact interactive avatar placed in the top-right header of the Staff Profile collapsible card
export function StaffAvatarHeaderControl(props: {
  readonly fullName: string;
  readonly preferredName: string;
  readonly avatarUrl: string;
  readonly onAvatarChange: (nextUrl: string) => void;
  readonly onTogglePreview?: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const uploadMutation = useUploadStaffAssetMutation();
  const deleteMutation = useDeleteStaffAssetMutation();

  const resolvedSrc = resolveAssetUrl(props.avatarUrl);
  const hasValidImage = Boolean(resolvedSrc) && failedUrl !== resolvedSrc;
  const initials = (props.preferredName || props.fullName || 'ST').slice(0, 2).toUpperCase();

  const handleFileSelected = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const prevUrl = props.avatarUrl;
    uploadMutation.mutate(file, {
      onSuccess: (uploaded) => {
        if (prevUrl.startsWith('/uploads/')) {
          deleteMutation.mutate(prevUrl);
        }
        setFailedUrl(null);
        props.onAvatarChange(uploaded.url);
      },
      onError: (err) => {
        toast.error(err.message);
      },
    });
  };

  const handleClear = () => {
    const prevUrl = props.avatarUrl;
    props.onAvatarChange('');
    if (prevUrl.startsWith('/uploads/')) {
      deleteMutation.mutate(prevUrl);
    }
  };

  return (
    <div className='flex items-center gap-1.5'>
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
            onClick={props.onTogglePreview}
            className='group relative block size-11 overflow-hidden rounded-full border-2 border-border shadow-xs outline-none transition-transform hover:scale-105'>
            <img
              src={resolvedSrc}
              alt={props.fullName || 'Staff avatar'}
              onError={() => setFailedUrl(resolvedSrc)}
              className='size-full object-cover'
            />
            <span className='absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity group-hover:opacity-100'>
              <Maximize2 className='size-3.5 text-white' />
            </span>
          </button>
        ) : (
          <button
            type='button'
            aria-label='Upload profile photo'
            onClick={() => fileInputRef.current?.click()}
            className='flex size-11 items-center justify-center rounded-full border-2 border-dashed border-border bg-muted/40 font-semibold text-muted-foreground text-xs transition-colors hover:bg-muted'>
            {initials}
          </button>
        )}

        <button
          type='button'
          aria-label={hasValidImage ? 'Change profile photo' : 'Upload profile photo'}
          disabled={uploadMutation.isPending}
          onClick={() => fileInputRef.current?.click()}
          className='absolute -right-1 -bottom-1 flex size-5 items-center justify-center rounded-full border border-border bg-primary text-primary-foreground shadow-sm transition-transform hover:scale-105 disabled:opacity-50'>
          <Camera className='size-2.5' />
        </button>
      </div>

      {hasValidImage && (
        <Button
          size='icon-xs'
          variant='ghost'
          aria-label='Remove profile photo'
          onPress={handleClear}>
          <Trash2 className='size-3.5 text-destructive' />
        </Button>
      )}
    </div>
  );
}
