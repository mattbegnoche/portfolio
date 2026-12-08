import { useCallback, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type MutableRefObject } from 'react';
import { assert } from '../../shared/core/assert';
import { HTML_BLOCK_CLASS, importCount, KEPT_CLASS, MDX_COMPONENT_CLASS, MDX_IMPORTS_CLASS, MDX_INLINE_COMPONENT_CLASS } from '../../shared/page/markdownRead';
import type { ScanComponent } from '../../shared/properties/projectScan';
import { useTranslate } from '../lib/i18n/useTranslate';
import Dropdown from './Dropdown';
import { reportActionToast } from './errorNotices';
import { customHeading, headingIds, HEADING_SLUG_LIMITS, type HeadingId } from './headingSlug';
import { ChevronRightIcon } from './Icons';
import { MdxComponentCard } from './MdxComponentCard';
import { MdxComponentsContext } from './mdxComponents';
import { MdxComponentPicker } from './MdxComponentPicker';
import Popup from './Popup';
import { importLine, importsName } from './mdxComponentSource';
import { sizeCoveredBlocks, unsizeCoveredBlocks } from './richBlockSizes';
import { blockLanguage, codeLanguageChoices, languageIdOf, PLAIN_LANGUAGE, setBlockLanguage } from './richCodeLanguages';
import { blockText, paintCodeBlocks, unpaintCodeBlocks } from './richCodePaint';
import { insertBlock } from './richTextCommands';
import type { RichCapabilities } from './richTextFormat';
import { RichHtmlPreview } from './RichHtmlPreview';
import { CopyLinkIcon } from './richTextIcons';

export const RICH_BODY_LIMITS = {
  blocksMax: 100,
} as const;

export interface RichBody {
  readonly capabilities: RichCapabilities;
  readonly folder?: string | undefined;
  readonly pageURL?: string | undefined;
}

interface Box {
  readonly top: number;
  readonly left: number;
  readonly width: number;
  readonly height: number;
}

interface Cover {
  readonly kind: 'html' | 'component' | 'imports';
  readonly block: HTMLElement;
  readonly index: number;
  readonly box: Box;
  readonly source: string;
}

interface Layout {
  readonly frame: Box;
  readonly code: readonly { readonly block: HTMLElement; readonly box: Box; readonly language: string }[];
  readonly covers: readonly Cover[];
}

const NO_LAYOUT: Layout = { frame: { top: 0, left: 0, width: 0, height: 0 }, code: [], covers: [] };

export function RichBodyTools(props: {
  readonly host: MutableRefObject<HTMLDivElement | undefined>;
  readonly body: RichBody;
  readonly editable: boolean;
  readonly inserting: HTMLElement | undefined;
  readonly onInsertClose: () => void;
  readonly onEdit: () => void;
  readonly onRestore: () => HTMLElement | undefined;
}) {
  const { host, body, editable, onEdit } = props;
  const components = useContext(MdxComponentsContext);
  const [layout, setLayout] = useState<Layout>(NO_LAYOUT);
  const [heights, setHeights] = useState<ReadonlyMap<number, number>>(new Map());
  const [heading, setHeading] = useState<{ readonly element: HTMLElement; readonly box: Box; readonly id: HeadingId }>();
  const customIds = body.capabilities.features.has('customHeadingId');
  const [chip, setChip] = useState<HTMLElement>();
  useChipPress(host, setChip);
  useLayoutTracking(host, setLayout);
  useHeadingHover(host, { customIds }, setHeading);
  useCoverSizes(host, layout.covers, heights);
  const reporters = useRef(new Map<number, (heightPx: number) => void>());
  const heightOf = useCallback((index: number) => {
    const known = reporters.current.get(index);
    if (known !== undefined) {
      return known;
    }
    const report = (heightPx: number): void =>
      setHeights((heights) => {
        if (heights.get(index) === heightPx) {
          return heights;
        }
        const next = new Map(heights);
        next.set(index, heightPx);
        return next;
      });
    reporters.current.set(index, report);
    return report;
  }, []);
  const byName = useMemo(() => new Map(components.map((component) => [component.name, component])), [components]);
  return (
    <div className="rich-body-layer" style={boxStyle(layout.frame)}>
      {editable &&
        layout.code.map((entry, index) => (
          <CodeLanguagePicker key={index} block={entry.block} box={entry.box} language={entry.language} onChange={onEdit} />
        ))}
      {layout.covers.map((cover) => (
        <CoverView
          key={`${cover.kind}-${String(cover.index)}`}
          cover={cover}
          editable={editable}
          byName={byName}
          onEdit={onEdit}
          onHeight={heightOf(cover.index)}
        />
      ))}
      {chip !== undefined && (
        <InlineComponentPopover
          chip={chip}
          component={byName.get(componentName(chip.textContent ?? ''))}
          editable={editable}
          onEdit={onEdit}
          onClose={() => setChip(undefined)}
        />
      )}
      {heading !== undefined && <HeadingLink box={heading.box} id={heading.id} pageURL={body.pageURL} onLeave={() => setHeading(undefined)} />}
      <MdxComponentPicker
        anchor={props.inserting}
        components={components}
        onClose={props.onInsertClose}
        onChoose={(component) => {
          const element = props.onRestore();
          if (element !== undefined) {
            insertComponent(element, component, body.folder ?? '');
            onEdit();
          }
        }}
      />
    </div>
  );
}

