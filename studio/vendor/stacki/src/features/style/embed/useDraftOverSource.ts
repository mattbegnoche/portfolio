
import { useEffect, useRef, useState } from 'react';

export function useDraftOverSource(source: string): readonly [string, (next: string) => void] {
  const [draft, setDraft] = useState(source);
  const previousRef = useRef(source);
  useEffect(() => {
    const previous = previousRef.current;
    previousRef.current = source;
    setDraft((current) => (current === previous ? source : current));
  }, [source]);
  return [draft, setDraft];
}
