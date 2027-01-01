// Built-in 4-tier risk classification (extensible via DB PermissionRiskLevel lookup table)
export type BuiltinPermissionRiskLevel =
  | 'STANDARD'
  | 'OPERATIONAL'
  | 'FINANCIAL'
  | 'ADMINISTRATIVE';

export type PermissionRiskLevel = BuiltinPermissionRiskLevel | (string & {});

export interface PermissionRiskMetadata {
  readonly code: BuiltinPermissionRiskLevel;
  readonly label: string;
  readonly description: string;
  readonly requiresConsent: boolean;
  readonly requiresAuditReason: boolean;
  readonly sortOrder: number;
}

export const PERMISSION_RISK_METADATA: Record<BuiltinPermissionRiskLevel, PermissionRiskMetadata> =
  {
    STANDARD: {
      code: 'STANDARD',
      label: 'Standard Operations',
      description: 'Standard daily floor, order-taking, and read-only operational actions',
      requiresConsent: false,
      requiresAuditReason: false,
      sortOrder: 10,
    },
    OPERATIONAL: {
      code: 'OPERATIONAL',
      label: 'Operational Controls',
      description: 'Operational controls bounded by brand pricing, status, or floor caps',
      requiresConsent: false,
      requiresAuditReason: false,
      sortOrder: 20,
    },
    FINANCIAL: {
      code: 'FINANCIAL',
      label: 'Financial & Revenue Impact',
      description: 'Actions affecting cash settlement, refunds, comp waive-offs, or catalog prices',
      requiresConsent: true,
      requiresAuditReason: true,
      sortOrder: 30,
    },
    ADMINISTRATIVE: {
      code: 'ADMINISTRATIVE',
      label: 'Administrative & Security',
      description:
        'Privileged delegation of staff permissions, roles, policies, terminals, or JIT support',
      requiresConsent: true,
      requiresAuditReason: true,
      sortOrder: 40,
    },
  };
