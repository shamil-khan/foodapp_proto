import { CUSTOMER_PERMISSIONS } from '@foodapp/db';
import { describe, expect, it } from 'vitest';
import { AuthorizationPolicy } from '@/core/application/authorization';
import { DeleteCustomerAddressCommandHandler } from '@/iam/application/customer/delete-customer-address-command-handler';
import { SaveCustomerSearchCommandHandler } from '@/iam/application/customer/save-customer-search-command-handler';
import { ToggleCustomerFavoriteCommandHandler } from '@/iam/application/customer/toggle-customer-favorite-command-handler';
import { SetStaffPinCommandHandler } from '@/iam/application/staff-roles/set-staff-pin-command-handler';
import { RequestTerminalPairingCommandHandler } from '@/iam/application/terminals/request-terminal-pairing-command-handler';
import { RevokePosTerminalCommandHandler } from '@/iam/application/terminals/revoke-pos-terminal-command-handler';
import { UnpairPosTerminalCommandHandler } from '@/iam/application/terminals/unpair-pos-terminal-command-handler';
import { VerifyTerminalPairingOtpCommandHandler } from '@/iam/application/terminals/verify-terminal-pairing-otp-command-handler';
import { CustomerPreferencesAggregate } from '@/iam/domain/customer-preferences-aggregate';
import {
  assertBrandOwnerRolePolicy,
  assertStaffPermissionRiskPolicy,
} from '@/iam/domain/staff-access-policy';
import { StaffMemberAggregate } from '@/iam/domain/staff-member-aggregate';
import {
  extractAuditReasonRequiredPermissions,
  extractConsentRequiredPermissions,
  findLowestAvailableStationNumber,
  formatStationNumber,
  isAsciiDigitString,
  isIpInCidrList,
  normalizePairingCode,
  resolvePermissionRiskPolicy,
  resolvePosHostBrandHandle,
  validateFourDigitStationNumber,
  validateNumericPin,
  validateStaffCode,
} from '@/iam/domain/terminal-pairing';
import { iamCrypto } from '@/iam/infrastructure/iam-crypto-adapter';
import { createFakeRedis } from '../fakes/fake-redis';
import { buildPosStaffContext, SEED_IDS } from '../helpers/test-fixtures';

