import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AssignStaffBranchAccessBody,
  BrandPermission,
  BrandPermissionCatalogEntry,
  BrandStaffItem,
  CreateDeviceProvisioningRequestBody,
  CreatePosStaffBody,
  CreateStaffRoleBody,
  DeviceProvisioningRequest,
  PermissionRiskPolicy,
  PosDeviceSummary,
  ReinstatePosStaffBody,
  SetStaffPinBody,
  StaffRoleItem,
  StationAvailabilityResponse,
  SuspendPosStaffBody,
  UpdatePosStaffProfileBody,
  UpdateStaffRoleBody,
} from '@/api/types';
import { api } from '@/lib/api-client';
import { API_ROUTES, posTeamKeys } from '@/lib/api-routes';

export interface AssignablePermissionsCatalogData {
  readonly permissions: readonly BrandPermission[];
  readonly riskPolicies: readonly PermissionRiskPolicy[];
  readonly catalog: readonly BrandPermissionCatalogEntry[];
}

// Facade: fetches the 19 tenant rights, live 4-tier risk policies, and catalog metadata
export function useAssignablePermissionsQuery(enabled = true) {
  return useQuery({
    queryKey: posTeamKeys.permissions(),
    enabled,
    queryFn: async (): Promise<AssignablePermissionsCatalogData> => {
      const { data } = await api.GET(API_ROUTES.TEAM_ROLES.PERMISSIONS);
      return {
        permissions: data?.permissions ?? [],
        riskPolicies: data?.riskPolicies ?? [],
        catalog: data?.catalog ?? [],
      };
    },
  });
}

// Facade: lists predefined and custom roles for the active brand
export function useBrandRolesQuery(enabled = true) {
  return useQuery({
    queryKey: posTeamKeys.roles(),
    enabled,
    queryFn: async (): Promise<readonly StaffRoleItem[]> => {
      const { data } = await api.GET(API_ROUTES.TEAM_ROLES.ROLES);
      return data?.roles ?? [];
    },
  });
}

// Facade: lists active staff members and branch assignments for the brand
export function useBrandStaffQuery(enabled = true, includeSuspended = false) {
  return useQuery({
    queryKey: posTeamKeys.staff(includeSuspended),
    enabled,
    queryFn: async (): Promise<readonly BrandStaffItem[]> => {
      const { data } = await api.GET(API_ROUTES.TEAM_ROLES.STAFF, {
        params: {
          query: includeSuspended
            ? {
                includeSuspended: 'true',
              }
            : {},
        },
      });
      return data?.staff ?? [];
    },
  });
}

// Facade: lists paired POS terminals for a branch
export function useBranchDevicesQuery(branchId: string, enabled = true) {
  return useQuery({
    queryKey: posTeamKeys.devices(branchId),
    enabled: enabled && Boolean(branchId),
    queryFn: async (): Promise<readonly PosDeviceSummary[]> => {
      const { data } = await api.GET(API_ROUTES.DEVICES.LIST, {
        params: {
          query: {
            branchId,
          },
        },
      });
      return data?.devices ?? [];
    },
  });
}

// Facade: lists hardware provisioning requests for the brand
export function useDeviceProvisioningRequestsQuery(enabled = true) {
  return useQuery({
    queryKey: posTeamKeys.provisioningRequests(),
    enabled,
    queryFn: async (): Promise<readonly DeviceProvisioningRequest[]> => {
      const { data } = await api.GET(API_ROUTES.DEVICES.PROVISIONING_REQUESTS);
      return data?.requests ?? [];
    },
  });
}

// Facade: checks next available 4-digit station number and candidate availability
export async function fetchStationAvailability(params: {
  readonly brandHandle?: string;
  readonly branchId?: string;
  readonly stationNumber?: string;
}): Promise<StationAvailabilityResponse | null> {
  const { data } = await api.GET(API_ROUTES.DEVICES.STATION_AVAILABILITY, {
    params: {
      query: {
        brandHandle: params.brandHandle || undefined,
        branchId: params.branchId || undefined,
        stationNumber: params.stationNumber || undefined,
      },
    },
  });
  return data ?? null;
}

