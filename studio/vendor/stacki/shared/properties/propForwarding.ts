
import { assert } from '../core/assert';
import { LIMITS } from '../core/limits';
import { definedFields } from '../core/boundary';
import type { PropDefault, PropField } from './propSchema';

export const PROP_FORWARD_LIMITS = {
  hopsMax: 8,
  linksMax: 1024,
  inheritsMax: 8,
  componentNameCharsMax: LIMITS.tagNameCharsMax,
} as const;

export interface PropLink {
  readonly prop: string;
  readonly file: string;
  readonly target: string;
}

export type InheritedNames = { readonly kind: 'all'; readonly except: readonly string[] } | { readonly kind: 'only'; readonly names: readonly string[] };

export interface PropInheritance {
  readonly file: string;
  readonly names: InheritedNames;
}

export interface PropForwards {
  readonly vague: readonly string[];
  readonly links: readonly PropLink[];
  readonly inherits: readonly PropInheritance[];
}

export interface ForwardingComponent {
  readonly file: string;
  readonly name: string;
  readonly schema: readonly PropField[];
  readonly forwards: PropForwards | undefined;
}

type TypeKey =
  | 'type'
  | 'options'
  | 'numeric'
  | 'expressionOptions'
  | 'codeKind'
  | 'typeText'
  | 'valueType'
  | 'min'
  | 'max'
  | 'step'
  | 'minExclusive'
  | 'maxExclusive'
  | 'shape'
  | 'shapeIsList'
  | 'itemKind'
  | 'itemVariants'
  | 'format';
type TypePart = Pick<PropField, TypeKey>;
type OwnKey = 'name' | 'optional' | 'default' | 'defaultExpr' | 'computedDefault' | 'defaultAsset' | 'hint' | 'doc' | 'unions' | 'deprecated' | 'usage';
type OwnPart = Pick<PropField, OwnKey>;
type UncoveredKey = Exclude<keyof PropField, TypeKey | OwnKey | 'forwardedFrom'>;
const KEYS_COVERED: [UncoveredKey] extends [never] ? true : never = true;

export function resolveForwardedSchemas(components: readonly ForwardingComponent[]): ReadonlyMap<string, readonly PropField[]> {
  assert(components.length <= LIMITS.scanEntriesMax, 'resolveForwardedSchemas: components are bounded');
  assert(KEYS_COVERED, 'resolveForwardedSchemas: every field key is a type key or an own key');
  const byFile = new Map<string, ForwardingComponent>();
  for (const component of components) {
    if (!byFile.has(component.file)) {
      byFile.set(component.file, component);
    }
  }
  let current: ReadonlyMap<string, Resolved> = new Map(
    [...byFile.values()].map((component) => [component.file, { schema: component.schema, vague: new Set(component.forwards?.vague ?? []) }]),
  );
  for (let pass = 0; pass < PROP_FORWARD_LIMITS.hopsMax; pass++) {
    const next = new Map(current);
    let changed = false;
    for (const component of byFile.values()) {
      if (component.forwards === undefined) {
        continue;
      }
      const resolved = resolveOne(component, component.forwards, current, byFile);
      const previous = current.get(component.file);
      assert(previous !== undefined, 'resolveForwardedSchemas: every component has a previous pass');
      if (JSON.stringify(resolved.schema) !== JSON.stringify(previous.schema)) {
        changed = true;
      }
      next.set(component.file, resolved);
    }
    current = next;
    if (!changed) {
      break;
    }
  }
  const out = new Map<string, readonly PropField[]>([...current].map(([file, resolved]) => [file, resolved.schema]));
  assert(out.size === byFile.size, 'resolveForwardedSchemas: one schema per component');
  return out;
}

interface Resolved {
  readonly schema: readonly PropField[];
  readonly vague: ReadonlySet<string>;
}

interface Target {
  readonly field: PropField;
  readonly component: string;
}

