import {
  AdrenoDriverProfile,
  LinuxDistro,
  OptLevel,
  PortProfile,
} from '../../types/porting';

interface AdrenoNdkStageProps {
  profile: PortProfile;
  onUpdateProfile: (updater: (prev: PortProfile) => PortProfile) => void;
  onNextStage: () => void;
}

export function AdrenoNdkStage({
  profile,
  onUpdateProfile,
  onNextStage,
}: AdrenoNdkStageProps) {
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
              Adreno Vulkan Driver Profile
            </span>
            <select
              value={profile.adreno.driverProfile}
              onChange={(e) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  adreno: {
                    ...prev.adreno,
                    driverProfile: e.target.value as AdrenoDriverProfile,
                  },
                }))
              }
              className="w-full px-3 py-2 text-sm bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
            >
              <option value="mesa-turnip">Mesa Turnip (Recommended for Xenos shaders)</option>
              <option value="qualcomm-stock">Qualcomm Proprietary System Driver</option>
              <option value="auto-select">Auto-Select at Runtime</option>
            </select>
          </label>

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
              Internal Resolution Multiplier
            </span>
            <select
              value={profile.adreno.resolutionScale}
              onChange={(e) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  adreno: {
                    ...prev.adreno,
                    resolutionScale: Number(e.target.value) as 0.75 | 1.0 | 1.25 | 1.5,
                  },
                }))
              }
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
            >
              <option value={0.75}>0.75x (540p — Thermal Savers)</option>
              <option value={1.0}>1.00x (Native 720p Xbox 360)</option>
              <option value={1.25}>1.25x (900p Sharp)</option>
              <option value={1.5}>1.50x (1080p High-End Adreno)</option>
            </select>
          </label>

          <label className="block">
            <span className="block text-xs font-medium text-slate-300 mb-1.5">
              Vulkan Present Mode & Pacing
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
            <input
              type="checkbox"
              checked={profile.adreno.enableFsr1}
              onChange={(e) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  adreno: { ...prev.adreno, enableFsr1: e.target.checked },
                }))
              }
              className="mt-0.5 accent-emerald-500"
            />
            <span>
              <span className="block text-xs font-medium text-slate-200">Enable FSR 1.0 Edge Sharpening</span>
              <span className="block text-[11px] text-slate-400 mt-0.5">
                Upscales 720p Xenos framebuffer cleanly to phone native display
              </span>
            </span>
          </label>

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

          <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
            <input
              type="checkbox"
              checked={profile.adreno.enableValidationLayers}
              onChange={(e) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  adreno: { ...prev.adreno, enableValidationLayers: e.target.checked },
                }))
              }
              className="mt-0.5 accent-emerald-500"
            />
            <span>
              <span className="block text-xs font-medium text-slate-200">Vulkan Validation Layers</span>
              <span className="block text-[11px] text-slate-400 mt-0.5">
                Diagnostic only — disables Release optimization for debugging
              </span>
            </span>
          </label>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="button"
            onClick={onNextStage}
            className="px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 hover:bg-emerald-400 rounded-md transition-colors cursor-pointer"
          >
            Continue to Touch & Gamepad
          </button>
        </div>
      </div>
    </div>
  );
}
