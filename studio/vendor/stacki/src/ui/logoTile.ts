import { assert } from '../../shared/core/assert';

export const LOGO_TILE_HEX = '1F1F23';
export const LOGO_LIGHT_NEUTRAL_HEX = 'E4E4E7';
export const LOGO_CONTRAST_MIN = 3;

const HEX = /^[0-9A-Fa-f]{6}$/;

export function luminanceOf(hex: string): number {
  assert(HEX.test(hex), 'luminanceOf: six hex digits');
  const [red, green, blue] = [0, 2, 4]
    .map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
    .map((channel) => (channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
  const value = 0.2126 * (red ?? 0) + 0.7152 * (green ?? 0) + 0.0722 * (blue ?? 0);
  assert(value >= 0, 'luminanceOf: never negative');
  return value;
}

export function contrastOf(one: string, two: string): number {
  const [first, second] = [luminanceOf(one), luminanceOf(two)];
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

const LIGHTEN_STEPS = 10;

function mixedWithWhite(hex: string, share: number): string {
  return [0, 2, 4]
    .map((at) => parseInt(hex.slice(at, at + 2), 16))
    .map((channel) => Math.round(channel + (255 - channel) * share))
    .map((channel) => channel.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

function colourless(hex: string): boolean {
  const channels = [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16));
  return Math.max(...channels) - Math.min(...channels) < 24;
}

export function logoFillOf(brandHex: string): string {
  assert(HEX.test(brandHex), 'logoFillOf: six hex digits');
  let fill = LOGO_LIGHT_NEUTRAL_HEX;
  if (contrastOf(brandHex, LOGO_TILE_HEX) >= LOGO_CONTRAST_MIN) {
    fill = brandHex.toUpperCase();
  } else if (!colourless(brandHex)) {
    for (let step = 1; step <= LIGHTEN_STEPS; step += 1) {
      const lighter = mixedWithWhite(brandHex, step / LIGHTEN_STEPS);
      if (contrastOf(lighter, LOGO_TILE_HEX) >= LOGO_CONTRAST_MIN) {
        fill = lighter;
        break;
      }
    }
  }
  assert(contrastOf(fill, LOGO_TILE_HEX) >= LOGO_CONTRAST_MIN, 'logoFillOf: what is drawn reads on the tile');
  return fill;
}
