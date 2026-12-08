
import { assert } from '../../../shared/core/assert';
import { LIMITS } from '../../../shared/core/limits';
import type { PropControl, PropMember, PropModel } from '../../../shared/properties/propModel';
import type { ParserNode } from '../astroParserTypes';
import { parseTemplate } from '../astroTemplate';
import type ts from 'typescript';
import { propLocals, type PropLocals } from './propForwards';

const LINK_ATTRIBUTES: ReadonlySet<string> = new Set(['href']);
const MEMBER_PATH = /^[A-Za-z_$][\w$]*(?:\??\.[A-Za-z_$][\w$]*)*$/;

export function readLinkUses(frontmatter: ts.SourceFile, template: string): readonly (readonly string[])[] {
  const locals = propLocals(frontmatter);
  const parsed = parseTemplate(template);
  const uses: (readonly string[])[] = [];
  const pending: { readonly node: ParserNode; readonly shadowed: ReadonlySet<string> }[] = parsed.nodes.map((node) => ({ node, shadowed: new Set() }));
  for (let index = 0; index < pending.length && index < LIMITS.treeNodesMax; index++) {
    const entry = pending[index];
    assert(entry !== undefined, 'readLinkUses: a queued node exists');
    const { node, shadowed } = entry;
    const inner = node.kind === 'map' ? new Set([...shadowed, ...identifiersOf(node.head)]) : shadowed;
    if (node.kind === 'component' || node.kind === 'element') {
      for (const [attribute, value] of Object.entries(node.props ?? {})) {
        if (LINK_ATTRIBUTES.has(attribute) && value.type === 'expr') {
          const path = propPathOf(value.value.trim(), locals, shadowed);
          if (path !== undefined) {
            uses.push(path);
          }
        }
      }
    }
    for (const child of node.children ?? []) {
      pending.push({ node: child, shadowed: inner });
    }
  }
  return uses;
}

export function withLinkUses(props: readonly PropModel[], uses: readonly (readonly string[])[]): readonly PropModel[] {
  if (uses.length === 0) {
    return props;
  }
  return props.map((prop) => {
    let control = prop.control;
    for (const use of uses) {
      if (use[0] === prop.name && prop.format === undefined) {
        control = linkedControl(control, use.slice(1));
      }
    }
    return control === prop.control ? prop : { ...prop, control };
  });
}

function linkedControl(control: PropControl, fields: readonly string[]): PropControl {
  const groups: Extract<PropControl, { kind: 'group' }>[] = [];
  let at: PropControl = control;
  for (const field of fields) {
    if (at.kind !== 'group') {
      return control;
    }
    const member = at.fields.find((own) => own.name === field);
    if (member === undefined) {
      return control;
    }
    groups.push(at);
    at = member.control;
  }
  if (at.kind !== 'text' || at.format !== undefined) {
    return control;
  }
  let rebuilt: PropControl = { kind: 'text', format: 'link' };
  for (let step = groups.length - 1; step >= 0; step -= 1) {
    const group = groups[step];
    const name = fields[step];
    assert(group !== undefined, 'linkedControl: a group per step');
    const inner: PropControl = rebuilt;
    const members: readonly PropMember[] = group.fields.map((member) => (member.name === name ? { ...member, control: inner } : member));
    rebuilt = { kind: 'group', fields: members };
  }
  return rebuilt;
}

function propPathOf(expression: string, locals: PropLocals, shadowed: ReadonlySet<string>): readonly string[] | undefined {
  if (!MEMBER_PATH.test(expression)) {
    return undefined;
  }
  const steps = expression.split(/\??\./);
  const [root, ...rest] = steps;
  if (root === undefined || shadowed.has(root)) {
    return undefined;
  }
  if (root === 'Astro') {
    return rest[0] === 'props' && rest.length > 1 ? rest.slice(1) : undefined;
  }
  if (locals.holders.has(root)) {
    return rest.length > 0 ? rest : undefined;
  }
  const prop = locals.byLocal.get(root);
  return prop === undefined ? undefined : [prop, ...rest];
}

function identifiersOf(head: string): readonly string[] {
  return [...head.matchAll(/[A-Za-z_$][\w$]*/g)].map((match) => match[0]).slice(0, LIMITS.propSchemaFieldsMax);
}
