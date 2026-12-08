import { assert } from '../core/assert';
import { boolean, list, object, optional, record, text } from '../core/boundary';
import { PLATFORM_LIMITS } from '../core/limits';
import { err, ok, type Result } from '../core/result';
import {
  heldDefaults,
  isStaticMarkup,
  mergeDefaultValues,
  parseHeldDefaults,
  parseWrittenTag,
  writtenTag,
  type HeldDefaults,
  type WrittenTag,
} from './componentDefaultValues';

export const COMPONENT_DEFAULTS_FILE = '.stacki/components.json';
export const RECIPE_WALK_LIMITS = {
  depthMax: PLATFORM_LIMITS.arrayLengthMax,
} as const satisfies Record<string, number>;

export type DefaultValue = string | number | boolean;
export interface ComponentRecipe extends HeldDefaults {
  readonly props?: Readonly<Record<string, DefaultValue>>;
  readonly text?: string;
  readonly children?: readonly RecipeChild[];
}
export interface ComponentChild extends ComponentRecipe {
  readonly component: string;
  readonly inherit?: false;
}
export interface ElementChild extends ComponentRecipe, WrittenTag {
  readonly element: string;
}
export interface LiteralChild {
  readonly literal: string;
  readonly verbatim?: string;
}
export type RecipeChild = ComponentChild | ElementChild | LiteralChild;
export const EDITING_SETTINGS = ['lineBreaks', 'richText'] as const;
export type EditingSetting = (typeof EDITING_SETTINGS)[number];
export type EditingSettings = { readonly [Setting in EditingSetting]?: true };
export type EditingField = string;
export const DEFAULT_SLOT_FIELD = 'slot:default';
export type OwnerRecipe = ComponentRecipe & { readonly editing?: Readonly<Record<EditingField, EditingSettings>> };
export interface ComponentDefaults {
  readonly version: 1;
  readonly components: Readonly<Record<string, OwnerRecipe>>;
}
export interface DefaultComponent {
  readonly importPath?: string;
  readonly file: string;
  readonly name: string;
  readonly props: readonly string[];
  readonly slots: readonly string[];
  readonly slotText: boolean;
  readonly setHtml?: boolean;
  readonly htmlProps?: readonly string[];
}
export interface DefaultsSnapshot {
  readonly source?: string;
  readonly missingAssets?: readonly string[];
  readonly config: ComponentDefaults;
  readonly catalog: readonly DefaultComponent[];
}

export function componentFile(input: unknown): string {
  const value = text(input);
  if (value.length > 500 || !/^(src\/|node_modules\/(?:@[\w.-]+\/)?[\w.-]+\/)[\w./ -]+\.astro$/.test(value)) {
    throw new Error('Component defaults: expected a project-relative component .astro path');
  }
  if (value.split('/').some((part) => part.startsWith('.') || part === '')) {
    throw new Error('Component defaults: invalid path segment');
  }
  return value;
}

export function parseComponentDefaults(input: unknown): ComponentDefaults {
  const value = record(input);
  if (value['version'] !== 1) {
    throw new Error('Component defaults: unsupported version');
  }
  const entries = Object.entries(record(value['components']));
  const components = Object.fromEntries(
    entries.map(([file, recipe]) => [componentFile(file), { ...parseRecipe(recipe, 0), ...parseEditing(record(recipe)['editing']) }]),
  );
  assert(Object.keys(components).length === entries.length, 'Recipe parsing preserves every owner');
  return { version: 1, components };
}

export function editingField(input: unknown): EditingField {
  const value = text(input);
  if (!/^(?:[A-Za-z_$][\w$]{0,99}|slot:[\w-]{1,100})$/.test(value)) {
    throw new Error('Component defaults: an editing field is a prop name or slot:<name>');
  }
  return value;
}

