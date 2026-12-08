import { centralIcon, centralIconSize } from './central/CentralIcon';
import {
  add as centralAdd,
  arrowDown as centralArrowDown,
  arrowLeftRight as centralArrowLeftRight,
  arrowRight as centralArrowRight,
  arrowRotateClockwise as centralArrowRotateClockwise,
  asterisk as centralAsterisk,
  audio as centralAudio,
  braces as centralBraces,
  branch as centralBranch,
  bucket as centralBucket,
  bulletList as centralBulletList,
  calendar as centralCalendar,
  canvas as centralCanvas,
  devices as centralDevices,
  check as centralCheck,
  chevronDown as centralChevronDown,
  chevronLeft as centralChevronLeft,
  chevronRight as centralChevronRight,
  chevronUp as centralChevronUp,
  clock as centralClock,
  close as centralClose,
  code as centralCode,
  collapse as centralCollapse,
  collapseVertical as centralCollapseVertical,
  collection as centralCollection,
  comment as centralComment,
  cube as centralCube,
  marketplace as centralMarketplace,
  componentAdd as centralComponentAdd,
  componentEdit as centralComponentEdit,
  copy as centralCopy,
  corner as centralCorner,
  database as centralDatabase,
  macbookAir as centralMacbookAir,
  smartwatch1 as centralSmartwatch,
  studioDisplayXdr as centralStudioDisplayXdr,
  television as centralTelevision,
  studioDisplay as centralStudioDisplay,
  drag as centralDrag,
  droplet as centralDroplet,
  ease as centralEase,
  edit as centralEdit,
  expand as centralExpand,
  expandVertical as centralExpandVertical,
  external as centralExternal,
  eye as centralEye,
  eyeOff as centralEyeOff,
  file as centralFile,
  filter as centralFilter,
  folder as centralFolder,
  folderAdd as centralFolderAdd,
  folderOpen as centralFolderOpen,
  microphone as centralMicrophone,
  guide as centralGuide,
  globe as centralGlobe,
  liveFull as centralLiveFull,
  help as centralHelp,
  history as centralHistory,
  image as centralImage,
  layers as centralLayers,
  layout as centralLayout,
  link as centralLink,
  lock as centralLock,
  plug as centralPlug,
  barsThree as centralBarsThree,
  mail as centralMail,
  mapPin as centralMapPin,
  merge as centralMerge,
  more as centralMore,
  moreVertical as centralMoreVertical,
  number as centralNumber,
  mathScientific as centralMathScientific,
  mathNotes as centralMathNotes,
  brackets1 as centralBrackets1,
  openQuote2 as centralOpenQuote2,
  placeholder as centralPlaceholder,
  panelRight as centralPanelRight,
  paperclip as centralPaperclip,
  paragraph as centralParagraph,
  fileText as centralFileText,
  robot as centralRobot,
  phone as centralPhone,
  phoneCall as centralPhoneCall,
  pin as centralPin,
  play as centralPlay,
  properties as centralProperties,
  repeat as centralRepeat,
  search as centralSearch,
  shieldSearch as centralShieldSearch,
  flowDiagram as centralFlowDiagram,
  server as centralServer,
  zap as centralZap,
  moveFolder as centralMoveFolder,
  roles as centralRoles,
  settings as centralSettings,
  target as centralTarget,
  sort as centralSort,
  layoutGridTwo as centralLayoutGridTwo,
  listMenu as centralListMenu,
  textBlock as centralTextBlock,
  sparkle as centralSparkle,
  star as centralStar,
  sync as centralSync,
  table as centralTable,
  tablet as centralTablet,
  terminal as centralTerminal,
  text as centralText,
  textSize as centralTextSize,
  toggle as centralToggle,
  trashCanSimple as centralTrashCanSimple,
  redo as centralRedo,
  undo as centralUndo,
  unlink as centralUnlink,
  upload as centralUpload,
  styles as centralStyles,
  variables as centralVariables,
  warning as centralWarning,
  exclamationCircle as centralExclamationCircle,
  documentSparkle as centralDocumentSparkle,
} from './central/centralGeometry';
import { type IconProps, ASTRO_ASSET_ACCENT, I, I24 } from './IconBase';
import * as paths from './iconPaths';
export {
  ElementComponentIcon,
  ElementSlotIcon,
  CustomElementIcon,
  ElementDivIcon,
  ElementImageIcon,
  ElementSectionIcon,
  ElementListDefaultIcon,
  ElementListItemIcon,
  ElementLinkIcon,
  ElementHeading1Icon,
  ElementHeading2Icon,
  ElementHeading3Icon,
  ElementHeading4Icon,
  ElementHeading5Icon,
  ElementHeading6Icon,
  ElementVideoIcon,
  ElementFormBlockIcon,
  ElementInputIcon,
  ElementSelectIcon,
  ElementButtonIcon,
  HomeIcon,
  elementIcon,
} from './ElementIcons';

