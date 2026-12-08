
import { useEffect, useRef } from 'react';
import { CodeBlock } from '../../ui/CodeBlock';
import { findDeclaration } from '../../editor/dataSource';
import { useTranslate } from '../../lib/i18n/useTranslate';
import { settleFrontmatterReveal, useFrontmatterReveal } from './frontmatterVariable';
import './frontmatterReveal.css';

export function FrontmatterReveal({ frontmatter }: { readonly frontmatter: string }) {
  const translate = useTranslate();
  const reveal = useFrontmatterReveal();
  const ref = useRef<HTMLDivElement>(null);
  const declaration = reveal === undefined ? undefined : findDeclaration(frontmatter, reveal.name);
  const serial = reveal?.serial;
  useEffect(() => {
    if (serial !== undefined) {
      ref.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [serial]);
  useEffect(
    () => () => {
      if (reveal !== undefined) {
        settleFrontmatterReveal(reveal);
      }
    },
    [reveal],
  );
  if (reveal === undefined || declaration === undefined) {
    return undefined;
  }
  return (
    <div ref={ref} className="frontmatter-reveal" data-variable={reveal.name}>
      <CodeBlock text={declaration.statement} language="typescript" label={translate('props.dataHome.declaration', { name: reveal.name })} />
    </div>
  );
}
