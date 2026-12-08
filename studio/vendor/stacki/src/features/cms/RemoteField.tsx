import { useContext, useState, type FocusEvent, type ReactNode } from 'react';
import {
  isLocked,
  remoteObject,
  type RemoteOption,
  type RemoteSchemaField,
  type RemoteType,
  type RemoteValue,
} from '../../../shared/properties/cmsRemoteSchema';
import { CmsFieldFrame, CmsPropField, type CmsScalar, type CmsScalarKind } from './CmsPropField';
import type { Translator } from '../../lib/i18n/localeContext';
import { fieldTypeOf } from './remoteFieldTypes';
import { problemsOf, type RemoteProblem } from './remoteValidation';
import { fieldTitle, isEmptyValue } from './remoteValues';
import { RemoteValueEditor, type RemoteEditContext } from './RemoteValueEditor';
import { useLocale, useTranslate, useTranslateDescribed } from '../../lib/i18n/useTranslate';
import AssetField from '../../ui/AssetField';
import HtmlField from '../../ui/HtmlField';
import { containsHTML } from '../../ui/htmlFieldModel';
import { LIMITS } from '../../../shared/core/limits';
import MarkdownField from '../../ui/MarkdownField';
import { useBodyCapabilities } from './useBodyCapabilities';
import RawCodeView from '../../ui/RawCodeView';
import { RichFieldFrame } from './RichFieldFrame';
import { PortableTextCodeView } from './PortableTextCodeView';
import { StructuredCodeView } from './StructuredCodeView';
import { structuredFormatOf } from './structuredCode';
import { useCodeAccess } from '../../ui/CodeAccess';
import Dropdown from '../../ui/Dropdown';
import { hasOptionImage, OPTION_IMAGE_MENU, OptionImage } from './projectImages';
import { ReferenceIcon, referenceTitle, useReferenceOptions } from './RemoteReferenceInput';
import { typeIcons } from './SanityTypeIcon';
import { FieldChecksContext } from './remoteCmsShared';
import { NoticeToast } from '../../ui/NoticeToast';
import { FieldMarksContext, RequiredRevealContext, type FieldMarks, type RequiredReveal } from '../../ui/fieldIssue';