export { type IconProps, ASTRO_ASSET_ACCENT } from './IconBase';

export const ComponentEditIcon = /* @__PURE__ */ centralIcon(centralComponentEdit);

export const GitHubIcon = (props: IconProps) => (
  <I24 {...props}>
    <path fill="currentColor" d={paths.githubIconPath} />
  </I24>
);

export const GoogleIcon = (props: IconProps) => (
  <I24 {...props}>
    <path fill="currentColor" d={paths.googleIconPath} />
  </I24>
);

export const SanityIcon = (props: IconProps) => (
  <I24 {...props}>
    <path fill="currentColor" d={paths.sanityIconPath} />
  </I24>
);

export const PayloadIcon = (props: IconProps) => (
  <I24 {...props}>
    <path fill="currentColor" d={paths.payloadIconPath} />
  </I24>
);

export const EmDashIcon = (props: IconProps) => (
  <I24 {...props}>
    <g fill="currentColor" transform={`scale(${24 / paths.EMDASH_GRID_UNITS})`}>
      <path d={paths.emDashFramePath} />
      <path d={paths.emDashDashPath} />
    </g>
  </I24>
);

export const CloudflareIcon = (props: IconProps) => (
  <I24 {...props}>
    <path fill="currentColor" d="M16.9 18.5H6.6a4.1 4.1 0 0 1-.7-8.15 5.9 5.9 0 0 1 11.2-1.6 4.9 4.9 0 0 1-.2 9.75Z" />
  </I24>
);

export const BunnyIcon = (props: IconProps) => (
  <I24 {...props}>
    <g fill="currentColor">
      <ellipse cx="8.8" cy="6.6" rx="2" ry="4.9" transform="rotate(-12 8.8 6.6)" />
      <ellipse cx="15.2" cy="6.6" rx="2" ry="4.9" transform="rotate(12 15.2 6.6)" />
      <circle cx="12" cy="15.4" r="6.1" />
    </g>
  </I24>
);

export const BucketIcon = /* @__PURE__ */ centralIcon(centralBucket);

export const AudioFileIcon = /* @__PURE__ */ centralIcon(centralAudio);

export const LumosIcon = ({ size = 16, className, style }: IconProps) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 123 120"
    fill="currentColor"
    className={className}
    style={{ display: 'block', flexShrink: 0, ...style, pointerEvents: 'none' }}
    aria-hidden="true"
  >
    <path d={paths.lumosIconPath} />
  </svg>
);

export const AstroIcon = ({ size = 16, className, style }: IconProps) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 370 467"
    fill="currentColor"
    className={className}
    style={{ display: 'block', flexShrink: 0, ...style, pointerEvents: 'none' }}
    aria-hidden="true"
  >
    <path d={paths.astroIconFlamePath} />
    <path d={paths.astroIconLetterPath} />
  </svg>
);

export const FileIcon = /* @__PURE__ */ centralIcon(centralFile);
export const ServerIcon = /* @__PURE__ */ centralIcon(centralServer);
export const BuildOnVisitIcon = /* @__PURE__ */ centralIcon(centralZap);

export const InstructionsIcon = /* @__PURE__ */ centralIcon(centralFileText);

export const AgentIcon = /* @__PURE__ */ centralIcon(centralRobot);

export const RobotsIcon = /* @__PURE__ */ centralIcon(centralShieldSearch);

export const SitemapIcon = /* @__PURE__ */ centralIcon(centralFlowDiagram);

export const SkillIcon = /* @__PURE__ */ centralIcon(centralDocumentSparkle);

export const EaseIcon = /* @__PURE__ */ centralIcon(centralEase);

