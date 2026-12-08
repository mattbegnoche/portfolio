import { useRef } from 'react';
import { RangeSetBuilder, type Extension } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, highlightActiveLine, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { assert } from '../../shared/core/assert';
import CodeEditor from './CodeEditor';
import './richText.css';

export const RAW_CODE_LIMITS = {
  hangCharsMax: 24,
  linesPerPassMax: 10_000,
} as const;

export function usesWindowsLineEndings(text: string): boolean {
  return text.includes('\r\n') && !/(^|[^\r])\n/.test(text);
}

export function withLineEndings(text: string, options: { readonly windows: boolean }): string {
  assert(!text.includes('\r\n'), 'The editor breaks lines with a newline alone');
  return options.windows ? text.replaceAll('\n', '\r\n') : text;
}

export interface CodeEdges {
  readonly lead: string;
  readonly core: string;
  readonly trail: string;
}

export function codeEdges(text: string): CodeEdges {
  const lead = /^(?:\r?\n)*/.exec(text)?.[0] ?? '';
  const rest = text.slice(lead.length);
  const trail = /(?:\r?\n)*$/.exec(rest)?.[0] ?? '';
  const core = rest.slice(0, rest.length - trail.length);
  assert(lead + core + trail === text, 'The edges and the core are the whole content');
  assert(core === '' || (!core.startsWith('\n') && !core.endsWith('\n')), 'The core neither starts nor ends on a line break');
  return { lead, core, trail };
}

export function withEdges(core: string, edges: Pick<CodeEdges, 'lead' | 'trail'>): string {
  return core === '' ? '' : edges.lead + core + edges.trail;
}

export function hangingIndentChars(text: string): number {
  const marker = /^[ \t]*(?:[-*+][ \t]+|\d{1,9}[.)][ \t]+|>[ \t]?)?/.exec(text)?.[0] ?? '';
  assert(text.startsWith(marker), 'The marker opens the line');
  return marker.length === text.length ? 0 : Math.min(marker.length, RAW_CODE_LIMITS.hangCharsMax);
}

export default function RawCodeView(props: {
  readonly value: string;
  readonly language: 'markdown' | 'html' | 'json' | 'yaml';
  readonly onChange: (value: string) => void;
}) {
  const windows = useRef(usesWindowsLineEndings(props.value));
  const edges = useRef(codeEdges(props.value));
  const opened = edges.current;
  const inside = props.value.startsWith(opened.lead) && props.value.endsWith(opened.trail) && props.value.length >= opened.lead.length + opened.trail.length;
  if (!inside) {
    edges.current = codeEdges(props.value);
  }
  const { lead, trail } = edges.current;
  const core = props.value.slice(lead.length, props.value.length - trail.length);
  assert(lead + core + trail === props.value, 'What is shown sits between the edges');
  return (
    <div className="html-source rich-raw-code">
      <CodeEditor
        value={core.replaceAll('\r\n', '\n')}
        language={props.language}
        indentation="spaces"
        chrome="minimal"
        extensions={FIELD_EXTENSIONS}
        onChange={(text: string) => props.onChange(withEdges(withLineEndings(text, { windows: windows.current }), edges.current))}
      />
    </div>
  );
}

const hangingIndent = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = hangingDecorations(view);
    }
    update(update: ViewUpdate): void {
      if (update.docChanged || update.viewportChanged) {
        this.decorations = hangingDecorations(update.view);
      }
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

const hangingLines = new Map<number, Decoration>();
function hangingLine(chars: number): Decoration {
  const known = hangingLines.get(chars);
  if (known !== undefined) {
    return known;
  }
  const made = Decoration.line({ attributes: { style: `padding-left: calc(16px + ${chars}ch); text-indent: -${chars}ch` } });
  hangingLines.set(chars, made);
  assert(hangingLines.size <= RAW_CODE_LIMITS.hangCharsMax + 1, 'One decoration per indent width');
  return made;
}

function hangingDecorations(view: EditorView): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  let lines = 0;
  for (const { from, to } of view.visibleRanges) {
    for (let position = from; position <= to;) {
      const line = view.state.doc.lineAt(position);
      lines += 1;
      assert(lines <= RAW_CODE_LIMITS.linesPerPassMax, 'A viewport pass decorates a bounded number of lines');
      const chars = hangingIndentChars(line.text);
      if (chars > 0) {
        builder.add(line.from, line.from, hangingLine(chars));
      }
      position = line.to + 1;
    }
  }
  return builder.finish();
}

const FIELD_EXTENSIONS: Extension = [EditorView.lineWrapping, highlightActiveLine(), hangingIndent];