function parseEditing(input: unknown): Pick<OwnerRecipe, 'editing'> {
  if (input === undefined) {
    return {};
  }
  const entries = Object.entries(record(input));
  const editing = Object.fromEntries(entries.map(([field, settings]) => [editingField(field), parseEditingSettings(record(settings))]));
  assert(Object.keys(editing).length === entries.length, 'Each editing field is read once');
  return { editing };
}

function parseEditingSettings(value: Readonly<Record<string, unknown>>): EditingSettings {
  const settings: { [Setting in EditingSetting]?: true } = {};
  for (const setting of EDITING_SETTINGS) {
    const stored = value[setting];
    if (stored === undefined) {
      continue;
    }
    if (stored !== true) {
      throw new Error(`Component defaults: ${setting} is true or left out`);
    }
    settings[setting] = true;
  }
  assert(Object.keys(settings).length <= EDITING_SETTINGS.length, 'Each editing setting is read once');
  return settings;
}

export function editingOffered(component: Pick<DefaultComponent, 'slots' | 'slotText' | 'htmlProps'>, field: EditingField): readonly EditingSetting[] {
  if (field.startsWith('slot:')) {
    const slot = field.slice('slot:'.length);
    if (!component.slots.includes(slot)) {
      return [];
    }
    return slot === 'default' && component.slotText ? ['lineBreaks'] : ['lineBreaks', 'richText'];
  }
  return (component.htmlProps ?? []).includes(field) ? ['lineBreaks', 'richText'] : [];
}

export function fieldEditing(config: ComponentDefaults, file: string, field: EditingField): EditingSettings {
  return config.components[file]?.editing?.[field] ?? {};
}

export function effectiveEditing(config: ComponentDefaults, component: DefaultComponent, field: EditingField): EditingSettings {
  const offered = editingOffered(component, field);
  const stored = fieldEditing(config, component.file, field);
  return Object.fromEntries(EDITING_SETTINGS.flatMap((setting) => (stored[setting] === true && offered.includes(setting) ? [[setting, true] as const] : [])));
}

export function withFieldEditing(
  config: ComponentDefaults,
  target: { readonly file: string; readonly field: EditingField },
  change: { readonly setting: EditingSetting; readonly state: 'on' | 'off' },
): ComponentDefaults {
  const owner = componentFile(target.file);
  const field = editingField(target.field);
  const existing: OwnerRecipe = config.components[owner] ?? {};
  const settings: EditingSettings = Object.fromEntries(Object.entries(existing.editing?.[field] ?? {}).filter(([key]) => key !== change.setting));
  const nextSettings: EditingSettings = change.state === 'on' ? { ...settings, [change.setting]: true } : settings;
  const fields = Object.fromEntries(Object.entries(existing.editing ?? {}).filter(([key]) => key !== field));
  const editing = Object.keys(nextSettings).length === 0 ? fields : { ...fields, [field]: nextSettings };
  const recipe: OwnerRecipe = withoutEditing(existing);
  const next: OwnerRecipe = Object.keys(editing).length === 0 ? recipe : { ...recipe, editing };
  assert(Object.keys(editing).length <= Object.keys(existing.editing ?? {}).length + 1, 'A toggle adds at most one field');
  const others = Object.entries(config.components).filter(([key]) => key !== owner);
  const dropped = Object.keys(next).length === 0 && config.components[owner] !== undefined && Object.keys(existing).every((key) => key === 'editing');
  const result: ComponentDefaults = { version: 1, components: Object.fromEntries(keepOrder(config, dropped ? others : [...others, [owner, next] as const])) };
  assert((result.components[owner]?.editing?.[field]?.[change.setting] === true) === (change.state === 'on'), 'The setting reads back as it was set');
  return result;
}

export function withEditingFieldMoved(config: ComponentDefaults, file: string, from: EditingField, to: EditingField | undefined): ComponentDefaults {
  const recipe = config.components[file];
  const moved = recipe?.editing?.[from];
  if (recipe?.editing === undefined || moved === undefined) {
    return config;
  }
  const rest = Object.fromEntries(Object.entries(recipe.editing).filter(([key]) => key !== from));
  const editing = to === undefined ? rest : { ...rest, [editingField(to)]: moved };
  const plain = withoutEditing(recipe);
  const next: OwnerRecipe = Object.keys(editing).length === 0 ? plain : { ...plain, editing };
  return { version: 1, components: { ...config.components, [file]: next } };
}

