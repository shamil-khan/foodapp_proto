import { Check, Eye, FileText, Pencil, Plus, Trash2, Upload, X } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  useDeleteStaffAssetMutation,
  useUploadStaffAssetMutation,
} from '@/features/pos-team/api/pos-team-api';
import {
  MAX_STAFF_ID_PROOFS,
  REGIONAL_ID_PROOF_PRESETS,
  type StaffIdProofSlotDraft,
} from '@/features/pos-team/domain/staff-profile-mapper';
import { resolveAssetUrl } from '@/lib/api-client';

function isDocumentAssetUrl(raw: string): boolean {
  const clean = raw.trim();
  return (
    clean.startsWith('/uploads/') || clean.startsWith('http://') || clean.startsWith('https://')
  );
}

function isPdfAsset(raw: string): boolean {
  return raw.trim().toLowerCase().endsWith('.pdf');
}

function IdProofEditorCard(props: {
  readonly slot: StaffIdProofSlotDraft;
  readonly index: number;
  readonly isUploading: boolean;
  readonly onUpdate: (patch: Partial<StaffIdProofSlotDraft>) => void;
  readonly onUploadFile: (file: File) => void;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}) {
  const isFile = isDocumentAssetUrl(props.slot.value);
  const canConfirm = props.slot.name.trim().length > 0 && props.slot.value.trim().length > 0;

  return (
    <div className='space-y-3 rounded-2xl border border-primary/40 bg-muted/20 p-3.5'>
      <div className='grid gap-3 sm:grid-cols-2'>
        <div className='space-y-2'>
          <label htmlFor={`proof-name-${props.slot.id}`} className='block font-medium text-xs'>
            ID Proof Name
          </label>
          <Input
            id={`proof-name-${props.slot.id}`}
            list='regional-id-proof-presets'
            value={props.slot.name}
            onChange={(e) =>
              props.onUpdate({
                name: e.target.value,
              })
            }
            placeholder='e.g. Work Permit, Driving Licence, Proof of Address'
          />
        </div>

        <div className='space-y-2'>
          <span className='block font-medium text-xs'>Document Value or Scanned File</span>
          {isFile ? (
            <div className='flex h-9 items-center justify-between gap-2 rounded-3xl border border-border bg-background px-3 text-xs'>
              <span className='flex min-w-0 items-center gap-1.5 truncate font-medium'>
                <FileText className='size-3.5 shrink-0 text-primary' />
                <span className='truncate'>Scanned Document Uploaded</span>
              </span>
              <Button
                size='xs'
                variant='ghost'
                onPress={() =>
                  props.onUpdate({
                    value: '',
                  })
                }>
                Clear File
              </Button>
            </div>
          ) : (
            <div className='flex items-center gap-2'>
              <Input
                aria-label={`ID Proof ${props.index + 1} Value`}
                value={props.slot.value}
                onChange={(e) =>
                  props.onUpdate({
                    value: e.target.value,
                  })
                }
                placeholder='Enter ID number or upload scan...'
              />
              <label className='inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-background px-3 font-medium text-xs transition-colors hover:bg-muted'>
                <Upload className='size-3.5' />
                <span>Upload</span>
                <input
                  type='file'
                  accept='.jpg,.jpeg,.png,.webp,.pdf'
                  className='hidden'
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) props.onUploadFile(file);
                  }}
                />
              </label>
            </div>
          )}
        </div>
      </div>

      <div className='flex items-center justify-end gap-2'>
        <Button size='xs' variant='ghost' onPress={props.onCancel}>
          <X className='size-3.5' />
          <span>Cancel</span>
        </Button>
        <Button size='xs' isDisabled={!canConfirm || props.isUploading} onPress={props.onConfirm}>
          <Check className='size-3.5' />
          <span>Done</span>
        </Button>
      </div>
    </div>
  );
}

