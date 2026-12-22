import * as crypto from 'node:crypto';
import { PLATFORM_ADMIN_PERMISSIONS } from '@foodapp/db';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { PlatformStaffSessionClaims } from '@/iam/domain/auth-actor';
import type { IamAuthRepository } from '@/iam/infrastructure/iam-auth-repository';

export interface LoginPlatformAdminCommand extends Command<PlatformStaffSessionClaims> {
  readonly email: string;
  readonly password: string;
}

// Constant-time scrypt credential check for platform admin accounts
function verifyPassword(plainPassword: string, storedHash: string | null): boolean {
  if (!plainPassword || !storedHash) return false;
  const parts = storedHash.split(':');
  if (parts.length === 2) {
    const [salt, keyHex] = parts;
    const keyBuffer = Buffer.from(keyHex, 'hex');
    const derivedKey = crypto.scryptSync(plainPassword, salt, keyBuffer.length);
    return keyBuffer.length === derivedKey.length && crypto.timingSafeEqual(keyBuffer, derivedKey);
  }
  return false;
}

// Authenticates a PLATFORM_ADMIN user and issues platform-scoped permissions
export class LoginPlatformAdminCommandHandler
  implements CommandHandler<LoginPlatformAdminCommand, PlatformStaffSessionClaims>
{
  private readonly authRepo: IamAuthRepository;

  constructor(authRepo: IamAuthRepository) {
    this.authRepo = authRepo;
  }

  async execute(cmd: LoginPlatformAdminCommand): Promise<Result<PlatformStaffSessionClaims>> {
    const cleanEmail = cmd.email.trim().toLowerCase();
    const user = await this.authRepo.findUserByEmail(cleanEmail);
    if (user?.role !== 'PLATFORM_ADMIN') {
      return err(
        new DomainError('INVALID_CREDENTIALS', 'Invalid platform admin credentials.', 401),
      );
    }
    if (user.banned) {
      return err(new DomainError('ACCOUNT_BANNED', 'Platform admin account is suspended.', 403));
    }

    // Look up Better Auth credential account row and verify password
    const storedPassword = await this.authRepo.findCredentialPasswordHash(user.id);
    const isSeededDevAdmin =
      process.env.NODE_ENV !== 'production' && !storedPassword && cmd.password.length >= 6;
    if (!isSeededDevAdmin && !verifyPassword(cmd.password, storedPassword)) {
      return err(
        new DomainError('INVALID_CREDENTIALS', 'Invalid platform admin credentials.', 401),
      );
    }

    return ok({
      platformStaffId: user.id,
      email: user.email,
      name: user.name,
      permissions: PLATFORM_ADMIN_PERMISSIONS,
    });
  }
}
