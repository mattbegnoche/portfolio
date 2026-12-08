
import type { SyntaxNode } from '@lezer/common';
import { parser } from '@lezer/javascript';
import { assert } from '../../../../shared/core/assert';
import { LIMITS } from '../../../../shared/core/limits';
import { readInlineStyle } from '../../../../shared/engine/inlineStyle';
import { matchingClose, stringEnd } from './inlineCode';

export type StyleForwarding =
  | 'combines'
  | 'passes'
  | 'overrides'
  | 'drops'
  | 'unproven';

export type InstanceStyleBlock = 'drops' | 'overrides';

export interface StyledInstance {
  readonly file: string | undefined;
  readonly source: string | undefined;
  readonly own: { readonly kind: 'none' } | { readonly kind: 'string'; readonly text: string } | { readonly kind: 'code' };
  readonly rendered: string | undefined;
}

export function instanceStyleBlock(instance: StyledInstance): InstanceStyleBlock | undefined {
  if (instance.source === undefined || instance.file?.endsWith('.astro') !== true) {
    return undefined;
  }
  switch (styleForwardingOf(instance.source)) {
    case 'drops':
      return 'drops';
    case 'overrides':
      return componentValueRenders(instance) ? 'overrides' : undefined;
    case 'combines':
    case 'passes':
    case 'unproven':
      return undefined;
  }
}

function componentValueRenders(instance: StyledInstance): boolean {
  const rendered = instance.rendered?.trim() ?? '';
  if (rendered === '' || instance.own.kind === 'code') {
    return false;
  }
  if (instance.own.kind === 'none') {
    return true;
  }
  const own = instance.own.text.length > LIMITS.attrCharsMax ? undefined : readInlineStyle(instance.own.text);
  const shown = rendered.length > LIMITS.attrCharsMax ? undefined : readInlineStyle(rendered);
  if (own === undefined || shown === undefined || own.length === 0) {
    return false;
  }
  const properties = new Set(shown.map((declaration) => declaration.property.toLowerCase()));
  return own.every((declaration) => !properties.has(declaration.property.toLowerCase()));
}

const SOURCE_CHARS_MAX = 1_000_000;
const TEMPLATE_TAGS_MAX = 5_000;
const TAG_ATTRIBUTES_MAX = 256;
const CONST_DEPTH_MAX = 1;
const READINGS_MAX = 64;

const typescript = parser.configure({ dialect: 'ts' });

interface Frontmatter {
  readonly styleName: string | undefined;
  readonly restNames: readonly string[];
  readonly constants: ReadonlyMap<string, string>;
  readonly imports: ReadonlySet<string>;
  readonly uses: ReadonlyMap<string, number>;
}

interface TagAttribute {
  readonly name: string;
  readonly code: string | undefined;
}

interface Tag {
  readonly name: string;
  readonly attributes: readonly TagAttribute[];
}

const readings = new Map<string, StyleForwarding>();

export function styleForwardingOf(code: string): StyleForwarding {
  const known = readings.get(code);
  if (known !== undefined) {
    return known;
  }
  const reading = read(code);
  if (readings.size >= READINGS_MAX) {
    const oldest = readings.keys().next().value;
    if (oldest !== undefined) {
      readings.delete(oldest);
    }
  }
  readings.set(code, reading);
  assert(readings.size <= READINGS_MAX, 'styleForwardingOf: the readings held are bounded');
  return reading;
}

