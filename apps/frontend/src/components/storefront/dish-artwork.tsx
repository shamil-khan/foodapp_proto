import { useState } from 'react';
import { resolveDishPlaceholder } from '@/lib/placeholders';

export interface DishArtworkProps {
  readonly imageUrl?: string | null;
  readonly categoryName?: string;
  readonly itemName?: string;
  readonly tags?: readonly string[];
  readonly className?: string;
}

function DishCategoryGlyph({ badgeLabel }: { readonly badgeLabel: string }) {
  if (badgeLabel === 'Stone Baked') {
    return (
      <g
        transform='translate(320 158)'
        fill='none'
        stroke='currentColor'
        strokeWidth='3.5'
        strokeLinecap='round'
        strokeLinejoin='round'>
        <path d='M-44 -28 Q0 -48 44 -28 L0 48 Z' fill='currentColor' fillOpacity='0.14' />
        <path d='M-44 -28 Q0 -48 44 -28' strokeWidth='6' />
        <circle cx='-8' cy='-8' r='5' fill='currentColor' />
        <circle cx='10' cy='4' r='4.5' fill='currentColor' />
        <circle cx='-2' cy='18' r='4' fill='currentColor' />
      </g>
    );
  }
  if (badgeLabel === 'Flame Grilled') {
    return (
      <g
        transform='translate(320 158)'
        fill='none'
        stroke='currentColor'
        strokeWidth='3.5'
        strokeLinecap='round'
        strokeLinejoin='round'>
        <path d='M-42 -6 C-42 -32 42 -32 42 -6 Z' fill='currentColor' fillOpacity='0.14' />
        <path d='M-46 6 Q-23 14 0 6 Q23 -2 46 6' />
        <rect x='-42' y='16' width='84' height='12' rx='6' fill='currentColor' fillOpacity='0.18' />
      </g>
    );
  }
  if (badgeLabel === 'Spiced Kitchen') {
    return (
      <g
        transform='translate(320 158)'
        fill='none'
        stroke='currentColor'
        strokeWidth='3.5'
        strokeLinecap='round'
        strokeLinejoin='round'>
        <path
          d='M-46 -4 H46 C44 26 24 40 0 40 C-24 40 -44 26 -46 -4 Z'
          fill='currentColor'
          fillOpacity='0.15'
        />
        <path d='M-18 -18 Q-22 -28 -16 -36' />
        <path d='M0 -20 Q-4 -30 2 -38' />
        <path d='M18 -18 Q14 -28 20 -36' />
      </g>
    );
  }
  if (badgeLabel === 'Fresh & Plant') {
    return (
      <g
        transform='translate(320 158)'
        fill='none'
        stroke='currentColor'
        strokeWidth='3.5'
        strokeLinecap='round'
        strokeLinejoin='round'>
        <path
          d='M-34 26 C-34 -12 0 -36 38 -34 C36 4 12 34 -34 26 Z'
          fill='currentColor'
          fillOpacity='0.15'
        />
        <path d='M-34 26 L18 -14' />
      </g>
    );
  }
  return (
    <g
      transform='translate(320 158)'
      fill='none'
      stroke='currentColor'
      strokeWidth='3.5'
      strokeLinecap='round'
      strokeLinejoin='round'>
      <path d='M-44 16 A44 44 0 0 1 44 16 Z' fill='currentColor' fillOpacity='0.15' />
      <circle cx='0' cy='-32' r='6' />
      <line x1='-52' y1='24' x2='52' y2='24' />
    </g>
  );
}

