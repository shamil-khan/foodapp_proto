import type { Context } from 'hono';
import type { AppEnv } from '@/container';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import type { DomainError, Result } from '@/core/domain/result';
import { mapDomainErrorToHttp } from '@/core/services/openapi-shared';
import type {
  CustomerPreferencesSnapshotDto,
  IpGeoLocationDto,
} from '@/iam/application/customer-preferences-handlers';

/**
 * HTTP adapter for IP-based approximate geolocation and authenticated customer
 * preferences (saved delivery addresses, recent searches, favorites, and guest sync).
 */
export class CustomerIamController {
  private readonly commandBus: CommandBus;
  private readonly queryBus: QueryBus;

  constructor(commandBus: CommandBus, queryBus: QueryBus) {
    this.commandBus = commandBus;
    this.queryBus = queryBus;
  }

  /**
   * Resolves approximate city, county, and postcode sector from edge IP headers.
   */
  async resolveIpGeo(c: Context<AppEnv>) {
    const geo = await this.queryBus.ask<IpGeoLocationDto>('ResolveIpGeoLocation', {
      forwardedCity: c.req.header('cf-ipcity') ?? c.req.header('x-vercel-ip-city'),
      forwardedCountry: c.req.header('cf-ipcountry') ?? c.req.header('x-vercel-ip-country'),
    });
    return c.json(geo, 200);
  }

  /**
   * Fetches the authenticated customer's saved addresses, recent searches, and favorites.
   */
  async getCustomerPreferences(c: Context<AppEnv>) {
    const res = await this.queryBus.ask<Result<CustomerPreferencesSnapshotDto, DomainError>>(
      'GetCustomerPreferences',
      {},
    );
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(res.value as unknown as Record<string, unknown>, 200);
  }

  /**
   * Creates a saved delivery address for the authenticated customer.
   */
  async createCustomerAddress(c: Context<AppEnv>, body: Record<string, unknown>) {
    const res = await this.commandBus.dispatch<
      Result<
        {
          addressId: string;
        },
        DomainError
      >
    >('CreateCustomerAddress', body);
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(res.value, 201);
  }

  /**
   * Soft-deletes a saved delivery address owned by the authenticated customer.
   */
  async deleteCustomerAddress(
    c: Context<AppEnv>,
    params: {
      addressId: string;
    },
  ) {
    const res = await this.commandBus.dispatch<Result<void, DomainError>>('DeleteCustomerAddress', {
      addressId: params.addressId,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  /**
   * Upserts a recent discovery search query or location filter (capped at 25 entries).
   */
  async saveCustomerSearch(c: Context<AppEnv>, body: Record<string, unknown>) {
    const res = await this.commandBus.dispatch<Result<void, DomainError>>(
      'SaveCustomerSearch',
      body,
    );
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  /**
   * Toggles a brand, branch, or dish favorite for the authenticated customer.
   */
  async toggleCustomerFavorite(c: Context<AppEnv>, body: Record<string, unknown>) {
    const res = await this.commandBus.dispatch<
      Result<
        {
          favorited: boolean;
        },
        DomainError
      >
    >('ToggleCustomerFavorite', body);
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(res.value, 200);
  }

  /**
   * Merges guest localStorage addresses, saved searches, and favorites into the
   * customer's persistent profile upon sign-in.
   */
  async syncGuestCustomerData(c: Context<AppEnv>, body: Record<string, unknown>) {
    const res = await this.commandBus.dispatch<Result<void, DomainError>>(
      'SyncGuestCustomerData',
      body,
    );
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }
}
