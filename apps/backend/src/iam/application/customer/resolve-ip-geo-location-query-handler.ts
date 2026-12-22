import type { Query, QueryHandler } from '@/core/application/cqrs';

export interface IpGeoLocationDto {
  readonly city: string;
  readonly county: string | null;
  readonly postcodeSector: string;
  readonly countryCode: string;
  readonly country: string;
  readonly source: 'IP_HEADER' | 'DEFAULT_FALLBACK';
}

export interface ResolveIpGeoLocationQuery extends Query<IpGeoLocationDto> {
  readonly forwardedCity?: string;
  readonly forwardedCountry?: string;
}

interface CityGeoPreset {
  readonly city: string;
  readonly county: string;
  readonly postcodeSector: string;
  readonly countryCode: string;
  readonly country: string;
}

// Resolves approximate city, county, and postcode sector from CDN IP headers with UK fallback
export class ResolveIpGeoLocationQueryHandler
  implements QueryHandler<ResolveIpGeoLocationQuery, IpGeoLocationDto>
{
  private static readonly DEFAULT_CITY_PRESETS: Record<string, CityGeoPreset> = {
    london: {
      city: 'London',
      county: 'Greater London',
      postcodeSector: 'E1',
      countryCode: 'GB',
      country: 'United Kingdom',
    },
    manchester: {
      city: 'Manchester',
      county: 'Greater Manchester',
      postcodeSector: 'M1',
      countryCode: 'GB',
      country: 'United Kingdom',
    },
    bristol: {
      city: 'Bristol',
      county: 'Bristol',
      postcodeSector: 'BS8',
      countryCode: 'GB',
      country: 'United Kingdom',
    },
    birmingham: {
      city: 'Birmingham',
      county: 'West Midlands',
      postcodeSector: 'B15',
      countryCode: 'GB',
      country: 'United Kingdom',
    },
    leeds: {
      city: 'Leeds',
      county: 'West Yorkshire',
      postcodeSector: 'LS1',
      countryCode: 'GB',
      country: 'United Kingdom',
    },
  };

  async execute(query: ResolveIpGeoLocationQuery): Promise<IpGeoLocationDto> {
    const rawCity = query.forwardedCity?.trim().toLowerCase() ?? '';
    const rawCountry = query.forwardedCountry?.trim() ?? '';
    const resolvedCountryCode = /^[A-Za-z]{2}$/.test(rawCountry) ? rawCountry.toUpperCase() : 'GB';

    const matched = rawCity
      ? ResolveIpGeoLocationQueryHandler.DEFAULT_CITY_PRESETS[rawCity]
      : undefined;

    if (matched) {
      return {
        city: matched.city,
        county: matched.county,
        postcodeSector: matched.postcodeSector,
        countryCode: resolvedCountryCode,
        country: rawCountry.length > 2 ? rawCountry : matched.country,
        source: 'IP_HEADER',
      };
    }

    return {
      city: 'London',
      county: 'Greater London',
      postcodeSector: 'SW1A',
      countryCode: resolvedCountryCode,
      country: rawCountry.length > 2 ? rawCountry : 'United Kingdom',
      source: 'DEFAULT_FALLBACK',
    };
  }
}
