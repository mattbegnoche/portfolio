
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { WireAssetEntry } from '../../shared/ipc/ipcResults';
import { resolveAssetImport } from '../ipc/assetBridge';
import { sourceCandidates } from './AssetThumb';
import { THUMBNAIL_EXT, useThumbnail } from './assetThumbnails';
import { importPictureKey, pictureEntryOf } from './importedImagePicture';
import './importedImage.css';

export interface ImportedImageSite {
  readonly projectPath: string | undefined;
  readonly filePath: string | undefined;
  readonly entries: readonly WireAssetEntry[] | undefined;
}

export const ImportedImageContext = createContext<ImportedImageSite>({ projectPath: undefined, filePath: undefined, entries: undefined });

export const IMPORT_PENDING = '\u0000pending';

export function useImportedRel(spec: string | undefined, site: Pick<ImportedImageSite, 'projectPath' | 'filePath'>): string | undefined {
  const [rel, setRel] = useState<string | undefined>(undefined);
  const { projectPath, filePath } = site;
  useEffect(() => {
    if (spec === undefined || projectPath === undefined || filePath === undefined) {
      setRel(undefined);
      return undefined;
    }
    let live = true;
    setRel(IMPORT_PENDING);
    void resolveAssetImport(projectPath, filePath, spec).then((result) => {
      if (live) {
        setRel(result.ok ? result.rel : undefined);
      }
    });
    return () => {
      live = false;
    };
  }, [spec, projectPath, filePath]);
  return rel;
}

export type ImportedPicture = { readonly kind: 'none' } | { readonly kind: 'pending' } | { readonly kind: 'ready'; readonly url: string };

export function useImportedPicture(spec: string | undefined, options: { readonly wanted: boolean }): ImportedPicture {
  const { wanted } = options;
  const site = useContext(ImportedImageContext);
  const rel = useImportedRel(wanted ? spec : undefined, site);
  const entry = useMemo(() => pictureEntryOf(site.entries, rel), [site.entries, rel]);
  const source = entry === undefined ? undefined : sourceCandidates(entry.abs)[0];
  const copy = useThumbnail(entry === undefined ? '' : importPictureKey(entry), source, {
    wanted: entry !== undefined && THUMBNAIL_EXT.test(entry.name),
  });
  if (!wanted || spec === undefined) {
    return { kind: 'none' };
  }
  if (entry === undefined || source === undefined) {
    return { kind: 'none' };
  }
  if (copy.kind === 'pending') {
    return { kind: 'pending' };
  }
  return { kind: 'ready', url: copy.kind === 'ready' ? copy.url : source };
}

export function ImportedThumb({ spec, wanted, icon }: { readonly spec: string | undefined; readonly wanted: boolean; readonly icon: ReactNode }) {
  const picture = useImportedPicture(spec, { wanted });
  const url = picture.kind === 'ready' ? picture.url : undefined;
  const [loaded, setLoaded] = useState(false);
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    setLoaded(false);
    setBroken(false);
  }, [url]);
  if (url === undefined || broken) {
    return <>{icon}</>;
  }
  return (
    <>
      {loaded ? undefined : icon}
      <img
        className="import-thumb"
        data-loaded={loaded ? '' : undefined}
        src={url}
        alt=""
        decoding="async"
        draggable={false}
        onLoad={() => setLoaded(true)}
        onError={() => setBroken(true)}
      />
    </>
  );
}
