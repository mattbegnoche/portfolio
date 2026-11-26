---
name: design-direction
description: Design and layout conventions for the portfolio site. Use when building or styling any page or component.
---

# Design Direction

Round 3: rebuilt to match a Webflow export the user preferred (`matt-begnoche-dev.webflow/`, kept in the repo as a design reference only — its HTML/CSS/JS is not used directly, everything is rebuilt in Astro with plain, scoped CSS). This **replaces** the earlier minimalist/monochrome direction from rounds 1–2 — don't mix the two.

## Styling system

- No CSS framework. Global styles live in `src/styles/`: `tokens.css` (every design value as a CSS variable), `reset.css`, and `base.css` (fonts, body, two global helpers). `src/layouts/BaseLayout.astro` imports all three.
- Components and pages style themselves in a scoped `<style>` block with plain BEM-style class names (`.work-card`, `.work-card__title`, `.button--accent`). Stacki's style panel picks plain `.class` selectors first, so avoid styling by tag or id.
- Never hard-code a value that has a token: use `var(--space-6)`, `var(--text-2xl)` / `var(--text-2xl-lh)`, `var(--radius-xxl)`, `var(--color-ink-60)`.
- Mobile-first media queries with literal values (custom properties can't be used in `@media`): `@media (min-width: 40rem)` (sm) and `@media (min-width: 64rem)` (lg).
- To customize a child component from a parent, set the custom property the child reads (e.g. `--card-padding` on a class passed to `<Card>`); don't override the child's own properties.
- `/styles` is a `noindex` gallery of every component and token. Check changes there in both themes.

## Color

- Light theme: white page background (`--color-paper`), near-black text (`--color-ink`), grey surface for cards/nav (`--color-surface: #f7f7f7`).
- Accent: `--color-accent: #1e6ef4` (blue), `--color-accent-dark: #1a5ecf` for hover.
- Status/success color: `--color-green: #35c759` (online-status dot, etc).
- Muted/secondary text: the `.muted` global helper (`--color-ink-50`) for the grey half of a two-tone heading; `--color-ink-60` / `--color-ink-70` for secondary body text.
- Hairline borders: `--color-hairline` (~7% black).

## Radii — used everywhere, favor the largest tokens

- Scale: `--radius-xxxs`(8px) → `--radius-xxl`(32px), plus `--radius-pill`(1000px) and `--radius-full` for circles.
- `xxl` is the dominant "big card" radius (bento cards, work cards). `pill` is for buttons/badges/nav container. Don't undersize — err toward the bigger end of the scale.

## Typography

- Sans: **Inter** (self-hosted via `@fontsource/inter`, weights 300–700), used everywhere — headings, body, nav.
- Mono: **DM Mono** (`@fontsource/dm-mono`, weight 400/500), used sparingly for metadata/eyebrow labels (the `<Eyebrow>` component) and the one code-snippet mockup on the About-cards "Coding Since" card.

## Components & pattern library

- `PillNav.astro` — fixed bottom-center floating pill nav (Home/Works/About icons + divider + accent "Say Hi" mailto button). Active page gets the accent background with white text; inactive links use `--color-ink-70` with an `--color-overlay` hover.
- `AboutCards.astro` — bento grid of `<Card>` surfaces mixing personal facts, emoji, and Matt's real memoji images (`public/images/memoji/`).
- `TechStack.astro` — 4-category tool list using real brand SVGs from `public/images/tools/` (not an icon font/library — these are the actual Webflow-exported brand assets).
- `WorkCard.astro` — project card (cover image optional, graceful "No preview yet" fallback), links to `/works/[id]`.
- `SkillBlock.astro`, `ExperienceBlock.astro`, `ValueBlock.astro`, `QuoteBlock.astro` — About/work-detail building blocks.
- `ui/` primitives: `Button` (accent / surface / ink, sm / md / lg), `Card` (surface panel, `rounded` takes a radius token name), `Eyebrow`, `StatusPill`. `global/Section` is the full-bleed section with a width-capped inner container. `Prose` styles rendered markdown.
- Emoji illustrations (`public/images/emoji/`, 33 files) are used pervasively as lightweight decoration — this design embraces that, unlike the earlier "no decorative shapes" rule from round 2 (which is superseded).

## Pages

- Full multi-page: `/` (Home), `/works` (listing), `/works/[id]` (detail), `/about`, `/404`, `/changelog`, `/licenses`.
- Every page's primary section has `id="hero"` — footer's "Back to Top" links to `#hero` on the current page.

## Content accuracy

- Project data schema (`src/content.config.ts`) matches the Webflow CMS fields (`type`, `role`, `year`, `cover`, `icon`, `quote`, `attribution`, `avatar`) — projects carry a single image, `cover`, used for both the work card and the detail-page hero — the export's own CMS CSV was unmodified template demo data, not reused as content, only as a schema reference.
- Never port Webflow-template bugs/placeholders at face value: fix leftover template branding (e.g. "Jordan Bluren", `hello@bluren.dev`) rather than carrying them over. When real data isn't available yet (social URLs, project screenshots), leave an obvious placeholder (`href="#"` + TODO comment, "No preview yet", `X+`) rather than fabricating something that reads as real.

## Motion

- Stay restrained: simple hover/focus color transitions (`--duration-fast` / `--duration-base`) and the StatusPill's blinking dot. Respect `prefers-reduced-motion` for anything that moves.