export const ComponentIcon = /* @__PURE__ */ centralIcon(centralCube);

export const GuideIcon = /* @__PURE__ */ centralIcon(centralGuide);

export const LayoutIcon = /* @__PURE__ */ centralIcon(centralLayout);

function mirroredInRightToLeft(Icon: ReturnType<typeof centralIcon>): ReturnType<typeof centralIcon> {
  return function MirroredIcon(props: IconProps & { readonly title?: string }) {
    const className = props.className === undefined ? 'icon-mirror-rtl' : `icon-mirror-rtl ${props.className}`;
    return <Icon {...props} className={className} />;
  };
}

export const PanelRightIcon = /* @__PURE__ */ mirroredInRightToLeft(/* @__PURE__ */ centralIcon(centralPanelRight));

export const TextIcon = /* @__PURE__ */ centralIcon(centralText);

export const CommentIcon = /* @__PURE__ */ centralIcon(centralComment);

export const CodeIcon = /* @__PURE__ */ centralIcon(centralCode);

export const PseudoElementIcon = (props: IconProps) => (
  <I {...props}>
    <path d="M5.5 5.25h.01M5.5 10.75h.01M10.5 5.25h.01M10.5 10.75h.01" strokeWidth={2.4} />
  </I>
);

export const PencilIcon = /* @__PURE__ */ centralIcon(centralEdit);

export const TagIcon = /* @__PURE__ */ centralIcon(centralCode);

export const ChevronLeftIcon = /* @__PURE__ */ mirroredInRightToLeft(/* @__PURE__ */ centralIcon(centralChevronLeft));

export const ChevronRightIcon = /* @__PURE__ */ mirroredInRightToLeft(/* @__PURE__ */ centralIcon(centralChevronRight));

export const PinIcon = /* @__PURE__ */ centralIcon(centralPin);

export const ChevronDownIcon = /* @__PURE__ */ centralIcon(centralChevronDown);

export const ChevronUpIcon = /* @__PURE__ */ centralIcon(centralChevronUp);

export const PlusIcon = /* @__PURE__ */ centralIcon(centralAdd);

export const RefreshIcon = /* @__PURE__ */ centralIcon(centralArrowRotateClockwise);

export const SyncIcon = /* @__PURE__ */ centralIcon(centralSync);

export const CloseIcon = /* @__PURE__ */ centralIcon(centralClose);

export const ComponentPropertiesIcon = /* @__PURE__ */ centralIcon(centralProperties);

export const VariableTextSizeIcon = /* @__PURE__ */ centralIcon(centralTextSize);

export const FieldNumberIcon = /* @__PURE__ */ centralIcon(centralNumber);

export const FieldListIcon = /* @__PURE__ */ centralIcon(centralBulletList);

export const ComponentPlusIcon = /* @__PURE__ */ centralIcon(centralComponentAdd);

export const ExpandVerticalIcon = /* @__PURE__ */ centralIcon(centralExpandVertical);

export const CollapseVerticalIcon = /* @__PURE__ */ centralIcon(centralCollapseVertical);

export const RepeatIcon = /* @__PURE__ */ centralIcon(centralRepeat);

export const PreviewIcon = /* @__PURE__ */ centralIcon(centralEye);

export const LockIcon = /* @__PURE__ */ centralIcon(centralLock);
export const PlugIcon = /* @__PURE__ */ centralIcon(centralPlug);

export const PlayIcon = /* @__PURE__ */ centralIcon(centralPlay);

export const FolderIcon = /* @__PURE__ */ centralIcon(centralFolder);

export const FolderDefaultIcon = /* @__PURE__ */ centralIcon(centralFolder);

export const CollectionIcon = /* @__PURE__ */ centralIcon(centralCollection);

export const FolderPlusIcon = /* @__PURE__ */ centralIcon(centralFolderAdd);

export const UploadCloudIcon = /* @__PURE__ */ centralIcon(centralUpload);

export const BracesIcon = /* @__PURE__ */ centralIcon(centralBraces);

export const ResetIcon = /* @__PURE__ */ centralIcon(centralUndo);

export const RedoIcon = /* @__PURE__ */ centralIcon(centralRedo);

export const DragIcon = /* @__PURE__ */ centralIcon(centralDrag);

