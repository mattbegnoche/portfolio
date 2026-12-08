import { ChevronDownIcon } from '../../ui/Icons';
import { assert } from '../../../shared/core/assert';
import { useEffect, useRef, useState } from 'react';
import type { PublishConfig } from '../../../shared/properties/publishConfig';
import { deploysFromStacki, parsePublishConfig, parsePublishSource, publishDefaultTarget } from '../../../shared/properties/publishConfig';
import { requestedDestination, type PublishRequestTarget } from '../../../shared/properties/publishDestinations';
import { useDestinationConfiguration } from './useDestinationConfiguration';
import { readMetadata, writeMetadata } from '../../ipc/projectMetadataBridge';
import Popup from '../../ui/Popup';
import { PublishSettings } from './PublishSettings';
import { PublishMenuOptions } from './PublishMenuOptions';
import { publishButtonState, UNKNOWN_PUBLISH_AVAILABILITY, type PublishAvailability, type PublishButtonState } from '../../../shared/properties/publishState';
import { usePublishConfiguration, configuredPublishAvailability } from './usePublishConfiguration';
import { cachedPublishingDiscovery } from './publishDiscoveryCache';
import { useTranslate } from '../../lib/i18n/useTranslate';
import './publishing.css';

interface Props {
  readonly projectPath: string;
  readonly busy: boolean;
  readonly availability?: PublishAvailability;
  readonly publish: (target: PublishRequestTarget) => void;
  readonly settingsClosed?: () => void;
  readonly refreshAvailability?: () => void;
}
type PublishChoice = PublishRequestTarget | 'default';

export function PublishControl({
  projectPath,
  busy,
  publish,
  settingsClosed,
  refreshAvailability,
  availability: checkedAvailability = UNKNOWN_PUBLISH_AVAILABILITY,
}: Props) {
  const translate = useTranslate();
  const { open, setOpen, settings, checking, run, openSettings, closeSettings } = usePublishMenu(projectPath, publish, settingsClosed, refreshAvailability);
  const configuration = usePublishConfiguration(projectPath, { open, settings, checking });
  const destinations = useDestinationConfiguration(projectPath, { open, settings, checking });
  const defaultTarget = 'config' in configuration ? publishDefaultTarget(configuration.config) : 'all';
  const availability = configuredPublishAvailability(checkedAvailability, configuration);
  const provider = 'config' in configuration ? configuration.config.hosting.provider : 'none';
  const repositoryURL = usePublishRepositoryURL(projectPath, availability);
  const container = useRef<HTMLDivElement>(null);
  const state = publishButtonState(availability, defaultTarget);
  return (
    <div
      className="stacki-publish-control"
      ref={container}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          setOpen(false);
        }
      }}
    >
      <PublishButtons
        busy={busy}
        checking={checking}
        state={state}
        custom={'config' in configuration && configuration.config.customHosting !== undefined}
        open={open}
        publish={() => run('default')}
        toggle={() => setOpen(!open)}
      />
      <Popup
        mode="popover"
        portal={false}
        open={open}
        anchor={container.current ?? undefined}
        onClose={() => setOpen(false)}
        className={destinations.length === 0 ? 'stacki-publish-menu' : 'stacki-publish-menu stacki-publish-menu-long'}
        label={translate('publish.menu.options')}
      >
        <PublishMenuOptions
          key={projectPath}
          projectPath={projectPath}
          publish={run}
          availability={availability}
          repositoryURL={repositoryURL}
          busy={busy || checking}
          provider={provider}
          config={'config' in configuration ? configuration.config : undefined}
          destinations={destinations}
          openSettings={openSettings}
        />
      </Popup>
      {settings && <PublishSettings key={projectPath} projectPath={projectPath} close={closeSettings} />}
    </div>
  );
}

function usePublishMenu(
  projectPath: string,
  publish: Props['publish'],
  settingsClosed: Props['settingsClosed'],
  refreshAvailability: Props['refreshAvailability'],
) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open || !refreshAvailability) {
      return undefined;
    }
    refreshAvailability();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        refreshAvailability();
      }
    }, 30_000);
    return () => clearInterval(timer);
  }, [open, refreshAvailability]);
  const { settings, setSettings, checking, prepare } = usePublishSetup(projectPath, publish);
  const run = (target: PublishChoice) => {
    setOpen(false);
    void prepare(target);
  };
  const openSettings = () => {
    setOpen(false);
    setSettings(true);
  };
  const closeSettings = () => {
    setSettings(false);
    settingsClosed?.();
  };
  return { open, setOpen, settings, checking, run, openSettings, closeSettings };
}

