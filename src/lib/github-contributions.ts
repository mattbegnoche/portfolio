/**
 * Scrapes a user's public GitHub contribution calendar at build time.
 *
 * Returns an empty list on any failure (network, non-200, markup change) — the
 * caller renders a fallback rather than failing the build over a decorative
 * widget.
 */

export interface ContributionDay {
  date: string;
  level: number;
}

const CELL_PATTERN = /<td[^>]*class="ContributionCalendar-day"[^>]*>/g;
const DATE_PATTERN = /data-date="([^"]+)"/;
const LEVEL_PATTERN = /data-level="(\d)"/;

const parseCell = (cell: string): ContributionDay | null => {
  const date = cell.match(DATE_PATTERN)?.[1];
  const level = cell.match(LEVEL_PATTERN)?.[1];
  return date && level ? { date, level: Number(level) } : null;
};

export async function fetchContributions(
  username: string,
): Promise<ContributionDay[]> {
  try {
    const res = await fetch(
      `https://github.com/users/${username}/contributions`,
      { headers: { "User-Agent": "Mozilla/5.0 (compatible; portfolio-build)" } },
    );

    if (!res.ok) {
      console.warn(`[contributions] GitHub responded ${res.status}`);
      return [];
    }

    const html = await res.text();
    return (html.match(CELL_PATTERN) ?? [])
      .map(parseCell)
      .filter((day): day is ContributionDay => day !== null)
      .sort((a, b) => a.date.localeCompare(b.date));
  } catch (error) {
    console.warn("[contributions] fetch failed:", error);
    return [];
  }
}