function boxStyle(box: Box): CSSProperties {
  return { top: box.top, left: box.left, width: box.width, height: box.height };
}

function coverStyle(box: Box): CSSProperties {
  return boxStyle(box);
}

export function componentName(source: string): string {
  return /^ {0,3}<([A-Z][\w.]*)/.exec(source)?.[1] ?? '';
}

function CoverView(props: {
  readonly cover: Cover;
  readonly editable: boolean;
  readonly byName: ReadonlyMap<string, ScanComponent>;
  readonly onEdit: () => void;
  readonly onHeight: (heightPx: number) => void;
}) {
  const { cover } = props;
  switch (cover.kind) {
    case 'html':
      return <RichHtmlPreview html={cover.source} style={coverStyle(cover.box)} onEdit={() => editBlock(cover.block)} onHeight={props.onHeight} />;
    case 'imports':
      return <ImportsRow source={cover.source} box={cover.box} onEdit={() => editBlock(cover.block)} onHeight={props.onHeight} />;
    case 'component':
      return (
        <MdxComponentCard
          source={cover.source}
          component={props.byName.get(componentName(cover.source))}
          style={{ top: cover.box.top, left: cover.box.left, width: cover.box.width }}
          editable={props.editable}
          onWrite={(source) => {
            const block = cover.block;
            if (block.isConnected) {
              block.textContent = source;
              props.onEdit();
            }
          }}
          onEditSource={() => editBlock(cover.block)}
          onHeight={props.onHeight}
        />
      );
    default: {
      const exhaustive: never = cover.kind;
      return exhaustive;
    }
  }
}

function ImportsRow(props: { readonly source: string; readonly box: Box; readonly onEdit: () => void; readonly onHeight: (heightPx: number) => void }) {
  const translate = useTranslate();
  const row = useRef<HTMLButtonElement>(null);
  const { onHeight } = props;
  useEffect(() => {
    if (row.current !== null) {
      onHeight(row.current.offsetHeight);
    }
  }, [onHeight]);
  const label = translate('ui.richMdx.imports', { count: importCount(props.source) });
  return (
    <button
      ref={row}
      type="button"
      className="rich-mdx-imports"
      style={{ top: props.box.top, left: props.box.left, width: props.box.width }}
      data-tooltip={translate('ui.richMdx.importsEdit')}
      aria-label={`${label}. ${translate('ui.richMdx.importsEdit')}`}
      onMouseDown={(event) => {
        event.preventDefault();
        props.onEdit();
      }}
    >
      <ChevronRightIcon size={12} />
      <span>{label}</span>
    </button>
  );
}

