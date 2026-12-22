import type { Context } from 'hono';
import type { AppEnv } from '@/container';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import { mapDomainErrorToHttp } from '@/core/services/openapi-shared';
import type { CreateCustomerAddressCommand } from '@/iam/application/customer/create-customer-address-command-handler';
import type {
  CustomerAddressDto,
  CustomerFavoriteDto,
  CustomerSavedSearchDto,
} from '@/iam/application/customer/get-customer-preferences-query-handler';
import type { SaveCustomerSearchInput } from '@/iam/application/customer/save-customer-search-command-handler';
import type { ToggleCustomerFavoriteInput } from '@/iam/application/customer/toggle-customer-favorite-command-handler';

export interface SyncGuestCustomerBodyInput {
  readonly addresses?: readonly Omit<CreateCustomerAddressCommand, '_resultType'>[];
  readonly savedSearches?: readonly SaveCustomerSearchInput[];
  readonly favorites?: readonly ToggleCustomerFavoriteInput[];
}

export interface CustomerPreferencesHttpDto {
  readonly addresses: CustomerAddressDto[];
  readonly savedSearches: CustomerSavedSearchDto[];
  readonly favorites: CustomerFavoriteDto[];
}

// Thin HTTP controller for IP geolocation and authenticated customer preferences
export class CustomerIamController {
  private readonly commandBus: CommandBus;
  private readonly queryBus: QueryBus;

  constructor(commandBus: CommandBus, queryBus: QueryBus) {
    this.commandBus = commandBus;
    this.queryBus = queryBus;
  }

  async resolveIpGeo(c: Context<AppEnv>) {
    const geo = await this.queryBus.ask('ResolveIpGeoLocation', {
      forwardedCity: c.req.header('cf-ipcity') ?? c.req.header('x-vercel-ip-city'),
      forwardedCountry: c.req.header('cf-ipcountry') ?? c.req.header('x-vercel-ip-country'),
    });
    return c.json(geo, 200);
  }

  async getCustomerPreferences(c: Context<AppEnv>) {
    const res = await this.queryBus.ask('GetCustomerPreferences', {});
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    const snapshot: CustomerPreferencesHttpDto = {
      addresses: Array.from(res.value.addresses),
      savedSearches: Array.from(res.value.savedSearches),
      favorites: Array.from(res.value.favorites),
    };
    return c.json(snapshot, 200);
  }

  async createCustomerAddress(
    c: Context<AppEnv>,
    body: Omit<CreateCustomerAddressCommand, '_resultType'>,
  ) {
    const res = await this.commandBus.dispatch('CreateCustomerAddress', body);
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(res.value, 201);
  }

  async deleteCustomerAddress(
    c: Context<AppEnv>,
    params: {
      addressId: string;
    },
  ) {
    const res = await this.commandBus.dispatch('DeleteCustomerAddress', {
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

  async saveCustomerSearch(c: Context<AppEnv>, body: SaveCustomerSearchInput) {
    const res = await this.commandBus.dispatch('SaveCustomerSearch', body);
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  async toggleCustomerFavorite(c: Context<AppEnv>, body: ToggleCustomerFavoriteInput) {
    const res = await this.commandBus.dispatch('ToggleCustomerFavorite', body);
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(res.value, 200);
  }

  async syncGuestCustomerData(c: Context<AppEnv>, body: SyncGuestCustomerBodyInput) {
    const res = await this.commandBus.dispatch('SyncGuestCustomerData', body);
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }
}
