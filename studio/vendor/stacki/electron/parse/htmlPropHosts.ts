import { assert } from '../../shared/core/assert';
import { LIMITS } from '../../shared/core/limits';
import { combinedContentModel, hostContentModel, HOST_ANCESTRY_MAX, INLINE_HTML_PROPS_MAX, type HtmlContentModel } from '../../shared/page/htmlContentModel';
import type { Attr } from '../../shared/page/pageNode';
import { destructuredProp, htmlPropsOf, propsDestructureOf } from './astroComponentApi';
import { parsePage } from './astroParser';

interface HostNode {
  readonly kind: string;
  readonly name?: string | undefined;
  readonly props?: Readonly<Record<string, Attr>> | undefined;
  readonly children?: readonly HostNode[] | undefined;
}

export function inlineHtmlPropsOf(source: string): string[] {
  const htmlProps = htmlPropsOf(source);
  if (htmlProps.length === 0) {
    return [];
  }
  const parsed = parsePage(source);
  if (!parsed.editable) {
    return [];
  }
  const destructured = propsDestructureOf(source);
  const uses = htmlPropUses(parsed.model.nodes, (local) => destructuredProp(destructured, local));
  const inline = htmlProps.filter((prop) => combinedContentModel(uses.get(prop) ?? []) === 'inline');
  assert(inline.length <= INLINE_HTML_PROPS_MAX, 'inlineHtmlPropsOf: at most as many as the props set as HTML');
  assert(
    inline.every((prop) => htmlProps.includes(prop)),
    'inlineHtmlPropsOf: only props the template sets as HTML',
  );
  return inline;
}

export function htmlPropUses(nodes: readonly HostNode[], propOf: (local: string) => string | undefined): ReadonlyMap<string, readonly HtmlContentModel[]> {
  const uses = new Map<string, HtmlContentModel[]>();
  const stack: { readonly node: HostNode; readonly ancestry: readonly string[] }[] = nodes.map((node) => ({ node, ancestry: [] }));
  let visited = 0;
  while (stack.length > 0) {
    visited += 1;
    if (visited > LIMITS.treeNodesMax) {
      break;
    }
    const entry = stack.pop();
    assert(entry !== undefined, 'htmlPropUses: the stack held a node');
    const { node, ancestry } = entry;
    const tagged = node.kind === 'element' || node.kind === 'component';
    const name = tagged ? (node.name ?? '') : '';
    const fragment = name === 'Fragment';
    const local = setHtmlLocal(node.props?.['set:html']);
    const prop = tagged && local !== undefined ? propOf(local) : undefined;
    if (prop !== undefined && (node.kind === 'element' || fragment)) {
      const hosts = fragment ? ancestry : [name, ...ancestry];
      const list = uses.get(prop) ?? [];
      list.push(hostContentModel(hosts.slice(0, HOST_ANCESTRY_MAX)));
      uses.set(prop, list);
    }
    const below = tagged && !fragment && name !== '' ? [name, ...ancestry].slice(0, HOST_ANCESTRY_MAX) : ancestry;
    for (const child of node.children ?? []) {
      stack.push({ node: child, ancestry: below });
    }
  }
  assert(visited <= LIMITS.treeNodesMax + 1, 'htmlPropUses: the walk is bounded by the tree limit');
  return uses;
}

function setHtmlLocal(attr: Attr | undefined): string | undefined {
  if (attr?.type !== 'expr') {
    return undefined;
  }
  const name = attr.value.trim();
  return /^[A-Za-z_$][\w$]*$/.test(name) ? name : undefined;
}
