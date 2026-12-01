export type LocationResolutionSource = 'SAVED_ADDRESS' | 'USER_CHOSEN' | 'GPS' | 'IP_FALLBACK';

export interface ActiveUkLocation {
  readonly label: string;
  readonly city: string;
  readonly county: string | null;
  readonly postcodeSector: string;
  readonly lat?: number;
  readonly lng?: number;
  readonly source: LocationResolutionSource;
  readonly addressId?: string;
}

export interface UkCountyPreset {
  readonly county: string;
  readonly cities: readonly {
    readonly city: string;
    readonly defaultPostcodeSector: string;
    readonly postcodeSectors: readonly string[];
    readonly lat: number;
    readonly lng: number;
  }[];
}

export const UK_COUNTIES_AND_CITIES: readonly UkCountyPreset[] = [
  {
    county: 'Greater London',
    cities: [
      {
        city: 'London',
        defaultPostcodeSector: 'SW1A',
        postcodeSectors: [
          'SW1A',
          'E1',
          'E2',
          'E14',
          'W1D',
          'NW1',
          'SE1',
        ],
        lat: 51.5074,
        lng: -0.1278,
      },
    ],
  },
  {
    county: 'Greater Manchester',
    cities: [
      {
        city: 'Manchester',
        defaultPostcodeSector: 'M1',
        postcodeSectors: [
          'M1',
          'M3',
          'M14',
          'M20',
        ],
        lat: 53.4808,
        lng: -2.2426,
      },
      {
        city: 'Salford',
        defaultPostcodeSector: 'M5',
        postcodeSectors: [
          'M5',
          'M6',
          'M50',
        ],
        lat: 53.4875,
        lng: -2.2901,
      },
    ],
  },
  {
    county: 'City of Bristol',
    cities: [
      {
        city: 'Bristol',
        defaultPostcodeSector: 'BS8',
        postcodeSectors: [
          'BS1',
          'BS8',
          'BS6',
        ],
        lat: 51.4545,
        lng: -2.5879,
      },
    ],
  },
  {
    county: 'West Midlands',
    cities: [
      {
        city: 'Birmingham',
        defaultPostcodeSector: 'B15',
        postcodeSectors: [
          'B1',
          'B15',
          'B16',
          'B91',
        ],
        lat: 52.4862,
        lng: -1.8904,
      },
      {
        city: 'Solihull',
        defaultPostcodeSector: 'B91',
        postcodeSectors: [
          'B90',
          'B91',
        ],
        lat: 52.4128,
        lng: -1.7782,
      },
    ],
  },
  {
    county: 'West Yorkshire',
    cities: [
      {
        city: 'Leeds',
        defaultPostcodeSector: 'LS1',
        postcodeSectors: [
          'LS1',
          'LS2',
          'LS6',
        ],
        lat: 53.8008,
        lng: -1.5491,
      },
    ],
  },
  {
    county: 'City of Edinburgh',
    cities: [
      {
        city: 'Edinburgh',
        defaultPostcodeSector: 'EH1',
        postcodeSectors: [
          'EH1',
          'EH2',
          'EH8',
        ],
        lat: 55.9533,
        lng: -3.1883,
      },
    ],
  },
] as const;

export const DEFAULT_UK_LOCATION: ActiveUkLocation = {
  label: 'London (SW1A)',
  city: 'London',
  county: 'Greater London',
  postcodeSector: 'SW1A',
  lat: 51.5074,
  lng: -0.1278,
  source: 'IP_FALLBACK',
};

export function formatUkLocationLabel(params: {
  readonly city: string;
  readonly postcodeSector?: string | null;
  readonly label?: string | null;
}): string {
  if (params.label?.trim()) return params.label.trim();
  const sector = params.postcodeSector?.trim().toUpperCase();
  return sector ? `${params.city} (${sector})` : params.city;
}

export function resolveNearestUkCityFromCoords(lat: number, lng: number): ActiveUkLocation {
  let best = {
    city: 'London',
    county: 'Greater London',
    postcodeSector: 'SW1A',
    lat: 51.5074,
    lng: -0.1278,
    distSq: Number.POSITIVE_INFINITY,
  };

  for (const group of UK_COUNTIES_AND_CITIES) {
    for (const entry of group.cities) {
      const dLat = entry.lat - lat;
      const dLng = entry.lng - lng;
      const distSq = dLat * dLat + dLng * dLng;
      if (distSq < best.distSq) {
        best = {
          city: entry.city,
          county: group.county,
          postcodeSector: entry.defaultPostcodeSector,
          lat: entry.lat,
          lng: entry.lng,
          distSq,
        };
      }
    }
  }

  return {
    label: `${best.city} (${best.postcodeSector})`,
    city: best.city,
    county: best.county,
    postcodeSector: best.postcodeSector,
    lat,
    lng,
    source: 'GPS',
  };
}