function useChipPress(host: MutableRefObject<HTMLDivElement | undefined>, setChip: (chip: HTMLElement | undefined) => void): void {
  useEffect(() => {
    const element = host.current;
    if (element === undefined) {
      return undefined;
    }
    const onClick = (event: MouseEvent): void => {
      const target = event.target instanceof Element ? (event.target.closest<HTMLElement>(`.${MDX_INLINE_COMPONENT_CLASS}`) ?? undefined) : undefined;
      setChip(target !== undefined && element.contains(target) ? target : undefined);
    };
    element.addEventListener('click', onClick);
    return () => element.removeEventListener('click', onClick);
  }, [host, setChip]);
}

function InlineComponentPopover(props: {
  readonly chip: HTMLElement;
  readonly component: ScanComponent | undefined;
  readonly editable: boolean;
  readonly onEdit: () => void;
  readonly onClose: () => void;
}) {
  const [source, setSource] = useState(props.chip.textContent ?? '');
  const box = props.chip.getBoundingClientRect();
  return (
    <Popup
      mode="popover"
      open
      anchor={props.chip}
      onClose={props.onClose}
      className="rich-mdx-popover"
      role="dialog"
      style={{ position: 'fixed', top: box.bottom + 6, left: Math.max(8, Math.min(box.left, window.innerWidth - 328)), width: 320 }}
    >
      <MdxComponentCard
        source={source}
        component={props.component}
        style={{}}
        editable={props.editable}
        onWrite={(next) => {
          const chip = props.chip;
          if (chip.isConnected) {
            chip.textContent = next;
            setSource(next);
            props.onEdit();
          }
        }}
        onEditSource={() => {
          props.onClose();
          editBlock(props.chip);
        }}
        onHeight={() => undefined}
      />
    </Popup>
  );
}

function isImportsBlock(block: HTMLElement): boolean {
  if (block.classList.contains(MDX_IMPORTS_CLASS)) {
    return true;
  }
  return block.classList.contains(KEPT_CLASS) && /^\s*(?:import|export)\s/.test(block.textContent ?? '');
}

export function insertComponent(host: HTMLElement, component: Pick<ScanComponent, 'name' | 'file'>, folder: string): void {
  assert(component.file !== undefined, 'An inserted component is a file of the project');
  const document = host.ownerDocument;
  const block = document.createElement('pre');
  block.className = MDX_COMPONENT_CLASS;
  block.textContent = `<${component.name} />`;
  insertBlock(host, block);
  const first = host.firstElementChild;
  const esm = first instanceof HTMLElement && isImportsBlock(first) ? first : undefined;
  if (esm !== undefined && importsName(blockText(esm), component.name)) {
    return;
  }
  const line = importLine(component.name, component.file, folder);
  if (esm === undefined) {
    const imports = document.createElement('pre');
    imports.className = MDX_IMPORTS_CLASS;
    imports.textContent = line;
    host.prepend(imports);
  } else {
    esm.textContent = `${blockText(esm).replace(/\n+$/, '')}\n${line}`;
  }
  assert(host.firstElementChild?.textContent?.includes(line) === true, 'The body imports what it inserted');
}


function useLayoutTracking(host: MutableRefObject<HTMLDivElement | undefined>, setLayout: (layout: Layout) => void): void {
  useEffect(() => {
    const element = host.current;
    if (element === undefined) {
      return undefined;
    }
    let frame = 0;
    const schedule = (): void => {
      if (frame === 0) {
        frame = requestAnimationFrame(() => {
          frame = 0;
          paintCodeBlocks(element);
          setLayout(measure(element));
        });
      }
    };
    schedule();
    const resize = new ResizeObserver(schedule);
    resize.observe(element);
    const mutations = new MutationObserver(schedule);
    mutations.observe(element, { childList: true, subtree: true, characterData: true, attributes: true });
    element.addEventListener('scroll', schedule);
    element.ownerDocument.addEventListener('selectionchange', schedule);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      mutations.disconnect();
      element.removeEventListener('scroll', schedule);
      element.ownerDocument.removeEventListener('selectionchange', schedule);
      unpaintCodeBlocks(element);
    };
  }, [host, setLayout]);
}

