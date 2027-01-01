import type { Permission, TerminalMode } from '@foodapp/db';
import type { Context } from 'hono';
import { env } from '@/config/env';
import type { AppEnv } from '@/container';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import { getAmbientRequest } from '@/core/di/core-tokens';
import { DomainError } from '@/core/domain/result';
import { mapDomainErrorToHttp } from '@/core/services/openapi-shared';
import type { ProvisionedTerminalCredentialDto } from '@/iam/application/terminals/fulfill-terminal-request-command-handler';
import type { PosTerminalSummaryDto } from '@/iam/application/terminals/list-branch-terminals-query-handler';
import type { TerminalRequestDto } from '@/iam/application/terminals/list-terminal-requests-query-handler';
import type { PosStaffSessionClaims, StaffAssignedBranchDto } from '@/iam/domain/auth-actor';
import type { IamLookupAdapter } from '@/iam/infrastructure/iam-lookup-adapter';
import { PosTerminalCookieService } from '@/iam/infrastructure/pos-terminal-cookie';
import { PosTokenService } from '@/iam/infrastructure/pos-token-service';
import type { TerminalActiveStaffTracker } from '@/iam/infrastructure/terminal-active-staff-tracker';

export interface VerifyPairingHttpDto {
  readonly success: true;
  readonly deviceId: string;
  readonly deviceCode: string;
  readonly stationNumber: string;
  readonly terminalLabel: string;
  readonly terminalMode: TerminalMode;
  readonly brandId: string;
  readonly brandHandle: string;
  readonly branchId: string;
  readonly branchName: string;
  readonly branchKey: string;
}

export interface PinLoginHttpDto {
  readonly success: true;
  readonly token: string;
  readonly staff: {
    readonly staffId: string;
    readonly brandId: string;
    readonly brandHandle: string;
    readonly activeBranchId: string;
    readonly activeBranchKey: string;
    readonly roleId: string;
    readonly roleName: string;
    readonly name: string;
    readonly email: string;
    readonly permissions: Permission[];
    readonly assignedBranches: StaffAssignedBranchDto[];
  };
}

export interface BranchDevicesListHttpDto {
  readonly devices: PosTerminalSummaryDto[];
}

export interface ProvisioningRequestsListHttpDto {
  readonly requests: TerminalRequestDto[];
}

export interface FulfillProvisioningHttpDto {
  readonly requestId: string;
  readonly brandHandle: string;
  readonly branchId: string;
  readonly branchName: string;
  readonly devices: ProvisionedTerminalCredentialDto[];
}

