import { type BackendEnvConfig, env } from '@/config/env';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { CredentialCrypto } from '@/iam/application/contracts/credential-crypto';
import type { PlatformRolePermissionStore } from '@/iam/application/contracts/effective-permission-store';
import type { IdentityDirectory } from '@/iam/application/contracts/identity-directory';
import type { PlatformStaffSessionClaims } from '@/iam/domain/auth-actor';

export interface LoginPlatformAdminCommand extends Command<PlatformStaffSessionClaims> {
  readonly email: string;
  readonly password: string;
}

// Authenticates a PLATFORM_ADMIN user and issues platform-scoped permissions
export class LoginPlatformAdminCommandHandler
  implements CommandHandler<LoginPlatformAdminCommand, PlatformStaffSessionClaims>
{
  private readonly directory: IdentityDirectory;
  private readonly crypto: CredentialCrypto;
  private readonly roleCache: PlatformRolePermissionStore;
  private readonly config: BackendEnvConfig;

  constructor(
    directory: IdentityDirectory,
    cryptoService: CredentialCrypto,
    roleCache: PlatformRolePermissionStore,
    config: BackendEnvConfig = env,
  ) {
    this.directory = directory;
    this.crypto = cryptoService;
    this.roleCache = roleCache;
    this.config = config;
  }

  async execute(cmd: LoginPlatformAdminCommand): Promise<Result<PlatformStaffSessionClaims>> {
    const cleanEmail = cmd.email.trim().toLowerCase();
    const user = await this.directory.findUserByEmail(cleanEmail);
    if (user?.role !== 'PLATFORM_ADMIN') {
      return err(
        new DomainError('INVALID_CREDENTIALS', 'Invalid platform admin credentials.', 401),
      );
    }
    if (user.banned) {
      return err(new DomainError('ACCOUNT_BANNED', 'Platform admin account is suspended.', 403));
    }

    // Look up Better Auth credential account row and verify password
    const storedPassword = await this.directory.findCredentialPasswordHash(user.id);
    const isSeededDevAdmin =
      this.config.allowDevAuthShortcuts &&
      !storedPassword &&
      cmd.password.length >= this.config.minPasswordLength;
    if (!isSeededDevAdmin && !this.crypto.verifyStaffPasswordHash(cmd.password, storedPassword)) {
      return err(
        new DomainError('INVALID_CREDENTIALS', 'Invalid platform admin credentials.', 401),
      );
    }

    return ok({
      platformStaffId: user.id,
      email: user.email,
      name: user.name,
      permissions: await this.roleCache.getPermissionsForPlatformUser(user.id),
    });
  }
}