export function RemoteField(props: {
  readonly field: RemoteSchemaField;
  readonly value: RemoteValue | undefined;
  readonly context: RemoteEditContext;
  readonly onChange: (value: RemoteValue | undefined) => void;
}) {
  const { field, value } = props;
  const translate = useTranslate();
  const translateDescribed = useTranslateDescribed();
  const checks = useContext(FieldChecksContext);
  const reveal = useContext(RequiredRevealContext);
  const [left, setLeft] = useState(false);
  const problems = checks === 'shown' ? problemsOf(field, value, translate) : [];
  const marks: FieldMarks =
    checks === 'shown'
      ? fieldMarksOf({ required: field.required, empty: isEmptyValue(value), problems, reveal, left }, translate)
      : { required: field.required, issue: undefined };
  const name = field.titleRef === undefined ? fieldTitle(field) : translateDescribed({ message: field.title, messageRef: field.titleRef });
  const help = field.descriptionRef === undefined ? field.description : translateDescribed({ message: field.description, messageRef: field.descriptionRef });
  const scalar = scalarOf(field.type);
  const [htmlCode, setHtmlCode] = useState(false);
  const html = scalar === undefined ? undefined : htmlTextOf(scalar, value, { codeOpen: htmlCode });
  const { icon: Icon } = fieldTypeOf(field.type);
  const structured = useCodeAccess() && (field.type.kind === 'array' || field.type.kind === 'object');
  const [structuredOpen, setStructuredOpen] = useState(false);
  const leave = (event: FocusEvent<HTMLDivElement>) => {
    if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) {
      setLeft(true);
    }
  };
  return (
    <div
      className={`remote-cms-field${field.required ? ' is-required' : ''}${marks.issue === undefined ? '' : ' is-invalid'}`}
      data-kind={field.type.kind}
      onBlur={leave}
    >
      <FieldMarksContext.Provider value={marks}>
        {isLocked(field, value) ? (
          <CmsFieldFrame name={name} help={lockedHelp(field, translate)} icon={<Icon size={12} />} set={!isEmptyValue(value)}>
            <LockedValue type={field.type} value={value} context={props.context} />
          </CmsFieldFrame>
        ) : isImagePath(field.type) ? (
          <CmsFieldFrame name={name} help={help} icon={<Icon size={12} />} set={!isEmptyValue(value)}>
            <ImagePathField value={value} context={props.context} onChange={props.onChange} />
          </CmsFieldFrame>
        ) : isMarkdown(field.type) || field.type.kind === 'richText' ? (
          <RemoteRichField
            name={name}
            help={help}
            icon={<Icon size={12} />}
            type={field.type}
            value={value}
            context={props.context}
            onChange={props.onChange}
          />
        ) : titledOptions(field.type) ? (
          <CmsFieldFrame name={name} help={help} icon={<Icon size={12} />} set={!isEmptyValue(value)}>
            <TitledChoice label={name} options={titledOptions(field.type) ?? []} value={value} onChange={props.onChange} />
          </CmsFieldFrame>
        ) : scalar && html !== undefined ? (
          <RichFieldFrame
            name={name}
            help={help}
            icon={<Icon size={12} />}
            set={html !== ''}
            codeOn={htmlCode}
            onCode={setHtmlCode}
            code={<RawCodeView language="html" value={html} onChange={(next) => props.onChange(scalar.write(next === '' ? undefined : next))} />}
          >
            <HtmlField value={html} label={name} onChange={(next) => props.onChange(scalar.write(next))} />
          </RichFieldFrame>
        ) : scalar ? (
          <CmsPropField
            name={name}
            help={help}
            kind={scalar.kind}
            options={scalar.options}
            value={scalar.read(value)}
            onChange={(next) => props.onChange(scalar.write(next))}
          />
        ) : structured ? (
          <CmsFieldFrame
            name={name}
            help={help}
            icon={<Icon size={12} />}
            set={!isEmptyValue(value)}
            plain={{
              on: structuredOpen,
              onToggle: () => setStructuredOpen(!structuredOpen),
              offTitle: translate('cmsRemote.code.show'),
              useTitle: translate('cmsRemote.code.useFields'),
            }}
          >
            {structuredOpen ? (
              <StructuredCodeView field={field} value={value} format={structuredFormatOf(props.context.file)} onChange={props.onChange} />
            ) : (
              <RemoteValueEditor type={field.type} label={name} value={value} context={props.context} onChange={props.onChange} />
            )}
          </CmsFieldFrame>
        ) : (
          <CmsFieldFrame name={name} help={help} icon={<Icon size={12} />} set={!isEmptyValue(value)}>
            <RemoteValueEditor type={field.type} label={name} value={value} context={props.context} onChange={props.onChange} />
          </CmsFieldFrame>
        )}
      </FieldMarksContext.Provider>
      {}
      {problems
        .filter((problem) => problem.rule !== 'required')
        .map((problem) => (
          <NoticeToast key={problem.message} message={problem.message} kind={problem.level === 'error' ? 'error' : 'warning'} />
        ))}
    </div>
  );
}

export function fieldMarksOf(
  input: {
    readonly required: boolean;
    readonly empty: boolean;
    readonly problems: readonly RemoteProblem[];
    readonly reveal: RequiredReveal;
    readonly left: boolean;
  },
  translate: Translator,
): FieldMarks {
  const requiredEmpty = (input.required && input.empty) || input.problems.some((problem) => problem.rule === 'required');
  const revealed = revealedNow(input.reveal, { left: input.left });
  if (requiredEmpty) {
    return { required: true, issue: revealed ? { message: translate('cmsRemote.validation.requiredEmpty') } : undefined };
  }
  const blocking = input.problems.find((problem) => problem.level === 'error');
  return { required: input.required, issue: blocking === undefined ? undefined : { message: blocking.message } };
}

function revealedNow(reveal: RequiredReveal, field: { readonly left: boolean }): boolean {
  switch (reveal) {
    case 'now':
      return true;
    case 'touched':
      return field.left;
    case 'withheld':
      return false;
    default: {
      const exhaustive: never = reveal;
      return exhaustive;
    }
  }
}

