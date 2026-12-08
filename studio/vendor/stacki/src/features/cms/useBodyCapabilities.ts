import { useEffect, useMemo, useState } from 'react';
import { readText } from '../../ipc/bridge';
import { capabilitiesFor, NO_PROJECT_FACTS, projectFactsFrom, richFormatOf, type RichCapabilities, type RichProjectFacts } from '../../ui/richTextFormat';

const CONFIG_FILES = ['astro.config.mjs', 'astro.config.js', 'astro.config.ts', 'astro.config.mts', 'astro.config.cjs', 'astro.config.cts'] as const;

export const BODY_CAPABILITY_LIMITS = {
  projectsMax: 8,
} as const;

const held = new Map<string, Promise<RichProjectFacts>>();

async function readFacts(projectPath: string): Promise<RichProjectFacts> {
  for (const file of CONFIG_FILES) {
    try {
      return projectFactsFrom(await readText(projectPath, file));
    } catch {
    }
  }
  return NO_PROJECT_FACTS;
}

function factsOf(projectPath: string): Promise<RichProjectFacts> {
  const known = held.get(projectPath);
  if (known !== undefined) {
    return known;
  }
  if (held.size >= BODY_CAPABILITY_LIMITS.projectsMax) {
    const oldest = held.keys().next().value;
    if (oldest !== undefined) {
      held.delete(oldest);
    }
  }
  const reading = readFacts(projectPath);
  held.set(projectPath, reading);
  return reading;
}

export function useBodyCapabilities(projectPath: string, file: string | undefined): RichCapabilities {
  const [facts, setFacts] = useState<RichProjectFacts>(NO_PROJECT_FACTS);
  useEffect(() => {
    let live = true;
    void factsOf(projectPath).then((read) => {
      if (live) {
        setFacts(read);
      }
    });
    return () => {
      live = false;
    };
  }, [projectPath]);
  return useMemo(() => capabilitiesFor((file === undefined ? undefined : richFormatOf(file)) ?? 'md', facts), [file, facts]);
}