export const HideIcon = /* @__PURE__ */ centralIcon(centralEyeOff);

export const RequiredIcon = /* @__PURE__ */ centralIcon(centralAsterisk);

export const PointerEventsNoneIcon = (props: IconProps) => (
  <I {...props} size={centralIconSize(props.size ?? 16)} strokeWidth={1}>
    <path d="M8.6 5.3 3 3l2.3 5.6m5.5-2.4 2.7 1.1-4.8 1.4-1.4 4.8-1.1-2.7M2.5 13.5l11-11" />
  </I>
);

export const CheckIcon = /* @__PURE__ */ centralIcon(centralCheck);
export const MicrophoneIcon = /* @__PURE__ */ centralIcon(centralMicrophone);

export const CornerIcon = /* @__PURE__ */ centralIcon(centralCorner);

export const BranchIcon = /* @__PURE__ */ centralIcon(centralBranch);

export const HistoryIcon = /* @__PURE__ */ centralIcon(centralHistory);

export const MergeIcon = /* @__PURE__ */ centralIcon(centralMerge);

export const ExternalIcon = /* @__PURE__ */ centralIcon(centralExternal);

export const MaximizeIcon = /* @__PURE__ */ centralIcon(centralExpand);

export const MinimizeIcon = /* @__PURE__ */ centralIcon(centralCollapse);

export const DesktopIcon = /* @__PURE__ */ centralIcon(centralStudioDisplay);

export const LaptopIcon = /* @__PURE__ */ centralIcon(centralMacbookAir);

export const StudioDisplayXdrIcon = /* @__PURE__ */ centralIcon(centralStudioDisplayXdr);

export const SmartwatchIcon = /* @__PURE__ */ centralIcon(centralSmartwatch);

export const TelevisionIcon = /* @__PURE__ */ centralIcon(centralTelevision);

export const TabletIcon = /* @__PURE__ */ centralIcon(centralTablet);

export const PhoneIcon = /* @__PURE__ */ centralIcon(centralPhone);

export const AssetManagerIcon = /* @__PURE__ */ centralIcon(centralImage, 20);

export const CmsIcon = /* @__PURE__ */ centralIcon(centralDatabase, 20);

export const AppsIcon = /* @__PURE__ */ centralIcon(centralMarketplace, 20);

export const StackiMarkIcon = ({ size = 16, className, style }: IconProps) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 458 458"
    fill="none"
    className={className}
    style={{ display: 'block', flexShrink: 0, ...style }}
    aria-hidden="true"
  >
    <path d={paths.stackiMarkPath} fill="currentColor" />
  </svg>
);

export const PagePanelIcon = /* @__PURE__ */ centralIcon(centralFile, 20);

export const NavigatorIcon = /* @__PURE__ */ centralIcon(centralBarsThree, 20);

export const ComponentFillIcon = /* @__PURE__ */ centralIcon(centralCube, 20);

export const LayersIcon = /* @__PURE__ */ centralIcon(centralLayers);

export const CanvasIcon = /* @__PURE__ */ centralIcon(centralCanvas);

export const AllBreakpointsIcon = /* @__PURE__ */ centralIcon(centralDevices);

export const MoreIcon = /* @__PURE__ */ centralIcon(centralMore);

export const MoreVerticalIcon = /* @__PURE__ */ centralIcon(centralMoreVertical);

export const CopyIcon = /* @__PURE__ */ centralIcon(centralCopy);

export const CompressIcon = /* @__PURE__ */ centralIcon(centralCollapse);


export const ParagraphIcon = /* @__PURE__ */ centralIcon(centralParagraph);

export const SwitchIcon = /* @__PURE__ */ centralIcon(centralToggle);

export const CalendarIcon = /* @__PURE__ */ centralIcon(centralCalendar);

export const ClockIcon = /* @__PURE__ */ centralIcon(centralClock);

export const MapPinIcon = /* @__PURE__ */ centralIcon(centralMapPin);

export const PaperclipIcon = /* @__PURE__ */ centralIcon(centralPaperclip);

export const MailIcon = /* @__PURE__ */ centralIcon(centralMail);

export const PhoneCallIcon = /* @__PURE__ */ centralIcon(centralPhoneCall);

export const DropletIcon = /* @__PURE__ */ centralIcon(centralDroplet);