export function RemoteRichField(props: {
  readonly name: string;
  readonly help: string;
  readonly icon: ReactNode;
  readonly type: RemoteType;
  readonly value: RemoteValue | undefined;
  readonly context: RemoteEditContext;
  readonly onChange: (value: RemoteValue | undefined) => void;
}) {
  const { name, value, context } = props;
  const [code, setCode] = useState(false);
  const markdown = isMarkdown(props.type);
  const text = typeof value === 'string' ? value : '';
  const writeText = (next: string) => props.onChange(next === '' ? undefined : next);
  const folder = context.folder === '' ? undefined : context.folder;
  const capabilities = useBodyCapabilities(context.projectPath, context.file);
  return (
    <RichFieldFrame
      name={name}
      help={props.help}
      icon={props.icon}
      set={!isEmptyValue(value)}
      codeOn={code}
      onCode={setCode}
      code={markdown ? <RawCodeView language="markdown" value={text} onChange={writeText} /> : <PortableTextCodeView value={value} onChange={props.onChange} />}
    >
      {markdown ? (
        <MarkdownField
          value={text}
          label={name}
          extensions="gfm"
          project={folder === undefined ? undefined : { path: context.projectPath, folder }}
          capabilities={capabilities}
          onChange={writeText}
        />
      ) : (
        <RemoteValueEditor type={props.type} label={name} value={value} context={context} onChange={props.onChange} />
      )}
    </RichFieldFrame>
  );
}

function lockedHelp(field: RemoteSchemaField, translate: Translator): string {
  const why = translate(field.readOnly === 'when-set' ? 'cmsRemote.field.lockedOnce' : 'cmsRemote.field.readOnly');
  return field.description === '' ? why : `${field.description} ${why}`;
}

function LockedValue(props: { readonly type: RemoteType; readonly value: RemoteValue | undefined; readonly context: RemoteEditContext }) {
  const { type, value } = props;
  const translate = useTranslate();
  if (type.kind === 'reference') {
    return <LockedReference to={type.to} value={value} context={props.context} />;
  }
  const scalar = scalarOf(type);
  if (scalar !== undefined) {
    const read = scalar.read(value);
    const option = type.kind === 'string' ? type.options.find((entry) => entry.value === read) : undefined;
    const text = option?.title ?? (typeof read === 'boolean' ? translate(read ? 'cmsRemote.common.yes' : 'cmsRemote.common.no') : String(read ?? ''));
    return (
      <div className="remote-cms-locked">{text === '' ? <span className="remote-cms-locked-empty">{translate('cmsRemote.field.empty')}</span> : text}</div>
    );
  }
  return (
    <fieldset className="remote-cms-locked-control" disabled>
      <RemoteValueEditor type={type} label="" value={value} context={props.context} onChange={() => undefined} />
    </fieldset>
  );
}

function LockedReference(props: { readonly to: readonly string[]; readonly value: RemoteValue | undefined; readonly context: RemoteEditContext }) {
  const translate = useTranslate();
  const options = useReferenceOptions(props.context, props.to);
  const id = remoteObject(props.value)?.['_ref'];
  const option = options.find((entry) => entry.id === id);
  return (
    <div className="remote-cms-locked">
      {option && <ReferenceIcon option={option} sanity={typeIcons(props.context.connectionId).get(option.type)} placeholder={false} />}
      {referenceTitle(props.value, options, translate)}
    </div>
  );
}

function titledOptions(type: RemoteType): readonly RemoteOption[] | undefined {
  if (type.kind !== 'string') {
    return undefined;
  }
  return type.options.some((option) => option.title !== option.value) ? type.options : undefined;
}

function TitledChoice(props: {
  readonly label: string;
  readonly options: readonly RemoteOption[];
  readonly value: RemoteValue | undefined;
  readonly onChange: (value: RemoteValue | undefined) => void;
}) {
  const translate = useTranslate();
  const { locale } = useLocale();
  const current = typeof props.value === 'string' ? props.value : '';
  const known = props.options.some((option) => option.value === current);
  const pictures = hasOptionImage(props.options);
  const options = [
    { value: '', label: translate('cmsRemote.common.none') },
    ...(known || current === '' ? [] : [{ value: current, label: current, dim: true }]),
    ...props.options.map((option) => ({
      value: option.value,
      label: option.title,
      icon: <OptionImage file={option.imageFile} placeholder={pictures} />,
    })),
  ];
  return (
    <Dropdown
      value={current}
      livePreview={false}
      ariaLabel={props.label}
      placeholder={translate('cmsRemote.field.choose', { field: props.label.toLocaleLowerCase(locale) })}
      searchable={props.options.length > 8}
      searchPlaceholder={translate('ui.search')}
      menuClassName={pictures ? OPTION_IMAGE_MENU : ''}
      options={options}
      onChange={(next) => props.onChange(next === '' ? undefined : next)}
    />
  );
}

