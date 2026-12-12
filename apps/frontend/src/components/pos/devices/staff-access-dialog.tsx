import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import type { StaffRoleItem, TenantPermission } from '@/api/models.generated';
import { Button } from '@/components/ui/button';
import {
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { api } from '@/lib/api-client';
import { authStore } from '@/lib/auth-store';

/**
 * Allows managers with `staff:manage` to assign a branch role and individual
 * ALLOW / DENY permission overrides to a staff member on the active branch.
 */
export function StaffAccessDialog(props: {
  readonly staffId: string;
  readonly staffName: string;
  readonly branchId: string;
  readonly currentRoleId: string;
  readonly roles: readonly StaffRoleItem[];
}) {
  const qc = useQueryClient();
  const [roleId, setRoleId] = useState(props.currentRoleId || props.roles[0]?.id || '');
  const [allowPerms, setAllowPerms] = useState<Set<TenantPermission>>(new Set());
  const [denyPerms, setDenyPerms] = useState<Set<TenantPermission>>(new Set());

  const rightsQuery = useQuery({
    queryKey: [
      '/api/pos/roles/rights',
    ],
    enabled: authStore.hasPermission('staff:roles:manage'),
    queryFn: async () => {
      const { data } = await api.GET('/api/pos/roles/rights');
      return data?.rights ?? [];
    },
  });

  // Only show permissions that the signed-in actor itself holds (cannot delegate higher rights)
  const actorPerms = new Set(authStore.getSession()?.permissions ?? []);
  const delegableRights = (rightsQuery.data ?? []).filter((r) => actorPerms.has(r));

  const selectedRole = props.roles.find((r) => r.id === roleId);
  const roleBasePerms = new Set<TenantPermission>(selectedRole?.permissions ?? []);

  const cyclePermissionState = (perm: TenantPermission) => {
    const nextAllow = new Set(allowPerms);
    const nextDeny = new Set(denyPerms);

    if (nextAllow.has(perm)) {
      nextAllow.delete(perm);
      nextDeny.add(perm);
    } else if (nextDeny.has(perm)) {
      nextDeny.delete(perm);
    } else {
      nextAllow.add(perm);
    }

    setAllowPerms(nextAllow);
    setDenyPerms(nextDeny);
  };

  const saveAccessMutation = useMutation({
    mutationFn: async () => {
      const directRules = [
        ...Array.from(allowPerms).map((permission) => ({
          permission,
          effect: 'ALLOW' as const,
        })),
        ...Array.from(denyPerms).map((permission) => ({
          permission,
          effect: 'DENY' as const,
        })),
      ];

      await api.PATCH('/api/pos/staff/{staffId}/branch-access', {
        params: {
          path: {
            staffId: props.staffId,
          },
        },
        body: {
          branchId: props.branchId,
          roleId,
          directRules,
        },
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: [
          '/api/pos/staff',
        ],
      });
    },
  });

  return (
    <SheetTrigger>
      <Button size='xs' variant='outline' className='gap-1'>
        <ShieldCheck className='size-3' />
        <span>Permissions</span>
      </Button>
      <SheetContent side='right' className='w-full sm:max-w-md'>
        <SheetHeader className='border-b border-border pb-4'>
          <SheetTitle>Branch Role &amp; Permissions</SheetTitle>
          <SheetDescription>
            Assign a base role and optional direct ALLOW / DENY overrides for {props.staffName}.
          </SheetDescription>
        </SheetHeader>

        <div className='flex-1 space-y-4 overflow-y-auto px-5 py-4 text-xs'>
          {saveAccessMutation.isError && (
            <p className='text-destructive'>{saveAccessMutation.error.message}</p>
          )}
          {saveAccessMutation.isSuccess && (
            <p className='rounded-2xl bg-emerald-500/10 p-2.5 text-emerald-700 dark:text-emerald-300'>
              Branch role and permissions saved.
            </p>
          )}

          <div className='space-y-1'>
            <label htmlFor={`role-select-${props.staffId}`} className='font-medium'>
              Assigned Branch Role
            </label>
            <select
              id={`role-select-${props.staffId}`}
              value={roleId}
              onChange={(e) => setRoleId(e.target.value)}
              className='h-9 w-full rounded-full border border-input bg-background px-3 text-xs'>
              {props.roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.permissions.length} rights)
                </option>
              ))}
            </select>
          </div>

          {delegableRights.length > 0 && (
            <div className='space-y-2'>
              <p className='font-medium'>
                Direct Overrides (Click to cycle: Inherit → Allow → Deny)
              </p>
              <div className='flex flex-wrap gap-1.5'>
                {delegableRights.map((perm) => {
                  const isAllowed = allowPerms.has(perm);
                  const isDenied = denyPerms.has(perm);
                  const inherited = roleBasePerms.has(perm);

                  const variant = isDenied
                    ? 'destructive'
                    : isAllowed || inherited
                      ? 'default'
                      : 'outline';

                  const suffix = isDenied
                    ? ' (DENY)'
                    : isAllowed
                      ? ' (ALLOW)'
                      : inherited
                        ? ' (Role)'
                        : '';

                  return (
                    <Button
                      key={perm}
                      size='xs'
                      variant={variant}
                      onPress={() => cyclePermissionState(perm)}>
                      {perm}
                      {suffix}
                    </Button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <SheetFooter className='border-t border-border pt-3'>
          <Button
            className='w-full'
            onPress={() => saveAccessMutation.mutate()}
            isDisabled={!roleId || saveAccessMutation.isPending}>
            {saveAccessMutation.isPending ? 'Saving...' : 'Save Role & Permissions'}
          </Button>
        </SheetFooter>
      </SheetContent>
    </SheetTrigger>
  );
}
