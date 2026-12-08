import { assert } from '../../../shared/core/assert';
import type { RobotsOutline } from '../../../shared/properties/seo/robots/robotsDocument';
import type { AccessChoice } from '../../../shared/properties/seo/robots/robotsEdits';
import { crawlerChoice, type CrawlerChoice } from './robotsModel';

export type Effective = Exclude<CrawlerChoice, 'default'>;

export type RuleSource = 'everyone' | 'group';

export type RowRule =
  | { readonly kind: 'inherit'; readonly from: RuleSource; readonly effective: Effective }
  | { readonly kind: 'own'; readonly choice: Effective }
  | { readonly kind: 'mixed' };

export interface CrawlerRule {
  readonly agent: string;
  readonly rule: RowRule;
}

export interface GroupRules {
  readonly rule: RowRule;
  readonly crawlers: readonly CrawlerRule[];
}

export interface RowAction {
  readonly agents: readonly string[];
  readonly access: AccessChoice;
}

export function everyoneRule(outline: RobotsOutline): Effective {
  const choice = crawlerChoice(outline, '*');
  assert(choice !== 'default', 'everyoneRule: Everyone is the root and follows no one');
  return choice;
}

function groupChoice(choices: readonly CrawlerChoice[]): 'allow' | 'block' | undefined {
  if (choices.some((choice) => choice === 'default')) {
    return undefined;
  }
  const allowed = choices.filter((choice) => choice === 'allow').length;
  const blocked = choices.filter((choice) => choice === 'block').length;
  const partly = choices.length - allowed - blocked;
  if (allowed > blocked) {
    return allowed > partly ? 'allow' : undefined;
  }
  if (blocked > allowed) {
    return blocked > partly ? 'block' : undefined;
  }
  return undefined;
}

export function groupRules(outline: RobotsOutline, agents: readonly string[]): GroupRules {
  assert(agents.length > 0, 'groupRules: a group names some crawlers');
  const everyone = everyoneRule(outline);
  const choices = agents.map((agent) => crawlerChoice(outline, agent));
  const own = groupChoice(choices);
  const crawlers = agents.map((agent, index): CrawlerRule => {
    const choice = choices[index];
    assert(choice !== undefined, 'groupRules: a choice for every crawler');
    if (choice === 'default') {
      return { agent, rule: { kind: 'inherit', from: 'everyone', effective: everyone } };
    }
    if (choice === own) {
      return { agent, rule: { kind: 'inherit', from: 'group', effective: own } };
    }
    return { agent, rule: { kind: 'own', choice } };
  });
  let rule: RowRule = { kind: 'mixed' };
  if (own !== undefined) {
    rule = { kind: 'own', choice: own };
  } else if (choices.every((choice) => choice === 'default')) {
    rule = { kind: 'inherit', from: 'everyone', effective: everyone };
  }
  assert(crawlers.length === agents.length, 'groupRules: one rule per crawler');
  return { rule, crawlers };
}

export function loneRule(outline: RobotsOutline, agent: string): RowRule {
  const choice = crawlerChoice(outline, agent);
  return choice === 'default' ? { kind: 'inherit', from: 'everyone', effective: everyoneRule(outline) } : { kind: 'own', choice };
}

export function isOverride(rule: RowRule): boolean {
  return rule.kind === 'own';
}

export function exceptionsOf(rules: GroupRules): readonly string[] {
  return rules.crawlers.filter((crawler) => crawler.rule.kind === 'own').map((crawler) => crawler.agent);
}

export function chooseGroup(agents: readonly string[], access: 'allow' | 'block'): RowAction {
  assert(agents.length > 0, 'chooseGroup: a group names some crawlers');
  return { agents, access };
}

export function resetGroup(agents: readonly string[]): RowAction {
  assert(agents.length > 0, 'resetGroup: a group names some crawlers');
  return { agents, access: 'default' };
}

export function chooseCrawler(agent: string, access: 'allow' | 'block'): RowAction {
  assert(agent.length > 0, 'chooseCrawler: a crawler is named');
  return { agents: [agent], access };
}

export function resetCrawler(agent: string, group: RowRule | undefined): RowAction {
  assert(agent.length > 0, 'resetCrawler: a crawler is named');
  if (group !== undefined && group.kind === 'own') {
    assert(group.choice !== 'partly', 'resetCrawler: a group rule is Allowed or Blocked');
    return { agents: [agent], access: group.choice };
  }
  return { agents: [agent], access: 'default' };
}