function isImagePath(type: RemoteType): boolean {
  return type.kind === 'string' && type.asset === 'image';
}

function ImagePathField(props: {
  readonly value: RemoteValue | undefined;
  readonly context: RemoteEditContext;
  readonly onChange: (value: RemoteValue | undefined) => void;
}) {
  return (
    <AssetField
      value={typeof props.value === 'string' ? props.value : ''}
      mediaKind="image"
      showModeToggle={false}
      pickPresentation="overlay"
      projectPath={props.context.projectPath}
      baseDir={props.context.folder}
      onChange={(next) => props.onChange(next === '' ? undefined : next)}
    />
  );
}

export function RemoteObjectEditor(props: {
  readonly fields: readonly RemoteSchemaField[];
  readonly typeName: string | undefined;
  readonly columns?: number | undefined;
  readonly value: RemoteValue | undefined;
  readonly context: RemoteEditContext;
  readonly onChange: (value: RemoteValue | undefined) => void;
}) {
  const object = remoteObject(props.value) ?? {};
  const context = { ...props.context, depth: props.context.depth + 1 };
  const reveal = useContext(RequiredRevealContext);
  const inner: RequiredReveal = isEmptyValue(props.value) ? 'withheld' : reveal;
  const change = (name: string, next: RemoteValue | undefined) => {
    const rest = Object.fromEntries(Object.entries(object).filter(([key]) => key !== name));
    const typed = props.typeName && props.typeName !== 'object' ? { _type: props.typeName } : {};
    props.onChange({ ...typed, ...rest, ...(next === undefined ? {} : { [name]: next }) });
  };
  return (
    <div className="remote-cms-group" style={props.columns ? { gridTemplateColumns: `repeat(${props.columns}, minmax(0, 1fr))` } : undefined}>
      <RequiredRevealContext.Provider value={inner}>
        {props.fields.map((field) => (
          <RemoteField key={field.name} field={field} value={object[field.name]} context={context} onChange={(next) => change(field.name, next)} />
        ))}
      </RequiredRevealContext.Provider>
    </div>
  );
}

interface Scalar {
  readonly kind: CmsScalarKind;
  readonly options: readonly string[];
  readonly read: (value: RemoteValue | undefined) => CmsScalar | undefined;
  readonly write: (value: CmsScalar | undefined) => RemoteValue | undefined;
}

const asText = (value: RemoteValue | undefined) => (typeof value === 'string' ? value : undefined);
const same = (value: CmsScalar | undefined): RemoteValue | undefined => value;

function htmlTextOf(scalar: Scalar, value: RemoteValue | undefined, view: { readonly codeOpen: boolean }): string | undefined {
  if (scalar.options.length > 0 || (scalar.kind !== 'string' && scalar.kind !== 'text')) {
    return undefined;
  }
  const read = scalar.read(value);
  const text = typeof read === 'string' ? read : '';
  if (view.codeOpen) {
    return text;
  }
  return text.length <= LIMITS.attrCharsMax && containsHTML(text) ? text : undefined;
}

function isMarkdown(type: RemoteType): boolean {
  return type.kind === 'text' && type.format === 'markdown';
}

function scalarOf(type: RemoteType): Scalar | undefined {
  switch (type.kind) {
    case 'string':
    case 'url':
    case 'email':
      return {
        kind: 'string',
        options: type.options.map((option) => option.value),
        read: asText,
        write: same,
      };
    case 'text':
      return { kind: 'text', options: [], read: asText, write: same };
    case 'number':
      return {
        kind: 'number',
        options: [],
        read: (value) => (typeof value === 'number' ? value : undefined),
        write: same,
      };
    case 'boolean':
      return {
        kind: 'boolean',
        options: [],
        read: (value) => (typeof value === 'boolean' ? value : undefined),
        write: same,
      };
    case 'slug':
      return {
        kind: 'string',
        options: [],
        read: (value) => asText(remoteObject(value)?.['current']),
        write: (value) => (value === undefined ? undefined : { _type: 'slug', current: String(value) }),
      };
    case 'date':
    case 'datetime':
    case 'geopoint':
    case 'object':
    case 'image':
    case 'file':
    case 'reference':
    case 'array':
    case 'richText':
      return undefined;
    default: {
      const exhaustive: never = type;
      return exhaustive;
    }
  }
}
