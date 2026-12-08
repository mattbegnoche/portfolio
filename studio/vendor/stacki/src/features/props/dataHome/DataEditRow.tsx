
import type { ReactNode } from 'react';
import { ContentCollectionIcon } from '../../../ui/ElementIcons';
import { CodeIcon, FileIcon, PayloadIcon, SanityIcon } from '../../../ui/Icons';
import TipAnchor from '../../../ui/TipAnchor';
import type { DataEditIcon, DataEditOffer } from './dataHomeOffer';
import './dataEditRow.css';
import { CodeBraceButton } from '../../../ui/CodeBraceButton';

export interface DataEditRowProps {
  readonly offer: DataEditOffer;
  readonly onEdit: () => void;
  readonly showCode?: { readonly label: string; readonly onShow: () => void } | undefined;
}

export function DataEditRow({ offer, onEdit, showCode }: DataEditRowProps) {
  return (
    <div className="dp-edit">
      <TipAnchor text={offer.tooltip} className="dp-edit-tip dp-edit-tip-main">
        <button
          type="button"
          className="dp-edit-main"
          data-edit-icon={offer.icon}
          onMouseDown={(event) => event.preventDefault()}
          onClick={onEdit}
        >
          {iconOf(offer.icon)}
          <span className="dp-edit-label">{offer.label}</span>
        </button>
      </TipAnchor>
      {showCode !== undefined && (
        <CodeBraceButton
          className="dp-edit-code"
          label={showCode.label}
          onMouseDown={(event) => event.preventDefault()}
          onClick={showCode.onShow}
        />
      )}
    </div>
  );
}

function iconOf(icon: DataEditIcon): ReactNode {
  switch (icon) {
    case 'collection':
      return <ContentCollectionIcon size={12} />;
    case 'frontmatter':
    case 'code':
      return <CodeIcon size={12} />;
    case 'sanity':
      return <SanityIcon size={12} />;
    case 'payload':
      return <PayloadIcon size={12} />;
    case 'file':
      return <FileIcon size={12} />;
    default: {
      const exhaustive: never = icon;
      return exhaustive;
    }
  }
}
