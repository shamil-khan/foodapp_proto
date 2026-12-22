import { CUSTOMER_PERMISSIONS } from '@foodapp/db';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { CustomerSessionClaims } from '@/iam/domain/auth-actor';
import type { IamAuthRepository } from '@/iam/infrastructure/iam-auth-repository';

export interface LoginCustomerPhoneCommand extends Command<CustomerSessionClaims> {
  readonly phoneNumber: string;
  readonly name?: string;
}

// Non-production prototype mobile-number login that finds or provisions a CUSTOMER user
export class LoginCustomerPhoneCommandHandler
  implements CommandHandler<LoginCustomerPhoneCommand, CustomerSessionClaims>
{
  private readonly authRepo: IamAuthRepository;

  constructor(authRepo: IamAuthRepository) {
    this.authRepo = authRepo;
  }

  async execute(cmd: LoginCustomerPhoneCommand): Promise<Result<CustomerSessionClaims>> {
    // Disallow unverified phone shortcut in production
    if (process.env.NODE_ENV === 'production') {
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
    const existing = await this.authRepo.findUserByPhone(normalizedPhone);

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
      return ok({
        customerId: existing.id,
        phoneNumber: existing.phoneNumber ?? normalizedPhone,
        name: existing.name,
        permissions: CUSTOMER_PERMISSIONS,
      });
    }

    // Auto-provision a synthetic prototype customer record for local/dev evaluation
    const displayName = cmd.name?.trim() || `Guest ${digits.slice(-4)}`;
    const syntheticEmail = `${digits}@phone.foodapp.local`;
    const createdId = await this.authRepo.createPrototypeCustomer({
      email: syntheticEmail,
      name: displayName,
      phoneNumber: normalizedPhone,
    });
    if (!createdId) {
      throw new Error('Failed to create prototype customer account');
    }

    return ok({
      customerId: createdId,
      phoneNumber: normalizedPhone,
      name: displayName,
      permissions: CUSTOMER_PERMISSIONS,
    });
  }
}
