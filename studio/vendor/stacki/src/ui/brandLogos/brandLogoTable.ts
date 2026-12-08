
export const BRAND_LOGOS = {
  alpinedotjs: { title: 'Alpine.js', hex: '8BC0D0' },
  anthropic: { title: 'Anthropic', hex: '191919' },
  apple: { title: 'Apple', hex: '000000' },
  astro: { title: 'Astro', hex: 'BC52EE' },
  autoprefixer: { title: 'Autoprefixer', hex: 'DD3735' },
  biome: { title: 'Biome', hex: '60A5FA' },
  bing: { title: 'Microsoft Bing', hex: '26B8F4' },
  bun: { title: 'Bun', hex: '000000' },
  bunnydotnet: { title: 'bunny.net', hex: 'FFAA49' },
  bytedance: { title: 'ByteDance', hex: '3C8CFF' },
  chartdotjs: { title: 'Chart.js', hex: 'FF6384' },
  claude: { title: 'Claude', hex: 'D97757' },
  cloudflare: { title: 'Cloudflare', hex: 'F38020' },
  duckduckgo: { title: 'DuckDuckGo', hex: 'DE5833' },
  esbuild: { title: 'esbuild', hex: 'FFCF00' },
  eslint: { title: 'ESLint', hex: '4B32C3' },
  fontawesome: { title: 'Font Awesome', hex: '538DD7' },
  framer: { title: 'Framer', hex: '0055FF' },
  google: { title: 'Google', hex: '4285F4' },
  googlegemini: { title: 'Google Gemini', hex: '8E75B2' },
  gsap: { title: 'GSAP', hex: '0AE448' },
  htmx: { title: 'htmx', hex: '3366CC' },
  jest: { title: 'Jest', hex: 'C21325' },
  lenis: { title: 'Lenis', hex: 'FF98A2' },
  lodash: { title: 'Lodash', hex: '3492FF' },
  lucide: { title: 'Lucide', hex: 'F56565' },
  mdx: { title: 'MDX', hex: '1B1F24' },
  meta: { title: 'Meta', hex: '0467DF' },
  netlify: { title: 'Netlify', hex: '00C7B7' },
  nodedotjs: { title: 'Node.js', hex: '5FA04E' },
  npm: { title: 'npm', hex: 'CB3837' },
  openai: { title: 'OpenAI', hex: 'FFFFFF' },
  perplexity: { title: 'Perplexity', hex: '1FB8CD' },
  pnpm: { title: 'pnpm', hex: 'F69220' },
  postcss: { title: 'PostCSS', hex: 'DD3A0A' },
  preact: { title: 'Preact', hex: '673AB8' },
  prettier: { title: 'Prettier', hex: 'F7B93E' },
  react: { title: 'React', hex: '61DAFB' },
  sanity: { title: 'Sanity', hex: '0D0E12' },
  sass: { title: 'Sass', hex: 'CC6699' },
  sentry: { title: 'Sentry', hex: '362D59' },
  sharp: { title: 'sharp', hex: '99CC00' },
  solid: { title: 'Solid', hex: '2C4F7C' },
  storybook: { title: 'Storybook', hex: 'FF4785' },
  stripe: { title: 'Stripe', hex: '635BFF' },
  supabase: { title: 'Supabase', hex: '3FCF8E' },
  svelte: { title: 'Svelte', hex: 'FF3E00' },
  swiper: { title: 'Swiper', hex: '6332F6' },
  tailwindcss: { title: 'Tailwind CSS', hex: '06B6D4' },
  threedotjs: { title: 'Three.js', hex: '000000' },
  typescript: { title: 'TypeScript', hex: '3178C6' },
  vercel: { title: 'Vercel', hex: '000000' },
  vite: { title: 'Vite', hex: '9135FF' },
  vitest: { title: 'Vitest', hex: '00FF74' },
  vuedotjs: { title: 'Vue.js', hex: '4FC08D' },
  yarn: { title: 'Yarn', hex: '2C8EBB' },
  zod: { title: 'Zod', hex: '408AFF' },
} as const satisfies Record<string, { readonly title: string; readonly hex: string }>;

export type BrandSlug = keyof typeof BRAND_LOGOS;

export const BRAND_LOGO_VIEW_BOXES: Readonly<Partial<Record<BrandSlug, string>>> = {
  bing: '5649.47 1307.13 18400 18400',
  lenis: '0 0 38 38',
  openai: '1.68 1.675 16.65 16.65',
};

export const BRAND_LOGO_VIEW_BOX_DEFAULT = '0 0 24 24';

export interface BrandLogoGradient {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly stops: readonly [string, string];
}

export const BRAND_LOGO_GRADIENTS: Readonly<Partial<Record<BrandSlug, BrandLogoGradient>>> = {
  bing: { x1: 9438.21, y1: 2509.42, x2: 9012.51, y2: 23085.06, stops: ['26B8F4', '1B48EF'] },
};

export const BRAND_LOGOS_MAX = 64;

export function isBrandSlug(value: string): value is BrandSlug {
  return Object.hasOwn(BRAND_LOGOS, value);
}
