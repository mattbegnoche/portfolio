import { useEffect, useState } from 'react';
import AssetThumb from '../../../ui/AssetThumb';
import { FileTypeIcon } from '../../../ui/ElementIcons';
import { Skeleton } from '../../../ui/Skeleton';
import { bareSpec } from '../../../../shared/engine/frontmatterManager/importGroup';
import type { FrontmatterManagerHost } from './managerHost';

type Preview = { readonly kind: 'waiting' } | { readonly kind: 'file'; readonly abs: string; readonly name: string } | { readonly kind: 'icon' };

export default function AssetPreview({ spec, host }: { readonly spec: string; readonly host: FrontmatterManagerHost }) {
  const [box, setBox] = useState<HTMLElement | undefined>(undefined);
  const visible = useOnScreen(box);
  const [preview, setPreview] = useState<Preview>({ kind: 'waiting' });
  const name = bareSpec(spec).split('/').pop() ?? spec;
  const { resolve, thumbnailPath } = host;
  useEffect(() => {
    if (!visible) {
      return undefined;
    }
    if (resolve === undefined || thumbnailPath === undefined) {
      setPreview({ kind: 'icon' });
      return undefined;
    }
    let live = true;
    void resolve(spec).then((path) => {
      const abs = path === undefined ? undefined : thumbnailPath(path);
      if (live) {
        setPreview(abs === undefined ? { kind: 'icon' } : { kind: 'file', abs, name });
      }
    });
    return () => {
      live = false;
    };
  }, [visible, spec, name, resolve, thumbnailPath]);
  return (
    <span ref={(element) => setBox(element ?? undefined)} className="fm-thumb">
      {preview.kind === 'waiting' ? (
        <Skeleton width="100%" height="100%" radius="4px" />
      ) : preview.kind === 'file' ? (
        <AssetThumb file={{ abs: preview.abs, name: preview.name }} downscale={{ key: `frontmatter:${preview.abs}` }} />
      ) : (
        <FileTypeIcon name={name} size={14} />
      )}
    </span>
  );
}

function useOnScreen(target: HTMLElement | undefined): boolean {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (seen || target === undefined) {
      return undefined;
    }
    if (typeof IntersectionObserver === 'undefined') {
      setSeen(true);
      return undefined;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setSeen(true);
        observer.disconnect();
      }
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, [target, seen]);
  return seen;
}
