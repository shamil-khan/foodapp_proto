import type { TerminalMode } from '@foodapp/db';
import type { Context } from 'hono';
import type { AppEnv, RequestContext } from '@/container';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import { DomainError, type Result } from '@/core/domain/result';
import { mapDomainErrorToHttp } from '@/core/services/openapi-shared';
import type {
  DeviceProvisioningRequestDto,
  PosDeviceSummaryDto,
  ResolvedDeviceGateStatus,
} from '@/iam/application/devices';
import type { FulfillDeviceProvisioningResult } from '@/iam/application/devices/device-provisioning-commands';
import type { PosStaffSessionClaims } from '@/iam/domain/auth-actor';
import { PosDeviceCookieService } from '@/iam/infrastructure/pos-device-cookie';
import { PosTokenService } from '@/iam/infrastructure/pos-token-service';

function extractClientIp(c: Context<AppEnv>): string | null {
  const forwarded = c.req.header('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return c.req.header('cf-connecting-ip')?.trim() ?? c.req.header('x-real-ip')?.trim() ?? null;
}

function extractHostHeader(c: Context<AppEnv>): string | null {
  return c.req.header('x-forwarded-host') ?? c.req.header('host') ?? null;
}

/**
 * HTTP adapter for the POS Terminal Device Gate: resolves device pairing state from
 * the `pos_device_token` cookie, executes two-step OTP terminal pairing, authenticates
 * numeric Staff Code + PIN counter logins, and manages hardware provisioning requests.
 */
export class PosDeviceController {
  private readonly deviceCookieService = new PosDeviceCookieService();
  private readonly posTokenService = new PosTokenService();
  private readonly commandBus: CommandBus;
  private readonly queryBus: QueryBus;
  private readonly request: RequestContext;

  constructor(commandBus: CommandBus, queryBus: QueryBus, request: RequestContext) {
    this.commandBus = commandBus;
    this.queryBus = queryBus;
    this.request = request;
  }

  /**
   * Evaluates the browser's `pos_device_token` cookie against the request Host header
   * and optional branch CIDR allowlist, clearing revoked cookies automatically.
   */
  async getDeviceContext(c: Context<AppEnv>) {
    const status = await this.queryBus.ask<ResolvedDeviceGateStatus>('ResolveDeviceContext', {
      hostHeader: extractHostHeader(c),
      rawDeviceToken: this.deviceCookieService.getDeviceToken(c),
      clientIp: extractClientIp(c),
    });

    // Clear revoked device cookies immediately so the terminal falls back to the pairing gate.
    if (status.status === 'REVOKED') {
      this.deviceCookieService.clearDeviceCookie(c);
    }

    return c.json(status, 200);
  }

  /**
   * Starts a two-step terminal pairing session and dispatches a 6-digit OTP to a
   * branch-assigned staff member holding `pos:devices:pair`.
   */
  async requestDevicePairing(
    c: Context<AppEnv>,
    body: {
      brandHandle?: string;
      branchKey?: string;
      branchId?: string;
      staffIdentifier: string;
      terminalLabel: string;
      terminalMode?: TerminalMode;
    },
  ) {
    const result = await this.commandBus.dispatch<
      Result<
        {
          pairingSessionId: string;
          pairingCode: string;
          brandHandle: string;
          brandName: string;
          branchId: string;
          branchName: string;
          maskedDestination: string;
          expiresAt: string;
          devOtpPreview?: string;
        },
        DomainError
      >
    >('RequestDevicePairing', {
      ...body,
      hostHeader: extractHostHeader(c),
      clientIp: extractClientIp(c),
    });

    if (!result.ok) return mapDomainErrorToHttp(c, result.error);
    return c.json(result.value, 200);
  }

  /**
   * Verifies the 6-digit pairing OTP, registers the PosTerminalDevice, and sets
   * the HttpOnly `pos_device_token` cookie without exposing the raw secret in JSON.
   */
  async verifyDevicePairingOtp(
    c: Context<AppEnv>,
    body: {
      pairingSessionId?: string;
      pairingCode?: string;
      otpCode: string;
    },
  ) {
    const result = await this.commandBus.dispatch<
      Result<
        {
          rawDeviceToken: string;
          deviceId: string;
          deviceCode: string;
          terminalLabel: string;
          terminalMode: TerminalMode;
          brandId: string;
          brandHandle: string;
          branchId: string;
          branchName: string;
          branchKey: string;
        },
        DomainError
      >
    >('VerifyDevicePairingOtp', {
      ...body,
      currentDeviceToken: this.deviceCookieService.getDeviceToken(c),
    });

    if (!result.ok) return mapDomainErrorToHttp(c, result.error);

    this.deviceCookieService.issueDeviceCookie(c, result.value.rawDeviceToken);
    const { rawDeviceToken: _omitSecret, ...publicPayload } = result.value;

    return c.json(
      {
        success: true as const,
        ...publicPayload,
      },
      200,
    );
  }

  /**
   * Non-production shortcut that chains RequestDevicePairing + VerifyDevicePairingOtp
   * in a single HTTP roundtrip and sets the HttpOnly pos_device_token cookie.
   */
  async devPairDevice(
    c: Context<AppEnv>,
    body: {
      brandHandle?: string;
      branchKey?: string;
      branchId?: string;
      staffIdentifier: string;
      terminalLabel: string;
      terminalMode?: TerminalMode;
    },
  ) {
    if (process.env.NODE_ENV === 'production') {
      return c.json(
        {
          code: 'DEV_PAIR_DISABLED',
          error: 'Dev terminal pairing shortcut is disabled in production.',
        },
        403,
      );
    }

    const reqResult = await this.commandBus.dispatch<
      Result<
        {
          pairingSessionId: string;
          devOtpPreview?: string;
        },
        DomainError
      >
    >('RequestDevicePairing', {
      ...body,
      hostHeader: extractHostHeader(c),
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

  unpairCurrentDevice(c: Context<AppEnv>) {
    this.deviceCookieService.clearDeviceCookie(c);
    this.posTokenService.clearShiftSession(c);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  /**
   * Authenticates counter staff via numeric `staffCode` + `pin`, deriving `brandId`
   * and `branchId` strictly from the verified paired terminal cookie.
   */
  async loginPosPin(
    c: Context<AppEnv>,
    body: {
      staffCode: string;
      pin: string;
    },
  ) {
    const deviceStatus = await this.queryBus.ask<ResolvedDeviceGateStatus>('ResolveDeviceContext', {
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

    const result = await this.commandBus.dispatch<Result<PosStaffSessionClaims, DomainError>>(
      'LoginPosPin',
      {
        brandId: deviceStatus.brandId,
        activeBranchId: deviceStatus.branchId,
        staffCode: body.staffCode,
        pin: body.pin,
      },
    );

    if (!result.ok) return mapDomainErrorToHttp(c, result.error);

    const token = await this.posTokenService.issueShiftSession(c, result.value);
    return c.json(
      {
        success: true as const,
        token,
        staff: {
          ...result.value,
          permissions: [
            ...result.value.permissions,
          ],
          assignedBranches: [
            ...result.value.assignedBranches,
          ],
        },
      },
      200,
    );
  }

  /**
   * Sets or resets a staff member's numeric `staffCode` and scrypt-hashed PIN.
   */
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
    const result = await this.commandBus.dispatch<
      Result<
        {
          staffId: string;
          staffCode: string;
        },
        DomainError
      >
    >('SetStaffPin', {
      staffId: params.staffId,
      staffCode: body.staffCode,
      pin: body.pin,
    });

    if (!result.ok) return mapDomainErrorToHttp(c, result.error);
    return c.json(result.value, 200);
  }

  /**
   * Lists paired POS terminals for the active branch or brand.
   */
  async listBranchDevices(
    c: Context<AppEnv>,
    query: {
      branchId?: string;
      brandId?: string;
    },
  ) {
    try {
      const devices = await this.queryBus.ask<PosDeviceSummaryDto[]>('ListBranchDevices', query);
      return c.json(
        {
          devices: devices as unknown as Record<string, unknown>[],
        },
        200,
      );
    } catch (error) {
      if (error instanceof DomainError) return mapDomainErrorToHttp(c, error);
      throw error;
    }
  }

  /**
   * Immediately revokes a paired POS terminal so subsequent requests are locked out.
   */
  async revokePosDevice(
    c: Context<AppEnv>,
    params: {
      deviceId: string;
    },
  ) {
    const result = await this.commandBus.dispatch<Result<void, DomainError>>('RevokePosDevice', {
      deviceId: params.deviceId,
    });

    if (!result.ok) return mapDomainErrorToHttp(c, result.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  /**
   * Submits a brand request for pre-provisioned POS terminal hardware from platform operations.
   */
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
    const result = await this.commandBus.dispatch<
      Result<
        {
          requestId: string;
          status: string;
        },
        DomainError
      >
    >('CreateDeviceProvisioningRequest', {
      ...body,
      brandId: body.brandId ?? this.request.brandId,
    });

    if (!result.ok) return mapDomainErrorToHttp(c, result.error);
    return c.json(result.value, 201);
  }

  /**
   * Lists hardware provisioning requests for the active brand (or all brands for PLATFORM_ADMIN).
   */
  async listDeviceProvisioningRequests(
    c: Context<AppEnv>,
    query: {
      brandId?: string;
    },
  ) {
    try {
      const requests = await this.queryBus.ask<DeviceProvisioningRequestDto[]>(
        'ListDeviceProvisioningRequests',
        query,
      );
      return c.json(
        {
          requests: requests as unknown as Record<string, unknown>[],
        },
        200,
      );
    } catch (error) {
      if (error instanceof DomainError) return mapDomainErrorToHttp(c, error);
      throw error;
    }
  }

  /**
• Fulfills a hardware provisioning request as PLATFORM_ADMIN and generates pre-provisioned terminal credentials.
*/
  async fulfillDeviceProvisioningRequest(
    c: Context<AppEnv>,
    params: {
      requestId: string;
    },
    body: {
      labelPrefix?: string;
    },
  ) {
    const result = await this.commandBus.dispatch<
      Result<FulfillDeviceProvisioningResult, DomainError>
    >('FulfillDeviceProvisioningRequest', {
      provisioningRequestId: params.requestId,
      labelPrefix: body.labelPrefix,
    });

    if (!result.ok) return mapDomainErrorToHttp(c, result.error);
    return c.json(result.value as unknown as Record<string, unknown>, 200);
  }
}
