import type { ReactNode } from 'react';
import type { ScanPage } from '../../../../shared/properties/projectScan';
import { useTranslate } from '../../../lib/i18n/useTranslate';
import { renderingModeIcon } from '../../../ui/renderingModeIcon';
import TipAnchor from '../../../ui/TipAnchor';
import './pageRendering.css';

export function ServerPageMark({ page }: { readonly page: Pick<ScanPage, 'rendering'> }) {
  const translate = useTranslate();
  if (page.rendering !== 'server') {
    return undefined;
  }
  const label = translate('pages.rendering.serverRow');
  return (
    <TipAnchor className="page-server-mark" text={label}>
      <span role="img" aria-label={label} tabIndex={0} data-page-rendering="server">
        {renderingModeIcon('server', 12)}
      </span>
    </TipAnchor>
  );
}

export function PageNameLine({
  page,
  labelClassName,
  children,
}: {
  readonly page: Pick<ScanPage, 'rendering'>;
  readonly labelClassName?: string;
  readonly children: ReactNode;
}) {
  return (
    <span className="page-name-line">
      <span className={labelClassName === undefined ? 'label' : `label ${labelClassName}`}>{children}</span>
      <ServerPageMark page={page} />
    </span>
  );
}