function withoutEditing(recipe: OwnerRecipe): OwnerRecipe {
  return Object.fromEntries(Object.entries(recipe).filter(([key]) => key !== 'editing'));
}

function keepOrder(config: ComponentDefaults, entries: readonly (readonly [string, OwnerRecipe])[]): readonly (readonly [string, OwnerRecipe])[] {
  const order = Object.keys(config.components);
  const rank = (key: string) => {
    const index = order.indexOf(key);
    return index === -1 ? order.length : index;
  };
  return [...entries].sort((left, right) => rank(left[0]) - rank(right[0]));
}

export function parseDefaultsSource(source: string): Result<ComponentDefaults> {
  assert(source.length <= PLATFORM_LIMITS.stringUnitsMax, 'A JavaScript string never exceeds the platform string ceiling');
  try {
    const input: unknown = JSON.parse(source);
    return ok(parseComponentDefaults(input));
  } catch (error: unknown) {
    return err({
      code: 'invalid-defaults',
      message: error instanceof Error ? error.message : 'Invalid component defaults',
    });
  }
}

export const parseDefaultComponent = object({
  importPath: optional(text),
  file: componentFile,
  name: text,
  props: list(text),
  slots: list(text),
  slotText: boolean,
  setHtml: optional(boolean),
  htmlProps: optional(list(text)),
});
export const parseDefaultsSnapshot = object({
  source: optional(text),
  config: parseComponentDefaults,
  catalog: list(parseDefaultComponent),
});
export const parseDefaultsSave = object({
  source: optional(text),
  config: parseComponentDefaults,
});

export function defaultValue(input: unknown): DefaultValue {
  if (typeof input === 'boolean') {
    return input;
  }
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) {
      throw new Error('Default number must be finite');
    }
    return input;
  }
  return text(input);
}

function parseRecipe(input: unknown, depth: number): ComponentRecipe {
  assert(depth >= 0, 'Recipe depth counts from the owner');
  assert(depth <= RECIPE_WALK_LIMITS.depthMax, 'Each recipe level holds a stored node');
  const value = record(input);
  const props = value['props'];
  const content = value['text'];
  const children = value['children'];
  if (content !== undefined && children !== undefined) {
    throw new Error('Choose text or children for a recipe, not both');
  }
  const parsedProps = props === undefined ? {} : parseRecipeProps(props);
  return {
    ...(props === undefined ? {} : { props: parsedProps }),
    ...parseHeldDefaults(value, parsedProps),
    ...(content === undefined ? {} : { text: parseRecipeText(content) }),
    ...(children === undefined ? {} : { children: parseRecipeChildren(children, depth) }),
  };
}

function parseRecipeText(input: unknown): string {
  const value = defaultValue(input);
  if (typeof value !== 'string') {
    throw new Error('Default text must be a string');
  }
  return value;
}

function parseLiteralChild(value: Readonly<Record<string, unknown>>): LiteralChild {
  const literal = parseRecipeText(value['literal']);
  if (value['verbatim'] === undefined) {
    return { literal };
  }
  const verbatim = parseRecipeText(value['verbatim']);
  if (literal !== '' || !isStaticMarkup(verbatim)) {
    throw new Error('Verbatim default markup is a comment or static braces, in place of text');
  }
  return { literal, verbatim };
}

function parseRecipeProps(input: unknown): Readonly<Record<string, DefaultValue>> {
  const entries = Object.entries(record(input));
  return Object.fromEntries(
    entries.map(([name, value]) => {
      if (!/^[A-Za-z_][\w:-]{0,99}$/.test(name)) {
        throw new Error('Invalid default prop name');
      }
      return [name, defaultValue(value)];
    }),
  );
}