// Resolves originating client IP address from reverse proxy headers
function extractClientIp(c: Context<AppEnv>): string | null {
  const forwarded = c.req.header('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return c.req.header('cf-connecting-ip')?.trim() ?? c.req.header('x-real-ip')?.trim() ?? null;
}

// Extracts target POS subdomain host header
function extractHostHeader(c: Context<AppEnv>): string | null {
  return c.req.header('x-forwarded-host') ?? c.req.header('host') ?? null;
}

// HTTP adapter for POS terminal pairing, PIN login, device revocation, and hardware provisioning
export class PosTerminalController {
  private readonly deviceCookieService = new PosTerminalCookieService();
  private readonly posTokenService = new PosTokenService();
  private readonly commandBus: CommandBus;
  private readonly queryBus: QueryBus;
  private readonly activeStaffTracker?: TerminalActiveStaffTracker;
  private readonly lookup?: IamLookupAdapter;

  constructor(
    commandBus: CommandBus,
    queryBus: QueryBus,
    activeStaffTracker?: TerminalActiveStaffTracker,
    lookup?: IamLookupAdapter,
  ) {
    this.commandBus = commandBus;
    this.queryBus = queryBus;
    this.activeStaffTracker = activeStaffTracker;
    this.lookup = lookup;
  }

  // Serializes PIN login session claims explicitly without spread operators
  private formatPinLoginResponse(token: string, claims: PosStaffSessionClaims): PinLoginHttpDto {
    return {
      success: true,
      token,
      staff: {
        staffId: claims.staffId,
        brandId: claims.brandId,
        brandHandle: claims.brandHandle,
        activeBranchId: claims.activeBranchId,
        activeBranchKey: claims.activeBranchKey,
        roleId: claims.roleId,
        roleName: claims.roleName,
        name: claims.name,
        email: claims.email,
        permissions: Array.from(claims.permissions),
        assignedBranches: Array.from(claims.assignedBranches),
      },
    };
  }

  async checkStationAvailability(
    c: Context<AppEnv>,
    query: {
      brandHandle?: string;
      branchId?: string;
      branchKey?: string;
      stationNumber?: string;
    },
  ) {
    try {
      const availability = await this.queryBus.ask('CheckStationAvailability', {
        hostHeader: extractHostHeader(c),
        brandHandle: query.brandHandle,
        branchId: query.branchId,
        branchKey: query.branchKey,
        stationNumber: query.stationNumber,
        clientIp: extractClientIp(c),
      });
      return c.json(availability, 200);
    } catch (error) {
      if (error instanceof DomainError) return mapDomainErrorToHttp(c, error);
      throw error;
    }
  }

  async getDeviceContext(c: Context<AppEnv>) {
    const status = await this.queryBus.ask('ResolveTerminalContext', {
      hostHeader: extractHostHeader(c),
      rawDeviceToken: this.deviceCookieService.getDeviceToken(c),
      clientIp: extractClientIp(c),
    });

    // Clear stale browser cookie automatically when a terminal was revoked by management
    if (status.status === 'REVOKED') {
      this.deviceCookieService.clearDeviceCookie(c);
    } else if (
      status.status === 'PAIRED' &&
      this.activeStaffTracker &&
      getAmbientRequest().actorSource === 'POS_STAFF' &&
      getAmbientRequest().actorId
    ) {
      const actor = await this.queryBus.ask('GetCurrentActor', {});
      if (actor) {
        await this.activeStaffTracker.recordSignIn(status.deviceId, {
          staffId: actor.id,
          fullName: actor.fullName ?? actor.name,
          roleName: actor.roleName,
          staffCode: null,
          signedInAt: new Date().toISOString(),
        });
      }
    }

    return c.json(status, 200);
  }

  async requestDevicePairing(
    c: Context<AppEnv>,
    body: {
      brandHandle?: string;
      branchKey?: string;
      branchId?: string;
      staffIdentifier: string;
      stationNumber?: string;
      terminalLabel: string;
      terminalMode?: TerminalMode;
      hardwareId?: string;
      hardwarePlatform?: string;
      deviceModel?: string | null;
      assetTag?: string | null;
    },
  ) {
    const result = await this.commandBus.dispatch('RequestTerminalPairing', {
      hostHeader: extractHostHeader(c),
      brandHandle: body.brandHandle,
      branchKey: body.branchKey,
      branchId: body.branchId,
      staffIdentifier: body.staffIdentifier,
      stationNumber: body.stationNumber,
      terminalLabel: body.terminalLabel,
      terminalMode: body.terminalMode,
      hardwareId: body.hardwareId,
      hardwarePlatform: body.hardwarePlatform,
      deviceModel: body.deviceModel,
      assetTag: body.assetTag,
      clientIp: extractClientIp(c),
    });

    if (!result.ok) return mapDomainErrorToHttp(c, result.error);
    return c.json(result.value, 200);
  }

  async verifyDevicePairingOtp(
    c: Context<AppEnv>,
    body: {
      pairingSessionId?: string;
      pairingCode?: string;
      otpCode: string;
    },
  ) {
    const result = await this.commandBus.dispatch('VerifyTerminalPairingOtp', {
      pairingSessionId: body.pairingSessionId,
      pairingCode: body.pairingCode,
      otpCode: body.otpCode,
      currentDeviceToken: this.deviceCookieService.getDeviceToken(c),
    });

    if (!result.ok) return mapDomainErrorToHttp(c, result.error);

    // Store raw secret in HttpOnly cookie and exclude it from the JSON response payload
    this.deviceCookieService.issueDeviceCookie(c, result.value.rawDeviceToken);
    const paired = result.value;
    const responseBody: VerifyPairingHttpDto = {
      success: true,
      deviceId: paired.deviceId,
      deviceCode: paired.deviceCode,
      stationNumber: paired.stationNumber,
      terminalLabel: paired.terminalLabel,
      terminalMode: paired.terminalMode,
      brandId: paired.brandId,
      brandHandle: paired.brandHandle,
      branchId: paired.branchId,
      branchName: paired.branchName,
      branchKey: paired.branchKey,
    };

    return c.json(responseBody, 200);
  }

  async devPairDevice(
    c: Context<AppEnv>,
    body: {
      brandHandle?: string;
      branchKey?: string;
      branchId?: string;
      staffIdentifier: string;
      stationNumber?: string;
      terminalLabel: string;
      terminalMode?: TerminalMode;
      hardwareId?: string;
      hardwarePlatform?: string;
      deviceModel?: string | null;
      assetTag?: string | null;
    },
  ) {
    if (env.isProduction) {
      return c.json(
        {
          code: 'DEV_PAIR_DISABLED',
          error: 'Dev terminal pairing shortcut is disabled in production.',
        },
        403,
      );
    }

    const reqResult = await this.commandBus.dispatch('RequestTerminalPairing', {
      hostHeader: extractHostHeader(c),
      brandHandle: body.brandHandle,
      branchKey: body.branchKey,
      branchId: body.branchId,
      staffIdentifier: body.staffIdentifier,
      stationNumber: body.stationNumber,
      terminalLabel: body.terminalLabel,
      terminalMode: body.terminalMode,
      hardwareId: body.hardwareId,
      hardwarePlatform: body.hardwarePlatform,
      deviceModel: body.deviceModel,
      assetTag: body.assetTag,
      clientIp: extractClientIp(c),
    });
    if (!reqResult.ok) return mapDomainErrorToHttp(c, reqResult.error);

    if (!reqResult.value.devOtpPreview) {
      return c.json(
        {
          code: 'DEV_OTP_UNAVAILABLE',
          error: 'Dev OTP preview was not generated by the active OTP adapter.',
        },
        400,
      );
    }

    return this.verifyDevicePairingOtp(c, {
      pairingSessionId: reqResult.value.pairingSessionId,
      otpCode: reqResult.value.devOtpPreview,
    });
  }

  async unpairCurrentDevice(c: Context<AppEnv>) {
    const rawToken = this.deviceCookieService.getDeviceToken(c);
    const deviceId = this.lookup ? await this.lookup.findDeviceIdByRawToken(rawToken) : null;
    const result = await this.commandBus.dispatch('UnpairPosTerminal', {
      rawDeviceToken: rawToken,
    });
    if (!result.ok) return mapDomainErrorToHttp(c, result.error);

    if (deviceId && this.activeStaffTracker) {
      await this.activeStaffTracker.clearDevice(deviceId);
    }
    this.deviceCookieService.clearDeviceCookie(c);
    this.posTokenService.clearShiftSession(c);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  async loginPosPin(
    c: Context<AppEnv>,
    body: {
      staffCode: string;
      pin: string;
    },
  ) {
    const deviceStatus = await this.queryBus.ask('ResolveTerminalContext', {
      hostHeader: extractHostHeader(c),
      rawDeviceToken: this.deviceCookieService.getDeviceToken(c),
      clientIp: extractClientIp(c),
    });

    if (deviceStatus.status !== 'PAIRED') {
      return c.json(
        {
          code: `DEVICE_${deviceStatus.status}`,
          error: deviceStatus.reason,
        },
        403,
      );
    }

    const result = await this.commandBus.dispatch('LoginPosPin', {
      brandId: deviceStatus.brandId,
      activeBranchId: deviceStatus.branchId,
      staffCode: body.staffCode,
      pin: body.pin,
    });

    if (!result.ok) return mapDomainErrorToHttp(c, result.error);

    const token = await this.posTokenService.issueShiftSession(c, result.value);
    if (this.activeStaffTracker) {
      await this.activeStaffTracker.recordSignIn(deviceStatus.deviceId, {
        staffId: result.value.staffId,
        fullName: result.value.name,
        roleName: result.value.roleName,
        staffCode: body.staffCode,
        signedInAt: new Date().toISOString(),
      });
    }
    return c.json(this.formatPinLoginResponse(token, result.value), 200);
  }

  async setStaffPin(
    c: Context<AppEnv>,
    params: {
      staffId: string;
    },
    body: {
      staffCode?: string;
      pin: string;
    },
  ) {
    const result = await this.commandBus.dispatch('SetStaffPin', {
      staffId: params.staffId,
      staffCode: body.staffCode,
      pin: body.pin,
    });

    if (!result.ok) return mapDomainErrorToHttp(c, result.error);
    return c.json(result.value, 200);
  }

  async listBranchDevices(
    c: Context<AppEnv>,
    query: {
      branchId?: string;
      brandId?: string;
    },
  ) {
    try {
      const rawDeviceToken = this.deviceCookieService.getDeviceToken(c);
      if (
        rawDeviceToken &&
        this.activeStaffTracker &&
        getAmbientRequest().actorSource === 'POS_STAFF' &&
        getAmbientRequest().actorId
      ) {
        const deviceCtx = await this.queryBus.ask('ResolveTerminalContext', {
          hostHeader: extractHostHeader(c),
          rawDeviceToken,
          clientIp: extractClientIp(c),
        });
        const actor =
          deviceCtx.status === 'PAIRED' ? await this.queryBus.ask('GetCurrentActor', {}) : null;
        if (deviceCtx.status === 'PAIRED' && actor) {
          await this.activeStaffTracker.recordSignIn(deviceCtx.deviceId, {
            staffId: actor.id,
            fullName: actor.fullName ?? actor.name,
            roleName: actor.roleName,
            staffCode: null,
            signedInAt: new Date().toISOString(),
          });
        }
      }
      const devices = await this.queryBus.ask('ListBranchTerminals', {
        branchId: query.branchId,
        brandId: query.brandId,
      });
      const responseBody: BranchDevicesListHttpDto = {
        devices,
      };
      return c.json(responseBody, 200);
    } catch (error) {
      if (error instanceof DomainError) return mapDomainErrorToHttp(c, error);
      throw error;
    }
  }

  async forceUnpairPosTerminal(
    c: Context<AppEnv>,
    params: {
      deviceId: string;
    },
    body: {
      auditReason: string;
      recoveryBundleSha256?: string;
      noOfflineOrdersConfirmed?: boolean;
    },
  ) {
    const res = await this.commandBus.dispatch('ForceUnpairPosTerminal', {
      deviceId: params.deviceId,
      auditReason: body.auditReason,
      recoveryBundleSha256: body.recoveryBundleSha256,
      noOfflineOrdersConfirmed: body.noOfflineOrdersConfirmed,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    if (this.activeStaffTracker) {
      await this.activeStaffTracker.clearDevice(params.deviceId);
    }
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  async revokePosDevice(
    c: Context<AppEnv>,
    params: {
      deviceId: string;
    },
  ) {
    const result = await this.commandBus.dispatch('RevokePosTerminal', {
      deviceId: params.deviceId,
    });

    if (!result.ok) return mapDomainErrorToHttp(c, result.error);
    if (this.activeStaffTracker) {
      await this.activeStaffTracker.clearDevice(params.deviceId);
    }
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  async createDeviceProvisioningRequest(
    c: Context<AppEnv>,
    body: {
      brandId?: string;
      branchId: string;
      quantity?: number;
      terminalMode?: TerminalMode;
      hardwareNotes?: string | null;
      shippingAddress: string;
    },
  ) {
    const result = await this.commandBus.dispatch('CreateTerminalRequest', {
      brandId: body.brandId ?? getAmbientRequest().brandId,
      branchId: body.branchId,
      quantity: body.quantity,
      terminalMode: body.terminalMode,
      hardwareNotes: body.hardwareNotes,
      shippingAddress: body.shippingAddress,
    });

    if (!result.ok) return mapDomainErrorToHttp(c, result.error);
    return c.json(result.value, 201);
  }

  async listDeviceProvisioningRequests(
    c: Context<AppEnv>,
    query: {
      brandId?: string;
    },
  ) {
    try {
      const requests = await this.queryBus.ask('ListTerminalRequests', {
        brandId: query.brandId,
      });
      const responseBody: ProvisioningRequestsListHttpDto = {
        requests,
      };
      return c.json(responseBody, 200);
    } catch (error) {
      if (error instanceof DomainError) return mapDomainErrorToHttp(c, error);
      throw error;
    }
  }

  async fulfillDeviceProvisioningRequest(
    c: Context<AppEnv>,
    params: {
      requestId: string;
    },
    body: {
      labelPrefix?: string;
    },
  ) {
    const result = await this.commandBus.dispatch('FulfillTerminalRequest', {
      provisioningRequestId: params.requestId,
      labelPrefix: body.labelPrefix,
    });

    if (!result.ok) return mapDomainErrorToHttp(c, result.error);
    const responseBody: FulfillProvisioningHttpDto = {
      requestId: result.value.requestId,
      brandHandle: result.value.brandHandle,
      branchId: result.value.branchId,
      branchName: result.value.branchName,
      devices: Array.from(result.value.devices),
    };
    return c.json(responseBody, 200);
  }
}