export const HelpCircleIcon = /* @__PURE__ */ centralIcon(centralHelp);

export const WarningTriangleIcon = /* @__PURE__ */ centralIcon(centralWarning);

export const ExclamationCircleIcon = /* @__PURE__ */ centralIcon(centralExclamationCircle);

export const GearIcon = /* @__PURE__ */ centralIcon(centralSettings);
export const MoveFolderIcon = /* @__PURE__ */ centralIcon(centralMoveFolder);
export const TargetIcon = /* @__PURE__ */ centralIcon(centralTarget);
export const UsersIcon = /* @__PURE__ */ centralIcon(centralRoles);

export const TrashIcon = /* @__PURE__ */ centralIcon(centralTrashCanSimple);

export const FolderOpenIcon = /* @__PURE__ */ centralIcon(centralFolderOpen);

export const SparkleIcon = /* @__PURE__ */ centralIcon(centralSparkle);
export const StarIcon = /* @__PURE__ */ centralIcon(centralStar);

export const UploadIcon = /* @__PURE__ */ centralIcon(centralUpload);

export const SearchIcon = /* @__PURE__ */ centralIcon(centralSearch);

export const FilterIcon = /* @__PURE__ */ centralIcon(centralFilter);

export const SortIcon = /* @__PURE__ */ centralIcon(centralSort);

export const GridViewIcon = /* @__PURE__ */ centralIcon(centralLayoutGridTwo);
export const ListViewIcon = /* @__PURE__ */ centralIcon(centralTextBlock);
export const CompactListViewIcon = /* @__PURE__ */ centralIcon(centralListMenu);
export const TableViewIcon = /* @__PURE__ */ centralIcon(centralTable);
export const GlobeIcon = /* @__PURE__ */ centralIcon(centralGlobe);
export const LinkIcon = /* @__PURE__ */ centralIcon(centralLink);
export const FeedIcon = /* @__PURE__ */ centralIcon(centralLiveFull);

export const UnlinkIcon = /* @__PURE__ */ centralIcon(centralUnlink);

export const TerminalIcon = /* @__PURE__ */ centralIcon(centralTerminal);

export const ArrowDownIcon = /* @__PURE__ */ centralIcon(centralArrowDown);
export const ArrowRightIcon = /* @__PURE__ */ centralIcon(centralArrowRight);

const ROW_WRAP_ICON_FIRST_PATH =
  'M14.207 11.5L10.8535 14.8535L10.1465 14.1465L12.293 12H3V11H12.293L10.1465 8.85352' + 'L10.8535 8.14648L14.207 11.5ZM11 4H3V3H11V4Z';

export function RowWrapIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d={ROW_WRAP_ICON_FIRST_PATH} fill="currentColor" />
      <path opacity="0.4" d="M11 4.20703L4.20703 11H3V10.793L9.79297 4H11V4.20703Z" fill="currentColor" />
    </svg>
  );
}
export const ReplaceIcon = /* @__PURE__ */ centralIcon(centralArrowLeftRight);

const AstroImageIcon = /* @__PURE__ */ centralIcon(centralImage);
const AstroPictureIcon = /* @__PURE__ */ centralIcon(centralLayers);

export function astroAssetIcon(name: unknown, size = 16, className?: string, tint: 'astro' | 'inherit' = 'astro') {
  const Icon = name === 'Picture' ? AstroPictureIcon : AstroImageIcon;
  return <Icon size={size} className={className} style={tint === 'astro' ? { color: ASTRO_ASSET_ACCENT } : undefined} />;
}

export const FieldSwitchIcon = /* @__PURE__ */ centralIcon(centralToggle);

export const VariableIcon = /* @__PURE__ */ centralIcon(centralVariables, 20);
export const PaintBrushIcon = /* @__PURE__ */ centralIcon(centralStyles, 20);

export const ValueFunctionIcon = /* @__PURE__ */ centralIcon(centralMathScientific);

export const FrontmatterVariableIcon = /* @__PURE__ */ centralIcon(centralMathNotes);
export const ValueTextIcon = /* @__PURE__ */ centralIcon(centralOpenQuote2);
export const ValueListIcon = /* @__PURE__ */ centralIcon(centralBrackets1);
export const ValueUnknownIcon = /* @__PURE__ */ centralIcon(centralPlaceholder);
