import type { CustomHosting } from '../../../shared/properties/publishConfig';

export function withDetail(custom: CustomHosting, key: 'hostName' | 'siteUrl', value: string): CustomHosting {
  const { [key]: previous, ...rest } = custom;
  void previous;
  return value === '' ? rest : { ...rest, [key]: value };
}