export function useCreateStaffRoleMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: CreateStaffRoleBody) => {
      const { data } = await api.POST(API_ROUTES.TEAM_ROLES.ROLES, {
        body,
      });
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: posTeamKeys.roles(),
      });
    },
  });
}

export function useUpdateStaffRoleMutation(roleId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: UpdateStaffRoleBody) => {
      await api.PATCH(API_ROUTES.TEAM_ROLES.ROLE_BY_ID, {
        params: {
          path: {
            roleId,
          },
        },
        body,
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: posTeamKeys.roles(),
      });
    },
  });
}

export function useDeleteStaffRoleMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (roleId: string) => {
      await api.DELETE(API_ROUTES.TEAM_ROLES.ROLE_BY_ID, {
        params: {
          path: {
            roleId,
          },
        },
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: posTeamKeys.roles(),
      });
    },
  });
}

export function useCreatePosStaffMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: CreatePosStaffBody) => {
      const { data } = await api.POST(API_ROUTES.TEAM_ROLES.STAFF, {
        body,
      });
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: posTeamKeys.all,
      });
    },
  });
}

export function useUpdatePosStaffProfileMutation(staffId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: UpdatePosStaffProfileBody) => {
      await api.PATCH(API_ROUTES.TEAM_ROLES.STAFF_BY_ID, {
        params: {
          path: {
            staffId,
          },
        },
        body,
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: posTeamKeys.all,
      });
    },
  });
}

export function useUploadStaffAssetMutation() {
  return useMutation({
    mutationFn: async (fileToUpload: File) => {
      const formData = new FormData();
      formData.append('file', fileToUpload);
      const { data } = await api.POST(API_ROUTES.TEAM_ROLES.STAFF_UPLOAD, {
        body: formData as unknown as never,
      });
      if (!data) throw new Error('Failed to upload staff asset.');
      return data;
    },
  });
}

export function useDeleteStaffAssetMutation() {
  return useMutation({
    mutationFn: async (url: string) => {
      await api.DELETE(API_ROUTES.TEAM_ROLES.STAFF_UPLOAD, {
        body: {
          url,
        },
      });
    },
  });
}

export function useAssignStaffBranchAccessMutation(staffId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: AssignStaffBranchAccessBody) => {
      await api.PATCH(API_ROUTES.TEAM_ROLES.STAFF_BRANCH_ACCESS, {
        params: {
          path: {
            staffId,
          },
        },
        body,
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: posTeamKeys.all,
      });
    },
  });
}

export function useSuspendPosStaffMutation(staffId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: SuspendPosStaffBody) => {
      await api.POST(API_ROUTES.TEAM_ROLES.STAFF_SUSPEND, {
        params: {
          path: {
            staffId,
          },
        },
        body,
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: posTeamKeys.all,
      });
    },
  });
}

export function useReinstatePosStaffMutation(staffId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body?: ReinstatePosStaffBody) => {
      await api.POST(API_ROUTES.TEAM_ROLES.STAFF_REINSTATE, {
        params: {
          path: {
            staffId,
          },
        },
        body,
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: posTeamKeys.all,
      });
    },
  });
}

export function useOffboardPosStaffMutation(staffId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      await api.DELETE(API_ROUTES.TEAM_ROLES.STAFF_BY_ID, {
        params: {
          path: {
            staffId,
          },
        },
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: posTeamKeys.all,
      });
    },
  });
}

export function useSetStaffPinMutation(staffId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: SetStaffPinBody) => {
      const { data } = await api.PATCH(API_ROUTES.TEAM_ROLES.STAFF_PIN, {
        params: {
          path: {
            staffId,
          },
        },
        body,
      });
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: posTeamKeys.all,
      });
    },
  });
}

export function useRevokePosDeviceMutation(branchId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (deviceId: string) => {
      await api.POST(API_ROUTES.DEVICES.REVOKE, {
        params: {
          path: {
            deviceId,
          },
        },
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: posTeamKeys.devices(branchId),
      });
    },
  });
}

export function useCreateDeviceProvisioningMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: CreateDeviceProvisioningRequestBody) => {
      const { data } = await api.POST(API_ROUTES.DEVICES.PROVISIONING_REQUESTS, {
        body,
      });
      return data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: posTeamKeys.provisioningRequests(),
      });
    },
  });
}
