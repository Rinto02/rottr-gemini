import { Lock, RotateCcw, Unlock, Upload } from 'lucide-react';
import { ChangeEvent, useState } from 'react';
import {
  ADRENO_DRIVER_PRESETS,
  DEFAULT_ADRENO_DRIVER_CONFIG,
  DEFAULT_ASTC_CONFIG,
  DEFAULT_AUDIO_CONFIG,
  DEFAULT_LOGGING_CONFIG,
  DEFAULT_VK_VALIDATION_CONFIG,
} from '../../data/presets';
import {
  AdrenoDriverConfig,
  AdrenoDriverProfile,
  AndroidAudioBackend,
  AspectRatioMode,
  AstcBlockFootprint,
  AstcQualityPreset,
  AstcTranscodeStage,
  AudioConfig,
  DiagnosticLoggingConfig,
  LinuxDistro,
  LogFileNamingPattern,
  LogTimestampFormat,
  OptLevel,
  PortProfile,
  TurnipTilingDebugMode,
  UpscaleFilterMode,
  VulkanValidationConfig,
  VulkanValidationSeverity,
  XmaDecoderMode,
} from '../../types/porting';

interface AdrenoNdkStageProps {
  profile: PortProfile;
  onUpdateProfile: (updater: (prev: PortProfile) => PortProfile) => void;
  onNextStage: () => void;
}

const RES_PRESETS = [
  { label: '0.50x', sub: '360p', scale: 0.5 },
  { label: '0.75x', sub: '540p', scale: 0.75 },
  { label: '1.00x', sub: '720p', scale: 1.0 },
  { label: '1.25x', sub: '900p', scale: 1.25 },
  { label: '1.50x', sub: '1080p', scale: 1.5 },
  { label: '2.00x', sub: '1440p', scale: 2.0 },
  { label: '3.00x', sub: '2160p', scale: 3.0 },
] as const;

const DISPLAY_PRESETS = [
  { label: '1280 × 720 (720p 16:9)', w: 1280, h: 720 },
  { label: '1920 × 1080 (1080p 16:9)', w: 1920, h: 1080 },
  { label: '2400 × 1080 (Flagship 20:9)', w: 2400, h: 1080 },
  { label: '2560 × 1440 (QHD+ 16:9)', w: 2560, h: 1440 },
  { label: '3200 × 1440 (WQHD+ 20:9)', w: 3200, h: 1440 },
];