export function DishArtwork({
  imageUrl,
  categoryName,
  itemName,
  tags,
  className = 'h-36 w-full',
}: DishArtworkProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const meta = resolveDishPlaceholder({
    imageUrl,
    categoryName,
    itemName,
    tags,
  });

  if (meta.imageUrl && !imgFailed) {
    return (
      <img
        src={meta.imageUrl}
        alt={itemName ?? 'Dish'}
        loading='lazy'
        onError={() => setImgFailed(true)}
        className={`${className} object-cover`}
      />
    );
  }

  const gradId = `dish-bg-${meta.initials}-${meta.badgeLabel.replace(/\s+/g, '')}`;

  return (
    <svg
      viewBox='0 0 640 360'
      preserveAspectRatio='xMidYMid slice'
      role='img'
      aria-label={itemName ?? meta.badgeLabel}
      style={{
        color: meta.startColor,
      }}
      className={className}>
      <defs>
        <linearGradient id={gradId} x1='0' y1='0' x2='1' y2='1'>
          <stop offset='0%' stopColor={meta.startColor} stopOpacity='0.16' />
          <stop offset='100%' stopColor={meta.endColor} stopOpacity='0.22' />
        </linearGradient>
      </defs>
      <rect width='640' height='360' fill='#faf8f5' />
      <rect width='640' height='360' fill={`url(#${gradId})`} />
      <circle cx='110' cy='60' r='95' fill={meta.startColor} fillOpacity='0.08' />
      <circle cx='540' cy='300' r='115' fill={meta.endColor} fillOpacity='0.09' />
      <circle
        cx='320'
        cy='160'
        r='74'
        fill='#ffffff'
        fillOpacity='0.82'
        stroke={meta.startColor}
        strokeOpacity='0.25'
        strokeWidth='2'
      />
      <DishCategoryGlyph badgeLabel={meta.badgeLabel} />
      <rect x='230' y='268' width='180' height='32' rx='16' fill='#ffffff' fillOpacity='0.9' />
      <text
        x='320'
        y='289'
        textAnchor='middle'
        fill={meta.startColor}
        fontFamily='Inter, system-ui, sans-serif'
        fontSize='13'
        fontWeight='700'
        letterSpacing='1.8'>
        {meta.badgeLabel.toUpperCase()}
      </text>
    </svg>
  );
}

export interface BrandArtworkProps {
  readonly name: string;
  readonly handle: string;
  readonly bannerUrl?: string | null;
  readonly logoUrl?: string | null;
  readonly primaryColor?: string | null;
  readonly className?: string;
}

export function BrandArtwork({
  name,
  handle,
  bannerUrl,
  logoUrl,
  primaryColor,
  className = 'h-24 w-full',
}: BrandArtworkProps) {
  const [bannerFailed, setBannerFailed] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const accent = primaryColor?.trim() || '#ea580c';
  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w.charAt(0).toUpperCase())
      .join('') || 'BK';

  const gradId = `brand-grad-${handle.replace(/[^a-z0-9]/gi, '')}`;

  return (
    <div className={`relative overflow-hidden ${className}`}>
      {bannerUrl?.trim() && !bannerFailed ? (
        <img
          src={bannerUrl}
          alt={name}
          loading='lazy'
          onError={() => setBannerFailed(true)}
          className='h-full w-full object-cover'
        />
      ) : (
        <svg
          viewBox='0 0 640 200'
          preserveAspectRatio='xMidYMid slice'
          role='img'
          aria-label={name}
          className='h-full w-full'>
          <defs>
            <linearGradient id={gradId} x1='0' y1='0' x2='1' y2='1'>
              <stop offset='0%' stopColor={accent} stopOpacity='0.22' />
              <stop offset='100%' stopColor='#f59e0b' stopOpacity='0.16' />
            </linearGradient>
          </defs>
          <rect width='640' height='200' fill='#f8fafc' />
          <rect width='640' height='200' fill={`url(#${gradId})`} />
          <circle cx='520' cy='40' r='110' fill={accent} fillOpacity='0.12' />
          <circle cx='140' cy='180' r='90' fill='#f59e0b' fillOpacity='0.12' />
        </svg>
      )}
      <div className='absolute bottom-3 left-5'>
        {logoUrl?.trim() && !logoFailed ? (
          <img
            src={logoUrl}
            alt=''
            onError={() => setLogoFailed(true)}
            className='size-11 rounded-2xl border-2 border-background bg-background object-cover shadow-sm'
          />
        ) : (
          <div
            style={{
              backgroundColor: accent,
            }}
            className='flex size-11 items-center justify-center rounded-2xl border-2 border-background font-bold text-sm text-white shadow-sm'>
            {initials}
          </div>
        )}
      </div>
    </div>
  );
}
