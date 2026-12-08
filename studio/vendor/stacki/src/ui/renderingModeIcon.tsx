import type { ReactNode } from 'react';
import type { RenderingMode } from '../../shared/properties/pageRendering';
import { assert } from '../../shared/core/assert';
import { BuildOnVisitIcon, FileIcon } from './Icons';

export function renderingModeLook(mode: unknown): RenderingMode {
  return mode === 'server' ? 'server' : 'static';
}

export function renderingModeIcon(mode: unknown, size: number): ReactNode {
  assert(Number.isFinite(size), 'Rendering icon size is finite');
  assert(size > 0, 'Rendering icon size is positive');
  const look = renderingModeLook(mode);
  switch (look) {
    case 'static':
      return <FileIcon size={size} />;
    case 'server':
      return <BuildOnVisitIcon size={size} />;
    default: {
      const exhaustive: never = look;
      return exhaustive;
    }
  }
}