export function AdrenoNdkStage({
  profile,
  onUpdateProfile,
  onNextStage,
}: AdrenoNdkStageProps) {
  const [driverInspectMsg, setDriverInspectMsg] = useState<string | null>(null);
  const scaleX = profile.adreno.resolutionScaleX ?? profile.adreno.resolutionScale ?? 1.0;
  const scaleY = profile.adreno.resolutionScaleY ?? profile.adreno.resolutionScale ?? 1.0;
  const lockAspect = profile.adreno.lockResolutionAspect ?? true;
  const aspectMode = profile.adreno.aspectRatioMode ?? 'native-16-9';
  const dispW = profile.adreno.targetDisplayWidth ?? 2400;
  const dispH = profile.adreno.targetDisplayHeight ?? 1080;
  const upscaleFilter =
    profile.adreno.upscaleFilter ?? (profile.adreno.enableFsr1 ? 'fsr1' : 'bilinear');
  const allowRuntimeSwitch = profile.adreno.allowRuntimeResolutionSwitch ?? true;
  const drsFps = profile.adreno.dynamicResTargetFps ?? 30;
  const astc = profile.adreno.astcTranscode ?? DEFAULT_ASTC_CONFIG;
  const isAstcEnabled = profile.adreno.textureCompressionMode === 'bc-to-astc';
  const audio: AudioConfig = profile.audio ?? DEFAULT_AUDIO_CONFIG;
  const logging: DiagnosticLoggingConfig = profile.logging ?? DEFAULT_LOGGING_CONFIG;
  const vkVal: VulkanValidationConfig = {
    ...DEFAULT_VK_VALIDATION_CONFIG,
    ...(profile.adreno.validation ?? {}),
  };
  const driverCfg: AdrenoDriverConfig = {
    ...DEFAULT_ADRENO_DRIVER_CONFIG,
    ...(profile.adreno.driverChooser ?? {}),
  };

  const normalizedLogDir = (logging.logDirPath || '/sdcard/rottr-logs').replace(/\/+$/, '');
  const now = new Date();
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const sampleStamp = (() => {
    const yyyy = now.getFullYear();
    const mm = pad2(now.getMonth() + 1);
    const dd = pad2(now.getDate());
    const hh = pad2(now.getHours());
    const mi = pad2(now.getMinutes());
    const ss = pad2(now.getSeconds());
    if (logging.timestampFormat === 'ymd-hms') {
      return `${yyyy}${mm}${dd}_${hh}${mi}${ss}`;
    }
    if (logging.timestampFormat === 'epoch-ms') {
      return String(now.getTime());
    }
    return `${yyyy}-${mm}-${dd}_${hh}-${mi}-${ss}`;
  })();

  const previewBootFile =
    logging.fileNamingPattern === 'split-boot-diag'
      ? `${normalizedLogDir}/boot_${sampleStamp}.log`
      : `${normalizedLogDir}/rottr_session_${sampleStamp}.log`;
  const previewDiagFile =
    logging.fileNamingPattern === 'split-boot-diag'
      ? `${normalizedLogDir}/diag_${sampleStamp}.log`
      : `${normalizedLogDir}/rottr_session_${sampleStamp}.log`;

  const callbackMs = (audio.framesPerBurst / audio.sampleRateHz) * 1000;
  const ringHeadroomMs = (audio.ringBufferFrames / audio.sampleRateHz) * 1000;
  const estOutputLatencyMs = (() => {
    if (audio.backend === 'oboe-aaudio') {
      return callbackMs * (audio.aaudioExclusiveMode ? 2.0 : 3.0) + 2.5;
    }
    if (audio.backend === 'oboe-force-opensles') {
      return callbackMs * 4.0 + 10.0;
    }
    return callbackMs * 4.0 + 14.0;
  })();

  function updateAudio(patch: Partial<AudioConfig>) {
    onUpdateProfile((prev) => ({
      ...prev,
      audio: {
        ...(prev.audio ?? DEFAULT_AUDIO_CONFIG),
        ...patch,
      },
    }));
  }

  function updateLogging(patch: Partial<DiagnosticLoggingConfig>) {
    onUpdateProfile((prev) => ({
      ...prev,
      logging: {
        ...(prev.logging ?? DEFAULT_LOGGING_CONFIG),
        ...patch,
      },
    }));
  }

  function updateVkValidation(patch: Partial<VulkanValidationConfig>) {
    onUpdateProfile((prev) => ({
      ...prev,
      adreno: {
        ...prev.adreno,
        validation: {
          ...DEFAULT_VK_VALIDATION_CONFIG,
          ...(prev.adreno.validation ?? {}),
          ...patch,
        },
      },
    }));
  }

  function updateDriverChooser(
    patch: Partial<AdrenoDriverConfig>,
    nextProfile?: AdrenoDriverProfile,
  ) {
    onUpdateProfile((prev) => ({
      ...prev,
      adreno: {
        ...prev.adreno,
        ...(nextProfile ? { driverProfile: nextProfile } : {}),
        driverChooser: {
          ...DEFAULT_ADRENO_DRIVER_CONFIG,
          ...(prev.adreno.driverChooser ?? {}),
          ...patch,
        },
      },
    }));
  }

  async function handleCustomDriverInspect(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const slice = await file.slice(0, 65536).arrayBuffer();
    const bytes = new Uint8Array(slice);
    const sizeLabel =
      file.size >= 1024 * 1024
        ? `${(file.size / (1024 * 1024)).toFixed(2)} MB`
        : `${Math.round(file.size / 1024)} KB`;

    const isElf =
      bytes.length >= 20 &&
      bytes[0] === 0x7f &&
      bytes[1] === 0x45 &&
      bytes[2] === 0x4c &&
      bytes[3] === 0x46;
    const isZip =
      bytes.length >= 4 &&
      bytes[0] === 0x50 &&
      bytes[1] === 0x4b &&
      (bytes[2] === 0x03 || bytes[2] === 0x05);

    if (isElf) {
      const is64Bit = bytes[4] === 2;
      const eMachine = bytes[18] | (bytes[19] << 8);
      const isArm64 = is64Bit && eMachine === 0xb7;
      updateDriverChooser(
        {
          selectedDriverPreset: 'custom-package',
          customDriverArchiveName: file.name,
          customLibraryEntrypoint: file.name,
          customDriverMetaName: `${file.name} (${isArm64 ? 'ARM64 ELF' : 'ELF Shared Object'})`,
          useAdrenotoolsLibdlHook: true,
        },
        'custom-adreno-zip',
      );
      setDriverInspectMsg(
        isArm64
          ? `Verified AArch64 ELF shared object (${file.name} · ${sizeLabel})`
          : `ELF detected (${file.name} · ${sizeLabel}) — warning: expected ARM64 e_machine 0xB7`,
      );
      return;
    }

    if (isZip) {
      const ascii = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
      const libMatch = ascii.match(/"libraryName"\s*:\s*"([^"]+)"/);
      const nameMatch = ascii.match(/"name"\s*:\s*"([^"]+)"/);
      const detectedSo = libMatch?.[1] || 'libvulkan_freedreno.so';
      const detectedMeta = nameMatch?.[1] || file.name.replace(/\.zip$/i, '');

      updateDriverChooser(
        {
          selectedDriverPreset: 'custom-package',
          customDriverArchiveName: file.name,
          customLibraryEntrypoint: detectedSo,
          customDriverMetaName: detectedMeta,
          useAdrenotoolsLibdlHook: true,
        },
        'custom-adreno-zip',
      );
      setDriverInspectMsg(
        libMatch
          ? `AdrenoTools ZIP inspected (${file.name} · ${sizeLabel}) -> entrypoint ${detectedSo}`
          : `AdrenoTools ZIP loaded (${file.name} · ${sizeLabel}) -> default entrypoint ${detectedSo}`,
      );
      return;
    }

    setDriverInspectMsg(
      `Unsupported header in ${file.name} (${sizeLabel}); select an AdrenoTools .zip archive or ARM64 .so ICD.`,
    );
  }

  const astcStats = (() => {
    if (!isAstcEnabled) {
      return { bpp: 32.0, poolMb: 2048, savingsPct: 0 };
    }
    switch (astc.blockFootprint) {
      case '4x4':
        return { bpp: 8.0, poolMb: 512, savingsPct: 75 };
      case '6x6':
        return { bpp: 3.56, poolMb: 228, savingsPct: 89 };
      case '8x8':
        return { bpp: 2.0, poolMb: 128, savingsPct: 94 };
      case 'adaptive-by-usage':
      default:
        return { bpp: 4.8, poolMb: 307, savingsPct: 85 };
    }
  })();

  const internalW = Math.round(1280 * scaleX);
  const internalH = Math.round(720 * scaleY);
  const megapixels = ((internalW * internalH) / 1_000_000).toFixed(2);
  const approxVramMb = Math.round((internalW * internalH * 16) / (1024 * 1024));

  function updateScale(axis: 'x' | 'y' | 'both', val: number) {
    const clamped = Math.max(0.5, Math.min(3.0, Math.round(val * 100) / 100));
    onUpdateProfile((prev) => {
      const locked = axis === 'both' ? true : prev.adreno.lockResolutionAspect ?? true;
      const nextX = axis === 'y' && !locked ? (prev.adreno.resolutionScaleX ?? 1.0) : clamped;
      const nextY = axis === 'x' && !locked ? (prev.adreno.resolutionScaleY ?? 1.0) : clamped;
      return {
        ...prev,
        adreno: {
          ...prev.adreno,
          resolutionScale: (nextX as 0.75 | 1.0 | 1.25 | 1.5),
          resolutionScaleX: nextX,
          resolutionScaleY: nextY,
        },
      };
    });
  }
  return (
    <div className="space-y-6">
      <div className="border-b border-slate-800/80 pb-4">
        <h1 className="text-xl font-semibold text-slate-100">
          03. Linux/WSL2 Host & Snapdragon Adreno Vulkan NDK
        </h1>
        <p className="text-sm text-slate-400 mt-1 max-w-2xl">
          Tune x86_64 cross-compilation presets for Android NDK <span className="font-mono text-slate-300">arm64-v8a</span> and configure Vulkan rendering behavior for Qualcomm Adreno GPUs.
        </p>
      </div>

      {/* Host Build Toolchain */}
      <div className="rounded-lg border border-slate-800 bg-[#111827] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <h2 className="text-sm font-semibold text-slate-100">
            Linux / WSL2 Build Environment
          </h2>
          <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={profile.hostNdk.isWsl2}
              onChange={(e) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  hostNdk: { ...prev.hostNdk, isWsl2: e.target.checked },
                }))
              }
              className="accent-emerald-500"
            />
            <span>Running inside Windows WSL2</span>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block">
            <span className="block text-xs font-medium text-slate-300 mb-1.5">
              Host Linux Distribution
            </span>
            <select
              value={profile.hostNdk.distro}
              onChange={(e) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  hostNdk: { ...prev.hostNdk, distro: e.target.value as LinuxDistro },
                }))
              }
              className="w-full px-3 py-2 text-sm bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-emerald-500"
            >
              <option value="ubuntu-wsl2">Ubuntu 22.04 / 24.04 (WSL2 or Native)</option>
              <option value="debian">Debian 12+</option>
              <option value="arch">Arch Linux</option>
              <option value="fedora">Fedora Workstation</option>
            </select>
          </label>

          <label className="block">
            <span className="block text-xs font-medium text-slate-300 mb-1.5">
              Source ISO Filename
            </span>
            <input
              type="text"
              value={profile.hostNdk.isoFileName}
              onChange={(e) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  hostNdk: { ...prev.hostNdk, isoFileName: e.target.value },
                }))
              }
              className="w-full px-3 py-2 text-sm font-mono bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-emerald-500"
            />
          </label>

          <label className="block">
            <span className="block text-xs font-medium text-slate-300 mb-1.5">
              Workspace Directory
            </span>
            <input
              type="text"
              value={profile.hostNdk.workspaceDir}
              onChange={(e) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  hostNdk: { ...prev.hostNdk, workspaceDir: e.target.value },
                }))
              }
              className="w-full px-3 py-2 text-sm font-mono bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-emerald-500"
            />
          </label>

          <label className="block">
            <span className="block text-xs font-medium text-slate-300 mb-1.5">
              ReXGlue SDK Root Path
            </span>
            <input
              type="text"
              value={profile.hostNdk.rexglueSdkDir}
              onChange={(e) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  hostNdk: { ...prev.hostNdk, rexglueSdkDir: e.target.value },
                }))
              }
              className="w-full px-3 py-2 text-sm font-mono bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-emerald-500"
            />
          </label>

          <label className="block">
            <span className="block text-xs font-medium text-slate-300 mb-1.5">
              Android NDK Version
            </span>
            <select
              value={profile.hostNdk.androidNdkVersion}
              onChange={(e) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  hostNdk: { ...prev.hostNdk, androidNdkVersion: e.target.value },
                }))
              }
              className="w-full px-3 py-2 text-sm font-mono bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-emerald-500"
            >
              <option value="27.2.12479018">27.2.12479018 (NDK r27c — 16KB Page Support)</option>
              <option value="26.3.11579264">26.3.11579264 (NDK r26d LTS)</option>
            </select>
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-xs font-medium text-slate-300 mb-1.5">
                Min API Level
              </span>
              <select
                value={profile.hostNdk.androidApiLevel}
                onChange={(e) =>
                  onUpdateProfile((prev) => ({
                    ...prev,
                    hostNdk: { ...prev.hostNdk, androidApiLevel: Number(e.target.value) },
                  }))
                }
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
              >
                <option value={29}>API 29 (Android 10)</option>
                <option value={31}>API 31 (Android 12)</option>
                <option value={33}>API 33 (Android 13)</option>
                <option value={34}>API 34 (Android 14)</option>
              </select>
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-slate-300 mb-1.5">
                Ninja Jobs
              </span>
              <input
                type="number"
                min={1}
                max={64}
                value={profile.hostNdk.ninjaJobs}
                onChange={(e) =>
                  onUpdateProfile((prev) => ({
                    ...prev,
                    hostNdk: {
                      ...prev.hostNdk,
                      ninjaJobs: Math.max(1, Math.min(64, Number(e.target.value) || 8)),
                    },
                  }))
                }
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
              />
            </label>
          </div>

          <label className="block">
            <span className="block text-xs font-medium text-slate-300 mb-1.5">
              Clang Optimization Flags
            </span>
            <select
              value={profile.hostNdk.clangOptLevel}
              onChange={(e) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  hostNdk: { ...prev.hostNdk, clangOptLevel: e.target.value as OptLevel },
                }))
              }
              className="w-full px-3 py-2 text-sm font-mono bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
            >
              <option value="O3-lto">-O3 -flto=thin (Best runtime speed)</option>
              <option value="O3">-O3 (Balanced compile time & speed)</option>
              <option value="O2">-O2 (Fastest incremental builds)</option>
            </select>
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-xs font-medium text-slate-300 mb-1.5">
                ADB Deploy Mode
              </span>
              <select
                value={profile.hostNdk.adbTargetMode}
                onChange={(e) =>
                  onUpdateProfile((prev) => ({
                    ...prev,
                    hostNdk: {
                      ...prev.hostNdk,
                      adbTargetMode: e.target.value as 'usb' | 'wireless',
                    },
                  }))
                }
                className="w-full px-3 py-2 text-sm bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
              >
                <option value="wireless">Wireless ADB (Ideal for WSL2)</option>
                <option value="usb">USB ADB</option>
              </select>
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-slate-300 mb-1.5">
                Device IP:Port
              </span>
              <input
                type="text"
                disabled={profile.hostNdk.adbTargetMode !== 'wireless'}
                value={profile.hostNdk.adbWirelessAddress}
                onChange={(e) =>
                  onUpdateProfile((prev) => ({
                    ...prev,
                    hostNdk: { ...prev.hostNdk, adbWirelessAddress: e.target.value },
                  }))
                }
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100 disabled:opacity-45"
              />
            </label>
          </div>
        </div>
      </div>

      {/* Snapdragon Adreno Vulkan Tuning */}
      <div className="rounded-lg border border-slate-800 bg-[#111827] p-5 space-y-4">
        <h2 className="text-sm font-semibold text-slate-100 border-b border-slate-800 pb-3">
          Snapdragon Adreno Vulkan Renderer Tuning
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block">
            <span className="block text-xs font-medium text-slate-300 mb-1.5">
              Target Snapdragon GPU Tier
            </span>
            <select
              value={profile.adreno.targetSocTier}
              onChange={(e) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  adreno: {
                    ...prev.adreno,
                    targetSocTier: e.target.value as PortProfile['adreno']['targetSocTier'],
                  },
                }))
              }
              className="w-full px-3 py-2 text-sm bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
            >
              <option value="adreno-7xx-8xx">Adreno 7xx / 8xx (Snapdragon 8 Gen 1–4)</option>
              <option value="adreno-6xx">Adreno 6xx (Snapdragon 855–888 / 778G)</option>
              <option value="universal-adreno">Universal Adreno Safe Baseline</option>
            </select>
          </label>

          <label className="block">
            <span className="block text-xs font-medium text-slate-300 mb-1.5">
              Vulkan Present Mode &amp; Pacing
            </span>
            <select
              value={profile.adreno.presentMode}
              onChange={(e) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  adreno: {
                    ...prev.adreno,
                    presentMode: e.target.value as PortProfile['adreno']['presentMode'],
                  },
                }))
              }
              className="w-full px-3 py-2 text-sm bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
            >
              <option value="mailbox-low-latency">Mailbox (Low Latency, Triple Buffered)</option>
              <option value="fifo-vsync">FIFO (Strict VSync, Lower Power)</option>
              <option value="immediate">Immediate (Unlocked Frame Timing)</option>
            </select>
          </label>

          <label className="block">
            <span className="block text-xs font-medium text-slate-300 mb-1.5">
              Xenos Texture Transcoding
            </span>
            <select
              value={profile.adreno.textureCompressionMode}
              onChange={(e) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  adreno: {
                    ...prev.adreno,
                    textureCompressionMode: e.target
                      .value as PortProfile['adreno']['textureCompressionMode'],
                  },
                }))
              }
              className="w-full px-3 py-2 text-sm bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
            >
              <option value="bc-to-astc">Transcode DXT/BCn to Adreno ASTC</option>
              <option value="bc-decompressed-rgba8">Software Decompress to RGBA8</option>
            </select>
          </label>

          <label className="block">
            <span className="block text-xs font-medium text-slate-300 mb-1.5">
              Vulkan Draw Command Threads
            </span>
            <input
              type="number"
              min={1}
              max={8}
              value={profile.adreno.maxDrawThreads}
              onChange={(e) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  adreno: {
                    ...prev.adreno,
                    maxDrawThreads: Math.max(1, Math.min(8, Number(e.target.value) || 4)),
                  },
                }))
              }
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
            />
          </label>
        </div>

        {/* Dedicated ReXGlue Adreno Driver Chooser (libadrenotools & Custom ICD) */}
        <div className="pt-3 border-t border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                ReXGlue Adreno Driver Chooser (<span className="font-mono text-slate-200">libadrenotools</span> &amp; Custom ICD)
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Configure Mesa Turnip, Qualcomm system ICD, or custom user-imported <span className="font-mono text-slate-300">.zip</span> / <span className="font-mono text-slate-300">.so</span> GPU drivers with in-app runtime switching.
              </p>
            </div>
            <div className="text-xs font-mono text-emerald-400 tabular-nums">
              {profile.adreno.driverProfile} · {driverCfg.customLibraryEntrypoint}
            </div>
          </div>

          {/* 4-Way Driver Loader Mode */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {(
              [
                {
                  id: 'mesa-turnip',
                  title: 'Mesa Turnip ICD',
                  sub: 'libvulkan_freedreno.so',
                  desc: 'Best Xenos BCn & geometry shader accuracy on Adreno 6xx–8xx.',
                },
                {
                  id: 'qualcomm-stock',
                  title: 'Qualcomm System ICD',
                  sub: '/vendor/lib64/hw',
                  desc: 'Uses ROM built-in proprietary driver without dlopen hook.',
                },
                {
                  id: 'custom-adreno-zip',
                  title: 'Custom .zip / .so',
                  sub: 'libadrenotools',
                  desc: 'Injects custom Turnip or Qualcomm driver zip from SDCard.',
                },
                {
                  id: 'auto-select',
                  title: 'Runtime Auto-Select',
                  sub: 'SoC Probe + Fallback',
                  desc: 'Picks Turnip on Adreno 6xx/7xx or falls back to OEM driver.',
                },
              ] as const
            ).map((opt) => {
              const selected = profile.adreno.driverProfile === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    if (opt.id === 'qualcomm-stock') {
                      updateDriverChooser(
                        {
                          selectedDriverPreset: 'system-default',
                          customDriverArchiveName: 'system_vendor_icd',
                          customLibraryEntrypoint: '/vendor/lib64/hw/vulkan.adreno.so',
                          customDriverMetaName: 'Android System Vendor ICD (Stock Qualcomm)',
                          useAdrenotoolsLibdlHook: false,
                        },
                        'qualcomm-stock',
                      );
                    } else if (opt.id === 'mesa-turnip') {
                      const fallbackPreset = ADRENO_DRIVER_PRESETS[0];
                      updateDriverChooser(
                        {
                          selectedDriverPreset: fallbackPreset.id,
                          customDriverArchiveName: fallbackPreset.archiveName,
                          customLibraryEntrypoint: fallbackPreset.entrypointSo,
                          customDriverMetaName: fallbackPreset.label,
                          useAdrenotoolsLibdlHook: true,
                        },
                        'mesa-turnip',
                      );
                    } else {
                      updateDriverChooser(
                        {
                          useAdrenotoolsLibdlHook: true,
                        },
                        opt.id,
                      );
                    }
                  }}
                  className={`text-left p-3 rounded-md border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#161E2E] border-emerald-500/60'
                      : 'bg-[#0B0F17] border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-100">{opt.title}</div>
                  <div className="text-[11px] font-mono text-emerald-400/90 mt-0.5 truncate">
                    {opt.sub}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1 leading-snug">{opt.desc}</div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
            <label className="block">
              <span className="block text-xs font-medium text-slate-300 mb-1.5">
                Bundled Driver Release Preset
              </span>
              <select
                value={driverCfg.selectedDriverPreset}
                onChange={(e) => {
                  const preset = ADRENO_DRIVER_PRESETS.find((p) => p.id === e.target.value);
                  if (!preset) {
                    updateDriverChooser({ selectedDriverPreset: 'custom-package' }, 'custom-adreno-zip');
                    return;
                  }
                  updateDriverChooser(
                    {
                      selectedDriverPreset: preset.id,
                      customDriverArchiveName: preset.archiveName,
                      customLibraryEntrypoint: preset.entrypointSo,
                      customDriverMetaName: preset.label,
                      useAdrenotoolsLibdlHook: preset.driverProfile !== 'qualcomm-stock',
                    },
                    preset.driverProfile,
                  );
                }}
                className="w-full px-3 py-2 text-sm bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
              >
                {ADRENO_DRIVER_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
                <option value="custom-package">Custom Imported Driver (.zip / .so)</option>
              </select>
            </label>

            <div>
              <span className="block text-xs font-medium text-slate-300 mb-1.5">
                Inspect Custom Driver Archive (.zip / .so)
              </span>
              <label className="inline-flex w-full items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-100 bg-[#161E2E] hover:bg-slate-800 border border-slate-700 rounded-md transition-colors cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                <span className="truncate font-mono">
                  {driverCfg.selectedDriverPreset === 'custom-package'
                    ? driverCfg.customDriverArchiveName
                    : 'Import AdrenoTools .zip or .so'}
                </span>
                <input
                  type="file"
                  accept=".zip,.so,application/zip,application/octet-stream"
                  onChange={handleCustomDriverInspect}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          {driverInspectMsg && (
            <div className="p-2.5 rounded-md border border-slate-800 bg-[#090D14] text-xs font-mono text-emerald-300">
              {driverInspectMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="block">
              <span className="block text-xs font-medium text-slate-300 mb-1.5">
                ICD Library Entrypoint (.so)
              </span>
              <input
                type="text"
                value={driverCfg.customLibraryEntrypoint}
                onChange={(e) =>
                  updateDriverChooser({ customLibraryEntrypoint: e.target.value })
                }
                className="w-full px-3 py-2 text-xs font-mono bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
              />
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-slate-300 mb-1.5">
                Device Driver Folder (SDCard)
              </span>
              <input
                type="text"
                value={driverCfg.customDriverDir}
                onChange={(e) => updateDriverChooser({ customDriverDir: e.target.value })}
                className="w-full px-3 py-2 text-xs font-mono bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
              />
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-slate-300 mb-1.5">
                Turnip <span className="font-mono">TU_DEBUG</span> Override
              </span>
              <select
                value={driverCfg.turnipDebugMode}
                disabled={profile.adreno.driverProfile === 'qualcomm-stock'}
                onChange={(e) =>
                  updateDriverChooser({
                    turnipDebugMode: e.target.value as TurnipTilingDebugMode,
                  })
                }
                className="w-full px-3 py-2 text-xs font-mono bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100 disabled:opacity-45"
              >
                <option value="auto">auto (Default Turnip GMEM)</option>
                <option value="force-gmem">gmem (Force Tile Binning)</option>
                <option value="force-sysmem">sysmem (Bypass GMEM Debug)</option>
                <option value="noconform">noconform (Relax Conform Checks)</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
              <input
                type="checkbox"
                checked={driverCfg.allowInAppDriverChooser}
                onChange={(e) =>
                  updateDriverChooser({ allowInAppDriverChooser: e.target.checked })
                }
                className="mt-0.5 accent-emerald-500"
              />
              <span>
                <span className="block text-xs font-medium text-slate-200">
                  In-App Driver Chooser
                </span>
                <span className="block text-[11px] text-slate-400 mt-0.5">
                  Pick .zip/.so inside Android menu
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
              <input
                type="checkbox"
                checked={driverCfg.useAdrenotoolsLibdlHook}
                onChange={(e) =>
                  updateDriverChooser({ useAdrenotoolsLibdlHook: e.target.checked })
                }
                className="mt-0.5 accent-emerald-500"
              />
              <span>
                <span className="block text-xs font-medium text-slate-200">
                  libadrenotools Hook
                </span>
                <span className="block text-[11px] text-slate-400 mt-0.5">
                  Non-root dlopen namespace bypass
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
              <input
                type="checkbox"
                checked={driverCfg.forceTurboGpuClocks}
                onChange={(e) =>
                  updateDriverChooser({ forceTurboGpuClocks: e.target.checked })
                }
                className="mt-0.5 accent-emerald-500"
              />
              <span>
                <span className="block text-xs font-medium text-slate-200">
                  Force Adreno Turbo Clocks
                </span>
                <span className="block text-[11px] text-slate-400 mt-0.5">
                  Locks sustained KGSL GPU opp clock
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
              <input
                type="checkbox"
                checked={driverCfg.autoFallbackToSystemIcd}
                onChange={(e) =>
                  updateDriverChooser({ autoFallbackToSystemIcd: e.target.checked })
                }
                className="mt-0.5 accent-emerald-500"
              />
              <span>
                <span className="block text-xs font-medium text-slate-200">
                  System ICD Fallback
                </span>
                <span className="block text-[11px] text-slate-400 mt-0.5">
                  Reverts if custom .so load fails
                </span>
              </span>
            </label>
          </div>
        </div>

        {/* Dedicated ReXGlue Resolution Changer & Display Scaler */}
        <div className="pt-3 border-t border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                ReXGlue Resolution Changer & Aspect Scaler
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Scales the Xbox 360 1280×720 Xenos framebuffer independently along X/Y axes and configures runtime resolution hot-swapping.
              </p>
            </div>
            <div className="text-xs font-mono text-emerald-400 tabular-nums">
              {internalW} × {internalH} px · {megapixels} MP · ~{approxVramMb} MB RT
            </div>
          </div>

          {/* Preset Scale Selector */}
          <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-[#0B0F17] border border-slate-800 rounded-md">
            {RES_PRESETS.map((preset) => {
              const isMatch =
                Math.abs(scaleX - preset.scale) < 0.01 &&
                Math.abs(scaleY - preset.scale) < 0.01;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => updateScale('both', preset.scale)}
                  className={`px-2.5 py-1.5 rounded text-xs font-mono tabular-nums transition-colors cursor-pointer whitespace-nowrap ${
                    isMatch
                      ? 'bg-emerald-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  {preset.label} ({preset.sub})
                </button>
              );
            })}
          </div>

          {/* Decoupled X / Y Scale Sliders */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
            <label className="sm:col-span-5 block">
              <span className="flex items-center justify-between text-xs font-medium text-slate-300 mb-1.5">
                <span>draw_resolution_scale_x</span>
                <span className="font-mono text-emerald-400 tabular-nums">
                  {scaleX.toFixed(2)}x ({internalW}px)
                </span>
              </span>
              <input
                type="range"
                min={0.5}
                max={3.0}
                step={0.25}
                value={scaleX}
                onChange={(e) => updateScale('x', Number(e.target.value))}
                className="w-full accent-emerald-500"
              />
            </label>

            <div className="sm:col-span-2 flex justify-center pb-1">
              <button
                type="button"
                onClick={() =>
                  onUpdateProfile((prev) => ({
                    ...prev,
                    adreno: {
                      ...prev.adreno,
                      lockResolutionAspect: !lockAspect,
                      resolutionScaleY: !lockAspect ? scaleX : scaleY,
                    },
                  }))
                }
                title={lockAspect ? 'Unlock X/Y scaling' : 'Lock X/Y scaling'}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                  lockAspect
                    ? 'bg-[#161E2E] border-emerald-500/40 text-emerald-300'
                    : 'bg-[#0B0F17] border-slate-700 text-slate-400 hover:text-slate-200'
                }`}
              >
                {lockAspect ? (
                  <>
                    <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Linked</span>
                  </>
                ) : (
                  <>
                    <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Split X/Y</span>
                  </>
                )}
              </button>
            </div>

            <label className="sm:col-span-5 block">
              <span className="flex items-center justify-between text-xs font-medium text-slate-300 mb-1.5">
                <span>draw_resolution_scale_y</span>
                <span className="font-mono text-emerald-400 tabular-nums">
                  {scaleY.toFixed(2)}x ({internalH}px)
                </span>
              </span>
              <input
                type="range"
                min={0.5}
                max={3.0}
                step={0.25}
                value={scaleY}
                onChange={(e) => updateScale('y', Number(e.target.value))}
                className="w-full accent-emerald-500"
              />
            </label>
          </div>

          {/* Aspect Ratio, Target Display & Upscale Filter */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block">
              <span className="block text-xs font-medium text-slate-300 mb-1.5">
                Android Display Aspect Ratio Mode
              </span>
              <select
                value={aspectMode}
                onChange={(e) =>
                  onUpdateProfile((prev) => ({
                    ...prev,
                    adreno: {
                      ...prev.adreno,
                      aspectRatioMode: e.target.value as AspectRatioMode,
                    },
                  }))
                }
                className="w-full px-3 py-2 text-sm bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
              >
                <option value="native-16-9">Native 16:9 (Exact Xenos Framing)</option>
                <option value="android-20-9">20:9 Ultrawide Phone Patch</option>
                <option value="foldable-16-10">16:10 Tablet / Foldable Inner Screen</option>
                <option value="stretch-fill">Stretch to Swapchain Bounds</option>
              </select>
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-slate-300 mb-1.5">
                Post-Process Upscaling Filter
              </span>
              <select
                value={upscaleFilter}
                onChange={(e) => {
                  const mode = e.target.value as UpscaleFilterMode;
                  onUpdateProfile((prev) => ({
                    ...prev,
                    adreno: {
                      ...prev.adreno,
                      upscaleFilter: mode,
                      enableFsr1: mode === 'fsr1',
                    },
                  }));
                }}
                className="w-full px-3 py-2 text-sm bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
              >
                <option value="fsr1">AMD FSR 1.0 (Edge-Adaptive Sharpening)</option>
                <option value="bilinear">Hardware Bilinear Blit</option>
                <option value="nearest">Nearest-Neighbor Integer Sharp</option>
              </select>
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-slate-300 mb-1.5">
                Target Device Display Preset
              </span>
              <select
                value={`${dispW}x${dispH}`}
                onChange={(e) => {
                  const [wStr, hStr] = e.target.value.split('x');
                  onUpdateProfile((prev) => ({
                    ...prev,
                    adreno: {
                      ...prev.adreno,
                      targetDisplayWidth: Number(wStr),
                      targetDisplayHeight: Number(hStr),
                    },
                  }));
                }}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
              >
                {DISPLAY_PRESETS.map((dp) => (
                  <option key={dp.label} value={`${dp.w}x${dp.h}`}>
                    {dp.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-slate-300 mb-1.5">
                Dynamic Resolution Scaling (DRS) Floor
              </span>
              <select
                value={drsFps}
                onChange={(e) =>
                  onUpdateProfile((prev) => ({
                    ...prev,
                    adreno: {
                      ...prev.adreno,
                      dynamicResTargetFps: Number(e.target.value) as 0 | 30 | 60,
                    },
                  }))
                }
                className="w-full px-3 py-2 text-sm bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
              >
                <option value={0}>Disabled (Fixed Internal Scale)</option>
                <option value={30}>Maintain 30 FPS (Step Down to 0.75x)</option>
                <option value={60}>Maintain 60 FPS (Step Down to 0.75x)</option>
              </select>
            </label>
          </div>

          {/* Runtime Switcher Toggle */}
          <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
            <input
              type="checkbox"
              checked={allowRuntimeSwitch}
              onChange={(e) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  adreno: {
                    ...prev.adreno,
                    allowRuntimeResolutionSwitch: e.target.checked,
                  },
                }))
              }
              className="mt-0.5 accent-emerald-500"
            />
            <span>
              <span className="block text-xs font-medium text-slate-200">
                Enable In-Game Runtime Resolution Changer Menu
              </span>
              <span className="block text-[11px] text-slate-400 mt-0.5">
                Exposes live Vulkan swapchain & Xenos framebuffer re-allocation (0.75x / 1.0x / 1.5x / 2.0x) inside the Android pause overlay without restarting.
              </span>
            </span>
          </label>
        </div>

        {/* Dedicated Adreno ASTC Texture Compression & Transcoding */}
        <div className="pt-3 border-t border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Adreno ASTC Texture Transcoding & VRAM Efficiency
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Converts Xbox 360 Xenos DXT/BCn textures to native Adreno ASTC blocks to prevent Qualcomm unified memory saturation.
              </p>
            </div>
            <div className="text-xs font-mono text-emerald-400 tabular-nums">
              {astcStats.bpp.toFixed(2)} bpp · ~{astcStats.poolMb} MB / 512 MB pool ·{' '}
              {astcStats.savingsPct}% saved vs RGBA8
            </div>
          </div>

          {isAstcEnabled ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block">
                  <span className="block text-xs font-medium text-slate-300 mb-1.5">
                    ASTC Block Footprint Profile
                  </span>
                  <select
                    value={astc.blockFootprint}
                    onChange={(e) =>
                      onUpdateProfile((prev) => ({
                        ...prev,
                        adreno: {
                          ...prev.adreno,
                          astcTranscode: {
                            ...(prev.adreno.astcTranscode ?? DEFAULT_ASTC_CONFIG),
                            blockFootprint: e.target.value as AstcBlockFootprint,
                          },
                        },
                      }))
                    }
                    className="w-full px-3 py-2 text-sm bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
                  >
                    <option value="adaptive-by-usage">
                      Adaptive by Texture Role (4x4 Normals · 6x6 Albedo · 8x8 Lightmap)
                    </option>
                    <option value="4x4">Uniform ASTC 4×4 (8.00 bpp — Max Fidelity)</option>
                    <option value="6x6">Uniform ASTC 6×6 (3.56 bpp — Balanced VRAM)</option>
                    <option value="8x8">Uniform ASTC 8×8 (2.00 bpp — Low-RAM 6GB/8GB)</option>
                  </select>
                </label>

                <label className="block">
                  <span className="block text-xs font-medium text-slate-300 mb-1.5">
                    Transcoding Pipeline Stage
                  </span>
                  <select
                    value={astc.transcodeStage}
                    onChange={(e) =>
                      onUpdateProfile((prev) => ({
                        ...prev,
                        adreno: {
                          ...prev.adreno,
                          astcTranscode: {
                            ...(prev.adreno.astcTranscode ?? DEFAULT_ASTC_CONFIG),
                            transcodeStage: e.target.value as AstcTranscodeStage,
                          },
                        },
                      }))
                    }
                    className="w-full px-3 py-2 text-sm bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
                  >
                    <option value="hybrid-disk-cache">
                      Hybrid (Runtime Compute + Persistent Android KTX2 Cache)
                    </option>
                    <option value="offline-host">
                      Offline Host Pre-Transcode (astcenc during port.sh)
                    </option>
                    <option value="runtime-compute">
                      Runtime Vulkan Compute Shader Only (Zero Extra Storage)
                    </option>
                  </select>
                </label>

                <label className="block">
                  <span className="block text-xs font-medium text-slate-300 mb-1.5">
                    ASTC Encoder Quality Preset
                  </span>
                  <select
                    value={astc.qualityPreset}
                    onChange={(e) =>
                      onUpdateProfile((prev) => ({
                        ...prev,
                        adreno: {
                          ...prev.adreno,
                          astcTranscode: {
                            ...(prev.adreno.astcTranscode ?? DEFAULT_ASTC_CONFIG),
                            qualityPreset: e.target.value as AstcQualityPreset,
                          },
                        },
                      }))
                    }
                    className="w-full px-3 py-2 text-sm bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
                  >
                    <option value="fast">Fast (-fast — Low Load Hitching)</option>
                    <option value="medium">Medium (-medium — Balanced Quality/Speed)</option>
                    <option value="thorough">Thorough (-thorough — Best Offline Compression)</option>
                  </select>
                </label>

                <label className="block">
                  <span className="block text-xs font-medium text-slate-300 mb-1.5">
                    Android ASTC Disk Cache Budget (MB)
                  </span>
                  <input
                    type="number"
                    min={256}
                    max={4096}
                    step={128}
                    disabled={astc.transcodeStage === 'runtime-compute'}
                    value={astc.cacheBudgetMb}
                    onChange={(e) =>
                      onUpdateProfile((prev) => ({
                        ...prev,
                        adreno: {
                          ...prev.adreno,
                          astcTranscode: {
                            ...(prev.adreno.astcTranscode ?? DEFAULT_ASTC_CONFIG),
                            cacheBudgetMb: Math.max(
                              256,
                              Math.min(4096, Number(e.target.value) || 1024),
                            ),
                          },
                        },
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100 disabled:opacity-45"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={astc.preserveNormalTwoChannel}
                    onChange={(e) =>
                      onUpdateProfile((prev) => ({
                        ...prev,
                        adreno: {
                          ...prev.adreno,
                          astcTranscode: {
                            ...(prev.adreno.astcTranscode ?? DEFAULT_ASTC_CONFIG),
                            preserveNormalTwoChannel: e.target.checked,
                          },
                        },
                      }))
                    }
                    className="mt-0.5 accent-emerald-500"
                  />
                  <span>
                    <span className="block text-xs font-medium text-slate-200">
                      Lock DXN/BC5 to 4×4
                    </span>
                    <span className="block text-[11px] text-slate-400 mt-0.5">
                      Avoids normal-map banding artifacts
                    </span>
                  </span>
                </label>

                <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={astc.srgbColorSpacePreserve}
                    onChange={(e) =>
                      onUpdateProfile((prev) => ({
                        ...prev,
                        adreno: {
                          ...prev.adreno,
                          astcTranscode: {
                            ...(prev.adreno.astcTranscode ?? DEFAULT_ASTC_CONFIG),
                            srgbColorSpacePreserve: e.target.checked,
                          },
                        },
                      }))
                    }
                    className="mt-0.5 accent-emerald-500"
                  />
                  <span>
                    <span className="block text-xs font-medium text-slate-200">
                      Preserve sRGB Blocks
                    </span>
                    <span className="block text-[11px] text-slate-400 mt-0.5">
                      Uses VK_FORMAT_ASTC_*_SRGB_BLOCK
                    </span>
                  </span>
                </label>

                <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={astc.generateMipmapsOnTranscode}
                    onChange={(e) =>
                      onUpdateProfile((prev) => ({
                        ...prev,
                        adreno: {
                          ...prev.adreno,
                          astcTranscode: {
                            ...(prev.adreno.astcTranscode ?? DEFAULT_ASTC_CONFIG),
                            generateMipmapsOnTranscode: e.target.checked,
                          },
                        },
                      }))
                    }
                    className="mt-0.5 accent-emerald-500"
                  />
                  <span>
                    <span className="block text-xs font-medium text-slate-200">
                      Transcode Full Mip Chain
                    </span>
                    <span className="block text-[11px] text-slate-400 mt-0.5">
                      Reduces Adreno texture L1 bandwidth
                    </span>
                  </span>
                </label>
              </div>
            </div>
          ) : (
            <div className="p-3 rounded-md border border-amber-800/50 bg-amber-950/25 text-xs text-amber-200">
              Software RGBA8 decompression selected: Xenos DXT1/DXT5 textures expand to 32 bpp (~2,048 MB per 512 MB pool) in Adreno unified RAM. Switch Xenos Texture Transcoding above to ASTC for mobile memory efficiency.
            </div>
          )}
        </div>

        {/* OpenSL ES vs Oboe Low-Latency Audio & XMA Decoder */}
        <div className="pt-3 border-t border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Android Audio Backend & Xbox 360 XMA2 Decoder (Oboe vs. OpenSL ES)
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Compare AAudio MMAP low-latency fast-path via Google Oboe against legacy NDK OpenSL ES buffer queues for XMA audio streams.
              </p>
            </div>
            <div className="text-xs font-mono text-emerald-400 tabular-nums">
              {callbackMs.toFixed(1)} ms burst · ~{estOutputLatencyMs.toFixed(1)} ms output ·{' '}
              {ringHeadroomMs.toFixed(1)} ms XMA buffer
            </div>
          </div>

          {/* Backend Segmented Selector */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {(
              [
                {
                  id: 'oboe-aaudio',
                  title: 'Oboe (AAudio Fast-Path)',
                  meta: 'API 27+ · Exclusive MMAP · ~8–15ms',
                  desc: 'Uses Snapdragon ADSP low-latency pipe with automatic OpenSL ES fallback.',
                },
                {
                  id: 'opensles',
                  title: 'OpenSL ES (Direct NDK)',
                  meta: 'libOpenSLES · Zero Prefab · ~25–40ms',
                  desc: 'Uses SLAndroidSimpleBufferQueue directly with zero external Gradle AAR.',
                },
                {
                  id: 'oboe-force-opensles',
                  title: 'Oboe (Force OpenSL ES)',
                  meta: 'Oboe C++ Wrapper · ~20–32ms',
                  desc: 'Keeps unified Oboe callbacks while bypassing AAudio MMAP quirks.',
                },
              ] as const
            ).map((opt) => {
              const selected = audio.backend === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateAudio({ backend: opt.id as AndroidAudioBackend })}
                  className={`text-left p-3 rounded-md border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#161E2E] border-emerald-500/60'
                      : 'bg-[#0B0F17] border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-100">{opt.title}</div>
                  <div className="text-[11px] font-mono text-emerald-400/90 mt-0.5 tabular-nums">
                    {opt.meta}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1 leading-snug">{opt.desc}</div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block">
              <span className="block text-xs font-medium text-slate-300 mb-1.5">
                XMA / XMA2 Packet Decoder Engine
              </span>
              <select
                value={audio.xmaDecoderMode}
                onChange={(e) =>
                  updateAudio({ xmaDecoderMode: e.target.value as XmaDecoderMode })
                }
                className="w-full px-3 py-2 text-sm bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
              >
                <option value="ffmpeg-xma2-neon">FFmpeg XMA2 NEON (ARM64 SIMD Accelerated)</option>
                <option value="rexglue-builtin-xma">ReXGlue Built-in XMA Context (Minimal Binary)</option>
              </select>
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-slate-300 mb-1.5">
                Audio HAL Sample Rate & Channel Mix
              </span>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={audio.sampleRateHz}
                  onChange={(e) =>
                    updateAudio({ sampleRateHz: Number(e.target.value) as 48000 | 44100 })
                  }
                  className="px-3 py-2 text-sm font-mono tabular-nums bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
                >
                  <option value={48000}>48000 Hz</option>
                  <option value={44100}>44100 Hz</option>
                </select>
                <select
                  value={audio.channelLayout}
                  onChange={(e) =>
                    updateAudio({
                      channelLayout: e.target.value as AudioConfig['channelLayout'],
                    })
                  }
                  className="px-3 py-2 text-sm bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
                >
                  <option value="stereo-downmix">Stereo 2.0</option>
                  <option value="5.1-surround-spatial">5.1 Downmix</option>
                </select>
              </div>
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-slate-300 mb-1.5">
                HAL Frames Per Burst ({callbackMs.toFixed(1)} ms period)
              </span>
              <select
                value={audio.framesPerBurst}
                onChange={(e) =>
                  updateAudio({
                    framesPerBurst: Number(e.target.value) as AudioConfig['framesPerBurst'],
                  })
                }
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
              >
                <option value={96}>96 frames (2.0 ms — Aggressive Snapdragon MMAP)</option>
                <option value={128}>128 frames (2.7 ms — Low Latency)</option>
                <option value={192}>192 frames (4.0 ms — Standard Snapdragon HAL)</option>
                <option value={256}>256 frames (5.3 ms — Safe Headroom)</option>
                <option value={512}>512 frames (10.7 ms — Crackling Prevention)</option>
              </select>
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-slate-300 mb-1.5">
                XMA Decode Ring Buffer & Resampler
              </span>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={audio.ringBufferFrames}
                  onChange={(e) =>
                    updateAudio({
                      ringBufferFrames: Number(e.target.value) as AudioConfig['ringBufferFrames'],
                    })
                  }
                  className="px-3 py-2 text-sm font-mono tabular-nums bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
                >
                  <option value={1024}>1024 frames</option>
                  <option value={2048}>2048 frames</option>
                  <option value={4096}>4096 frames</option>
                </select>
                <select
                  value={audio.resamplerQuality}
                  onChange={(e) =>
                    updateAudio({
                      resamplerQuality: e.target.value as AudioConfig['resamplerQuality'],
                    })
                  }
                  className="px-3 py-2 text-sm bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
                >
                  <option value="sinc-neon">Sinc NEON</option>
                  <option value="linear-fast">Linear Fast</option>
                </select>
              </div>
            </label>
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
            <input
              type="checkbox"
              disabled={audio.backend !== 'oboe-aaudio'}
              checked={audio.aaudioExclusiveMode && audio.backend === 'oboe-aaudio'}
              onChange={(e) => updateAudio({ aaudioExclusiveMode: e.target.checked })}
              className="mt-0.5 accent-emerald-500 disabled:opacity-45"
            />
            <span>
              <span className="block text-xs font-medium text-slate-200">
                AAudio Exclusive MMAP Sharing Mode (oboe::SharingMode::Exclusive)
              </span>
              <span className="block text-[11px] text-slate-400 mt-0.5">
                {audio.backend === 'oboe-aaudio'
                  ? 'Requests direct hardware ring-buffer access on Snapdragon ADSP; falls back to Shared if busy.'
                  : 'Available when Oboe (AAudio Fast-Path) is selected.'}
              </span>
            </span>
          </label>
        </div>

        {/* Auto-Save Boot & Diagnostic Logs to /sdcard/rottr-logs */}
        <div className="pt-3 border-t border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Auto-Save Boot & Diagnostic Logs (Timestamped SDCard Sink)
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Automatically persists startup probes, Adreno Vulkan events, XMA underruns, and crash telemetry with date/time stamps.
              </p>
            </div>
            <div className="text-xs font-mono text-emerald-400 tabular-nums">
              {logging.enabled
                ? `${normalizedLogDir} · ${logging.flushIntervalSec === 0 ? 'fsync per line' : `${logging.flushIntervalSec}s flush`} · keep ${logging.maxRetainedFiles}`
                : 'Auto-logging disabled'}
            </div>
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
            <input
              type="checkbox"
              checked={logging.enabled}
              onChange={(e) => updateLogging({ enabled: e.target.checked })}
              className="mt-0.5 accent-emerald-500"
            />
            <span>
              <span className="block text-xs font-medium text-slate-200">
                Enable Automatic File Logging on Android Launch
              </span>
              <span className="block text-[11px] text-slate-400 mt-0.5">
                Creates the target folder on external storage, writes dated session files on boot, and mirrors diagnostics without needing an active USB ADB cable.
              </span>
            </span>
          </label>

          {logging.enabled && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block">
                  <span className="flex items-center justify-between text-xs font-medium text-slate-300 mb-1.5">
                    <span>Android SDCard Log Folder</span>
                    {logging.logDirPath !== '/sdcard/rottr-logs' && (
                      <button
                        type="button"
                        onClick={() => updateLogging({ logDirPath: '/sdcard/rottr-logs' })}
                        className="inline-flex items-center gap-1 text-[11px] text-emerald-400 hover:text-emerald-300 cursor-pointer whitespace-nowrap"
                      >
                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                        <span>Reset /sdcard/rottr-logs</span>
                      </button>
                    )}
                  </span>
                  <input
                    type="text"
                    value={logging.logDirPath}
                    onChange={(e) => updateLogging({ logDirPath: e.target.value })}
                    placeholder="/sdcard/rottr-logs"
                    className="w-full px-3 py-2 text-sm font-mono bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-emerald-500"
                  />
                </label>

                <label className="block">
                  <span className="block text-xs font-medium text-slate-300 mb-1.5">
                    Date & Time Timestamp Format
                  </span>
                  <select
                    value={logging.timestampFormat}
                    onChange={(e) =>
                      updateLogging({ timestampFormat: e.target.value as LogTimestampFormat })
                    }
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
                  >
                    <option value="iso8601-compact">YYYY-MM-DD_HH-MM-SS (Readable ISO Date)</option>
                    <option value="ymd-hms">YYYYMMDD_HHMMSS (Compact File Stamp)</option>
                    <option value="epoch-ms">Unix Epoch Milliseconds (Monotonic)</option>
                  </select>
                </label>

                <label className="block">
                  <span className="block text-xs font-medium text-slate-300 mb-1.5">
                    Boot & Diagnostic File Layout
                  </span>
                  <select
                    value={logging.fileNamingPattern}
                    onChange={(e) =>
                      updateLogging({
                        fileNamingPattern: e.target.value as LogFileNamingPattern,
                      })
                    }
                    className="w-full px-3 py-2 text-sm bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
                  >
                    <option value="split-boot-diag">
                      Separate Files (boot_&lt;ts&gt;.log + diag_&lt;ts&gt;.log)
                    </option>
                    <option value="unified-session">
                      Unified Session File (rottr_session_&lt;ts&gt;.log)
                    </option>
                  </select>
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="block text-xs font-medium text-slate-300 mb-1.5">
                      Disk Flush Interval
                    </span>
                    <select
                      value={logging.flushIntervalSec}
                      onChange={(e) =>
                        updateLogging({
                          flushIntervalSec: Number(
                            e.target.value,
                          ) as DiagnosticLoggingConfig['flushIntervalSec'],
                        })
                      }
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
                    >
                      <option value={0}>Immediate (fsync)</option>
                      <option value={1}>Every 1s</option>
                      <option value={5}>Every 5s</option>
                      <option value={15}>Every 15s</option>
                    </select>
                  </label>

                  <label className="block">
                    <span className="block text-xs font-medium text-slate-300 mb-1.5">
                      Max Retained Logs
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={200}
                      value={logging.maxRetainedFiles}
                      onChange={(e) =>
                        updateLogging({
                          maxRetainedFiles: Math.max(
                            1,
                            Math.min(200, Number(e.target.value) || 20),
                          ),
                        })
                      }
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
                    />
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={logging.captureBootLogs}
                    onChange={(e) => updateLogging({ captureBootLogs: e.target.checked })}
                    className="mt-0.5 accent-emerald-500"
                  />
                  <span>
                    <span className="block text-xs font-medium text-slate-200">
                      Save Boot Logs
                    </span>
                    <span className="block text-[11px] text-slate-400 mt-0.5">
                      XEX load, Adreno ICD, Oboe HAL init
                    </span>
                  </span>
                </label>

                <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={logging.captureDiagnosticLogs}
                    onChange={(e) =>
                      updateLogging({ captureDiagnosticLogs: e.target.checked })
                    }
                    className="mt-0.5 accent-emerald-500"
                  />
                  <span>
                    <span className="block text-xs font-medium text-slate-200">
                      Save Diagnostic Logs
                    </span>
                    <span className="block text-[11px] text-slate-400 mt-0.5">
                      Frame drops, Vulkan errors, SIGSEGV traps
                    </span>
                  </span>
                </label>

                <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={logging.captureLogcatMirror}
                    onChange={(e) =>
                      updateLogging({ captureLogcatMirror: e.target.checked })
                    }
                    className="mt-0.5 accent-emerald-500"
                  />
                  <span>
                    <span className="block text-xs font-medium text-slate-200">
                      Mirror Logcat Stream
                    </span>
                    <span className="block text-[11px] text-slate-400 mt-0.5">
                      Captures ReXGlue & Vulkan logcat tags
                    </span>
                  </span>
                </label>

                <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={logging.grantAllFilesAccess}
                    onChange={(e) =>
                      updateLogging({ grantAllFilesAccess: e.target.checked })
                    }
                    className="mt-0.5 accent-emerald-500"
                  />
                  <span>
                    <span className="block text-xs font-medium text-slate-200">
                      Grant SDCard Access
                    </span>
                    <span className="block text-[11px] text-slate-400 mt-0.5">
                      Adds MANAGE_EXTERNAL_STORAGE + ADB appops
                    </span>
                  </span>
                </label>
              </div>

              {/* Resolved Timestamped Path Preview */}
              <div className="p-3 rounded-md bg-[#090D14] border border-slate-800 font-mono text-[11px] text-slate-300 space-y-1 tabular-nums overflow-x-auto">
                <div className="text-slate-400">
                  Resolved Target Paths on Device (current timestamp preview):
                </div>
                {logging.captureBootLogs && (
                  <div className="text-emerald-300">
                    BOOT → {previewBootFile}
                  </div>
                )}
                {logging.captureDiagnosticLogs && (
                  <div className="text-emerald-300">
                    DIAG → {previewDiagFile}
                  </div>
                )}
                {!logging.captureBootLogs && !logging.captureDiagnosticLogs && (
                  <div className="text-amber-300">
                    Enable at least Boot Logs or Diagnostic Logs above to write session files.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">

          <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
            <input
              type="checkbox"
              checked={profile.adreno.enableSpirvDiskCache}
              onChange={(e) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  adreno: { ...prev.adreno, enableSpirvDiskCache: e.target.checked },
                }))
              }
              className="mt-0.5 accent-emerald-500"
            />
            <span>
              <span className="block text-xs font-medium text-slate-200">Persistent SPIR-V Pipeline Cache</span>
              <span className="block text-[11px] text-slate-400 mt-0.5">
                Prevents shader compilation stutter on subsequent launches
              </span>
            </span>
          </label>

          <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
            <input
              type="checkbox"
              checked={profile.adreno.use16KbPageAlignment}
              onChange={(e) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  adreno: { ...prev.adreno, use16KbPageAlignment: e.target.checked },
                }))
              }
              className="mt-0.5 accent-emerald-500"
            />
            <span>
              <span className="block text-xs font-medium text-slate-200">16KB ELF Page Alignment</span>
              <span className="block text-[11px] text-slate-400 mt-0.5">
                Adds -Wl,-z,max-page-size=16384 for Android 15+ Snapdragon devices
              </span>
            </span>
          </label>
        </div>

        {/* Vulkan Validation Layers (VK_LAYER_KHRONOS_validation) */}
        <div className="pt-3 border-t border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Vulkan Validation Layers (<span className="font-mono text-slate-200">VK_LAYER_KHRONOS_validation</span>)
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Attaches Khronos validation messenger and barrier checks for debugging static-recompiled Xenos command buffers on Adreno Vulkan.
              </p>
            </div>
            <div
              className={`text-xs font-mono tabular-nums ${
                profile.adreno.enableValidationLayers ? 'text-amber-300' : 'text-slate-400'
              }`}
            >
              {profile.adreno.enableValidationLayers
                ? `Enabled · ${vkVal.strictErrorSeverity ? 'Strict ERROR Only' : vkVal.severityLevel} · Debug APK`
                : 'Disabled · Release Build'}
            </div>
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
            <input
              type="checkbox"
              checked={profile.adreno.enableValidationLayers}
              onChange={(e) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  adreno: {
                    ...prev.adreno,
                    enableValidationLayers: e.target.checked,
                    validation: prev.adreno.validation ?? DEFAULT_VK_VALIDATION_CONFIG,
                  },
                }))
              }
              className="mt-0.5 accent-emerald-500"
            />
            <span>
              <span className="block text-xs font-medium text-slate-200">
                Enable VK_LAYER_KHRONOS_validation for Recompiled Command Buffers
              </span>
              <span className="block text-[11px] text-slate-400 mt-0.5">
                Switches Android APK packaging to Debug and hooks PFN_vkCreateDebugUtilsMessengerEXT into native command buffer recording.
              </span>
            </span>
          </label>

          {profile.adreno.enableValidationLayers && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block">
                  <span className="block text-xs font-medium text-slate-300 mb-1.5">
                    Validation Message Severity Filter
                  </span>
                  <select
                    value={vkVal.strictErrorSeverity ? 'error-only' : vkVal.severityLevel}
                    onChange={(e) => {
                      const level = e.target.value as VulkanValidationSeverity;
                      updateVkValidation({
                        severityLevel: level,
                        strictErrorSeverity: level === 'error-only',
                      });
                    }}
                    className="w-full px-3 py-2 text-sm bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
                  >
                    <option value="error-only">
                      Strict Error Only (VK_DEBUG_UTILS_MESSAGE_SEVERITY_ERROR_BIT_EXT)
                    </option>
                    <option value="error-warning">
                      Errors + Warnings (ERROR | WARNING)
                    </option>
                    <option value="verbose-all">
                      Verbose All (ERROR | WARNING | INFO | VERBOSE)
                    </option>
                  </select>
                </label>

                <div className="p-3 rounded-md bg-[#0B0F17] border border-slate-800 flex flex-col justify-center">
                  <div className="text-xs text-slate-400">Active C++ Debug Utils Severity Mask</div>
                  <div className="text-[11px] font-mono text-emerald-300 mt-1 break-all">
                    {vkVal.strictErrorSeverity || vkVal.severityLevel === 'error-only'
                      ? 'VK_DEBUG_UTILS_MESSAGE_SEVERITY_ERROR_BIT_EXT'
                      : vkVal.severityLevel === 'error-warning'
                        ? 'ERROR_BIT_EXT | WARNING_BIT_EXT'
                        : 'ERROR_BIT_EXT | WARNING_BIT_EXT | INFO_BIT_EXT | VERBOSE_BIT_EXT'}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={vkVal.enableSyncValidation}
                    onChange={(e) =>
                      updateVkValidation({ enableSyncValidation: e.target.checked })
                    }
                    className="mt-0.5 accent-emerald-500"
                  />
                  <span>
                    <span className="block text-xs font-medium text-slate-200">
                      Synchronization Validation
                    </span>
                    <span className="block text-[11px] text-slate-400 mt-0.5">
                      Detects RAW/WAW barrier hazards in recompiled draw calls
                    </span>
                  </span>
                </label>

                <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={vkVal.mirrorToSdcardDiagLog}
                    onChange={(e) =>
                      updateVkValidation({ mirrorToSdcardDiagLog: e.target.checked })
                    }
                    className="mt-0.5 accent-emerald-500"
                  />
                  <span>
                    <span className="block text-xs font-medium text-slate-200">
                      Mirror to Session Diag Log
                    </span>
                    <span className="block text-[11px] text-slate-400 mt-0.5">
                      Writes [VK_VALIDATION] errors to {normalizedLogDir} + logcat
                    </span>
                  </span>
                </label>

                <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={vkVal.bundleKhronosLayerSo}
                    onChange={(e) =>
                      updateVkValidation({ bundleKhronosLayerSo: e.target.checked })
                    }
                    className="mt-0.5 accent-emerald-500"
                  />
                  <span>
                    <span className="block text-xs font-medium text-slate-200">
                      Bundle Khronos Layer .so
                    </span>
                    <span className="block text-[11px] text-slate-400 mt-0.5">
                      Packages libVkLayer_khronos_validation.so into arm64-v8a
                    </span>
                  </span>
                </label>

                <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={vkVal.enableBestPracticesAdreno}
                    onChange={(e) =>
                      updateVkValidation({ enableBestPracticesAdreno: e.target.checked })
                    }
                    className="mt-0.5 accent-emerald-500"
                  />
                  <span>
                    <span className="block text-xs font-medium text-slate-200">
                      Adreno Best-Practices Checks
                    </span>
                    <span className="block text-[11px] text-slate-400 mt-0.5">
                      Flags redundant GMEM clears &amp; descriptor stalls
                    </span>
                  </span>
                </label>

                <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={vkVal.abortOnValidationError}
                    onChange={(e) =>
                      updateVkValidation({ abortOnValidationError: e.target.checked })
                    }
                    className="mt-0.5 accent-emerald-500"
                  />
                  <span>
                    <span className="block text-xs font-medium text-slate-200">
                      Abort on Command Buffer Error
                    </span>
                    <span className="block text-[11px] text-slate-400 mt-0.5">
                      Triggers native trap on first validation error
                    </span>
                  </span>
                </label>
              </div>
            </div>
          )}
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="button"
            onClick={onNextStage}
            className="px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 hover:bg-emerald-400 rounded-md transition-colors cursor-pointer"
          >
            Continue to SPIR-V Shaders
          </button>
        </div>
      </div>
    </div>
  );
}