function resolveOne(
  component: ForwardingComponent,
  forwards: PropForwards,
  previous: ReadonlyMap<string, Resolved>,
  byFile: ReadonlyMap<string, ForwardingComponent>,
): Resolved {
  const vague = new Set(forwards.vague);
  const own = new Set(component.schema.map((field) => field.name));
  const targets = new Map<string, Target[]>();
  const added: string[] = [];
  const addTarget = (name: string, target: Target | undefined) => {
    if (target === undefined) {
      return;
    }
    const list = targets.get(name) ?? [];
    list.push(target);
    targets.set(name, list);
  };
  for (const inheritance of forwards.inherits.slice(0, PROP_FORWARD_LIMITS.inheritsMax)) {
    const from = previous.get(inheritance.file);
    const name = targetName(byFile, inheritance.file);
    if (from === undefined || name === undefined || inheritance.file === component.file) {
      continue;
    }
    for (const field of from.schema) {
      if (!inherits(inheritance.names, field.name)) {
        continue;
      }
      if (!own.has(field.name) && !added.includes(field.name)) {
        added.push(field.name);
      }
      addTarget(field.name, preciseTarget(from, field, name));
    }
  }
  for (const link of forwards.links.slice(0, PROP_FORWARD_LIMITS.linksMax)) {
    const from = previous.get(link.file);
    const name = targetName(byFile, link.file);
    const field = from?.schema.find((candidate) => candidate.name === link.target);
    if (from === undefined || name === undefined || field === undefined || !vague.has(link.prop)) {
      continue;
    }
    addTarget(link.prop, preciseTarget(from, field, name));
  }
  const fields: PropField[] = [];
  let typedCount = 0;
  for (const field of component.schema) {
    const typed = vague.has(field.name) ? adopted(field, targets.get(field.name) ?? []) : undefined;
    if (typed !== undefined) {
      vague.delete(field.name);
      typedCount++;
    }
    fields.push(typed ?? field);
  }
  for (const name of added) {
    if (fields.length >= LIMITS.propSchemaFieldsMax) {
      break;
    }
    const list = targets.get(name) ?? [];
    const typed = adopted(undefined, list);
    const copied = typed ?? inheritedCopy(name, previous, forwards, byFile);
    if (copied === undefined) {
      continue;
    }
    if (typed === undefined) {
      vague.add(name);
    }
    fields.push(copied);
  }
  assert(fields.length >= component.schema.length, 'resolveOne: forwarding never drops a field');
  assert(new Set(fields.map((field) => field.name)).size === fields.length, 'resolveOne: field names stay unique');
  const untouched = typedCount === 0 && fields.length === component.schema.length;
  return { schema: untouched ? component.schema : fields, vague };
}

function targetName(byFile: ReadonlyMap<string, ForwardingComponent>, file: string): string | undefined {
  const name = byFile.get(file)?.name;
  if (name === undefined || name.length === 0 || name.length > PROP_FORWARD_LIMITS.componentNameCharsMax || /[\u0000-\u001f\u007f]/.test(name)) {
    return undefined;
  }
  return name;
}

function preciseTarget(from: Resolved, field: PropField, component: string): Target | undefined {
  if (from.vague.has(field.name)) {
    return undefined;
  }
  return { field, component: field.forwardedFrom ?? component };
}

function inheritedCopy(
  name: string,
  previous: ReadonlyMap<string, Resolved>,
  forwards: PropForwards,
  byFile: ReadonlyMap<string, ForwardingComponent>,
): PropField | undefined {
  for (const inheritance of forwards.inherits) {
    const field = previous.get(inheritance.file)?.schema.find((candidate) => candidate.name === name);
    if (field !== undefined && byFile.has(inheritance.file) && inherits(inheritance.names, name)) {
      return inheritedField(field);
    }
  }
  return undefined;
}

function inherits(names: InheritedNames, name: string): boolean {
  switch (names.kind) {
    case 'all':
      return !names.except.includes(name);
    case 'only':
      return names.names.includes(name);
    default: {
      const exhaustive: never = names;
      return exhaustive;
    }
  }
}

