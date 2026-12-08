import { useEffect, useState } from 'react';
import { assert } from '../../../shared/core/assert';
import type { ScanComponent } from '../../../shared/properties/projectScan';
import { endComponentRequest, getPendingComponent, onComponentRequest, type ComponentRequest } from '../../ui/componentPick';
import { useTranslate } from '../../lib/i18n/useTranslate';

export function useComponentPick(): ComponentRequest | undefined {
  const [pick, setPick] = useState<ComponentRequest | undefined>(getPendingComponent);
  useEffect(() => {
    const stop = onComponentRequest((event) => {
      setPick(event.kind === 'open' ? event.request : undefined);
    });
    setPick(getPendingComponent());
    return () => {
      stop();
      endComponentRequest('left');
    };
  }, []);
  return pick;
}

export function pickableFile(component: Pick<ScanComponent, 'file' | 'isLayout'>): string | undefined {
  if (component.isLayout === true) {
    return undefined;
  }
  const file = component.file;
  if (file === undefined || file.length === 0) {
    return undefined;
  }
  assert(file.length > 0, 'A pickable component names a file');
  return file;
}

export function ComponentPickBanner({ pick }: { readonly pick: ComponentRequest | undefined }) {
  const translate = useTranslate();
  const picking = pick !== undefined;
  useEffect(() => {
    if (!picking) {
      return undefined;
    }
    const escape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        endComponentRequest('cancelled');
      }
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [picking]);
  if (pick === undefined) {
    return undefined;
  }
  return (
    <div className="asset-picking component-picking" role="status">
      <span>{translate('palette.pick.prompt', { name: pick.name })}</span>
      <button type="button" className="ghost" onClick={() => endComponentRequest('cancelled')}>
        {translate('ui.cancel')}
      </button>
    </div>
  );
}
