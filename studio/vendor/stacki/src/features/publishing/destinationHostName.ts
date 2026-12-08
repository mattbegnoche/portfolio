import type { OwnHosting } from '../../../shared/properties/publishDestinations';

const NAMES = {
  cloudflare: 'Cloudflare',
  'cloudflare-workers': 'Cloudflare',
  vercel: 'Vercel',
  netlify: 'Netlify',
} as const satisfies Record<OwnHosting['provider'], string>;

export function hostProductName(provider: OwnHosting['provider']): string {
  return NAMES[provider];
}