function IdProofDisplayRow(props: {
  readonly slot: StaffIdProofSlotDraft;
  readonly index: number;
  readonly isPreviewOpen: boolean;
  readonly onTogglePreview: () => void;
  readonly onEdit: () => void;
  readonly onRemove: () => void;
}) {
  const isFile = isDocumentAssetUrl(props.slot.value);
  const resolvedUrl = isFile ? resolveAssetUrl(props.slot.value) : '';
  const displayTitle = props.slot.name.trim() || `ID Proof #${props.index + 1}`;

  return (
    <div className='rounded-2xl border border-border bg-background'>
      <div className='flex items-center justify-between gap-3 px-3.5 py-2.5'>
        <button
          type='button'
          onClick={props.onTogglePreview}
          className='flex min-w-0 flex-1 items-center gap-2 text-left text-primary hover:underline'>
          <FileText className='size-4 shrink-0' />
          <span className='truncate font-semibold text-xs'>
            {displayTitle} {isFile ? '— Scanned Document' : `— ${props.slot.value}`}
          </span>
        </button>

        <div className='flex shrink-0 items-center gap-1'>
          <Button
            size='icon-xs'
            variant='ghost'
            aria-label={`Preview ${displayTitle}`}
            onPress={props.onTogglePreview}>
            <Eye className='size-3.5' />
          </Button>
          <Button
            size='icon-xs'
            variant='ghost'
            aria-label={`Edit ${displayTitle}`}
            onPress={props.onEdit}>
            <Pencil className='size-3.5' />
          </Button>
          <Button
            size='icon-xs'
            variant='ghost'
            aria-label={`Delete ${displayTitle}`}
            onPress={props.onRemove}>
            <Trash2 className='size-3.5 text-destructive' />
          </Button>
        </div>
      </div>

      {props.isPreviewOpen && (
        <div className='space-y-2.5 border-t border-border bg-muted/20 p-3.5'>
          <div className='flex items-center justify-between gap-2'>
            <span className='font-semibold text-xs'>{displayTitle}</span>
            <div className='flex items-center gap-2'>
              {isFile && (
                <a
                  href={resolvedUrl}
                  target='_blank'
                  rel='noreferrer'
                  className='text-primary text-xs underline'>
                  Open in New Tab
                </a>
              )}
              <Button size='icon-xs' variant='ghost' onPress={props.onTogglePreview}>
                <X className='size-3.5' />
              </Button>
            </div>
          </div>

          {!isFile ? (
            <p className='rounded-xl border border-border bg-background px-3 py-2 font-mono text-xs'>
              {props.slot.value}
            </p>
          ) : isPdfAsset(props.slot.value) ? (
            <object
              data={resolvedUrl}
              type='application/pdf'
              className='h-72 w-full rounded-xl border border-border'>
              <p className='p-3 text-xs'>
                PDF preview unavailable inline.{' '}
                <a href={resolvedUrl} target='_blank' rel='noreferrer' className='underline'>
                  Open PDF in new tab
                </a>
                .
              </p>
            </object>
          ) : (
            <img
              src={resolvedUrl}
              alt={displayTitle}
              className='max-h-72 w-auto rounded-xl border border-border object-contain'
            />
          )}
        </div>
      )}
    </div>
  );
}

