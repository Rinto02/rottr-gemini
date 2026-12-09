export type PipelineStage =
  | 'inspector'
  | 'manifest'
  | 'adreno'
  | 'touch'
  | 'export';

export type IsoFormatType = 'trimmed-xiso' | 'xgd2' | 'xgd3' | 'extracted-xex';

export type LinuxDistro = 'ubuntu-wsl2' | 'debian' | 'arch' | 'fedora';

export type AdrenoDriverProfile = 'qualcomm-stock' | 'mesa-turnip' | 'auto-select';

export type SwitchTableMode = 'auto' | 'strict-jump-tables' | 'dynamic-fallback';

export type OptLevel = 'O2' | 'O3' | 'O3-lto';

export interface FunctionOverride {
  id: string;
  address: string;
  symbol: string;
  action: 'stub-zero' | 'stub-one' | 'hle-hook' | 'skip-recomp';
  note: string;
}

export interface RecompConfig {
  xexPath: string;
  gameRootDir: string;
  entryPointOverride: string;
  imageBaseHex: string;
  stackSizeKb: number;
  heapSizeMb: number;
  switchTableMode: SwitchTableMode;
  longjmpFallback: boolean;
  skipUnreachableData: boolean;
  generateDebugSymbols: boolean;
  splitCodegenUnits: number;
  functionOverrides: FunctionOverride[];
}

export interface HostNdkConfig {
  distro: LinuxDistro;
  isWsl2: boolean;
  isoFileName: string;
  workspaceDir: string;
  rexglueSdkDir: string;
  androidNdkVersion: string;
  androidApiLevel: number;
  ninjaJobs: number;
  clangOptLevel: OptLevel;
  adbTargetMode: 'usb' | 'wireless';
  adbWirelessAddress: string;
}

export interface AdrenoVulkanConfig {
  driverProfile: AdrenoDriverProfile;
  targetSocTier: 'adreno-7xx-8xx' | 'adreno-6xx' | 'universal-adreno';
  resolutionScale: 0.75 | 1.0 | 1.25 | 1.5;
  enableFsr1: boolean;
  enableSpirvDiskCache: boolean;
  use16KbPageAlignment: boolean;
  enableValidationLayers: boolean;
  presentMode: 'fifo-vsync' | 'mailbox-low-latency' | 'immediate';
  textureCompressionMode: 'bc-to-astc' | 'bc-decompressed-rgba8';
  maxDrawThreads: number;
}

export type VirtualButtonId =
  | 'dpad'
  | 'leftStick'
  | 'rightStick'
  | 'abxy'
  | 'lb'
  | 'rb'
  | 'lt'
  | 'rt'
  | 'start'
  | 'back';

export interface VirtualControlItem {
  id: VirtualButtonId;
  label: string;
  enabled: boolean;
  xPercent: number;
  yPercent: number;
  scale: number;
  opacity: number;
}

export interface TouchLayoutConfig {
  presetName: 'action' | 'racing' | 'gamepad-only';
  showOverlayWhenGamepadConnected: boolean;
  hapticFeedback: boolean;
  stickDeadzone: number;
  controls: VirtualControlItem[];
}

export interface PortProfile {
  id: string;
  name: string;
  slug: string;
  packageName: string;
  titleId: string;
  mediaId: string;
  publisherCode: string;
  version: string;
  discNumber: number;
  discCount: number;
  isoFormat: IsoFormatType;
  updatedAt: string;
  recomp: RecompConfig;
  hostNdk: HostNdkConfig;
  adreno: AdrenoVulkanConfig;
  touch: TouchLayoutConfig;
}

export interface XexOptionalHeaderEntry {
  keyHex: string;
  name: string;
  rawValueHex: string;
}

export interface BinaryInspectionResult {
  kind: 'xex2' | 'iso' | 'unknown';
  fileName: string;
  fileSizeBytes: number;
  valid: boolean;
  summary: string;
  errors: string[];
  hexPreview: { offset: string; bytes: string; ascii: string }[];
  isoDetails?: {
    format: IsoFormatType;
    partitionOffsetHex: string;
    rootSector: number;
    rootSize: number;
    masteringDate: string;
    discoveredEntries: string[];
  };
  xexDetails?: {
    magic: string;
    moduleFlagsHex: string;
    decodedFlags: string[];
    peOffsetHex: string;
    securityOffsetHex: string;
    optionalHeaderCount: number;
    titleId: string;
    publisherCode: string;
    mediaId: string;
    saveGameId: string;
    version: string;
    baseVersion: string;
    entryPointHex: string;
    imageBaseHex: string;
    stackSizeBytes: number;
    heapSizeBytes: number;
    discNumber: number;
    discCount: number;
    originalPeName?: string;
    optionalHeaders: XexOptionalHeaderEntry[];
  };
}

export interface GeneratedFile {
  path: string;
  language: 'bash' | 'toml' | 'cmake' | 'json' | 'kotlin' | 'xml' | 'cpp' | 'markdown';
  description: string;
  content: string;
}