function useCoverSizes(host: MutableRefObject<HTMLDivElement | undefined>, covers: readonly Cover[], heights: ReadonlyMap<number, number>): void {
  const sized = useMemo(() => new Map(covers.map((cover) => [cover.index, heights.get(cover.index)] as const)), [covers, heights]);
  const key = [...sized].map(([index, height]) => `${String(index)}:${String(height ?? '')}`).join(',');
  const latest = useRef(sized);
  latest.current = sized;
  useEffect(() => {
    const element = host.current;
    if (element !== undefined) {
      sizeCoveredBlocks(element, latest.current);
    }
  }, [host, key]);
  useEffect(() => {
    const element = host.current;
    return () => {
      if (element !== undefined) {
        unsizeCoveredBlocks(element);
      }
    };
  }, [host]);
}

function measure(host: HTMLElement): Layout {
  const field = host.closest('.html-field') ?? host;
  const fieldBox = field.getBoundingClientRect();
  const hostBox = host.getBoundingClientRect();
  const frame: Box = { top: hostBox.top - fieldBox.top, left: hostBox.left - fieldBox.left, width: host.clientWidth, height: host.clientHeight };
  const within = (element: Element): Box => {
    const box = element.getBoundingClientRect();
    return { top: box.top - hostBox.top, left: box.left - hostBox.left, width: box.width, height: box.height };
  };
  const caret = caretBlock(host);
  const children = [...host.children];
  const code: { block: HTMLElement; box: Box; language: string }[] = [];
  const covers: Cover[] = [];
  const blocks = [...host.querySelectorAll<HTMLElement>(`pre:not(.${KEPT_CLASS})`)].slice(0, RICH_BODY_LIMITS.blocksMax);
  for (const block of blocks) {
    const kind = blockKind(block);
    if (kind === 'code') {
      code.push({ block, box: within(block), language: blockLanguage(block) });
    } else if (block !== caret) {
      covers.push({ kind, block, index: children.indexOf(block), box: within(block), source: blockText(block) });
    }
  }
  assert(code.length + covers.length <= blocks.length, 'Each block has at most one tool');
  return { frame, code, covers };
}

function blockKind(block: Element): 'code' | Cover['kind'] {
  if (block.classList.contains(HTML_BLOCK_CLASS)) {
    return 'html';
  }
  if (block.classList.contains(MDX_COMPONENT_CLASS)) {
    return 'component';
  }
  return block.classList.contains(MDX_IMPORTS_CLASS) ? 'imports' : 'code';
}

function caretBlock(host: HTMLElement): Element | undefined {
  const selection = host.ownerDocument.getSelection();
  const node = selection !== null && selection.rangeCount > 0 ? selection.getRangeAt(0).startContainer : undefined;
  if (node === undefined || !host.contains(node)) {
    return undefined;
  }
  const element = node instanceof Element ? node : node.parentElement;
  const block = element?.closest('pre');
  return block !== null && block !== undefined && host.contains(block) ? block : undefined;
}


function CodeLanguagePicker(props: { readonly block: HTMLElement; readonly box: Box; readonly language: string; readonly onChange: () => void }) {
  const translate = useTranslate();
  const plain = translate('ui.richCode.plain');
  const options = useMemo(() => codeLanguageChoices(props.language, plain).map((choice) => ({ ...choice })), [props.language, plain]);
  const value = props.language === PLAIN_LANGUAGE ? PLAIN_LANGUAGE : languageIdOf(props.language);
  return (
    <div className="rich-code-language" style={{ top: props.box.top + 4, left: props.box.left + props.box.width - 4 }}>
      <Dropdown
        className="rich-code-language-picker"
        ariaLabel={translate('ui.richCode.language')}
        value={value}
        options={options}
        searchable
        searchPlaceholder={translate('ui.richCode.search')}
        menuWidthMin={260}
        menuAlign="end"
        livePreview={false}
        onChange={(language) => {
          if (props.block.isConnected && setBlockLanguage(props.block, language)) {
            props.onChange();
          }
        }}
      />
    </div>
  );
}

