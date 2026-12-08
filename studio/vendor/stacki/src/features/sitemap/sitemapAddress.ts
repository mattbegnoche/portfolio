import { assert } from '../../../shared/core/assert';
import { err, ok, type Result } from '../../../shared/core/result';
import { SEO_LIMITS } from '../../../shared/properties/seo/seoLimits';
import { hasControlCharacter, webAddress } from '../../../shared/properties/seo/seoValues';
import { rulePath } from '../../../shared/properties/seo/sitemap/sitemapRules';

export const ADDRESS_REFUSALS = ['empty', 'too-long', 'invalid', 'needs-site', 'other-site', 'duplicate'] as const;
export type AddressRefusal = (typeof ADDRESS_REFUSALS)[number];

function sameKey(url: URL): string {
  return `${url.origin}${rulePath(url.pathname === '' ? '/' : url.pathname)}${url.search}`;
}

function keyOf(address: string): string | undefined {
  try {
    return sameKey(new URL(address));
  } catch {
    return undefined;
  }
}

export function sitemapAddress(
  input: string,
  context: { readonly site: string | undefined; readonly listed: readonly string[] },
): Result<string, AddressRefusal> {
  const value = input.trim();
  if (value.length === 0) {
    return err('empty');
  }
  if (value.length > SEO_LIMITS.urlCharsMax) {
    return err('too-long');
  }
  if (hasControlCharacter(value) || /[\s<>"`#]/.test(value)) {
    return err('invalid');
  }
  let address: string;
  if (value.startsWith('/')) {
    if (value.startsWith('//')) {
      return err('invalid');
    }
    if (context.site === undefined) {
      return err('needs-site');
    }
    address = new URL(value, context.site).href;
  } else {
    try {
      address = webAddress(value);
    } catch {
      return err('invalid');
    }
    if (context.site !== undefined && new URL(address).origin !== new URL(context.site).origin) {
      return err('other-site');
    }
  }
  if (address.length > SEO_LIMITS.urlCharsMax) {
    return err('too-long');
  }
  const key = keyOf(address);
  assert(key !== undefined, 'A parsed address reads as a URL');
  if (context.listed.some((each) => keyOf(each) === key)) {
    return err('duplicate');
  }
  return ok(address);
}
