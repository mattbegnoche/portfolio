import type { ReactNode } from 'react';
import { assert } from '../../../shared/core/assert';
import { logoFillOf } from '../logoTile';
import { BRAND_LOGO_PATHS } from './brandLogoPaths';
import { BRAND_LOGO_GRADIENTS, BRAND_LOGO_VIEW_BOX_DEFAULT, BRAND_LOGO_VIEW_BOXES, BRAND_LOGOS, type BrandSlug } from './brandLogoTable';
import './brandLogo.css';

export type BrandLook = { readonly kind: 'mark'; readonly slug: BrandSlug } | { readonly kind: 'icon'; readonly icon: ReactNode; readonly name: string };

const URLS = new Map<BrandSlug, string>();

const VIEW_BOX = /^-?[0-9.]+ -?[0-9.]+ ([0-9.]+) ([0-9.]+)$/;

export function brandLogoUrl(slug: BrandSlug): string {
  const known = URLS.get(slug);
  if (known !== undefined) {
    return known;
  }
  const path = BRAND_LOGO_PATHS[slug];
  assert(path.length > 0, 'brandLogoUrl: a mark has a path');
  assert(/^[-0-9.,a-zA-Z ]+$/.test(path), 'brandLogoUrl: a path is path data only');
  const box = BRAND_LOGO_VIEW_BOXES[slug] ?? BRAND_LOGO_VIEW_BOX_DEFAULT;
  const sides = VIEW_BOX.exec(box);
  assert(sides !== null, 'brandLogoUrl: a view box is four numbers');
  assert(sides[1] === sides[2], 'brandLogoUrl: a view box is square');
  const gradient = BRAND_LOGO_GRADIENTS[slug];
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" fill="#${logoFillOf(BRAND_LOGOS[slug].hex)}"><path d="${path}"/></svg>`;
  if (gradient !== undefined) {
    const [start, end] = gradient.stops;
    assert([gradient.x1, gradient.y1, gradient.x2, gradient.y2].every(Number.isFinite), 'brandLogoUrl: a gradient has finite ends');
    svg =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}"><defs><linearGradient id="g" gradientUnits="userSpaceOnUse" ` +
      `x1="${gradient.x1}" y1="${gradient.y1}" x2="${gradient.x2}" y2="${gradient.y2}">` +
      `<stop offset="0" stop-color="#${logoFillOf(start)}"/><stop offset="1" stop-color="#${logoFillOf(end)}"/></linearGradient></defs>` +
      `<path fill="url(#g)" d="${path}"/></svg>`;
  }
  const url = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  URLS.set(slug, url);
  return url;
}

export function BrandLogo({ look }: { readonly look: BrandLook }) {
  switch (look.kind) {
    case 'mark':
      return (
        <span className="brand-logo" data-logo={look.slug} aria-hidden="true">
          <img src={brandLogoUrl(look.slug)} alt="" width={13} height={13} draggable={false} />
        </span>
      );
    case 'icon':
      return (
        <span className="brand-logo" data-logo={look.name} aria-hidden="true">
          {look.icon}
        </span>
      );
    default: {
      const exhaustive: never = look;
      return exhaustive;
    }
  }
}