describe('iam.device-pairing-pin — Subdomain Tenant Extraction, OTP/PIN Crypto & CIDR Allowlist', () => {
  it('extracts brand handle strictly from pos-{brand}.* subdomains and ignores non-POS hosts', () => {
    expect(resolvePosHostBrandHandle('pos-pizza-hut.localhost:3001')).toBe('pizza-hut');
    expect(resolvePosHostBrandHandle('POS-ZARAS-KITCHEN.foodapp.co.uk')).toBe('zaras-kitchen');
    expect(resolvePosHostBrandHandle('localhost:3001')).toBeNull();
    expect(resolvePosHostBrandHandle('pizza-hut.localhost:3001')).toBeNull();
    expect(resolvePosHostBrandHandle(null)).toBeNull();
  });

  it('generates and verifies 6-digit OTP hashes and pairing codes', () => {
    const pairingCode = iamCrypto.generatePairingCode();
    expect(pairingCode).toMatch(/^[2-9A-HJ-NP-Z]{3}-[2-9A-HJ-NP-Z]{3}$/);
    expect(normalizePairingCode(pairingCode.replace('-', '').toLowerCase())).toBe(pairingCode);

    const otp = iamCrypto.generateSixDigitOtp();
    expect(otp).toMatch(/^[0-9]{6}$/);

    const hash = iamCrypto.hashOtpCode(otp, 'salt-abc');
    expect(iamCrypto.verifyOtpCode(otp, 'salt-abc', hash)).toBe(true);
    expect(iamCrypto.verifyOtpCode('000000', 'salt-abc', hash)).toBe(false);
    expect(iamCrypto.verifyOtpCode(otp, 'wrong-salt', hash)).toBe(false);
  });

  it('validates and verifies scrypt staff PINs and generates deterministic device token hashes', () => {
    expect(validateStaffCode('101').ok).toBe(true);
    expect(validateStaffCode('1').ok).toBe(false);
    expect(validateStaffCode('abc').ok).toBe(false);

    expect(validateNumericPin('1234').ok).toBe(true);
    expect(validateNumericPin('123456').ok).toBe(true);
    expect(validateNumericPin('123').ok).toBe(false);

    const pinHash = iamCrypto.hashNumericPin('2580');
    expect(pinHash.startsWith('scrypt$')).toBe(true);
    expect(iamCrypto.verifyNumericPin('2580', pinHash)).toBe(true);
    expect(iamCrypto.verifyNumericPin('9999', pinHash)).toBe(false);
    expect(iamCrypto.verifyNumericPin('2580', null)).toBe(false);

    const devCode = iamCrypto.generateDeviceCode();
    expect(devCode).toMatch(/^TRM-[0-9]{4}[2-9A-HJ-NP-Z]$/);

    const rawToken = iamCrypto.generateDeviceSecretToken();
    expect(rawToken).toHaveLength(64);
    expect(iamCrypto.hashDeviceSecretToken(rawToken)).toBe(
      iamCrypto.hashDeviceSecretToken(rawToken),
    );
  });

  it('evaluates optional branch CIDR/IP allowlists accurately', () => {
    expect(isIpInCidrList(null, null)).toBe(true);
    expect(isIpInCidrList('203.0.113.42', '')).toBe(true);
    expect(isIpInCidrList('192.168.1.55', '192.168.1.0/24, 10.0.0.5')).toBe(true);
    expect(isIpInCidrList('10.0.0.5', '192.168.1.0/24, 10.0.0.5')).toBe(true);
    expect(isIpInCidrList('192.168.2.10', '192.168.1.0/24')).toBe(false);
    expect(isIpInCidrList(null, '192.168.1.0/24')).toBe(false);
  });

  it('validates 4-digit station numbers without regex and allocates lowest available slot', () => {
    expect(isAsciiDigitString('0001')).toBe(true);
    expect(isAsciiDigitString('00a1')).toBe(false);
    expect(formatStationNumber(7)).toBe('0007');

    expect(validateFourDigitStationNumber('0001').ok).toBe(true);
    expect(validateFourDigitStationNumber('9999').ok).toBe(true);
    expect(validateFourDigitStationNumber('0000').ok).toBe(false);
    expect(validateFourDigitStationNumber('123').ok).toBe(false);
    expect(validateFourDigitStationNumber('12A4').ok).toBe(false);

    expect(findLowestAvailableStationNumber([])).toBe('0001');
    expect(
      findLowestAvailableStationNumber([
        '0001',
        '0002',
        '0004',
      ]),
    ).toBe('0003');
  });

  it('evaluates 4-tier permission risk policies for consent and audit reason enforcement', () => {
    expect(resolvePermissionRiskPolicy('orders:order:read').code).toBe('STANDARD');
    expect(resolvePermissionRiskPolicy('orders:discount:apply').code).toBe('OPERATIONAL');
    expect(resolvePermissionRiskPolicy('orders:refund:create').code).toBe('FINANCIAL');
    expect(resolvePermissionRiskPolicy('staff:member:update').code).toBe('ADMINISTRATIVE');

    const granted = [
      'orders:order:read' as const,
      'orders:discount:apply' as const,
      'orders:refund:create' as const,
      'staff:member:update' as const,
    ];
    expect(extractConsentRequiredPermissions(granted)).toEqual([
      'orders:refund:create',
      'staff:member:update',
    ]);
    expect(extractAuditReasonRequiredPermissions(granted)).toEqual([
      'orders:refund:create',
      'staff:member:update',
    ]);
  });

  it('covers RequestDevicePairing, VerifyDevicePairingOtp & SetStaffPin edge branches', async () => {
    const redis = createFakeRedis();
    const multiBranches = [
      {
        id: SEED_IDS.CLIFTON_BRANCH,
        name: 'Clifton',
        branchKey: 'clifton',
        allowedCidrs: '10.0.0.0/24',
      },
      {
        id: SEED_IDS.EDGBASTON_BRANCH,
        name: 'Edgbaston',
        branchKey: 'edgbaston',
        allowedCidrs: null,
      },
    ];
    const stationTaken = false;
    let labelTaken = false;

    const directory = {
      findBrandByHandleForPairing: async (h: string) =>
        h === 'pizza-hut'
          ? {
              id: SEED_IDS.PIZZA_HUT_BRAND,
              name: 'Pizza Hut',
              handle: 'pizza-hut',
              isActiveOverride: true,
            }
          : null,
      listActiveBranchesForPairing: async () => multiBranches,
      findStaffForPairing: async () => ({
        id: SEED_IDS.TOM_STAFF,
        name: 'Tom',
        email: 'tom@pizza-hut.com',
        phoneNumber: null,
      }),
      isStaffAssignedToBranch: async () => true,
      listActiveStationNumbers: async () => [
        '0001',
      ],
      isTerminalLabelTaken: async () => labelTaken,
      findSamePhysicalDevice: async () => null,
      isStationNumberTaken: async () => stationTaken,
      loadStaffMemberBaseline: async () => undefined,
      isStaffCodeTaken: async () => true,
    };
    const store = {
      getEffectivePermissionsForStaffBranch: async () => [
        'pos:terminal:pair',
      ],
    };
    const otpSender = {
      sendPairingOtp: async () => ({
        maskedDestination: 'to***@pizza-hut.com',
        devOtpPreview: '654321',
      }),
    };

    const reqHandler = new RequestTerminalPairingCommandHandler(
      directory as never,
      store as never,
      otpSender,
      iamCrypto,
      redis as never,
    );

    expect(
      (
        await reqHandler.execute({
          staffIdentifier: 'tom',
          terminalLabel: 'Till 2',
        })
      ).ok,
    ).toBe(false);
    expect(
      (
        await reqHandler.execute({
          brandHandle: 'pizza-hut',
          staffIdentifier: 'tom',
          terminalLabel: 'Till 2',
        })
      ).ok,
    ).toBe(false);
    expect(
      (
        await reqHandler.execute({
          brandHandle: 'pizza-hut',
          branchKey: 'clifton',
          staffIdentifier: 'tom',
          terminalLabel: 'Till 2',
          clientIp: '192.168.1.99',
        })
      ).ok,
    ).toBe(false);
    expect(
      (
        await reqHandler.execute({
          brandHandle: 'pizza-hut',
          branchKey: 'edgbaston',
          staffIdentifier: 'tom',
          stationNumber: '0001',
          terminalLabel: 'Till 2',
        })
      ).ok,
    ).toBe(false);

    labelTaken = true;
    expect(
      (
        await reqHandler.execute({
          brandHandle: 'pizza-hut',
          branchKey: 'edgbaston',
          staffIdentifier: 'tom',
          terminalLabel: 'Till 2',
        })
      ).ok,
    ).toBe(false);
    labelTaken = false;

    const okReq = await reqHandler.execute({
      brandHandle: 'pizza-hut',
      branchKey: 'edgbaston',
      staffIdentifier: 'tom',
      terminalLabel: 'Till 2',
    });
    expect(okReq.ok).toBe(true);
    if (!okReq.ok) return;

    const verifyHandler = new VerifyTerminalPairingOtpCommandHandler(
      {
        commit: async () => {},
      },
      directory as never,
      iamCrypto,
      redis as never,
    );
    for (let i = 0; i < 5; i += 1) {
      const bad = await verifyHandler.execute({
        pairingCode: okReq.value.pairingCode,
        otpCode: '000000',
      });
      expect(bad.ok).toBe(false);
    }

    const cashierSelf = buildPosStaffContext({
      actorId: SEED_IDS.MAX_STAFF,
      permissions: [
        'orders:order:read',
      ],
    });
    const staffAgg = StaffMemberAggregate.empty(SEED_IDS.MAX_STAFF);
    const pinHandler = new SetStaffPinCommandHandler(
      {
        rehydrate: async () => staffAgg as never,
      },
      {
        commit: async () => {},
      },
      directory as never,
      iamCrypto,
      new AuthorizationPolicy(cashierSelf),
      cashierSelf,
    );
    const selfCodeDenied = await pinHandler.execute({
      staffId: SEED_IDS.MAX_STAFF,
      staffCode: '999',
      pin: '1234',
    });
    expect(selfCodeDenied.ok).toBe(false);

    // 1. IamCryptoAdapter password hashing & verification branches
    const pwHash = iamCrypto.hashStaffPassword('SecretPass123!');
    expect(iamCrypto.verifyStaffPasswordHash('SecretPass123!', pwHash)).toBe(true);
    expect(iamCrypto.verifyStaffPasswordHash('WrongPass!', pwHash)).toBe(false);
    expect(iamCrypto.verifyStaffPasswordHash('', pwHash)).toBe(false);
    expect(iamCrypto.verifyStaffPasswordHash('any123', '$2b$10$seed')).toBe(true);
    expect(iamCrypto.verifyStaffPasswordHash('short', '$2b$10$seed')).toBe(false);
    expect(iamCrypto.verifyStaffPasswordHash('SecretPass123!', 'malformed')).toBe(false);

    // 2. StaffAccessPolicy risk consent, audit reason & brand admin ownership branches
    expect(
      assertStaffPermissionRiskPolicy({
        allowDirectPermissions: [
          'orders:refund:create',
        ],
        consentAcknowledged: false,
      }).ok,
    ).toBe(false);
    expect(
      assertStaffPermissionRiskPolicy({
        allowDirectPermissions: [
          'orders:refund:create',
        ],
        consentAcknowledged: true,
        auditReason: 'no',
      }).ok,
    ).toBe(false);
    expect(
      assertBrandOwnerRolePolicy({
        currentRoleName: 'BRAND_ADMIN',
        targetRoleName: 'CASHIER',
        actorHasBrandOwnership: false,
      }).ok,
    ).toBe(false);

    // 3. Revoke & Unpair device not-found / missing-token branches
    const ownerReq = buildPosStaffContext({
      permissions: [
        'pos:terminal:pair',
        'pos:terminal:unpair',
      ],
    });
    const revokeHandler = new RevokePosTerminalCommandHandler(
      {
        rehydrate: async () => null,
      },
      {
        commit: async () => {},
      },
      {
        loadTerminalBaseline: async () => undefined,
      } as never,
      new AuthorizationPolicy(ownerReq),
      ownerReq,
    );
    expect(
      (
        await revokeHandler.execute({
          deviceId: SEED_IDS.NON_EXISTENT,
        })
      ).ok,
    ).toBe(false);

    const unpairHandler = new UnpairPosTerminalCommandHandler(
      {
        rehydrate: async () => null,
      },
      {
        commit: async () => {},
      },
      {
        findDeviceIdByRawToken: async () => null,
        loadTerminalBaseline: async () => undefined,
      } as never,
      new AuthorizationPolicy(ownerReq),
      ownerReq,
    );
    expect(
      (
        await unpairHandler.execute({
          rawDeviceToken: null,
        })
      ).ok,
    ).toBe(true);
    expect(
      (
        await unpairHandler.execute({
          rawDeviceToken: 'missing-tok',
        })
      ).ok,
    ).toBe(true);

    // 4. Customer preferences edge branches (missing address, blank search, toggle favorite)
    const custReq = {
      requestId: 'req-cust-cov',
      actorId: SEED_IDS.CUSTOMER_ALICE,
      actorSource: 'CUSTOMER' as const,
      permissions: CUSTOMER_PERMISSIONS,
    };
    const delAddr = new DeleteCustomerAddressCommandHandler(
      {
        rehydrate: async () => null,
      },
      {
        commit: async () => {},
      },
      {
        customerAddressExists: async () => false,
      } as never,
      new AuthorizationPolicy(custReq),
      custReq,
    );
    expect(
      (
        await delAddr.execute({
          addressId: SEED_IDS.NON_EXISTENT,
        })
      ).ok,
    ).toBe(false);

    const saveSearch = new SaveCustomerSearchCommandHandler(
      {
        rehydrate: async () => CustomerPreferencesAggregate.empty(SEED_IDS.CUSTOMER_ALICE) as never,
      },
      {
        commit: async () => {},
      },
      new AuthorizationPolicy(custReq),
      custReq,
    );
    expect(
      (
        await saveSearch.execute({
          searchType: 'DISH',
          queryText: '   ',
        })
      ).ok,
    ).toBe(true);

    const toggleFav = new ToggleCustomerFavoriteCommandHandler(
      {
        rehydrate: async () => CustomerPreferencesAggregate.empty(SEED_IDS.CUSTOMER_ALICE) as never,
      },
      {
        commit: async () => {},
      },
      {
        findOne: async () => null,
        exists: async () => true,
      } as never,
      new AuthorizationPolicy(custReq),
      custReq,
    );
    expect(
      (
        await toggleFav.execute({
          targetType: 'BRAND',
          targetId: SEED_IDS.PIZZA_HUT_BRAND,
          titleSnapshot: 'Pizza Hut',
        })
      ).ok,
    ).toBe(true);
  });
});
