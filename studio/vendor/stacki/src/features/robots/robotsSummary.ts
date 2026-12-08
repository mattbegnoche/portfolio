import { assert } from '../../../shared/core/assert';
import { CRAWLER_KINDS, crawlersOf, type CrawlerKind } from '../../../shared/properties/seo/robots/robotsCrawlers';
import type { RobotsOutline } from '../../../shared/properties/seo/robots/robotsDocument';
import { SEO_LIMITS } from '../../../shared/properties/seo/seoLimits';
import { everyoneRule, type RowAction } from './robotsInheritance';
import { crawlerChoice } from './robotsModel';

export type KindOpenness = 'open' | 'partly' | 'closed';

export interface KindSummary {
  readonly kind: CrawlerKind;
  readonly openness: KindOpenness;
}

export function summarize(outline: RobotsOutline): readonly KindSummary[] {
  const everyone = everyoneRule(outline);
  const summaries = CRAWLER_KINDS.map((kind): KindSummary => {
    const answers = new Set(
      crawlersOf(kind).map((crawler) => {
        const choice = crawlerChoice(outline, crawler.agent);
        return opennessOf(choice === 'default' ? everyone : choice);
      }),
    );
    assert(answers.size > 0, 'summarize: a kind names some crawlers');
    const [only] = answers;
    return { kind, openness: answers.size === 1 && only !== undefined ? only : 'partly' };
  });
  assert(summaries.length === CRAWLER_KINDS.length, 'summarize: one line per kind');
  return summaries;
}

function opennessOf(effective: 'allow' | 'block' | 'partly'): KindOpenness {
  if (effective === 'allow') {
    return 'open';
  }
  return effective === 'block' ? 'closed' : 'partly';
}

export const ROBOTS_PRESETS = ['open', 'block-training', 'private'] as const;
export type RobotsPreset = (typeof ROBOTS_PRESETS)[number];

export function presetAction(preset: RobotsPreset, outline: RobotsOutline): RowAction {
  switch (preset) {
    case 'open':
      return { agents: everyoneAndNamed(outline), access: 'allow' };
    case 'private':
      return { agents: everyoneAndNamed(outline), access: 'block' };
    case 'block-training': {
      const agents = crawlersOf('ai-training').map((crawler) => crawler.agent);
      assert(agents.length > 0, 'presetAction: AI training names some crawlers');
      return { agents, access: 'block' };
    }
    default: {
      const exhaustive: never = preset;
      return exhaustive;
    }
  }
}

function everyoneAndNamed(outline: RobotsOutline): readonly string[] {
  const seen = new Set<string>(['*']);
  const agents: string[] = ['*'];
  for (const group of outline.groups) {
    for (const agent of group.agents) {
      const key = agent.name.toLowerCase();
      if (agent.name !== '' && !seen.has(key) && agents.length < SEO_LIMITS.agentsPerEditMax) {
        seen.add(key);
        agents.push(agent.name);
      }
    }
  }
  assert(agents[0] === '*', 'everyoneAndNamed: Everyone leads');
  assert(agents.length <= SEO_LIMITS.agentsPerEditMax, 'everyoneAndNamed: within the limit one change may name');
  return agents;
}