function parseRecipeChildren(input: unknown, depth: number): readonly RecipeChild[] {
  const values = list(record)(input);
  return values.map((value) => {
    const kinds = ['literal', 'element', 'component'].filter((key) => value[key] !== undefined);
    if (kinds.length !== 1) {
      throw new Error('A default child must name exactly one component, element, or literal');
    }
    if (value['literal'] !== undefined) {
      return parseLiteralChild(value);
    }
    const recipe = parseRecipe(value, depth + 1);
    if (value['element'] !== undefined) {
      const element = text(value['element']);
      if (!/^[a-z][a-z0-9-]{0,99}$/.test(element)) {
        throw new Error('Invalid default HTML element');
      }
      return { element, ...parseWrittenTag(value), ...recipe };
    }
    if (value['inherit'] !== undefined && value['inherit'] !== false) {
      throw new Error('Captured child defaults use inherit: false');
    }
    return {
      component: componentFile(value['component']),
      ...recipe,
      ...(value['inherit'] === false ? { inherit: false as const } : {}),
    };
  });
}

type Content =
  { readonly kind: 'empty' } | { readonly kind: 'text'; readonly text: string } | { readonly kind: 'children'; readonly children: readonly ResolvedNode[] };

export interface ResolvedContent extends HeldDefaults {
  readonly props: Readonly<Record<string, DefaultValue>>;
  readonly content: Content;
}
export interface ResolvedRecipe extends ResolvedContent {
  readonly component: string;
}
export type ResolvedNode = ResolvedRecipe | (ResolvedContent & WrittenTag & { readonly element: string }) | LiteralChild;

export interface ResolvedRecipeTree {
  readonly recipe: ResolvedRecipe;
  readonly nodes: number;
  readonly depth: number;
}

export function resolveComponentRecipe(file: string, config: ComponentDefaults, catalog: readonly DefaultComponent[]): Result<ResolvedRecipe> {
  const resolved = resolveComponentRecipeTree(file, config, catalog);
  return resolved.ok ? ok(resolved.value.recipe) : resolved;
}

export function resolveComponentRecipeTree(file: string, config: ComponentDefaults, catalog: readonly DefaultComponent[]): Result<ResolvedRecipeTree> {
  return recipeResolver(config, catalog)(file);
}

interface Sized<T> {
  readonly value: T;
  readonly nodes: number;
  readonly branches: number;
  readonly depth: number;
}
type RecipeOverride = ComponentRecipe & { readonly inherit?: false };
type Placement = (child: ResolvedNode) => string | undefined;

const SIZED_EMPTY: Sized<Content> = { value: { kind: 'empty' }, nodes: 0, branches: 0, depth: 0 };

