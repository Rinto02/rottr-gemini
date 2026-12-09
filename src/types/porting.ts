export type PipelineStage =
  | 'inspector'
  | 'manifest'
  | 'adreno'
  | 'shaders'
  | 'profiler'
  | 'touch'
  | 'export';

export type IsoFormatType = 'trimmed-xiso' | 'xgd2' | 'xgd3' | 'extracted-xex';

export type LinuxDistro = 'ubuntu-wsl2' | 'debian' | 'arch' | 'fedora';

export type AdrenoDriverProfile =
  | 'qualcomm-stock'
  | 'mesa-turnip'
  | 'custom-adreno-zip'
  | 'auto-select';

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

export type AspectRatioMode =
  | 'native-16-9'
  | 'android-20-9'
  | 'foldable-16-10'
  | 'stretch-fill';

export type UpscaleFilterMode = 'fsr1' | 'bilinear' | 'nearest';

export type AstcBlockFootprint = 'adaptive-by-usage' | '4x4' | '6x6' | '8x8';

export type AstcTranscodeStage = 'hybrid-disk-cache' | 'offline-host' | 'runtime-compute';

export type AstcQualityPreset = 'fast' | 'medium' | 'thorough';

export interface AstcTranscodeConfig {
  blockFootprint: AstcBlockFootprint;
  transcodeStage: AstcTranscodeStage;
  qualityPreset: AstcQualityPreset;
  preserveNormalTwoChannel: boolean;
  srgbColorSpacePreserve: boolean;
  generateMipmapsOnTranscode: boolean;
  cacheBudgetMb: number;
}

export type AndroidAudioBackend = 'oboe-aaudio' | 'opensles' | 'oboe-force-opensles';

export type XmaDecoderMode = 'ffmpeg-xma2-neon' | 'rexglue-builtin-xma';

export interface AudioConfig {
  backend: AndroidAudioBackend;
  xmaDecoderMode: XmaDecoderMode;
  sampleRateHz: 48000 | 44100;
  channelLayout: 'stereo-downmix' | '5.1-surround-spatial';
  framesPerBurst: 96 | 128 | 192 | 256 | 512;
  ringBufferFrames: 1024 | 2048 | 4096;
  aaudioExclusiveMode: boolean;
  resamplerQuality: 'linear-fast' | 'sinc-neon';
}

export type VulkanValidationSeverity = 'error-only' | 'error-warning' | 'verbose-all';

export interface VulkanValidationConfig {
  strictErrorSeverity: boolean;
  severityLevel: VulkanValidationSeverity;
  enableSyncValidation: boolean;
  enableBestPracticesAdreno: boolean;
  abortOnValidationError: boolean;
  mirrorToSdcardDiagLog: boolean;
  bundleKhronosLayerSo: boolean;
}

export type TurnipTilingDebugMode = 'auto' | 'force-gmem' | 'force-sysmem' | 'noconform';

export interface AdrenoDriverConfig {
  selectedDriverPreset: string;
  customDriverArchiveName: string;
  customLibraryEntrypoint: string;
  customDriverMetaName: string;
  customDriverDir: string;
  allowInAppDriverChooser: boolean;
  useAdrenotoolsLibdlHook: boolean;
  forceTurboGpuClocks: boolean;
  autoFallbackToSystemIcd: boolean;
  turnipDebugMode: TurnipTilingDebugMode;
}

export interface AdrenoVulkanConfig {
  driverProfile: AdrenoDriverProfile;
  driverChooser?: AdrenoDriverConfig;
  targetSocTier: 'adreno-7xx-8xx' | 'adreno-6xx' | 'universal-adreno';
  resolutionScale: 0.75 | 1.0 | 1.25 | 1.5;
  resolutionScaleX?: number;
  resolutionScaleY?: number;
  lockResolutionAspect?: boolean;
  aspectRatioMode?: AspectRatioMode;
  targetDisplayWidth?: number;
  targetDisplayHeight?: number;
  upscaleFilter?: UpscaleFilterMode;
  allowRuntimeResolutionSwitch?: boolean;
  dynamicResTargetFps?: 0 | 30 | 60;
  enableFsr1: boolean;
  enableSpirvDiskCache: boolean;
  use16KbPageAlignment: boolean;
  enableValidationLayers: boolean;
  validation?: VulkanValidationConfig;
  presentMode: 'fifo-vsync' | 'mailbox-low-latency' | 'immediate';
  textureCompressionMode: 'bc-to-astc' | 'bc-decompressed-rgba8';
  astcTranscode?: AstcTranscodeConfig;
  maxDrawThreads: number;
}

export interface ShaderOptConfig {
  relaxPrecisionFp16: boolean;
  eliminateDeadBranches: boolean;
  eliminateDeadInserts: boolean;
  scalarizeUniformLoads: boolean;
  subgroupBallotOpt: boolean;
  stripDebugNames: boolean;
}

export type LogTimestampFormat = 'iso8601-compact' | 'ymd-hms' | 'epoch-ms';

export type LogFileNamingPattern = 'split-boot-diag' | 'unified-session';

export interface DiagnosticLoggingConfig {
  enabled: boolean;
  logDirPath: string;
  captureBootLogs: boolean;
  captureDiagnosticLogs: boolean;
  captureLogcatMirror: boolean;
  timestampFormat: LogTimestampFormat;
  fileNamingPattern: LogFileNamingPattern;
  flushIntervalSec: 0 | 1 | 5 | 15;
  maxRetainedFiles: number;
  grantAllFilesAccess: boolean;
}

export type PerfHudCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export type PerfHudLayoutMode = 'compact-strip' | 'stacked-panel';

export interface PerfHudConfig {
  enabled: boolean;
  corner: PerfHudCorner;
  layoutMode: PerfHudLayoutMode;
  showCpu: boolean;
  showGpu: boolean;
  showFps: boolean;
  showBatteryTempC: boolean;
  showBatteryChargePct: boolean;
  refreshIntervalMs: 250 | 500 | 1000;
  opacity: number;
  fontScale: number;
  logHudSamplesToSdcard: boolean;
}

export type GamepadProfileKind = 'xbox-360' | 'nintendo-switch' | 'classic-dinput';

export interface GamepadMappingConfig {
  enabled: boolean;
  autoHideTouchOverlay: boolean;
  bluetoothEnabled: boolean;
  usbOtgEnabled: boolean;
  supportXbox360: boolean;
  supportNintendoSwitch: boolean;
  supportClassicGeneric: boolean;
  swapNintendoAbxy: boolean;
  enableRumblePassthrough: boolean;
  triggerThreshold: number;
  maxPlayers: 1 | 2 | 4;
}

export type ProfilerTriggerMode = 'manual-overlay' | 'frame-spike-auto' | 'periodic-interval';

export interface GpuProfilerConfig {
  enabled: boolean;
  enableTimestampQueries: boolean;
  enablePipelineStats: boolean;
  enableDebugUtilsLabels: boolean;
  trackAdrenoGmemBinning: boolean;
  monitorShaderStalls: boolean;
  monitorMemoryBandwidth: boolean;
  triggerMode: ProfilerTriggerMode;
  spikeThresholdMs: number;
  captureEveryNFrames: number;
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
  audio?: AudioConfig;
  logging?: DiagnosticLoggingConfig;
  perfHud?: PerfHudConfig;
  gamepad?: GamepadMappingConfig;
  gpuProfiler?: GpuProfilerConfig;
  shaderOpt?: ShaderOptConfig;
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