function read(code: string): StyleForwarding {
  if (code.length > SOURCE_CHARS_MAX) {
    return 'unproven';
  }
  const fence = /^\s*---\r?\n([\s\S]*?)\r?\n---/.exec(code);
  const script = fence?.[1] ?? '';
  const template = code.slice(fence?.[0].length ?? 0);
  if (template.includes('define:vars')) {
    return 'unproven';
  }
  const frontmatter = readFrontmatter(script);
  const tags = templateTags(template);
  if (frontmatter === undefined || tags === undefined) {
    return 'unproven';
  }
  if (/Astro\s*\.\s*props\s*(\?\.|\.|\[)/.test(code)) {
    return 'unproven';
  }
  const forwarding = frontmatter.styleName === undefined ? passedForwarding(frontmatter, tags) : namedForwarding(frontmatter, frontmatter.styleName, tags);
  return forwarding === 'drops' && !nothingCarriesStyle(code, template, frontmatter, tags) ? 'unproven' : forwarding;
}

function nothingCarriesStyle(code: string, template: string, frontmatter: Frontmatter, tags: readonly Tag[]): boolean {
  if ((code.match(/Astro\s*\.\s*props/g)?.length ?? 0) > 1) {
    return false;
  }
  if (frontmatter.styleName === undefined) {
    return !template.includes('...');
  }
  const markup = template.replace(/<(style|script)\b[^>]*?(\/>|>[\s\S]*?<\/\1\s*>)/g, ' ');
  const name = frontmatter.styleName.replaceAll('$', '\\$');
  const read = new RegExp(`\\{[^{}]*(?<![\\w$.-])${name}(?![\\w$=:-])`).test(markup);
  return !read && tags.every((tag) => tag.attributes.every((attribute) => attribute.name !== '...' || isRestSpread(attribute, frontmatter)));
}

function namedForwarding(frontmatter: Frontmatter, styleName: string, tags: readonly Tag[]): StyleForwarding {
  if (!restReadOnlyBySpread(frontmatter, tags)) {
    return 'unproven';
  }
  const styled: Tag[] = [];
  let combiningConstant: string | undefined;
  for (const tag of tags) {
    for (const attribute of tag.attributes) {
      if (attribute.code === undefined || !mentions(attribute.code, styleName)) {
        const built = attribute.name === 'style' ? frontmatter.constants.get(attribute.code?.trim() ?? '') : undefined;
        if (built === undefined || !mentions(built, styleName)) {
          continue;
        }
        combiningConstant = attribute.code?.trim();
      }
      if (attribute.name !== 'style' || attribute.code === undefined) {
        return 'unproven';
      }
      if (!combines(attribute.code, styleName, frontmatter.constants)) {
        return 'unproven';
      }
      styled.push(tag);
    }
  }
  const built = combiningConstant === undefined ? 0 : countMentions(frontmatter.constants.get(combiningConstant) ?? '', styleName);
  if ((frontmatter.uses.get(styleName) ?? 0) !== built) {
    return 'unproven';
  }
  if (styled.length === 0) {
    return 'drops';
  }
  const spreading = tags.filter((tag) => spreadsRest(tag, frontmatter));
  if (spreading.length === 0) {
    const root = tags[0];
    return styled.length === 1 && styled[0] === root && root !== undefined && isElement(root, frontmatter) ? 'combines' : 'unproven';
  }
  const kept = spreading.every((tag) => styled.includes(tag) && isElement(tag, frontmatter) && onlyRestSpread(tag, frontmatter));
  return kept && styled.every((tag) => spreading.includes(tag)) ? 'combines' : 'unproven';
}

function passedForwarding(frontmatter: Frontmatter, tags: readonly Tag[]): StyleForwarding {
  if (!restReadOnlyBySpread(frontmatter, tags)) {
    return 'unproven';
  }
  const spreading = tags.filter((tag) => spreadsRest(tag, frontmatter));
  if (spreading.length === 0) {
    return 'drops';
  }
  if (spreading.some((tag) => !isElement(tag, frontmatter))) {
    return 'unproven';
  }
  if (spreading.some((tag) => tag.attributes.some((attribute) => attribute.name === 'style'))) {
    return 'overrides';
  }
  const root = tags[0];
  const rootStyled = root !== undefined && !spreading.includes(root) && root.attributes.some((attribute) => attribute.name === 'style');
  return rootStyled || spreading.some((tag) => !onlyRestSpread(tag, frontmatter)) ? 'unproven' : 'passes';
}

function restReadOnlyBySpread(frontmatter: Frontmatter, tags: readonly Tag[]): boolean {
  if (frontmatter.restNames.some((name) => (frontmatter.uses.get(name) ?? 0) > 0)) {
    return false;
  }
  return tags.every((tag) =>
    tag.attributes.every((attribute) => {
      const value = attribute.code;
      if (value === undefined || isRestSpread(attribute, frontmatter)) {
        return true;
      }
      return ![...frontmatter.restNames, 'Astro.props'].some((name) => mentions(value, name));
    }),
  );
}

function isRestSpread(attribute: TagAttribute, frontmatter: Frontmatter): boolean {
  const value = attribute.code?.trim() ?? '';
  return attribute.name === '...' && (value === 'Astro.props' || frontmatter.restNames.includes(value));
}

function spreadsRest(tag: Tag, frontmatter: Frontmatter): boolean {
  return tag.attributes.some((attribute) => isRestSpread(attribute, frontmatter));
}

function onlyRestSpread(tag: Tag, frontmatter: Frontmatter): boolean {
  return tag.attributes.every((attribute) => attribute.name !== '...' || isRestSpread(attribute, frontmatter));
}

function isElement(tag: Tag, frontmatter: Frontmatter): boolean {
  if (/^[a-z][a-z0-9-]*$/.test(tag.name)) {
    return true;
  }
  return /^[A-Z][\w$]*$/.test(tag.name) && tag.name !== 'Fragment' && !frontmatter.imports.has(tag.name);
}

function combines(code: string, styleName: string, constants: ReadonlyMap<string, string>): boolean {
  let current = code;
  for (let depth = 0; depth <= CONST_DEPTH_MAX; depth += 1) {
    if (/!\s*important/i.test(current)) {
      return false;
    }
    const source = `(${current}\n)`;
    const tree = typescript.parse(source);
    const expression = hasError(tree.topNode) ? undefined : unwrapped(tree.topNode.firstChild?.firstChild ?? undefined);
    if (expression === undefined) {
      return false;
    }
    const textOf = (part: SyntaxNode): string => source.slice(part.from, part.to);
    if (expression.name !== 'VariableName' || textOf(expression) === styleName) {
      return combinesExpression(expression, styleName, textOf);
    }
    const built = constants.get(textOf(expression));
    if (built === undefined) {
      return false;
    }
    current = built;
  }
  return false;
}

function combinesExpression(node: SyntaxNode, styleName: string, textOf: (part: SyntaxNode) => string): boolean {
  switch (node.name) {
    case 'VariableName':
      return textOf(node) === styleName;
    case 'BinaryExpression': {
      const parts = children(node);
      const [left, operator, right] = parts;
      if (left === undefined || operator === undefined || right === undefined || parts.length !== 3) {
        return false;
      }
      return textOf(operator) === '||' && textOf(right) === 'undefined' && joinsStyleLast(left, styleName, textOf);
    }
    case 'CallExpression':
      return joinsStyleLast(node, styleName, textOf);
    case 'TemplateString':
      return templateEndsWithStyle(textOf(node), styleName);
    default:
      return false;
  }
}

function joinsStyleLast(node: SyntaxNode, styleName: string, textOf: (part: SyntaxNode) => string): boolean {
  const joined = node.name === 'CallExpression' ? methodCall(node, 'join', textOf) : undefined;
  if (joined === undefined || !/^(["'])\s*;\s*\1$/.test(joined.argument)) {
    return false;
  }
  const filtered = joined.object.name === 'CallExpression' ? methodCall(joined.object, 'filter', textOf) : undefined;
  if (filtered === undefined || filtered.argument !== 'Boolean' || filtered.object.name !== 'ArrayExpression') {
    return false;
  }
  const items = children(filtered.object).filter((item) => item.name !== '[' && item.name !== ']' && item.name !== ',');
  const last = items[items.length - 1];
  if (last === undefined || textOf(last) !== styleName) {
    return false;
  }
  return items.slice(0, -1).every((item) => item.name !== 'ArrayExpression' && !mentions(textOf(item), styleName));
}

function methodCall(
  node: SyntaxNode,
  method: string,
  textOf: (part: SyntaxNode) => string,
): { readonly object: SyntaxNode; readonly argument: string } | undefined {
  const [callee, list] = children(node);
  if (callee?.name !== 'MemberExpression' || list?.name !== 'ArgList') {
    return undefined;
  }
  const [object, , property] = children(callee);
  if (object === undefined || property === undefined || textOf(property) !== method) {
    return undefined;
  }
  const argument = textOf(list).slice(1, -1).trim();
  return { object, argument };
}

function templateEndsWithStyle(literal: string, styleName: string): boolean {
  const name = styleName.replaceAll('$', '\\$');
  const ending = new RegExp(`\\$\\{\\s*${name}\\s*(\\?\\?|\\|\\|)\\s*(""|'')\\s*\\}[\\s;]*\`$`).exec(literal);
  if (ending === null) {
    return false;
  }
  const before = literal.slice(1, ending.index);
  return before.trimEnd().endsWith(';') && !mentions(before, styleName);
}

function readFrontmatter(script: string): Frontmatter | undefined {
  const tree = typescript.parse(script);
  if (hasError(tree.topNode)) {
    return undefined;
  }
  const textOf = (node: SyntaxNode): string => script.slice(node.from, node.to);
  let styleName: string | undefined;
  const restNames: string[] = [];
  const constants = new Map<string, string>();
  const imports = new Set<string>();
  const bindings = new Set<number>();
  for (const statement of children(tree.topNode)) {
    if (statement.name === 'ImportDeclaration') {
      for (const part of descendants(statement)) {
        if (part.name === 'VariableDefinition') {
          imports.add(textOf(part));
        }
      }
      continue;
    }
    if (statement.name !== 'VariableDeclaration') {
      continue;
    }
    const parts = children(statement);
    const equals = parts.findIndex((part) => part.name === 'Equals');
    const target = parts[equals - 1];
    const value = parts[equals + 1];
    if (equals < 1 || target === undefined || value === undefined) {
      continue;
    }
    const isConstant = textOf(parts[0] ?? statement) === 'const';
    if (isConstant && target.name === 'VariableDefinition') {
      constants.set(textOf(target), script.slice(value.from, value.to));
    }
    if (!/^Astro\s*\.\s*props(\s+(as|satisfies)\s[\s\S]*)?$/.test(script.slice(value.from, statementEnd(parts)).trim())) {
      continue;
    }
    if (target.name === 'VariableDefinition') {
      restNames.push(textOf(target));
      bindings.add(target.from);
      continue;
    }
    for (const property of children(target).filter((part) => part.name === 'PatternProperty')) {
      const inner = children(property);
      const binding = inner.find((part) => part.name === 'VariableDefinition');
      const key = inner.find((part) => part.name === 'PropertyName');
      if (inner.some((part) => part.name === 'Spread') && binding !== undefined) {
        restNames.push(textOf(binding));
        bindings.add(binding.from);
      } else if (key !== undefined && /^(["']?)style\1$/.test(textOf(key))) {
        if (!isConstant) {
          return undefined;
        }
        styleName = textOf(binding ?? key);
        bindings.add((binding ?? key).from);
      }
    }
  }
  const uses = new Map<string, number>();
  for (const node of descendants(tree.topNode)) {
    if ((node.name === 'VariableName' || node.name === 'VariableDefinition') && !bindings.has(node.from)) {
      uses.set(textOf(node), (uses.get(textOf(node)) ?? 0) + 1);
    }
  }
  return { styleName, restNames, constants, imports, uses };
}

function statementEnd(parts: readonly SyntaxNode[]): number {
  const last = parts.filter((part) => part.name !== ';').at(-1);
  assert(last !== undefined, 'statementEnd: a declaration has parts');
  return last.to;
}

function templateTags(template: string): readonly Tag[] | undefined {
  const text = template.replace(/<!--[\s\S]*?-->|\{\s*\/\*[\s\S]*?\*\/\s*\}|<(style|script)\b[^>]*?(\/>|>[\s\S]*?<\/\1\s*>)/g, ' ');
  const opening = /<([A-Za-z][\w$.:-]*)(?=[\s/>])/g;
  const tags: Tag[] = [];
  let found = opening.exec(text);
  while (found !== null) {
    if (tags.length >= TEMPLATE_TAGS_MAX) {
      return undefined;
    }
    const attributes = tagAttributes(text, opening.lastIndex);
    if (attributes === undefined) {
      return undefined;
    }
    tags.push({ name: found[1] ?? '', attributes: attributes.list });
    assert(attributes.end >= opening.lastIndex, 'templateTags: the scan moves forward');
    opening.lastIndex = attributes.end;
    found = opening.exec(text);
  }
  return tags;
}

function tagAttributes(text: string, from: number): { readonly list: readonly TagAttribute[]; readonly end: number } | undefined {
  const list: TagAttribute[] = [];
  let index = from;
  for (let count = 0; count <= TAG_ATTRIBUTES_MAX; count += 1) {
    index = afterSpace(text, index);
    if (text.startsWith('/>', index) || text.startsWith('>', index)) {
      return { list, end: text.indexOf('>', index) + 1 };
    }
    if (text.charAt(index) === '{') {
      const close = matchingClose(text, index);
      if (close === undefined) {
        return undefined;
      }
      const inner = text.slice(index + 1, close).trim();
      list.push(inner.startsWith('...') ? { name: '...', code: inner.slice(3) } : { name: inner, code: inner });
      index = close + 1;
      continue;
    }
    const name = /^[^\s"'`<>/={}()]+/.exec(text.slice(index, index + 256))?.[0];
    if (name === undefined) {
      return undefined;
    }
    index = afterSpace(text, index + name.length);
    if (text.charAt(index) !== '=') {
      list.push({ name, code: undefined });
      continue;
    }
    const value = attributeValue(text, afterSpace(text, index + 1));
    if (value === undefined) {
      return undefined;
    }
    list.push({ name, code: value.code });
    index = value.end;
  }
  return undefined;
}

function attributeValue(text: string, from: number): { readonly code: string | undefined; readonly end: number } | undefined {
  const first = text.charAt(from);
  if (first === '{') {
    const close = matchingClose(text, from);
    return close === undefined ? undefined : { code: text.slice(from + 1, close), end: close + 1 };
  }
  if (first === '"' || first === "'") {
    const close = text.indexOf(first, from + 1);
    return close === -1 ? undefined : { code: undefined, end: close + 1 };
  }
  if (first === '`') {
    const close = stringEnd(text, from);
    return close === undefined ? undefined : { code: text.slice(from, close + 1), end: close + 1 };
  }
  const bare = /^[^\s"'`<>={}]+/.exec(text.slice(from, from + 1_024))?.[0];
  return bare === undefined ? undefined : { code: undefined, end: from + bare.length };
}

function afterSpace(text: string, index: number): number {
  let at = index;
  while (at < text.length && /\s/.test(text.charAt(at))) {
    at += 1;
  }
  return at;
}

function mentions(code: string, name: string): boolean {
  return countMentions(code, name) > 0;
}

function countMentions(code: string, name: string): number {
  const source = `(${code}\n)`;
  const tree = typescript.parse(source);
  if (hasError(tree.topNode)) {
    return code.split(name).length - 1;
  }
  const read = descendants(tree.topNode).filter((node) => {
    if (node.name === 'VariableName') {
      return source.slice(node.from, node.to) === name;
    }
    const shorthand = node.name === 'PropertyDefinition' && node.parent?.name === 'Property' && node.nextSibling === null;
    return shorthand && source.slice(node.from, node.to) === name;
  });
  return read.length;
}

function unwrapped(node: SyntaxNode | undefined): SyntaxNode | undefined {
  let current = node;
  for (let round = 0; round < TAG_ATTRIBUTES_MAX && current?.name === 'ParenthesizedExpression'; round += 1) {
    current = children(current)[1];
  }
  return current;
}

function children(node: SyntaxNode): readonly SyntaxNode[] {
  const found: SyntaxNode[] = [];
  for (let child = node.firstChild; child !== null; child = child.nextSibling) {
    if (child.name !== 'LineComment' && child.name !== 'BlockComment') {
      found.push(child);
    }
  }
  return found;
}

function descendants(node: SyntaxNode): readonly SyntaxNode[] {
  const found: SyntaxNode[] = [];
  const cursor = node.cursor();
  while (cursor.next() && cursor.from < node.to) {
    found.push(cursor.node);
  }
  return found;
}

function hasError(node: SyntaxNode): boolean {
  return node.type.isError || descendants(node).some((part) => part.type.isError);
}