function usePublishRepositoryURL(projectPath: string, availability: PublishAvailability) {
  const [known, setKnown] = useState<{
    readonly projectPath: string;
    readonly url: string | undefined;
  }>({ projectPath, url: undefined });
  const discovered = availability.githubPush?.repositoryUrl;
  useEffect(() => {
    setKnown((previous) => ({
      projectPath,
      url: discovered ?? (previous.projectPath === projectPath ? previous.url : undefined),
    }));
  }, [projectPath, discovered]);
  return discovered ?? (known.projectPath === projectPath ? known.url : undefined);
}

function PublishButtons(props: {
  readonly busy: boolean;
  readonly checking: boolean;
  readonly state: PublishButtonState;
  readonly custom: boolean;
  readonly open: boolean;
  readonly publish: () => void;
  readonly toggle: () => void;
}) {
  const translate = useTranslate();
  const current = props.state === 'current';
  const rest = translate(props.custom ? 'publish.custom.nothingNew' : 'publish.upToDate');
  const resting = props.state !== 'ready' && !props.busy;
  return (
    <div className="stacki-publish-split" data-state={resting ? props.state : 'ready'}>
      <span className="stacki-publish-main" data-tooltip={current ? rest : undefined}>
        <button
          className={resting ? undefined : 'primary'}
          disabled={props.busy || props.checking || current}
          aria-description={current ? rest : undefined}
          onClick={props.publish}
        >
          {props.busy ? translate('publish.busy') : translate('publish.label')}
        </button>
      </span>
      <button
        className={resting ? 'stacki-publish-arrow' : 'primary stacki-publish-arrow'}
        aria-label={translate('publish.moreOptions')}
        aria-expanded={props.open}
        disabled={props.busy || props.checking}
        onClick={props.toggle}
      >
        <ChevronDownIcon size={12} />
      </button>
    </div>
  );
}

function usePublishSetup(projectPath: string, publish: Props['publish']) {
  const [settings, setSettings] = useState(false);
  const [checking, setChecking] = useState(false);
  const pending = useRef(false);
  const prepare = async (choice: PublishChoice) => {
    if (pending.current) {
      return;
    }
    pending.current = true;
    setChecking(true);
    try {
      const target = await preparePublishTarget(projectPath, choice);
      if (target === undefined) {
        setSettings(true);
      } else {
        publish(target);
      }
    } catch {
      setSettings(true);
    } finally {
      pending.current = false;
      setChecking(false);
    }
  };
  return { settings, setSettings, checking, prepare };
}

async function preparePublishTarget(projectPath: string, choice: PublishChoice): Promise<PublishRequestTarget | undefined> {
  if (choice !== 'default' && requestedDestination(choice) !== undefined) {
    return choice;
  }
  const file = await readMetadata(projectPath, 'publish');
  const config = parsePublishSource(file.source);
  const target = choice === 'default' ? publishDefaultTarget(config) : choice;
  assert(requestedDestination(target) === undefined, 'A destination request was answered above');
  if (target === 'github') {
    return target;
  }
  if (file.source === undefined) {
    return (await saveLinkedHosting(projectPath, config)) ? target : undefined;
  }
  if (target === 'hosting' && !deploysFromStacki(config)) {
    return undefined;
  }
  return target;
}

async function saveLinkedHosting(projectPath: string, config: PublishConfig): Promise<boolean> {
  const discovery = await cachedPublishingDiscovery(projectPath, { provider: 'linked', account: '' }, 'refresh');
  if (discovery.kind !== 'ready') {
    return false;
  }
  const linked = discovery.projects.length === 1 ? discovery.projects[0] : undefined;
  if (linked === undefined) {
    return false;
  }
  if (linked.hosting.provider === 'none') {
    return false;
  }
  const validated = parsePublishConfig({ ...config, hosting: linked.hosting });
  await writeMetadata(projectPath, {
    kind: 'publish',
    source: JSON.stringify(validated, undefined, 2) + '\n',
  });
  return true;
}
