import type { RenameProblem } from '../variableRename';

export interface Span {
  readonly from: number;
  readonly to: number;
}

export type ImportGroup = 'asset' | 'component' | 'code' | 'data' | 'content' | 'style' | 'package' | 'astro';

export type ImportSection = 'assets' | 'components' | 'files';

export type ImportBindingKind = 'default' | 'namespace' | 'named';

export interface ImportBinding {
  readonly local: string;
  readonly kind: ImportBindingKind;
  readonly imported: string;
  readonly typeOnly: boolean;
}

export interface ManagedImport {
  readonly order: number;
  readonly group: ImportGroup;
  readonly spec: string;
  readonly specSpan: Span;
  readonly quote: '"' | "'";
  readonly bindings: readonly ImportBinding[];
  readonly typeOnly: boolean;
  readonly attributes: string | undefined;
  readonly statement: Span;
  readonly text: string;
}

export type StaticValue =
  | { readonly kind: 'string'; readonly value: string; readonly quote: '"' | "'" | '`'; readonly span: Span }
  | { readonly kind: 'number'; readonly value: number; readonly span: Span }
  | { readonly kind: 'boolean'; readonly value: boolean; readonly span: Span }
  | { readonly kind: 'null'; readonly span: Span }
  | { readonly kind: 'reference'; readonly name: string; readonly span: Span }
  | { readonly kind: 'expression'; readonly text: string; readonly span: Span }
  | {
      readonly kind: 'array';
      readonly items: readonly StaticValue[];
      readonly span: Span;
      readonly multiline: boolean;
      readonly trailingComma: boolean;
    }
  | {
      readonly kind: 'object';
      readonly fields: readonly StaticField[];
      readonly span: Span;
      readonly multiline: boolean;
      readonly trailingComma: boolean;
    };

export interface StaticField {
  readonly key: string;
  readonly keyQuote: '"' | "'" | undefined;
  readonly value: StaticValue;
}

export type CodeReason = 'call' | 'await' | 'spread' | 'template' | 'expression' | 'deep' | 'large' | 'none' | 'destructured' | 'shared';

export type VariableValue = { readonly kind: 'data'; readonly value: StaticValue } | { readonly kind: 'code'; readonly reason: CodeReason };

export interface ManagedVariable {
  readonly name: string;
  readonly keyword: 'const' | 'let' | 'var';
  readonly statement: Span;
  readonly text: string;
  readonly valueSpan: Span | undefined;
  readonly value: VariableValue;
  readonly shared: boolean;
}

export interface TopStatement {
  readonly kind: 'import' | 'declaration' | 'function' | 'other';
  readonly span: Span;
  readonly declares: readonly string[];
  readonly reads: readonly string[];
}

export interface Usage {
  readonly name: string;
  readonly span: Span;
  readonly line: number;
  readonly place: 'frontmatter' | 'template';
  readonly form: 'read' | 'tag';
  readonly nodeId: string | undefined;
  readonly excerpt: string;
}

export interface FrontmatterInventory {
  readonly frontmatter: Span | undefined;
  readonly valid: boolean;
  readonly imports: readonly ManagedImport[];
  readonly variables: readonly ManagedVariable[];
  readonly statements: readonly TopStatement[];
  readonly importsOmitted: number;
  readonly variablesOmitted: number;
  readonly usages: ReadonlyMap<string, readonly Usage[]>;
  readonly usageCounts: ReadonlyMap<string, number>;
  readonly codeTags: ReadonlySet<string>;
}

export type ManagerProblem =
  | { readonly code: 'invalid-name'; readonly name: string }
  | { readonly code: 'reserved-word'; readonly name: string }
  | { readonly code: 'name-taken'; readonly name: string }
  | { readonly code: 'tag-name-case'; readonly name: string }
  | { readonly code: 'rename-refused'; readonly problem: RenameProblem }
  | { readonly code: 'frontmatter-invalid' }
  | { readonly code: 'not-found' }
  | { readonly code: 'uses-in-code'; readonly name: string; readonly lines: readonly number[] }
  | { readonly code: 'order-dependency'; readonly reader: string; readonly read: string }
  | { readonly code: 'shared-declaration'; readonly name: string }
  | { readonly code: 'not-data'; readonly name: string }
  | { readonly code: 'not-an-asset'; readonly path: string }
  | { readonly code: 'same-source' }
  | { readonly code: 'guard-frontmatter' }
  | { readonly code: 'guard-dangling'; readonly name: string }
  | { readonly code: 'guard-fence' }
  | { readonly code: 'no-change' };

export type ManagerPlan = { readonly ok: true; readonly changes: readonly TextChange[] } | { readonly ok: false; readonly problem: ManagerProblem };

export interface TextChange {
  readonly from: number;
  readonly to: number;
  readonly text: string;
}