function editBlock(block: HTMLElement): void {
  const host = block.closest<HTMLElement>('[contenteditable="true"]');
  host?.focus();
  const range = block.ownerDocument.createRange();
  range.selectNodeContents(block);
  range.collapse(false);
  const selection = block.ownerDocument.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}


const HEADINGS = 'h1, h2, h3, h4, h5, h6';

export function headingIdsIn(host: HTMLElement, options: { readonly customIds: boolean }): ReadonlyMap<Element, HeadingId> {
  const headings = [...host.querySelectorAll(HEADINGS)].filter((element) => element.closest('pre') === null).slice(0, HEADING_SLUG_LIMITS.headingsMax);
  const sources = headings.map((element) => {
    const text = element.textContent ?? '';
    return options.customIds ? customHeading(text) : { text, custom: undefined };
  });
  const ids = headingIds(sources);
  return new Map(headings.map((element, index) => [element, ids[index] ?? { id: '', custom: false }]));
}

function useHeadingHover(
  host: MutableRefObject<HTMLDivElement | undefined>,
  options: { readonly customIds: boolean },
  setHeading: (heading: { readonly element: HTMLElement; readonly box: Box; readonly id: HeadingId } | undefined) => void,
): void {
  const latest = useRef(options.customIds);
  latest.current = options.customIds;
  useEffect(() => {
    const element = host.current;
    if (element === undefined) {
      return undefined;
    }
    const onMove = (event: MouseEvent): void => {
      const target = event.target instanceof Element ? (event.target.closest<HTMLElement>(HEADINGS) ?? undefined) : undefined;
      if (target === undefined || !element.contains(target) || target.closest('pre') !== null) {
        setHeading(undefined);
        return;
      }
      const id = headingIdsIn(element, { customIds: latest.current }).get(target);
      const hostBox = element.getBoundingClientRect();
      const box = target.getBoundingClientRect();
      setHeading(
        id === undefined || id.id === ''
          ? undefined
          : { element: target, id, box: { top: box.top - hostBox.top, left: box.left - hostBox.left, width: box.width, height: box.height } },
      );
    };
    const onScroll = (): void => setHeading(undefined);
    const onLeave = (event: MouseEvent): void => {
      const to = event.relatedTarget instanceof Element ? (event.relatedTarget.closest('.rich-heading-link') ?? undefined) : undefined;
      if (to === undefined) {
        setHeading(undefined);
      }
    };
    element.addEventListener('mousemove', onMove);
    element.addEventListener('mouseleave', onLeave);
    element.addEventListener('scroll', onScroll);
    return () => {
      element.removeEventListener('mousemove', onMove);
      element.removeEventListener('mouseleave', onLeave);
      element.removeEventListener('scroll', onScroll);
    };
  }, [host, setHeading]);
}

export function headingLink(id: string, pageURL: string | undefined): string {
  assert(id !== '', 'A heading link names an id');
  const base = pageURL === undefined ? '' : pageURL.replace(/#.*$/, '');
  return `${base}#${id}`;
}

function HeadingLink(props: { readonly box: Box; readonly id: HeadingId; readonly pageURL: string | undefined; readonly onLeave: () => void }) {
  const translate = useTranslate();
  const label = translate(props.id.custom ? 'ui.richHeading.copyCustom' : 'ui.richHeading.copyLink');
  return (
    <button
      type="button"
      className="rich-heading-link"
      style={{ top: props.box.top + Math.max(0, props.box.height / 2 - 12), right: 8 }}
      aria-label={label}
      data-tooltip={label}
      onMouseLeave={props.onLeave}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => {
        const link = headingLink(props.id.id, props.pageURL);
        void navigator.clipboard.writeText(link).then(
          () => reportActionToast(translate('ui.richHeading.copied', { link }), 'success', []),
          () => reportActionToast(translate('ui.richHeading.copyFailed'), 'error', []),
        );
      }}
    >
      <span className="rich-heading-id">#{props.id.id}</span>
      <CopyLinkIcon size={12} />
    </button>
  );
}