function recipeResolver(config: ComponentDefaults, catalog: readonly DefaultComponent[]): (file: string) => Result<ResolvedRecipeTree> {
  assert(config.version === 1, 'Resolver supports recipe version 1');
  const components = new Map(catalog.map((item) => [item.file, item] as const));
  assert(components.size === catalog.length, 'Each component path has one catalog entry');
  const storedNodes = storedRecipeNodes(config);
  const owned = new Map<string, Result<Sized<Content>>>();
  const open: string[] = [];

  const ownContent = (target: string, component: DefaultComponent, depth: number): Result<Sized<Content>> => {
    const known = owned.get(target);
    if (known !== undefined) {
      return known;
    }
    const at = open.indexOf(target);
    if (at !== -1) {
      const path = [...open.slice(at), target].join(' → ');
      return err({ code: 'recipe-cycle', message: `Default children form a cycle at ${target}: ${path}.` });
    }
    open.push(target);
    const content = componentContent(target, component, config.components[target] ?? {}, depth);
    const closed = open.pop();
    assert(closed === target, 'Recipes close in the order they opened');
    owned.set(target, content);
    return content;
  };

  const componentContent = (target: string, component: DefaultComponent, recipe: ComponentRecipe, depth: number): Result<Sized<Content>> => {
    if (recipe.text !== undefined) {
      if (component.slots.includes('default')) {
        return ok({ value: { kind: 'text', text: recipe.text }, nodes: 0, branches: 0, depth: 0 });
      }
      return err({ code: 'missing-slot', message: `${target} has no default slot for text.` });
    }
    if (recipe.children === undefined) {
      return ok(SIZED_EMPTY);
    }
    return resolveChildren(recipe.children, depth, (child) => slotMissing(target, component, child));
  };

  const resolveChildren = (recipes: readonly RecipeChild[], depth: number, placement: Placement): Result<Sized<Content>> => {
    const children: ResolvedNode[] = [];
    let nodes = 0;
    let branches = 0;
    let deepest = 0;
    for (const recipe of recipes) {
      const child = resolveChild(recipe, depth + 1);
      if (!child.ok) {
        return child;
      }
      const message = placement(child.value.value);
      if (message !== undefined) {
        return err({ code: 'missing-slot', message });
      }
      children.push(child.value.value);
      nodes += child.value.nodes;
      branches += child.value.branches;
      deepest = Math.max(deepest, child.value.depth);
      if (branches > PLATFORM_LIMITS.stringUnitsMax) {
        return tooLarge();
      }
    }
    assert(children.length === recipes.length, 'Every requested child was resolved');
    assert(nodes >= children.length, 'Each child counts itself');
    return ok({ value: { kind: 'children', children }, nodes, branches, depth: deepest });
  };

  const resolveChild = (child: RecipeChild, depth: number): Result<Sized<ResolvedNode>> => {
    if ('component' in child) {
      return resolveTarget(child.component, child, depth);
    }
    if ('literal' in child) {
      return ok({ value: child, nodes: 1, branches: 0, depth: 1 });
    }
    const values = { element: child.element, ...writtenTag(child), props: child.props ?? {}, ...heldDefaults(child) };
    const content = elementContent(child, depth);
    return content.ok ? ok(sizedBranch({ ...values, content: content.value.value }, content.value)) : content;
  };

  const elementContent = (recipe: ElementChild, depth: number): Result<Sized<Content>> => {
    if (recipe.text !== undefined) {
      return ok({ value: { kind: 'text', text: recipe.text }, nodes: 0, branches: 0, depth: 0 });
    }
    if (recipe.children === undefined) {
      return ok(SIZED_EMPTY);
    }
    return resolveChildren(recipe.children, depth, () => undefined);
  };

  const resolveTarget = (target: string, override: RecipeOverride, depth: number): Result<Sized<ResolvedRecipe>> => {
    assert(depth <= RECIPE_WALK_LIMITS.depthMax, 'Each resolver level holds a stored node');
    assert(depth <= storedNodes, 'Each resolver level enters a different stored node');
    const component = components.get(target);
    if (component === undefined) {
      return err({ code: 'missing-component', message: `Component defaults reference ${target}.` });
    }
    const base = override.inherit === false ? {} : (config.components[target] ?? {});
    const recipe = recipeOverride(base, override);
    const values = { component: target, props: recipe.props ?? {}, ...heldDefaults(recipe) };
    const inherited = override.inherit !== false && override.text === undefined && override.children === undefined;
    const content = inherited ? ownContent(target, component, depth) : componentContent(target, component, recipe, depth);
    return content.ok ? ok(sizedBranch({ ...values, content: content.value.value }, content.value)) : content;
  };

  return (file) => {
    assert(open.length === 0, 'A resolution starts with no recipe open');
    const root = resolveTarget(file, {}, 0);
    assert(open.length === 0, 'A resolution closes every recipe it opened');
    if (!root.ok) {
      return root;
    }
    assert(root.value.nodes >= 1, 'The expanded tree holds its root');
    assert(root.value.depth >= 1, 'The expanded tree has its root level');
    return ok({ recipe: root.value.value, nodes: root.value.nodes, depth: root.value.depth });
  };
}

