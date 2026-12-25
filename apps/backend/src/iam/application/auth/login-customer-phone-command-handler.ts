import { type BackendEnvConfig, env } from '@/config/env';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { IdentityDirectory } from '@/iam/application/contracts/identity-directory';
import { buildCustomerSessionClaims, type CustomerSessionClaims } from '@/iam/domain/auth-actor';

export interface LoginCustomerPhoneCommand extends Command<CustomerSessionClaims> {
  readonly phoneNumber: string;
  readonly name?: string;
}

// Non-production prototype mobile-number login that finds or provisions a CUSTOMER user
export class LoginCustomerPhoneCommandHandler
  implements CommandHandler<LoginCustomerPhoneCommand, CustomerSessionClaims>
{
  private readonly directory: IdentityDirectory;
  private readonly config: BackendEnvConfig;

  constructor(directory: IdentityDirectory, config: BackendEnvConfig = env) {
    this.directory = directory;
    this.config = config;
  }

  async execute(cmd: LoginCustomerPhoneCommand): Promise<Result<CustomerSessionClaims>> {
    // Disallow unverified phone shortcut in production
    if (this.config.isProduction) {
      return err(
        new DomainError(
          'OTP_VERIFICATION_REQUIRED',
          'SMS OTP verification is required in production.',
          403,
        ),
      );
    }

    const normalizedPhone = cmd.phoneNumber.trim().replace(/\s+/g, '');
    const digits = normalizedPhone.replace(/[^0-9]/g, '');
    if (digits.length < 7) {
      return err(new DomainError('INVALID_PHONE', 'Enter a valid mobile number.', 400));
    }

    // Return existing customer record if phone number is already registered
    const existing = await this.directory.findUserByPhone(normalizedPhone);

    if (existing) {
      if (existing.role !== 'CUSTOMER') {
        return err(
          new DomainError(
            'FORBIDDEN',
            'Mobile number belongs to a non-customer platform account.',
            403,
          ),
        );
      }
      return ok(
        buildCustomerSessionClaims({
          customerId: existing.id,
          phoneNumber: existing.phoneNumber ?? normalizedPhone,
          explicitEmail: existing.email,
          name: existing.name,
          syntheticEmailDomain: this.config.syntheticEmailDomain,
        }),
      );
    }

    // Auto-provision a synthetic prototype customer record for local/dev evaluation
    const displayName = cmd.name?.trim() || `Guest ${digits.slice(-4)}`;
    const draftClaims = buildCustomerSessionClaims({
      customerId: 'pending',
      phoneNumber: normalizedPhone,
      name: displayName,
      syntheticEmailDomain: this.config.syntheticEmailDomain,
    });
    const createdId = await this.directory.createPrototypeCustomer({
      email: draftClaims.email,
      name: displayName,
      phoneNumber: normalizedPhone,
    });
    if (!createdId) throw new Error('Failed to create prototype customer account');
    return ok({
      customerId: createdId,
      phoneNumber: draftClaims.phoneNumber,
      email: draftClaims.email,
      name: draftClaims.name,
      permissions: draftClaims.permissions,
    });
  }
}