// Industry-standard document list: click "+ Add" -> enter text OR upload locked file -> click Done -> shows clean link with inline viewer
export function StaffIdProofsSection(props: {
  readonly slots: readonly StaffIdProofSlotDraft[];
  readonly onChange: (nextSlots: readonly StaffIdProofSlotDraft[]) => void;
  readonly onEditingChange?: (isEditing: boolean) => void;
}) {
  const [visibleCount, setVisibleCount] = useState<number>(() => {
    let lastFilled = -1;
    for (let i = 0; i < props.slots.length; i += 1) {
      if (props.slots[i]?.name.trim() || props.slots[i]?.value.trim()) {
        lastFilled = i;
      }
    }
    return lastFilled + 1;
  });
  const [editingIndex, setEditingIndexState] = useState<number | null>(null);
  const setEditingIndex = (nextIdx: number | null) => {
    setEditingIndexState(nextIdx);
    props.onEditingChange?.(nextIdx !== null);
  };
  const [editBackup, setEditBackup] = useState<StaffIdProofSlotDraft | null>(null);
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);

  const uploadMutation = useUploadStaffAssetMutation();
  const deleteMutation = useDeleteStaffAssetMutation();

  const updateSlot = (index: number, patch: Partial<StaffIdProofSlotDraft>) => {
    const next = props.slots.map((slot, idx) =>
      idx === index
        ? {
            id: slot.id,
            name: patch.name !== undefined ? patch.name : slot.name,
            value: patch.value !== undefined ? patch.value : slot.value,
          }
        : slot,
    );
    props.onChange(next);
  };

  const hasIncompleteVisibleSlot = props.slots
    .slice(0, visibleCount)
    .some((s) => !s.name.trim() || !s.value.trim());

  const handleAddProof = () => {
    if (visibleCount >= MAX_STAFF_ID_PROOFS || editingIndex !== null || hasIncompleteVisibleSlot) {
      return;
    }
    const nextIdx = visibleCount;
    setVisibleCount(nextIdx + 1);
    setEditBackup(null);
    setEditingIndex(nextIdx);
    setPreviewIndex(null);
  };

  const handleRemoveProof = (index: number) => {
    const removedUrl = props.slots[index]?.value ?? '';
    if (removedUrl.startsWith('/uploads/')) {
      deleteMutation.mutate(removedUrl);
    }
    const remaining = props.slots.filter((_, idx) => idx !== index);
    remaining.push({
      id: `proof-slot-${Date.now()}`,
      name: '',
      value: '',
    });
    props.onChange(remaining);
    setVisibleCount((prev) => Math.max(0, prev - 1));
    setEditingIndex(null);
    setPreviewIndex(null);
  };

  const handleUploadFile = (index: number, file: File) => {
    const prevUrl = props.slots[index]?.value ?? '';
    uploadMutation.mutate(file, {
      onSuccess: (uploaded) => {
        if (prevUrl.startsWith('/uploads/')) {
          deleteMutation.mutate(prevUrl);
        }
        const curName = props.slots[index]?.name ?? '';
        updateSlot(index, {
          name: curName.trim() || file.name.replace(/\.[^.]+$/, ''),
          value: uploaded.url,
        });
      },
    });
  };

  const visibleItems = props.slots.slice(0, visibleCount);

  return (
    <section className='space-y-4 rounded-2xl border border-border/60 bg-muted/25 p-4'>
      <div className='flex items-start justify-between gap-3'>
        <div className='space-y-1'>
          <h3 className='font-semibold text-foreground text-xs'>Regional Identity Proofs</h3>
          <p className='text-[11px] text-muted-foreground leading-relaxed'>
            Store right-to-work and identity documents for HR compliance. Enter a reference number
            or upload a scanned photo/PDF for any of the following:
            <span className='mt-1 block font-medium text-foreground'>
              Work Permit • Driving Licence • Proof of Address • UK NI Number • Passport
            </span>
          </p>
        </div>
        <Badge variant='outline'>
          {visibleCount}/{MAX_STAFF_ID_PROOFS}
        </Badge>
      </div>

      {uploadMutation.isError && (
        <p className='rounded-2xl bg-destructive/10 px-3.5 py-2.5 text-destructive text-xs'>
          {uploadMutation.error.message}
        </p>
      )}

      {visibleItems.length > 0 && (
        <div className='space-y-2.5'>
          {visibleItems.map((slot, idx) =>
            editingIndex === idx ? (
              <IdProofEditorCard
                key={slot.id}
                slot={slot}
                index={idx}
                isUploading={uploadMutation.isPending}
                onUpdate={(patch) => updateSlot(idx, patch)}
                onUploadFile={(file) => handleUploadFile(idx, file)}
                onConfirm={() => {
                  if (!slot.name.trim() || !slot.value.trim()) return;
                  setEditBackup(null);
                  setEditingIndex(null);
                }}
                onCancel={() => {
                  if (editBackup) {
                    updateSlot(idx, {
                      name: editBackup.name,
                      value: editBackup.value,
                    });
                    setEditBackup(null);
                    setEditingIndex(null);
                  } else {
                    handleRemoveProof(idx);
                  }
                }}
              />
            ) : (
              <IdProofDisplayRow
                key={slot.id}
                slot={slot}
                index={idx}
                isPreviewOpen={previewIndex === idx}
                onTogglePreview={() => setPreviewIndex(previewIndex === idx ? null : idx)}
                onEdit={() => {
                  if (editingIndex !== null) return;
                  setPreviewIndex(null);
                  setEditBackup({
                    ...slot,
                  });
                  setEditingIndex(idx);
                }}
                onRemove={() => handleRemoveProof(idx)}
              />
            ),
          )}
        </div>
      )}

      <datalist id='regional-id-proof-presets'>
        {REGIONAL_ID_PROOF_PRESETS.map((preset) => (
          <option key={preset} value={preset} />
        ))}
      </datalist>

      {visibleCount < MAX_STAFF_ID_PROOFS && (
        <Button
          size='xs'
          variant='outline'
          isDisabled={editingIndex !== null || hasIncompleteVisibleSlot}
          onPress={handleAddProof}>
          <Plus className='size-3.5' />
          <span>Add ID Proof</span>
        </Button>
      )}
    </section>
  );
}
