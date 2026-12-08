import { assert } from '../../core/assert';

export type AddressReach = 'public' | 'loopback' | 'blocked';

const IPV4_BLOCKED: readonly (readonly [string, number])[] = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
];
const IPV4_LOOPBACK: readonly [string, number] = ['127.0.0.0', 8];

const IPV6_BLOCKED_IN_GLOBAL: readonly (readonly [string, number])[] = [
  ['2001::', 23],
  ['2001:db8::', 32],
  ['2002::', 16],
  ['3fff::', 20],
];
const IPV6_GLOBAL_UNICAST: readonly [string, number] = ['2000::', 3];
const IPV6_NAT64: readonly [string, number] = ['64:ff9b::', 96];

const IPV4_OCTETS = 4;
const IPV6_GROUPS = 8;

export function addressReach(address: string): AddressReach {
  const octets = parseIPv4(address);
  if (octets !== undefined) {
    return ipv4Reach(octets);
  }
  const groups = parseIPv6(address);
  if (groups === undefined) {
    return 'blocked';
  }
  return ipv6Reach(groups);
}

export function parseIPv4(text: string): readonly number[] | undefined {
  const parts = text.split('.');
  if (parts.length !== IPV4_OCTETS) {
    return undefined;
  }
  const octets: number[] = [];
  for (const part of parts) {
    if (!/^(?:0|[1-9]\d{0,2})$/.test(part)) {
      return undefined;
    }
    const value = Number.parseInt(part, 10);
    if (value > 255) {
      return undefined;
    }
    octets.push(value);
  }
  assert(octets.length === IPV4_OCTETS, 'parseIPv4: four octets');
  return octets;
}

export function parseIPv6(text: string): readonly number[] | undefined {
  if (text.length === 0 || text.length > 45 || text.includes('%')) {
    return undefined;
  }
  const halves = text.split('::');
  if (halves.length > 2) {
    return undefined;
  }
  const head = groupsOf(halves[0] ?? '');
  const tail = halves.length === 2 ? groupsOf(halves[1] ?? '') : [];
  if (head === undefined || tail === undefined) {
    return undefined;
  }
  const missing = IPV6_GROUPS - head.length - tail.length;
  if (halves.length === 2 ? missing < 1 : missing !== 0) {
    return undefined;
  }
  const groups = [...head, ...new Array<number>(missing).fill(0), ...tail];
  assert(groups.length === IPV6_GROUPS, 'parseIPv6: eight groups');
  return groups;
}

function groupsOf(side: string): number[] | undefined {
  if (side.length === 0) {
    return [];
  }
  const parts = side.split(':');
  const groups: number[] = [];
  for (const [index, part] of parts.entries()) {
    const last = index === parts.length - 1;
    if (last && part.includes('.')) {
      const octets = parseIPv4(part);
      if (octets === undefined) {
        return undefined;
      }
      groups.push(((octets[0] ?? 0) << 8) | (octets[1] ?? 0), ((octets[2] ?? 0) << 8) | (octets[3] ?? 0));
    } else if (/^[0-9a-f]{1,4}$/i.test(part)) {
      groups.push(Number.parseInt(part, 16));
    } else {
      return undefined;
    }
  }
  return groups;
}

function ipv4Reach(octets: readonly number[]): AddressReach {
  assert(octets.length === IPV4_OCTETS, 'ipv4Reach: four octets');
  const value = ipv4Number(octets);
  if (inIPv4Range(value, IPV4_LOOPBACK)) {
    return 'loopback';
  }
  if (IPV4_BLOCKED.some((range) => inIPv4Range(value, range))) {
    return 'blocked';
  }
  return 'public';
}

function ipv6Reach(groups: readonly number[]): AddressReach {
  assert(groups.length === IPV6_GROUPS, 'ipv6Reach: eight groups');
  if (groups.slice(0, 7).every((group) => group === 0)) {
    return groups[7] === 1 ? 'loopback' : 'blocked';
  }
  if (inIPv6Range(groups, IPV6_NAT64)) {
    return ipv4Reach([(groups[6] ?? 0) >> 8, (groups[6] ?? 0) & 0xff, (groups[7] ?? 0) >> 8, (groups[7] ?? 0) & 0xff]) === 'public' ? 'public' : 'blocked';
  }
  if (!inIPv6Range(groups, IPV6_GLOBAL_UNICAST)) {
    return 'blocked';
  }
  return IPV6_BLOCKED_IN_GLOBAL.some((range) => inIPv6Range(groups, range)) ? 'blocked' : 'public';
}

function ipv4Number(octets: readonly number[]): number {
  return octets.reduce((value, octet) => value * 256 + octet, 0);
}

function inIPv4Range(value: number, [first, prefix]: readonly [string, number]): boolean {
  const start = parseIPv4(first);
  assert(start !== undefined, 'inIPv4Range: a range starts at a valid address');
  const size = 2 ** (32 - prefix);
  const base = ipv4Number(start);
  assert(base % size === 0, 'inIPv4Range: a range starts on its boundary');
  return value >= base && value < base + size;
}

function inIPv6Range(groups: readonly number[], [first, prefix]: readonly [string, number]): boolean {
  const start = parseIPv6(first);
  assert(start !== undefined, 'inIPv6Range: a range starts at a valid address');
  assert(prefix >= 0, 'inIPv6Range: a prefix is not negative');
  assert(prefix <= 128, 'inIPv6Range: a prefix fits 128 bits');
  const whole = Math.floor(prefix / 16);
  for (let index = 0; index < whole; index += 1) {
    if (groups[index] !== start[index]) {
      return false;
    }
  }
  const bits = prefix % 16;
  if (bits === 0) {
    return true;
  }
  const mask = (0xffff << (16 - bits)) & 0xffff;
  return ((groups[whole] ?? 0) & mask) === ((start[whole] ?? 0) & mask);
}