function slotMissing(target: string, component: DefaultComponent, child: ResolvedNode): string | undefined {
  if ('literal' in child) {
    if (child.literal.trim() === '' || component.slots.includes('default')) {
      return undefined;
    }
    return `${target} has no slot "default".`;
  }
  const slot = child.props['slot'] ?? 'default';
  if (typeof slot === 'string') {
    if (component.slots.includes(slot)) {
      return undefined;
    }
  }
  return `${target} has no slot "${String(slot)}".`;
}

function sizedBranch<T>(value: T, content: Sized<Content>): Sized<T> {
  return { value, nodes: content.nodes + 1, branches: content.branches + 1, depth: content.depth + 1 };
}

function tooLarge(): Result<never> {
  return err({
    code: 'recipe-too-large',
    message: 'Default children expand to more elements than one file can hold: a recipe inserts another too many times over.',
  });
}

function storedRecipeNodes(config: ComponentDefaults): number {
  const pending: ComponentRecipe[] = Object.values(config.components);
  let count = 0;
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    count += 1;
    for (const child of next.children ?? []) {
      if ('literal' in child) {
        count += 1;
      } else {
        pending.push(child);
      }
    }
  }
  assert(pending.length === 0, 'Every stored node was counted');
  assert(count >= Object.keys(config.components).length, 'Each owner counts its own recipe');
  return count;
}

function recipeOverride(base: ComponentRecipe, override: ComponentRecipe): ComponentRecipe {
  const values = mergeDefaultValues(base, override);
  if (override.text !== undefined) {
    return { ...values, text: override.text };
  }
  if (override.children !== undefined) {
    return { ...values, children: override.children };
  }
  return {
    ...(base.text === undefined ? {} : { text: base.text }),
    ...(base.children === undefined ? {} : { children: base.children }),
    ...values,
  };
}

export function defaultsIssues(config: ComponentDefaults, catalog: readonly DefaultComponent[]): readonly string[] {
  assert(config.version === 1, 'Diagnostics use the current recipe version');
  const resolve = recipeResolver(config, catalog);
  const components = new Map(catalog.map((entry) => [entry.file, entry] as const));
  const issues = Object.keys(config.components).flatMap((file) => {
    const result = resolve(file);
    const component = components.get(file);
    const ignored = Object.entries(config.components[file]?.editing ?? {}).flatMap(([field, settings]) =>
      EDITING_SETTINGS.filter((setting) => settings[setting] === true && component !== undefined && !editingOffered(component, field).includes(setting)).map(
        (setting) => `${file} has ${setting} on for ${field}, which cannot take it (no such slot, or not a set:html prop); it is ignored.`,
      ),
    );
    return [...(result.ok ? [] : [result.error.message]), ...ignored];
  });
  assert(components.size === catalog.length, 'Diagnostics read one catalog entry per component');
  return issues;
}

export function relinkDefaults(config: ComponentDefaults, from: string, to: string): Result<ComponentDefaults> {
  assert(config.version === 1, 'Relink only changes the current recipe format');
  if (from !== to && config.components[to] !== undefined) {
    return err({
      code: 'duplicate-defaults',
      message: 'The target already has component defaults.',
    });
  }
  const rename = (recipe: ComponentRecipe, depth: number): ComponentRecipe => {
    assert(depth <= RECIPE_WALK_LIMITS.depthMax, 'Relink follows the stored nesting');
    return {
      ...recipe,
      ...(recipe.children === undefined
        ? {}
        : {
            children: recipe.children.map((child) => ({
              ...('literal' in child
                ? child
                : {
                    ...rename(child, depth + 1),
                    ...('component' in child ? { component: child.component === from ? to : child.component } : { element: child.element }),
                  }),
            })),
          }),
    };
  };
  return ok({
    version: 1,
    components: Object.fromEntries(Object.entries(config.components).map(([file, recipe]) => [file === from ? to : file, rename(recipe, 0)])),
  });
}