function adopted(field: PropField | undefined, targets: readonly Target[]): PropField | undefined {
  const first = targets[0];
  if (first === undefined) {
    return undefined;
  }
  const type = agreedType(targets.map((target) => typePart(target.field)));
  if (type === undefined) {
    return undefined;
  }
  const base: OwnPart = field === undefined ? { name: first.field.name, optional: targets.every((target) => target.field.optional) } : ownPart(field);
  const ownDefault = field?.default !== undefined;
  const shared = ownDefault ? undefined : agreedDefault(targets);
  const documentation = field?.doc ?? agreedText(targets.map((target) => target.field.doc));
  const hint = ownDefault || shared !== undefined ? field?.hint : (field?.hint ?? agreedText(targets.map((target) => target.field.hint)));
  const out: PropField = {
    ...base,
    ...type,
    ...(shared === undefined ? {} : { default: shared }),
    ...(documentation === undefined ? {} : { doc: documentation }),
    ...(hint === undefined ? {} : { hint }),
    forwardedFrom: first.component,
  };
  assert(out.name === (field?.name ?? first.field.name), 'adopted: the prop keeps its name');
  assert(out.forwardedFrom !== undefined, 'adopted: a typed prop says where its type is from');
  return out;
}

function typePart(field: PropField): TypePart {
  const part: TypePart = {
    type: field.type,
    ...definedFields({
      options: field.options,
      numeric: field.numeric,
      expressionOptions: field.expressionOptions,
      codeKind: field.codeKind,
      typeText: field.typeText,
      valueType: field.valueType,
      min: field.min,
      max: field.max,
      step: field.step,
      minExclusive: field.minExclusive,
      maxExclusive: field.maxExclusive,
      shape: field.shape,
      shapeIsList: field.shapeIsList,
      itemKind: field.itemKind,
      itemVariants: field.itemVariants,
      format: field.format,
    }),
  };
  assert(part.type === field.type, 'typePart: the type is kept');
  return part;
}

function agreedType(parts: readonly TypePart[]): TypePart | undefined {
  const first = parts[0];
  assert(first !== undefined, 'agreedType: there is a target');
  const text = JSON.stringify(first);
  if (parts.every((part) => JSON.stringify(part) === text)) {
    return first;
  }
  if (!parts.every((part) => part.type === 'enum' && part.numeric === first.numeric)) {
    return undefined;
  }
  const options = (first.options ?? []).filter((option) => parts.every((part) => part.options?.includes(option) === true));
  if (options.length < 2) {
    return undefined;
  }
  const written = (first.expressionOptions ?? []).filter((option) => options.includes(option));
  return {
    type: 'enum',
    options,
    ...(first.numeric === true ? { numeric: true } : {}),
    ...(written.length > 0 ? { expressionOptions: written } : {}),
  };
}

function agreedText(texts: readonly (string | undefined)[]): string | undefined {
  const first = texts[0];
  return first !== undefined && texts.every((text) => text === first) ? first : undefined;
}

function agreedDefault(targets: readonly Target[]): PropDefault | undefined {
  const values = targets.map((target) => (target.field.defaultExpr === true ? undefined : target.field.default));
  const first = values[0];
  return first !== undefined && values.every((value) => value === first) ? first : undefined;
}

function ownPart(field: PropField): OwnPart {
  const part: OwnPart = {
    name: field.name,
    optional: field.optional,
    ...definedFields({
      defaultExpr: field.defaultExpr,
      computedDefault: field.computedDefault,
      defaultAsset: field.defaultAsset,
      hint: field.hint,
      doc: field.doc,
      unions: field.unions,
      deprecated: field.deprecated,
      usage: field.usage,
    }),
    ...('default' in field ? { default: field.default } : {}),
  };
  assert(part.name === field.name, 'ownPart: the prop keeps its name');
  return part;
}

function inheritedField(field: PropField): PropField {
  const literal = field.defaultExpr === true ? undefined : field.default;
  const out: PropField = {
    name: field.name,
    optional: field.optional,
    ...typePart(field),
    ...definedFields({ default: literal, hint: field.hint, doc: field.doc, deprecated: field.deprecated }),
  };
  assert(out.type === field.type, 'inheritedField: the type is kept');
  return out;
}
