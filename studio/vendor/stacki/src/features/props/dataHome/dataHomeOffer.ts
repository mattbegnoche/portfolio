
import { assert } from '../../../../shared/core/assert';
import type { DataHome, DataHomeCms } from '../../../editor/dataHome/dataHomeTypes';
import type { Translator } from '../../../lib/i18n/localeContext';

export type DataEditIcon = 'collection' | 'frontmatter' | 'sanity' | 'payload' | 'file' | 'code';

export interface DataEditOffer {
  readonly label: string;
  readonly tooltip: string | undefined;
  readonly icon: DataEditIcon;
}

const CMS_NAMES: { readonly [K in DataHomeCms]: string } = {
  sanity: 'Sanity',
  payload: 'Payload',
};

export function dataEditOffer(home: DataHome, name: string, translate: Translator): DataEditOffer {
  assert(name.length > 0, 'dataEditOffer: a name to edit');
  const file = home.file;
  switch (home.kind) {
    case 'frontmatter-variable':
      return {
        label: translate('props.dataHome.edit.frontmatter', { name: home.name }),
        tooltip: translate('props.dataHome.tip.frontmatter', { name: home.name, file }),
        icon: 'frontmatter',
      };
    case 'content-collection':
      return {
        label: translate('props.dataHome.edit.collection', { name }),
        tooltip: translate('props.dataHome.tip.collection', { collection: home.collection, file }),
        icon: 'collection',
      };
    case 'remote-source':
      return {
        label: translate('props.dataHome.edit.remote', { name }),
        tooltip: translate('props.dataHome.tip.remote', { collection: home.collection, file }),
        icon: 'collection',
      };
    case 'cms':
      return {
        label: translate('props.dataHome.edit.cms', { system: CMS_NAMES[home.system] }),
        tooltip: translate('props.dataHome.tip.cms', { collection: home.collection, system: CMS_NAMES[home.system], file }),
        icon: home.system,
      };
    case 'data-file':
      return { label: translate('props.dataHome.edit.dataFile'), tooltip: translate('props.dataHome.tip.dataFile', { file }), icon: 'file' };
    case 'code-only':
      return { label: translate('props.dataHome.edit.code'), tooltip: translate('props.dataHome.tip.code', { name, file }), icon: 'code' };
    default: {
      const exhaustive: never = home;
      return exhaustive;
    }
  }
}

export function dataHomePlace(home: Exclude<DataHome, { readonly kind: 'code-only' }>, translate: Translator): string {
  switch (home.kind) {
    case 'frontmatter-variable':
      return translate('props.dataPicker.section.frontmatter');
    case 'content-collection':
    case 'remote-source':
      return translate('props.dataPicker.section.collections');
    case 'cms':
      return CMS_NAMES[home.system];
    case 'data-file':
      return home.file;
    default: {
      const exhaustive: never = home;
      return exhaustive;
    }
  }
}
