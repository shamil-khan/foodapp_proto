interface CategoryTheme {
  readonly keywords: readonly string[];
  readonly startColor: string;
  readonly endColor: string;
  readonly accentColor: string;
  readonly badge: string;
}

const CATEGORY_THEMES: readonly CategoryTheme[] = [
  {
    keywords: [
      'burger',
      'grill',
      'bbq',
      'steak',
      'kebab',
    ],
    startColor: '#f59e0b',
    endColor: '#e11d48',
    accentColor: '#fef3c7',
    badge: 'Flame Grilled',
  },
  {
    keywords: [
      'pizza',
      'pasta',
      'italian',
      'calzone',
    ],
    startColor: '#ef4444',
    endColor: '#f97316',
    accentColor: '#fee2e2',
    badge: 'Stone Baked',
  },
  {
    keywords: [
      'curry',
      'biryani',
      'tandoori',
      'masala',
      'indian',
      'karahi',
    ],
    startColor: '#ea580c',
    endColor: '#eab308',
    accentColor: '#ffedd5',
    badge: 'Spiced Kitchen',
  },
  {
    keywords: [
      'vegan',
      'salad',
      'bowl',
      'plant',
      'healthy',
      'wrap',
    ],
    startColor: '#10b981',
    endColor: '#0d9488',
    accentColor: '#d1fae5',
    badge: 'Fresh & Plant',
  },
  {
    keywords: [
      'dessert',
      'cake',
      'sweet',
      'bakery',
      'pastry',
      'coffee',
    ],
    startColor: '#ec4899',
    endColor: '#f43f5e',
    accentColor: '#fce7f3',
    badge: 'Artisan Sweet',
  },
];

const DEFAULT_THEME: CategoryTheme = {
  keywords: [],
  startColor: '#3b82f6',
  endColor: '#6366f1',
  accentColor: '#dbeafe',
  badge: 'Chef Special',
};

export interface DishPlaceholderMeta {
  readonly imageUrl: string | null;
  readonly startColor: string;
  readonly endColor: string;
  readonly accentColor: string;
  readonly badgeLabel: string;
  readonly initials: string;
}

function computeInitials(itemName?: string): string {
  const words = (itemName ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'FD';
  const firstWord = words[0] ?? 'F';
  const secondWord = words[1] ?? '';
  const firstChar = firstWord.charAt(0) || 'F';
  const secondChar = secondWord.charAt(0) || firstWord.charAt(1) || 'D';
  return `${firstChar}${secondChar}`.toUpperCase();
}

function matchCategoryTheme(haystack: string): CategoryTheme {
  for (const preset of CATEGORY_THEMES) {
    if (preset.keywords.some((kw) => haystack.includes(kw))) {
      return preset;
    }
  }
  return DEFAULT_THEME;
}

export function resolveDishPlaceholder(params: {
  readonly imageUrl?: string | null;
  readonly categoryName?: string;
  readonly itemName?: string;
  readonly tags?: readonly string[];
}): DishPlaceholderMeta {
  const haystack = [
    params.categoryName ?? '',
    params.itemName ?? '',
    ...(params.tags ?? []),
  ]
    .join(' ')
    .toLowerCase();

  const theme = matchCategoryTheme(haystack);
  const cleanUrl = params.imageUrl?.trim() ? params.imageUrl.trim() : null;

  return {
    imageUrl: cleanUrl,
    startColor: theme.startColor,
    endColor: theme.endColor,
    accentColor: theme.accentColor,
    badgeLabel: theme.badge,
    initials: computeInitials(params.itemName),
  };
}
