import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import type { PosBranchCatalogResponse } from '@/api/models.generated';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api-client';

export function CatalogCategoriesTab({
  brandId,
  branchId,
  categories,
  canManageBrandCatalog,
}: {
  readonly brandId: string;
  readonly branchId: string;
  readonly categories: PosBranchCatalogResponse['categories'];
  readonly canManageBrandCatalog: boolean;
}) {
  const qc = useQueryClient();
  const [newName, setNewName] = useState('');
  const [newWeight, setNewWeight] = useState('10');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editWeight, setEditWeight] = useState('10');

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

  const createMutation = useMutation({
    mutationFn: async () => {
      await api.POST('/api/pos/catalog/categories', {
        body: {
          brandId,
          name: newName.trim(),
          sortWeight: Math.max(0, Number(newWeight) || 10),
        },
      });
    },
    onSuccess: () => {
      setNewName('');
      void invalidateCatalog();
    },
  });

  const updateMutation = useMutation({
    mutationFn: async (categoryId: string) => {
      await api.PATCH('/api/pos/catalog/categories/{categoryId}', {
        params: {
          path: {
            categoryId,
          },
        },
        body: {
          name: editName.trim(),
          sortWeight: Math.max(0, Number(editWeight) || 0),
        },
      });
    },
    onSuccess: () => {
      setEditingId(null);
      void invalidateCatalog();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (categoryId: string) => {
      await api.DELETE('/api/pos/catalog/categories/{categoryId}', {
        params: {
          path: {
            categoryId,
          },
        },
      });
    },
    onSuccess: () => void invalidateCatalog(),
  });

  const errorMsg =
    createMutation.error?.message ?? updateMutation.error?.message ?? deleteMutation.error?.message;

  return (
    <div className='space-y-4'>
      {errorMsg && <p className='text-destructive text-xs'>{errorMsg}</p>}

      {canManageBrandCatalog && (
        <Card size='sm'>
          <CardHeader>
            <CardTitle>Add Menu Category</CardTitle>
          </CardHeader>
          <CardContent className='flex flex-wrap items-center gap-2'>
            <Input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder='Category name (e.g. Wood-Fired Pizzas)'
              className='max-w-xs'
            />
            <Input
              type='number'
              min={0}
              value={newWeight}
              onChange={(e) => setNewWeight(e.target.value)}
              placeholder='Sort'
              className='w-20'
            />
            <Button
              size='sm'
              className='gap-1.5'
              onPress={() => createMutation.mutate()}
              isDisabled={newName.trim().length < 2 || createMutation.isPending}>
              <Plus className='size-3.5' />
              <span>Add Category</span>
            </Button>
          </CardContent>
        </Card>
      )}

      <div className='grid gap-2.5 sm:grid-cols-2'>
        {categories.map((cat) => {
          const isEditing = editingId === cat.id;
          return (
            <Card key={cat.id} size='sm'>
              <CardContent className='flex flex-wrap items-center justify-between gap-2 py-3'>
                {isEditing ? (
                  <div className='flex flex-1 flex-wrap items-center gap-2'>
                    <Input
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className='h-8 max-w-44 text-xs'
                    />
                    <Input
                      type='number'
                      min={0}
                      value={editWeight}
                      onChange={(e) => setEditWeight(e.target.value)}
                      className='h-8 w-16 text-xs'
                    />
                    <Button
                      size='xs'
                      className='gap-1'
                      onPress={() => updateMutation.mutate(cat.id)}
                      isDisabled={editName.trim().length < 2 || updateMutation.isPending}>
                      <Check className='size-3' />
                      <span>Save</span>
                    </Button>
                    <Button
                      size='xs'
                      variant='ghost'
                      className='gap-1'
                      onPress={() => setEditingId(null)}>
                      <X className='size-3' />
                      <span>Cancel</span>
                    </Button>
                  </div>
                ) : (
                  <>
                    <div className='flex items-center gap-2'>
                      <span className='font-semibold text-sm'>{cat.name}</span>
                      <Badge variant='outline'>#{cat.sortWeight}</Badge>
                    </div>
                    {canManageBrandCatalog && (
                      <div className='flex items-center gap-1.5'>
                        <Button
                          size='xs'
                          variant='outline'
                          className='gap-1'
                          onPress={() => {
                            setEditingId(cat.id);
                            setEditName(cat.name);
                            setEditWeight(String(cat.sortWeight));
                          }}>
                          <Pencil className='size-3' />
                          <span>Edit</span>
                        </Button>
                        <Button
                          size='xs'
                          variant='destructive'
                          className='gap-1'
                          onPress={() => deleteMutation.mutate(cat.id)}
                          isDisabled={deleteMutation.isPending}>
                          <Trash2 className='size-3' />
                          <span>Delete</span>
                        </Button>
                      </div>
                    )}
                  </>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
