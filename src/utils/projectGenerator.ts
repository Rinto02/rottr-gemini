import {
  DEFAULT_ADRENO_DRIVER_CONFIG,
  DEFAULT_ASTC_CONFIG,
  DEFAULT_AUDIO_CONFIG,
  DEFAULT_GAMEPAD_CONFIG,
  DEFAULT_GPU_PROFILER_CONFIG,
  DEFAULT_LOGGING_CONFIG,
  DEFAULT_PERF_HUD_CONFIG,
  DEFAULT_SHADER_OPT,
  DEFAULT_VK_VALIDATION_CONFIG,
} from '../data/presets';
import { GeneratedFile, PortProfile } from '../types/porting';

function getDistroInstallCmd(distro: PortProfile['hostNdk']['distro']): string {
  switch (distro) {
    case 'ubuntu-wsl2':
    case 'debian':
      return 'sudo apt update && sudo apt install -y build-essential clang lld llvm cmake ninja-build git python3 unzip adb';
    case 'arch':
      return 'sudo pacman -Syu --needed base-devel clang lld llvm cmake ninja git python unzip android-tools';
    case 'fedora':
      return 'sudo dnf install -y gcc-c++ clang lld llvm cmake ninja-build git python3 unzip android-tools';
  }
}

function getPresentModeEnum(mode: PortProfile['adreno']['presentMode']): string {
  switch (mode) {
    case 'fifo-vsync':
      return 'VK_PRESENT_MODE_FIFO_KHR';
    case 'mailbox-low-latency':
      return 'VK_PRESENT_MODE_MAILBOX_KHR';
    case 'immediate':
      return 'VK_PRESENT_MODE_IMMEDIATE_KHR';
  }
}

export function generateProjectFiles(profile: PortProfile): GeneratedFile[] {
  const slug = profile.slug.replace(/[^a-zA-Z0-9_-]/g, '_') || 'x360_port';
  const shaderOpt = profile.shaderOpt ?? DEFAULT_SHADER_OPT;
  const astc = profile.adreno.astcTranscode ?? DEFAULT_ASTC_CONFIG;
  const audio = profile.audio ?? DEFAULT_AUDIO_CONFIG;
  const logging = profile.logging ?? DEFAULT_LOGGING_CONFIG;
  const hud = profile.perfHud ?? DEFAULT_PERF_HUD_CONFIG;
  const profiler = {
    ...DEFAULT_GPU_PROFILER_CONFIG,
    ...(profile.gpuProfiler ?? {}),
  };
  const vkVal = {
    ...DEFAULT_VK_VALIDATION_CONFIG,
    ...(profile.adreno.validation ?? {}),
  };
  const driverCfg = {
    ...DEFAULT_ADRENO_DRIVER_CONFIG,
    ...(profile.adreno.driverChooser ?? {}),
  };
  const cleanDriverDir =
    (driverCfg.customDriverDir || '/sdcard/rottr-drivers')
      .replace(/[^a-zA-Z0-9_./-]/g, '')
      .replace(/\/+$/, '') || '/sdcard/rottr-drivers';
  const usesTurnipOrCustom =
    profile.adreno.driverProfile === 'mesa-turnip' ||
    profile.adreno.driverProfile === 'custom-adreno-zip' ||
    profile.adreno.driverProfile === 'auto-select';
  const tuDebugFlag =
    driverCfg.turnipDebugMode === 'force-gmem'
      ? 'gmem'
      : driverCfg.turnipDebugMode === 'force-sysmem'
        ? 'sysmem'
        : driverCfg.turnipDebugMode === 'noconform'
          ? 'noconform'
          : '';
  const vkSeverityMode = vkVal.strictErrorSeverity ? 'error-only' : vkVal.severityLevel;
  const vkReportFlags =
    vkSeverityMode === 'error-only'
      ? 'error'
      : vkSeverityMode === 'error-warning'
        ? 'error,warn'
        : 'error,warn,perf,info';
  const gamepad = {
    ...DEFAULT_GAMEPAD_CONFIG,
    ...(profile.gamepad ?? {}),
    autoHideTouchOverlay:
      profile.gamepad?.autoHideTouchOverlay ?? !profile.touch.showOverlayWhenGamepadConnected,
  };
  const cleanLogDir =
    (logging.logDirPath || '/sdcard/rottr-logs').replace(/[^a-zA-Z0-9_./-]/g, '').replace(/\/+$/, '') ||
    '/sdcard/rottr-logs';
  const usesOboe = audio.backend !== 'opensles';
  const isAstcEnabled = profile.adreno.textureCompressionMode === 'bc-to-astc';
  const astcBlockTag =
    astc.blockFootprint === 'adaptive-by-usage' ? '6x6' : astc.blockFootprint;
  const scaleX = profile.adreno.resolutionScaleX ?? profile.adreno.resolutionScale ?? 1.0;
  const scaleY = profile.adreno.resolutionScaleY ?? profile.adreno.resolutionScale ?? 1.0;
  const aspectMode = profile.adreno.aspectRatioMode ?? 'native-16-9';
  const dispW = profile.adreno.targetDisplayWidth ?? 2400;
  const dispH = profile.adreno.targetDisplayHeight ?? 1080;
  const upscaleFilter =
    profile.adreno.upscaleFilter ?? (profile.adreno.enableFsr1 ? 'fsr1' : 'bilinear');
  const allowRuntimeRes = profile.adreno.allowRuntimeResolutionSwitch ?? true;
  const drsFps = profile.adreno.dynamicResTargetFps ?? 30;
  const spirvOptFlags = [
    ...(shaderOpt.eliminateDeadBranches ? ['--eliminate-dead-branches', '--merge-blocks'] : []),
    ...(shaderOpt.eliminateDeadInserts ? ['--eliminate-dead-inserts', '--vector-dce'] : []),
    ...(shaderOpt.scalarizeUniformLoads ? ['--scalar-replacement=100'] : []),
    ...(shaderOpt.relaxPrecisionFp16 ? ['--convert-relaxed-to-half'] : []),
    ...(shaderOpt.stripDebugNames ? ['--strip-debug', '--strip-reflect'] : []),
  ];
  const manifestFileName = `${slug}_manifest.toml`;
  const gradleBuildType =
    profile.recomp.generateDebugSymbols || profile.adreno.enableValidationLayers
      ? 'Debug'
      : 'Release';
  const gradleTask = gradleBuildType === 'Debug' ? 'assembleDebug' : 'assembleRelease';
  const apkGlob =
    gradleBuildType === 'Debug'
      ? 'android/app/build/outputs/apk/debug/app-debug.apk'
      : 'android/app/build/outputs/apk/release/app-release-unsigned.apk';

  const portSh = `#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# ReXGlue Android Native Porting Pipeline
# Target: ${profile.name} (Title ID: ${profile.titleId})
# Host:   ${profile.hostNdk.distro}${profile.hostNdk.isWsl2 ? ' (WSL2)' : ''} (x86_64)
# Device: Android arm64-v8a / Snapdragon Adreno Vulkan (${profile.adreno.driverProfile})
# ==============================================================================

PROJECT_SLUG="${slug}"
PACKAGE_NAME="${profile.packageName}"
ISO_PATH="\${1:-${profile.hostNdk.isoFileName}}"
WORKSPACE_DIR="${profile.hostNdk.workspaceDir}/$PROJECT_SLUG"
REXGLUE_SDK="${profile.hostNdk.rexglueSdkDir}"
ANDROID_NDK_HOME="\${ANDROID_NDK_HOME:-$HOME/Android/Sdk/ndk/${profile.hostNdk.androidNdkVersion}}"
NINJA_JOBS="${profile.hostNdk.ninjaJobs}"

echo "[1/6] Checking Linux/WSL2 host prerequisites..."
# Install deps if missing:
# ${getDistroInstallCmd(profile.hostNdk.distro)}
for bin in cmake ninja clang adb python3; do
  if ! command -v "$bin" >/dev/null 2>&1; then
    echo "Missing required host tool: $bin"
    exit 1
  fi
done

if [ ! -d "$ANDROID_NDK_HOME" ]; then
  echo "Android NDK not found at $ANDROID_NDK_HOME"
  echo "Export ANDROID_NDK_HOME or install NDK ${profile.hostNdk.androidNdkVersion} via sdkmanager."
  exit 1
fi

export ANDROID_NDK_HOME
export PATH="$REXGLUE_SDK/build/bin:$PATH"

mkdir -p "$WORKSPACE_DIR"
cp -r ./* "$WORKSPACE_DIR/"
cd "$WORKSPACE_DIR"

echo "[2/6] Extracting Xbox 360 media (${profile.isoFormat})..."
if [ -f "$ISO_PATH" ]; then
  if ! command -v extract-xiso >/dev/null 2>&1; then
    echo "extract-xiso not found in PATH. Build from https://github.com/XboxDev/extract-xiso"
    exit 1
  fi
  mkdir -p "${profile.recomp.gameRootDir}"
  extract-xiso -d "${profile.recomp.gameRootDir}" -x "$ISO_PATH"
else
  echo "No ISO passed at $ISO_PATH; expecting pre-extracted files under ${profile.recomp.gameRootDir}/"
fi

if [ ! -f "${profile.recomp.xexPath}" ]; then
  echo "ERROR: Could not locate ${profile.recomp.xexPath}"
  exit 1
fi

echo "[3/6] Running ReXGlue static recompilation (PowerPC -> C++)..."
if [ ! -f "generated/ppc_recomp_0.cpp" ]; then
  rexglue codegen --manifest "${manifestFileName}" --out-dir generated
fi

${
  isAstcEnabled && astc.transcodeStage === 'offline-host'
    ? `echo "[3.5/6] Pre-transcoding Xenos BCn textures to Adreno ASTC (${astc.blockFootprint})..."
if command -v astcenc >/dev/null 2>&1; then
  mkdir -p "${profile.recomp.gameRootDir}/astc_cache"
  find "${profile.recomp.gameRootDir}" -maxdepth 4 -type f -name "*.dds" -print0 | \\
    xargs -0 -P "$NINJA_JOBS" -I{} sh -c 'astcenc -cl "{}" "${profile.recomp.gameRootDir}/astc_cache/$(basename "{}" .dds).astc" ${astcBlockTag} -${astc.qualityPreset}'
else
  echo "astcenc not found on host; falling back to runtime ASTC cache on device."
fi`
    : `# Texture transcoding stage: ${isAstcEnabled ? astc.transcodeStage : 'rgba8-fallback'}`
}

echo "[4/6] Cross-compiling native ARM64 library for Android NDK..."
cmake --preset android-arm64-vulkan \\
  -DREXGLUE_SDK_DIR="$REXGLUE_SDK"
cmake --build out/build/android-arm64-vulkan --parallel "$NINJA_JOBS"

echo "[5/6] Packaging Android APK (${gradleBuildType})..."
mkdir -p android/app/src/main/jniLibs/arm64-v8a
cp out/build/android-arm64-vulkan/lib${slug}.so android/app/src/main/jniLibs/arm64-v8a/
${
  profile.adreno.enableValidationLayers && vkVal.bundleKhronosLayerSo
    ? `# Bundle VK_LAYER_KHRONOS_validation (.so) for strict command-buffer debugging
VK_LAYER_SO=""
for candidate in \\
  "\${VULKAN_SDK:-}/android/jniLibs/arm64-v8a/libVkLayer_khronos_validation.so" \\
  "$REXGLUE_SDK/third_party/vk_layers/arm64-v8a/libVkLayer_khronos_validation.so" \\
  "$ANDROID_NDK_HOME/sources/third_party/vulkan/src/build-android/jniLibs/arm64-v8a/libVkLayer_khronos_validation.so"; do
  if [ -f "$candidate" ]; then
    VK_LAYER_SO="$candidate"
    break
  fi
done
if [ -n "$VK_LAYER_SO" ]; then
  cp "$VK_LAYER_SO" android/app/src/main/jniLibs/arm64-v8a/
  echo "Bundled libVkLayer_khronos_validation.so from $VK_LAYER_SO"
else
  echo "WARNING: libVkLayer_khronos_validation.so not found in SDK/NDK paths; push manually via adb push if needed."
fi`
    : '# Vulkan validation layer bundling disabled'
}
(cd android && ./gradlew ${gradleTask})

echo "[6/6] Deploying APK and game assets via ADB..."
${
  profile.hostNdk.adbTargetMode === 'wireless'
    ? `adb connect ${profile.hostNdk.adbWirelessAddress} || true`
    : '# Using USB ADB transport (on WSL2 attach device via usbipd-win or switch to wireless ADB)'
}
adb wait-for-device
adb install -r "${apkGlob}"
adb shell mkdir -p "/sdcard/Android/data/${profile.packageName}/files/game"
adb shell mkdir -p "${cleanDriverDir}"
if [ -d "drivers" ]; then
  adb push drivers/. "${cleanDriverDir}/" || true
fi
${
  logging.enabled
    ? `adb shell mkdir -p "${cleanLogDir}"
${
  logging.grantAllFilesAccess
    ? `adb shell appops set "${profile.packageName}" MANAGE_EXTERNAL_STORAGE allow || true
adb shell pm grant "${profile.packageName}" android.permission.WRITE_EXTERNAL_STORAGE || true`
    : '# External storage permission must be granted manually in Android Settings if scoped storage blocks sdcard writes'
}`
    : '# Auto-save SDCard logging disabled'
}
echo "Syncing extracted assets (excluding raw XEX after verification)..."
adb push "${profile.recomp.gameRootDir}/." "/sdcard/Android/data/${profile.packageName}/files/game/"

echo "Port build and deployment complete for ${profile.name}!"
${logging.enabled ? `echo "Boot & diagnostic logs auto-save on device to: ${cleanLogDir} (pull with: adb pull ${cleanLogDir} ./rottr-logs)"` : ''}`;

  const overridesToml =
    profile.recomp.functionOverrides.length === 0
      ? `# No manual function overrides configured.
# Example:
# [[functions.overrides]]
# address = "0x8211A4C0"
# symbol = "sub_8211A4C0"
# action = "stub-zero"`
      : profile.recomp.functionOverrides
          .map(
            (ov) => `[[functions.overrides]]
address = "${ov.address}"
symbol = "${ov.symbol}"
action = "${ov.action}"
note = "${ov.note.replace(/"/g, '\\"')}"`,
          )
          .join('\n\n');

  const manifestToml = `# ReXGlue Static Recompilation Manifest
# Generated by ReXGlue Studio for ${profile.name}

[project]
name = "${profile.name}"
slug = "${slug}"
package_name = "${profile.packageName}"
title_id = "${profile.titleId}"
media_id = "${profile.mediaId}"
version = "${profile.version}"
disc_number = ${profile.discNumber}
disc_count = ${profile.discCount}

[binary]
xex_path = "${profile.recomp.xexPath}"
game_root = "${profile.recomp.gameRootDir}"
iso_format = "${profile.isoFormat}"
image_base = "${profile.recomp.imageBaseHex}"
entry_point = "${profile.recomp.entryPointOverride}"
default_stack_kb = ${profile.recomp.stackSizeKb}
default_heap_mb = ${profile.recomp.heapSizeMb}

[codegen]
out_dir = "generated"
split_translation_units = ${profile.recomp.splitCodegenUnits}
switch_table_mode = "${profile.recomp.switchTableMode}"
longjmp_fallback = ${profile.recomp.longjmpFallback}
skip_unreachable_data = ${profile.recomp.skipUnreachableData}
emit_debug_line_info = ${profile.recomp.generateDebugSymbols}

[runtime.android]
abi = "arm64-v8a"
graphics_backend = "vulkan"
adreno_driver_profile = "${profile.adreno.driverProfile}"
target_soc_tier = "${profile.adreno.targetSocTier}"
draw_resolution_scale_x = ${scaleX.toFixed(2)}
draw_resolution_scale_y = ${scaleY.toFixed(2)}
aspect_ratio_mode = "${aspectMode}"
target_display_width = ${dispW}
target_display_height = ${dispH}
upscale_filter = "${upscaleFilter}"
fsr1_upscaling = ${upscaleFilter === 'fsr1'}
runtime_resolution_changer = ${allowRuntimeRes}
drs_target_fps = ${drsFps}
spirv_disk_cache = ${profile.adreno.enableSpirvDiskCache}
texture_transcode = "${profile.adreno.textureCompressionMode}"
max_draw_threads = ${profile.adreno.maxDrawThreads}
present_mode = "${getPresentModeEnum(profile.adreno.presentMode)}"

[runtime.android.adreno_driver_chooser]
driver_profile = "${profile.adreno.driverProfile}"
selected_preset = "${driverCfg.selectedDriverPreset}"
custom_archive_name = "${driverCfg.customDriverArchiveName}"
icd_library_entrypoint = "${driverCfg.customLibraryEntrypoint}"
driver_dir = "${cleanDriverDir}"
allow_in_app_chooser = ${driverCfg.allowInAppDriverChooser}
adrenotools_libdl_hook = ${driverCfg.useAdrenotoolsLibdlHook}
force_turbo_gpu_clocks = ${driverCfg.forceTurboGpuClocks}
auto_fallback_system_icd = ${driverCfg.autoFallbackToSystemIcd}
turnip_debug_mode = "${driverCfg.turnipDebugMode}"

[runtime.android.vulkan_validation]
enabled = ${profile.adreno.enableValidationLayers}
layer_name = "VK_LAYER_KHRONOS_validation"
strict_error_severity = ${vkSeverityMode === 'error-only'}
severity_level = "${vkSeverityMode}"
sync_validation = ${vkVal.enableSyncValidation}
best_practices = ${vkVal.enableBestPracticesAdreno}
abort_on_error = ${vkVal.abortOnValidationError}
mirror_to_diag_log = ${vkVal.mirrorToSdcardDiagLog}
bundle_khronos_layer_so = ${vkVal.bundleKhronosLayerSo}

[runtime.android.astc]
enabled = ${isAstcEnabled}
block_footprint = "${astc.blockFootprint}"
transcode_stage = "${astc.transcodeStage}"
quality_preset = "${astc.qualityPreset}"
preserve_normal_4x4 = ${astc.preserveNormalTwoChannel}
srgb_block_preserve = ${astc.srgbColorSpacePreserve}
generate_mipmaps = ${astc.generateMipmapsOnTranscode}
disk_cache_budget_mb = ${astc.cacheBudgetMb}

[runtime.android.audio]
backend = "${audio.backend}"
xma_decoder = "${audio.xmaDecoderMode}"
sample_rate_hz = ${audio.sampleRateHz}
channel_layout = "${audio.channelLayout}"
frames_per_burst = ${audio.framesPerBurst}
ring_buffer_frames = ${audio.ringBufferFrames}
aaudio_exclusive = ${audio.aaudioExclusiveMode && audio.backend === 'oboe-aaudio'}
resampler_quality = "${audio.resamplerQuality}"

[runtime.android.logging]
enabled = ${logging.enabled}
log_dir = "${cleanLogDir}"
capture_boot_logs = ${logging.captureBootLogs}
capture_diagnostic_logs = ${logging.captureDiagnosticLogs}
capture_logcat_mirror = ${logging.captureLogcatMirror}
timestamp_format = "${logging.timestampFormat}"
file_naming_pattern = "${logging.fileNamingPattern}"
flush_interval_sec = ${logging.flushIntervalSec}
max_retained_files = ${logging.maxRetainedFiles}
grant_all_files_access = ${logging.grantAllFilesAccess}

[runtime.android.perf_hud]
enabled = ${hud.enabled}
corner = "${hud.corner}"
layout_mode = "${hud.layoutMode}"
show_cpu = ${hud.showCpu}
show_gpu = ${hud.showGpu}
show_fps = ${hud.showFps}
show_battery_temp_c = ${hud.showBatteryTempC}
show_battery_charge_pct = ${hud.showBatteryChargePct}
refresh_interval_ms = ${hud.refreshIntervalMs}
opacity = ${hud.opacity.toFixed(2)}
font_scale = ${hud.fontScale.toFixed(2)}
log_to_diag = ${hud.logHudSamplesToSdcard}

[runtime.android.gamepad]
enabled = ${gamepad.enabled}
auto_hide_touch_overlay = ${gamepad.autoHideTouchOverlay}
bluetooth_hid = ${gamepad.bluetoothEnabled}
usb_otg = ${gamepad.usbOtgEnabled}
xbox_360 = ${gamepad.supportXbox360}
nintendo_switch = ${gamepad.supportNintendoSwitch}
classic_generic_hid = ${gamepad.supportClassicGeneric}
swap_nintendo_abxy = ${gamepad.swapNintendoAbxy}
rumble_passthrough = ${gamepad.enableRumblePassthrough}
trigger_threshold = ${gamepad.triggerThreshold.toFixed(2)}
max_players = ${gamepad.maxPlayers}

[runtime.android.gpu_profiler]
enabled = ${profiler.enabled}
timestamp_queries = ${profiler.enableTimestampQueries}
pipeline_statistics = ${profiler.enablePipelineStats}
debug_utils_labels = ${profiler.enableDebugUtilsLabels}
track_adreno_gmem_binning = ${profiler.trackAdrenoGmemBinning}
monitor_shader_stalls = ${profiler.monitorShaderStalls}
monitor_memory_bandwidth = ${profiler.monitorMemoryBandwidth}
trigger_mode = "${profiler.triggerMode}"
spike_threshold_ms = ${profiler.spikeThresholdMs.toFixed(1)}
capture_every_n_frames = ${profiler.captureEveryNFrames}
capture_output_dir = "${cleanLogDir}/captures"

[runtime.android.shaders]
relax_precision_fp16 = ${shaderOpt.relaxPrecisionFp16}
eliminate_dead_branches = ${shaderOpt.eliminateDeadBranches}
eliminate_dead_inserts = ${shaderOpt.eliminateDeadInserts}
scalarize_uniform_loads = ${shaderOpt.scalarizeUniformLoads}
subgroup_ballot_opt = ${shaderOpt.subgroupBallotOpt}
strip_debug_names = ${shaderOpt.stripDebugNames}

${overridesToml}
`;

  const optFlag =
    profile.hostNdk.clangOptLevel === 'O2'
      ? '-O2'
      : profile.hostNdk.clangOptLevel === 'O3'
        ? '-O3'
        : '-O3 -flto=thin';

  const cmakeLists = `cmake_minimum_required(VERSION 3.24)
project(${slug} LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)

set(REXGLUE_SDK_DIR "" CACHE PATH "Path to compiled ReXGlue SDK")
if(NOT REXGLUE_SDK_DIR)
  message(FATAL_ERROR "Set -DREXGLUE_SDK_DIR=/path/to/rexglue-sdk")
endif()

file(GLOB_RECURSE REXGLUE_GENERATED_SOURCES CONFIGURE_DEPENDS
  "\${CMAKE_CURRENT_SOURCE_DIR}/generated/*.cpp"
)

if(ANDROID)
  find_package(Vulkan REQUIRED)
  find_package(game-activity REQUIRED CONFIG)
  ${usesOboe ? 'find_package(oboe REQUIRED CONFIG)' : 'find_library(ANDROID_OPENSLES_LIB OpenSLES)'}
  find_library(ANDROID_LOG_LIB log)
  find_library(ANDROID_LIB android)

  add_library(${slug} SHARED
    src/android_main.cpp
    \${REXGLUE_GENERATED_SOURCES}
  )

  target_compile_options(${slug} PRIVATE
    ${optFlag}
    -march=armv8-a+simd
    -ffunction-sections
    -fdata-sections
    -Wno-unused-value
    -DREXGLUE_ANDROID_ADRENO=1
    -DREXGLUE_ADRENO_PROFILE="${profile.adreno.driverProfile}"
    -DREXGLUE_ADRENOTOOLS=${driverCfg.useAdrenotoolsLibdlHook ? '1' : '0'}
    -DREXGLUE_AUDIO_BACKEND="${audio.backend}"
    -DREXGLUE_XMA_DECODER="${audio.xmaDecoderMode}"
    $<$<BOOL:${profile.adreno.enableValidationLayers}>:-DREXGLUE_VK_VALIDATION=1>
    -DREXGLUE_VK_VALIDATION_STRICT_ERROR=${vkSeverityMode === 'error-only' ? '1' : '0'}
    -DREXGLUE_VK_VALIDATION_SYNC=${vkVal.enableSyncValidation ? '1' : '0'}
    -DREXGLUE_VK_VALIDATION_ABORT=${vkVal.abortOnValidationError ? '1' : '0'}
  )

  target_link_options(${slug} PRIVATE
    -Wl,--gc-sections
    ${profile.adreno.use16KbPageAlignment ? '-Wl,-z,max-page-size=16384' : ''}
    ${profile.hostNdk.clangOptLevel === 'O3-lto' ? '-flto=thin' : ''}
  )

  target_include_directories(${slug} PRIVATE
    "\${CMAKE_CURRENT_SOURCE_DIR}/generated"
    "\${REXGLUE_SDK_DIR}/include"
  )

  target_link_libraries(${slug} PRIVATE
    rexruntime
    Vulkan::Vulkan
    game-activity::game-activity
    ${usesOboe ? 'oboe::oboe' : '${ANDROID_OPENSLES_LIB}'}
    \${ANDROID_LOG_LIB}
    \${ANDROID_LIB}
  )
else()
  add_executable(${slug}_host
    src/host_smoke_main.cpp
    \${REXGLUE_GENERATED_SOURCES}
  )
  target_include_directories(${slug}_host PRIVATE
    "\${CMAKE_CURRENT_SOURCE_DIR}/generated"
    "\${REXGLUE_SDK_DIR}/include"
  )
  target_link_libraries(${slug}_host PRIVATE rexruntime)
endif()
`;

  const cmakePresets = JSON.stringify(
    {
      version: 6,
      configurePresets: [
        {
          name: 'android-arm64-vulkan',
          displayName: 'Android ARM64 (Snapdragon Adreno Vulkan)',
          generator: 'Ninja',
          binaryDir: '${sourceDir}/out/build/android-arm64-vulkan',
          toolchainFile: '$env{ANDROID_NDK_HOME}/build/cmake/android.toolchain.cmake',
          cacheVariables: {
            CMAKE_BUILD_TYPE: gradleBuildType,
            ANDROID_ABI: 'arm64-v8a',
            ANDROID_PLATFORM: `android-${profile.hostNdk.androidApiLevel}`,
            ANDROID_STL: 'c++_shared',
            CMAKE_C_FLAGS: '-DVK_USE_PLATFORM_ANDROID_KHR',
            CMAKE_CXX_FLAGS: '-DVK_USE_PLATFORM_ANDROID_KHR',
          },
        },
        {
          name: 'linux-x86_64-host',
          displayName: 'Linux x86_64 Host Verification',
          generator: 'Ninja',
          binaryDir: '${sourceDir}/out/build/linux-host',
          cacheVariables: {
            CMAKE_BUILD_TYPE: 'RelWithDebInfo',
            CMAKE_C_COMPILER: 'clang',
            CMAKE_CXX_COMPILER: 'clang++',
          },
        },
      ],
    },
    null,
    2,
  );

  const buildGradle = `plugins {
    id("com.android.application")
}

android {
    namespace = "${profile.packageName}"
    compileSdk = 35
    ndkVersion = "${profile.hostNdk.androidNdkVersion}"

    defaultConfig {
        applicationId = "${profile.packageName}"
        minSdk = ${profile.hostNdk.androidApiLevel}
        targetSdk = 35
        versionCode = 1
        versionName = "${profile.version}"

        ndk {
            abiFilters += listOf("arm64-v8a")
        }

        externalNativeBuild {
            cmake {
                arguments += listOf(
                    "-DANDROID_STL=c++_shared",
                    "-DANDROID_PLATFORM=android-${profile.hostNdk.androidApiLevel}"
                )
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    buildFeatures {
        prefab = true
    }

    externalNativeBuild {
        cmake {
            path = file("../../CMakeLists.txt")
            version = "3.22.1+"
        }
    }

    packaging {
        jniLibs {
            useLegacyPackaging = ${profile.adreno.use16KbPageAlignment ? 'false' : 'true'}
        }
    }
}

dependencies {
    implementation("androidx.games:games-activity:3.0.5")${
      usesOboe ? '\n    implementation("com.google.oboe:oboe:1.9.3")' : ''
    }
}
`;

  const androidManifest = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <uses-feature android:name="android.hardware.vulkan.level" android:required="true" android:version="1" />
    <uses-feature android:name="android.hardware.vulkan.version" android:required="true" android:version="0x00401000" />
    <uses-feature android:name="android.hardware.gamepad" android:required="false" />
    <uses-feature android:name="android.hardware.touchscreen" android:required="false" />${
      gamepad.enabled && gamepad.usbOtgEnabled
        ? '\n    <uses-feature android:name="android.hardware.usb.host" android:required="false" />'
        : ''
    }${
      gamepad.enabled && gamepad.bluetoothEnabled
        ? '\n    <uses-permission android:name="android.permission.BLUETOOTH_CONNECT" />\n    <uses-permission android:name="android.permission.BLUETOOTH" android:maxSdkVersion="30" />'
        : ''
    }${
      profile.touch.hapticFeedback || (gamepad.enabled && gamepad.enableRumblePassthrough)
        ? '\n    <uses-permission android:name="android.permission.VIBRATE" />'
        : ''
    }${
      logging.enabled
        ? `
    <uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="32" />
    <uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />${
      logging.grantAllFilesAccess
        ? '\n    <uses-permission android:name="android.permission.MANAGE_EXTERNAL_STORAGE" />'
        : ''
    }`
        : ''
    }

    <application
        android:allowBackup="true"
        android:hasCode="true"
        android:label="${profile.name}"${
          logging.enabled && logging.grantAllFilesAccess
            ? '\n        android:requestLegacyExternalStorage="true"'
            : ''
        }
        android:extractNativeLibs="${profile.adreno.use16KbPageAlignment ? 'false' : 'true'}">

        <activity
            android:name="com.google.androidgamesdk.GameActivity"
            android:configChanges="orientation|screenSize|screenLayout|keyboardHidden|uiMode|density"
            android:exported="true"
            android:launchMode="singleTask"
            android:screenOrientation="sensorLandscape"
            android:theme="@android:style/Theme.NoTitleBar.Fullscreen">
            <meta-data
                android:name="android.app.lib_name"
                android:value="${slug}" />
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`;

  const androidMainCpp = `#include <android/input.h>
#include <android/log.h>
#include <game-activity/native_app_glue/android_native_app_glue.h>
#include <algorithm>
#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <ctime>
#include <filesystem>
#include <fstream>
#include <iomanip>
#include <mutex>
#include <sstream>
#include <string>
#include <vector>

#include "rex/runtime.h"
#include "rex/gpu/adreno_driver_chooser.h"
#include "rex/gpu/vulkan_config.h"
#include "rex/input/touch_overlay.h"
#if defined(REXGLUE_VK_VALIDATION)
#include <vulkan/vulkan.h>
#endif

#define LOG_TAG "ReXGlue_${slug}"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, LOG_TAG, __VA_ARGS__)
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, LOG_TAG, __VA_ARGS__)

namespace {
class SessionLogWriter {
 public:
  void Init(const std::string& requested_dir, const std::string& fallback_dir) {
#if ${logging.enabled ? '1' : '0'}
    std::error_code ec;
    std::string target_dir = requested_dir;
    std::filesystem::create_directories(target_dir, ec);
    if (ec) {
      target_dir = fallback_dir + "/rottr-logs";
      std::filesystem::create_directories(target_dir, ec);
    }
    log_dir_ = target_dir;
    session_stamp_ = FormatFileTimestamp();
    PruneOldLogs(${logging.maxRetainedFiles});

    const bool split_files = ${logging.fileNamingPattern === 'split-boot-diag' ? 'true' : 'false'};
    if (split_files) {
      boot_path_ = log_dir_ + "/boot_" + session_stamp_ + ".log";
      diag_path_ = log_dir_ + "/diag_" + session_stamp_ + ".log";
    } else {
      boot_path_ = log_dir_ + "/rottr_session_" + session_stamp_ + ".log";
      diag_path_ = boot_path_;
    }

    if (${logging.captureBootLogs ? 'true' : 'false'}) {
      boot_stream_.open(boot_path_, std::ios::out | std::ios::app);
    }
    if (${logging.captureDiagnosticLogs ? 'true' : 'false'}) {
      if (split_files || !boot_stream_.is_open()) {
        diag_stream_.open(diag_path_, std::ios::out | std::ios::app);
      }
    }

    setenv("REXGLUE_LOG_DIR", log_dir_.c_str(), 1);
    setenv("REXGLUE_BOOT_LOG_FILE", boot_path_.c_str(), 1);
    setenv("REXGLUE_DIAG_LOG_FILE", diag_path_.c_str(), 1);
    setenv("REXGLUE_LOG_FLUSH_SEC", "${logging.flushIntervalSec}", 1);
    last_flush_ = std::chrono::steady_clock::now();
#else
    (void)requested_dir;
    (void)fallback_dir;
#endif
  }

  void WriteBoot(const std::string& line) {
    WriteEntry(true, "BOOT", line);
  }

  void WriteDiag(const std::string& line) {
    WriteEntry(false, "DIAG", line);
  }

  void MaybePeriodicFlush() {
#if ${logging.enabled ? '1' : '0'}
    std::lock_guard<std::mutex> lock(mu_);
    const auto now = std::chrono::steady_clock::now();
    const int flush_sec = ${logging.flushIntervalSec};
    if (flush_sec == 0 ||
        std::chrono::duration_cast<std::chrono::seconds>(now - last_flush_).count() >= flush_sec) {
      if (boot_stream_.is_open()) boot_stream_.flush();
      if (diag_stream_.is_open()) diag_stream_.flush();
      last_flush_ = now;
    }
#endif
  }

  void Close() {
    std::lock_guard<std::mutex> lock(mu_);
    if (boot_stream_.is_open()) boot_stream_.close();
    if (diag_stream_.is_open()) diag_stream_.close();
  }

 private:
  static std::string FormatFileTimestamp() {
    const auto now = std::chrono::system_clock::now();
    const auto epoch_ms =
        std::chrono::duration_cast<std::chrono::milliseconds>(now.time_since_epoch()).count();
    const std::string mode = "${logging.timestampFormat}";
    if (mode == "epoch-ms") {
      return std::to_string(epoch_ms);
    }
    const std::time_t tt = std::chrono::system_clock::to_time_t(now);
    std::tm tm_now{};
    localtime_r(&tt, &tm_now);
    char buf[32]{};
    const char* fmt = (mode == "ymd-hms") ? "%Y%m%d_%H%M%S" : "%Y-%m-%d_%H-%M-%S";
    std::strftime(buf, sizeof(buf), fmt, &tm_now);
    return std::string(buf);
  }

  static std::string FormatLineTimestamp() {
    const auto now = std::chrono::system_clock::now();
    const auto ms =
        std::chrono::duration_cast<std::chrono::milliseconds>(now.time_since_epoch()).count() % 1000;
    const std::time_t tt = std::chrono::system_clock::to_time_t(now);
    std::tm tm_now{};
    localtime_r(&tt, &tm_now);
    char date_buf[32]{};
    std::strftime(date_buf, sizeof(date_buf), "%Y-%m-%d %H:%M:%S", &tm_now);
    std::ostringstream oss;
    oss << date_buf << "." << std::setw(3) << std::setfill('0') << ms;
    return oss.str();
  }

  void PruneOldLogs(size_t max_files) {
    std::error_code ec;
    std::vector<std::filesystem::directory_entry> entries;
    for (const auto& entry : std::filesystem::directory_iterator(log_dir_, ec)) {
      if (entry.is_regular_file() && entry.path().extension() == ".log") {
        entries.push_back(entry);
      }
    }
    if (entries.size() <= max_files) return;
    std::sort(entries.begin(), entries.end(), [](const auto& a, const auto& b) {
      return a.last_write_time() < b.last_write_time();
    });
    const size_t remove_count = entries.size() - max_files;
    for (size_t i = 0; i < remove_count; ++i) {
      std::filesystem::remove(entries[i].path(), ec);
    }
  }

  void WriteEntry(bool is_boot, const char* tag, const std::string& msg) {
#if ${logging.enabled ? '1' : '0'}
    std::lock_guard<std::mutex> lock(mu_);
    const std::string line = "[" + FormatLineTimestamp() + "] [" + tag + "] " + msg + "\\n";
    std::ofstream* target = nullptr;
    if (is_boot && boot_stream_.is_open()) {
      target = &boot_stream_;
    } else if (!is_boot && diag_stream_.is_open()) {
      target = &diag_stream_;
    } else if (${logging.fileNamingPattern === 'unified-session' ? 'true' : 'false'} && boot_stream_.is_open()) {
      target = &boot_stream_;
    }
    if (target != nullptr) {
      (*target) << line;
      if (${logging.flushIntervalSec === 0 ? 'true' : 'false'}) {
        target->flush();
      }
    }
#else
    (void)is_boot;
    (void)tag;
    (void)msg;
#endif
  }

  std::mutex mu_;
  std::string log_dir_;
  std::string session_stamp_;
  std::string boot_path_;
  std::string diag_path_;
  std::ofstream boot_stream_;
  std::ofstream diag_stream_;
  std::chrono::steady_clock::time_point last_flush_;
};

struct PerfHudSnapshot {
  float fps = 0.0f;
  int cpu_pct = 0;
  int gpu_pct = 0;
  float battery_temp_c = 0.0f;
  int battery_charge_pct = 0;
};

class PerfTelemetrySampler {
 public:
  void Init() {
    last_sample_time_ = std::chrono::steady_clock::now();
    ReadProcStat(prev_total_jiffies_, prev_idle_jiffies_);
  }

  bool MaybeSample(uint64_t frame_counter, PerfHudSnapshot& out) {
    const auto now = std::chrono::steady_clock::now();
    const auto elapsed_ms =
        std::chrono::duration_cast<std::chrono::milliseconds>(now - last_sample_time_).count();
    if (elapsed_ms < ${hud.refreshIntervalMs}) {
      return false;
    }

    const uint64_t delta_frames = frame_counter - prev_frames_;
    out.fps = (elapsed_ms > 0) ? (static_cast<float>(delta_frames) * 1000.0f / elapsed_ms) : 0.0f;
    prev_frames_ = frame_counter;
    last_sample_time_ = now;

    uint64_t cur_total = 0;
    uint64_t cur_idle = 0;
    if (ReadProcStat(cur_total, cur_idle) && cur_total > prev_total_jiffies_) {
      const uint64_t dt = cur_total - prev_total_jiffies_;
      const uint64_t di = cur_idle - prev_idle_jiffies_;
      out.cpu_pct = static_cast<int>(((dt - di) * 100ULL) / dt);
      prev_total_jiffies_ = cur_total;
      prev_idle_jiffies_ = cur_idle;
    }

    out.gpu_pct = ReadSysfsInt("/sys/class/kgsl/kgsl-3d0/gpu_busy_percentage", out.gpu_pct);
    const int raw_temp = ReadSysfsInt("/sys/class/power_supply/battery/temp", 0);
    out.battery_temp_c = static_cast<float>(raw_temp) / 10.0f;
    out.battery_charge_pct = ReadSysfsInt("/sys/class/power_supply/battery/capacity", 0);
    return true;
  }

 private:
  static bool ReadProcStat(uint64_t& total, uint64_t& idle) {
    std::ifstream f("/proc/stat");
    std::string label;
    uint64_t user = 0, nice = 0, sys = 0, id = 0, iowait = 0, irq = 0, softirq = 0, steal = 0;
    if (!(f >> label >> user >> nice >> sys >> id >> iowait >> irq >> softirq >> steal)) {
      return false;
    }
    idle = id + iowait;
    total = user + nice + sys + idle + irq + softirq + steal;
    return true;
  }

  static int ReadSysfsInt(const char* path, int fallback) {
    std::ifstream f(path);
    int val = fallback;
    if (f >> val) {
      return val;
    }
    return fallback;
  }

  std::chrono::steady_clock::time_point last_sample_time_;
  uint64_t prev_frames_ = 0;
  uint64_t prev_total_jiffies_ = 0;
  uint64_t prev_idle_jiffies_ = 0;
};

struct AndroidRuntimeState {
  rex::Runtime* runtime = nullptr;
  SessionLogWriter* logger = nullptr;
  bool surface_ready = false;
  bool physical_pad_connected = false;
  uint64_t frame_counter = 0;
};

enum class ControllerFamily {
  kXbox360,
  kNintendoSwitch,
  kClassicHid,
};

ControllerFamily ClassifyControllerDevice(int32_t vendor_id) {
  if (vendor_id == 0x045E) return ControllerFamily::kXbox360;
  if (vendor_id == 0x057E) return ControllerFamily::kNintendoSwitch;
  return ControllerFamily::kClassicHid;
}

void HandlePhysicalGamepadEvent(AndroidRuntimeState* state, bool connected, int32_t vendor_id,
                                const char* transport_label) {
  if (state == nullptr || state->runtime == nullptr) return;
  const bool prev = state->physical_pad_connected;
  state->physical_pad_connected = connected;
  if (${gamepad.autoHideTouchOverlay ? 'true' : 'false'}) {
    state->runtime->SetTouchOverlayVisible(!connected);
  }
  if (prev != connected && state->logger != nullptr) {
    const ControllerFamily fam = ClassifyControllerDevice(vendor_id);
    const char* fam_name = (fam == ControllerFamily::kXbox360)
        ? "Xbox 360/XInput"
        : (fam == ControllerFamily::kNintendoSwitch ? "Nintendo Switch" : "Classic/Generic HID");
    state->logger->WriteDiag(
        std::string(connected ? "Gamepad connected: " : "Gamepad disconnected: ") + fam_name +
        " (" + transport_label + ")" +
        (${gamepad.autoHideTouchOverlay ? 'true' : 'false'} && connected
             ? " -> touch overlay auto-hidden"
             : " -> touch overlay active"));
  }
}

void configure_adreno_environment(const std::string& cache_dir) {
  // Snapdragon Adreno Vulkan tuning, Driver Chooser & ReXGlue resolution scaling
  setenv("REXGLUE_ADRENO_DRIVER", "${profile.adreno.driverProfile}", 1);
  setenv("REXGLUE_DRIVER_PRESET", "${driverCfg.selectedDriverPreset}", 1);
  setenv("REXGLUE_DRIVER_ENTRYPOINT", "${driverCfg.customLibraryEntrypoint}", 1);
  setenv("REXGLUE_DRIVER_DIR", "${cleanDriverDir}", 1);
  setenv("REXGLUE_DRIVER_CHOOSER_UI", "${driverCfg.allowInAppDriverChooser ? '1' : '0'}", 1);
  setenv("ADRENOTOOLS_HOOK_LIBDL", "${driverCfg.useAdrenotoolsLibdlHook ? '1' : '0'}", 1);
  setenv("ADRENOTOOLS_FORCE_TURBO", "${driverCfg.forceTurboGpuClocks ? '1' : '0'}", 1);
  ${
    tuDebugFlag
      ? `setenv("TU_DEBUG", "${tuDebugFlag}", 1);`
      : '// Using default Turnip TU_DEBUG heuristics'
  }
  setenv("REXGLUE_VK_PRESENT_MODE", "${getPresentModeEnum(profile.adreno.presentMode)}", 1);
  setenv("REXGLUE_DRAW_SCALE_X", "${scaleX.toFixed(2)}", 1);
  setenv("REXGLUE_DRAW_SCALE_Y", "${scaleY.toFixed(2)}", 1);
  setenv("REXGLUE_ASPECT_MODE", "${aspectMode}", 1);
  setenv("REXGLUE_UPSCALE_FILTER", "${upscaleFilter}", 1);
  setenv("REXGLUE_FSR1_ENABLE", "${upscaleFilter === 'fsr1' ? '1' : '0'}", 1);
  setenv("REXGLUE_RUNTIME_RES_MENU", "${allowRuntimeRes ? '1' : '0'}", 1);
  setenv("REXGLUE_DRS_TARGET_FPS", "${drsFps}", 1);
  setenv("REXGLUE_TEX_TRANSCODE", "${profile.adreno.textureCompressionMode}", 1);
  setenv("REXGLUE_ASTC_ENABLED", "${isAstcEnabled ? '1' : '0'}", 1);
  setenv("REXGLUE_ASTC_FOOTPRINT", "${astc.blockFootprint}", 1);
  setenv("REXGLUE_ASTC_STAGE", "${astc.transcodeStage}", 1);
  setenv("REXGLUE_ASTC_QUALITY", "${astc.qualityPreset}", 1);
  setenv("REXGLUE_ASTC_NORMAL_4X4", "${astc.preserveNormalTwoChannel ? '1' : '0'}", 1);
  setenv("REXGLUE_ASTC_SRGB", "${astc.srgbColorSpacePreserve ? '1' : '0'}", 1);
  setenv("REXGLUE_SPIRV_CACHE_DIR", cache_dir.c_str(), 1);
  setenv("REXGLUE_SPIRV_FP16", "${shaderOpt.relaxPrecisionFp16 ? '1' : '0'}", 1);
  setenv("REXGLUE_SPIRV_SUBGROUP", "${shaderOpt.subgroupBallotOpt ? '1' : '0'}", 1);
  setenv("REXGLUE_AUDIO_BACKEND", "${audio.backend}", 1);
  setenv("REXGLUE_XMA_DECODER", "${audio.xmaDecoderMode}", 1);
  setenv("REXGLUE_AUDIO_SAMPLE_RATE", "${audio.sampleRateHz}", 1);
  setenv("REXGLUE_AUDIO_BURST_FRAMES", "${audio.framesPerBurst}", 1);
  setenv("REXGLUE_LOGCAT_MIRROR", "${logging.captureLogcatMirror ? '1' : '0'}", 1);
  setenv("REXGLUE_PERF_HUD_ENABLED", "${hud.enabled ? '1' : '0'}", 1);
  setenv("REXGLUE_PERF_HUD_CORNER", "${hud.corner}", 1);
  setenv("REXGLUE_PERF_HUD_LAYOUT", "${hud.layoutMode}", 1);
  setenv("REXGLUE_PERF_HUD_INTERVAL_MS", "${hud.refreshIntervalMs}", 1);
  setenv("REXGLUE_GAMEPAD_ENABLED", "${gamepad.enabled ? '1' : '0'}", 1);
  setenv("REXGLUE_GAMEPAD_AUTOHIDE_TOUCH", "${gamepad.autoHideTouchOverlay ? '1' : '0'}", 1);
  setenv("REXGLUE_GAMEPAD_BT_HID", "${gamepad.bluetoothEnabled ? '1' : '0'}", 1);
  setenv("REXGLUE_GAMEPAD_USB_OTG", "${gamepad.usbOtgEnabled ? '1' : '0'}", 1);
  setenv("REXGLUE_GAMEPAD_SWAP_SWITCH_ABXY", "${gamepad.swapNintendoAbxy ? '1' : '0'}", 1);
  setenv("REXGLUE_GPU_PROFILER_ENABLED", "${profiler.enabled ? '1' : '0'}", 1);
  setenv("REXGLUE_GPU_PROFILER_TIMESTAMPS", "${profiler.enableTimestampQueries ? '1' : '0'}", 1);
  setenv("REXGLUE_GPU_PROFILER_STATS", "${profiler.enablePipelineStats ? '1' : '0'}", 1);
  setenv("REXGLUE_GPU_PROFILER_LABELS", "${profiler.enableDebugUtilsLabels ? '1' : '0'}", 1);
  setenv("REXGLUE_GPU_PROFILER_GMEM", "${profiler.trackAdrenoGmemBinning ? '1' : '0'}", 1);
  setenv("REXGLUE_GPU_PROFILER_STALLS", "${profiler.monitorShaderStalls ? '1' : '0'}", 1);
  setenv("REXGLUE_GPU_PROFILER_BW", "${profiler.monitorMemoryBandwidth ? '1' : '0'}", 1);
  setenv("REXGLUE_GPU_PROFILER_TRIGGER", "${profiler.triggerMode}", 1);
  setenv("REXGLUE_GPU_PROFILER_SPIKE_MS", "${profiler.spikeThresholdMs.toFixed(1)}", 1);
  setenv("REXGLUE_VK_VALIDATION_ENABLED", "${profile.adreno.enableValidationLayers ? '1' : '0'}", 1);
  setenv("REXGLUE_VK_VALIDATION_SEVERITY", "${vkSeverityMode}", 1);
  ${
    profile.adreno.enableValidationLayers
      ? `setenv("VK_INSTANCE_LAYERS", "VK_LAYER_KHRONOS_validation", 1);
  setenv("VK_KHRONOS_VALIDATION_REPORT_FLAGS", "${vkReportFlags}", 1);
  setenv("VK_KHRONOS_VALIDATION_VALIDATE_SYNC", "${vkVal.enableSyncValidation ? 'true' : 'false'}", 1);`
      : '// Release build: VK_LAYER_KHRONOS_validation disabled'
  }
  ${
    usesTurnipOrCustom
      ? '// Custom / Freedreno Turnip ICD hook via libadrenotools\n  setenv("ADRENO_TURNIP_PREFER", "1", 1);'
      : '// Using Qualcomm proprietary Adreno system Vulkan ICD'
  }
}

#if defined(REXGLUE_VK_VALIDATION)
VKAPI_ATTR VkBool32 VKAPI_CALL vulkan_validation_callback(
    VkDebugUtilsMessageSeverityFlagBitsEXT severity,
    VkDebugUtilsMessageTypeFlagsEXT type,
    const VkDebugUtilsMessengerCallbackDataEXT* callback_data,
    void* user_data) {
  (void)type;
  const bool strict_error_only = ${vkSeverityMode === 'error-only' ? 'true' : 'false'};
  if (strict_error_only && (severity & VK_DEBUG_UTILS_MESSAGE_SEVERITY_ERROR_BIT_EXT) == 0) {
    return VK_FALSE;
  }
  const char* msg_id = (callback_data && callback_data->pMessageIdName) ? callback_data->pMessageIdName : "VUID";
  const char* msg = (callback_data && callback_data->pMessage) ? callback_data->pMessage : "";
  if (severity & VK_DEBUG_UTILS_MESSAGE_SEVERITY_ERROR_BIT_EXT) {
    LOGE("[VK_VALIDATION][ERROR][%s] %s", msg_id, msg);
  } else {
    LOGI("[VK_VALIDATION][%s] %s", msg_id, msg);
  }
  auto* logger = static_cast<SessionLogWriter*>(user_data);
  if (logger != nullptr && ${vkVal.mirrorToSdcardDiagLog ? 'true' : 'false'}) {
    logger->WriteDiag(std::string("[VK_VALIDATION][") + msg_id + "] " + msg);
  }
  if ((severity & VK_DEBUG_UTILS_MESSAGE_SEVERITY_ERROR_BIT_EXT) && ${vkVal.abortOnValidationError ? 'true' : 'false'}) {
    std::abort();
  }
  return VK_FALSE;
}
#endif

void handle_app_cmd(android_app* app, int32_t cmd) {
  auto* state = static_cast<AndroidRuntimeState*>(app->userData);
  switch (cmd) {
    case APP_CMD_INIT_WINDOW:
      if (app->window != nullptr && state->runtime != nullptr) {
        state->surface_ready = true;
        state->runtime->AttachAndroidWindow(app->window);
        if (state->logger != nullptr) {
          state->logger->WriteBoot("ANativeWindow attached to Adreno Vulkan swapchain");
        }
      }
      break;
    case APP_CMD_TERM_WINDOW:
      state->surface_ready = false;
      if (state->runtime != nullptr) {
        state->runtime->DetachAndroidWindow();
      }
      if (state->logger != nullptr) {
        state->logger->WriteDiag("ANativeWindow detached; flushing diagnostics");
        state->logger->MaybePeriodicFlush();
      }
      break;
    default:
      break;
  }
}
}  // namespace

extern "C" void android_main(android_app* app) {
  SessionLogWriter logger;
  AndroidRuntimeState state{};
  state.logger = &logger;
  app->userData = &state;
  app->onAppCmd = handle_app_cmd;

  const std::string ext_files = app->activity->externalDataPath
      ? app->activity->externalDataPath
      : "/sdcard/Android/data/${profile.packageName}/files";
  const std::string game_root = ext_files + "/game";
  const std::string spirv_cache = ext_files + "/spirv_cache";
  const std::string astc_cache = ext_files + "/astc_cache";
  std::filesystem::create_directories(game_root);
  std::filesystem::create_directories(spirv_cache);
  std::filesystem::create_directories(astc_cache);
  setenv("REXGLUE_ASTC_CACHE_DIR", astc_cache.c_str(), 1);

  logger.Init("${cleanLogDir}", ext_files);
  configure_adreno_environment(spirv_cache);

  logger.WriteBoot("Booting ${profile.name} (Title ID 0x${profile.titleId})");
  logger.WriteBoot("Game Root: " + game_root + " | Adreno Profile: ${profile.adreno.driverProfile}");
  logger.WriteBoot("Audio: ${audio.backend} (${audio.xmaDecoderMode}, ${audio.sampleRateHz} Hz)");
  logger.WriteBoot("Scale: ${scaleX.toFixed(2)}x/${scaleY.toFixed(2)}x | ASTC: ${isAstcEnabled ? astc.blockFootprint : 'disabled'}");

  rex::RuntimeConfig cfg{};
  cfg.title_id = 0x${profile.titleId};
  cfg.game_root = game_root;
  cfg.heap_size_bytes = ${profile.recomp.heapSizeMb}ULL * 1024ULL * 1024ULL;
  cfg.stack_size_bytes = ${profile.recomp.stackSizeKb}ULL * 1024ULL;
  cfg.vulkan.draw_threads = ${profile.adreno.maxDrawThreads};
  cfg.vulkan.driver.mode = "${profile.adreno.driverProfile}";
  cfg.vulkan.driver.preset_id = "${driverCfg.selectedDriverPreset}";
  cfg.vulkan.driver.archive_name = "${driverCfg.customDriverArchiveName}";
  cfg.vulkan.driver.entrypoint_so = "${driverCfg.customLibraryEntrypoint}";
  cfg.vulkan.driver.driver_dir = "${cleanDriverDir}";
  cfg.vulkan.driver.allow_in_app_chooser = ${driverCfg.allowInAppDriverChooser ? 'true' : 'false'};
  cfg.vulkan.driver.adrenotools_libdl_hook = ${driverCfg.useAdrenotoolsLibdlHook ? 'true' : 'false'};
  cfg.vulkan.driver.force_turbo_clocks = ${driverCfg.forceTurboGpuClocks ? 'true' : 'false'};
  cfg.vulkan.driver.auto_fallback_system_icd = ${driverCfg.autoFallbackToSystemIcd ? 'true' : 'false'};
  cfg.vulkan.driver.tu_debug = "${tuDebugFlag}";
  cfg.vulkan.draw_resolution_scale_x = ${scaleX.toFixed(2)}f;
  cfg.vulkan.draw_resolution_scale_y = ${scaleY.toFixed(2)}f;
  cfg.vulkan.allow_runtime_resolution_switch = ${allowRuntimeRes ? 'true' : 'false'};
  cfg.vulkan.drs_target_fps = ${drsFps};
  cfg.vulkan.astc_transcode_enabled = ${isAstcEnabled ? 'true' : 'false'};
  cfg.vulkan.astc_cache_budget_mb = ${astc.cacheBudgetMb};
  cfg.vulkan.enable_validation = ${profile.adreno.enableValidationLayers ? 'true' : 'false'};
  cfg.vulkan.validation_layer = "${profile.adreno.enableValidationLayers ? 'VK_LAYER_KHRONOS_validation' : ''}";
  cfg.vulkan.validation_strict_error = ${vkSeverityMode === 'error-only' ? 'true' : 'false'};
  cfg.vulkan.validation_sync = ${vkVal.enableSyncValidation ? 'true' : 'false'};
  cfg.vulkan.validation_best_practices = ${vkVal.enableBestPracticesAdreno ? 'true' : 'false'};
  cfg.vulkan.validation_abort_on_error = ${vkVal.abortOnValidationError ? 'true' : 'false'};
#if defined(REXGLUE_VK_VALIDATION)
  cfg.vulkan.debug_messenger_callback = reinterpret_cast<void*>(&vulkan_validation_callback);
  cfg.vulkan.debug_messenger_user_data = &logger;
#endif
  cfg.vulkan.enable_spirv_cache = ${profile.adreno.enableSpirvDiskCache ? 'true' : 'false'};
  cfg.audio.backend = "${audio.backend}";
  cfg.audio.xma_decoder = "${audio.xmaDecoderMode}";
  cfg.audio.sample_rate_hz = ${audio.sampleRateHz};
  cfg.audio.frames_per_burst = ${audio.framesPerBurst};
  cfg.audio.ring_buffer_frames = ${audio.ringBufferFrames};
  cfg.audio.aaudio_exclusive = ${audio.aaudioExclusiveMode && audio.backend === 'oboe-aaudio' ? 'true' : 'false'};
  cfg.input.load_touch_overlay_from_assets = true;
  cfg.input.haptic_feedback = ${profile.touch.hapticFeedback ? 'true' : 'false'};
  cfg.input.stick_deadzone = ${profile.touch.stickDeadzone.toFixed(2)}f;
  cfg.input.gamepad_bridge_enabled = ${gamepad.enabled ? 'true' : 'false'};
  cfg.input.auto_hide_touch_on_gamepad = ${gamepad.autoHideTouchOverlay ? 'true' : 'false'};
  cfg.input.enable_bluetooth_hid = ${gamepad.bluetoothEnabled ? 'true' : 'false'};
  cfg.input.enable_usb_otg = ${gamepad.usbOtgEnabled ? 'true' : 'false'};
  cfg.input.support_xbox360 = ${gamepad.supportXbox360 ? 'true' : 'false'};
  cfg.input.support_nintendo_switch = ${gamepad.supportNintendoSwitch ? 'true' : 'false'};
  cfg.input.support_classic_hid = ${gamepad.supportClassicGeneric ? 'true' : 'false'};
  cfg.input.swap_nintendo_abxy = ${gamepad.swapNintendoAbxy ? 'true' : 'false'};
  cfg.input.rumble_passthrough = ${gamepad.enableRumblePassthrough ? 'true' : 'false'};
  cfg.input.trigger_threshold = ${gamepad.triggerThreshold.toFixed(2)}f;
  cfg.input.max_gamepad_slots = ${gamepad.maxPlayers};
  cfg.hud.enabled = ${hud.enabled ? 'true' : 'false'};
  cfg.hud.corner = "${hud.corner}";
  cfg.hud.layout_mode = "${hud.layoutMode}";
  cfg.hud.show_cpu = ${hud.showCpu ? 'true' : 'false'};
  cfg.hud.show_gpu = ${hud.showGpu ? 'true' : 'false'};
  cfg.hud.show_fps = ${hud.showFps ? 'true' : 'false'};
  cfg.hud.show_battery_temp_c = ${hud.showBatteryTempC ? 'true' : 'false'};
  cfg.hud.show_battery_charge_pct = ${hud.showBatteryChargePct ? 'true' : 'false'};
  cfg.hud.refresh_interval_ms = ${hud.refreshIntervalMs};
  cfg.hud.opacity = ${hud.opacity.toFixed(2)}f;
  cfg.hud.font_scale = ${hud.fontScale.toFixed(2)}f;
  cfg.profiler.enabled = ${profiler.enabled ? 'true' : 'false'};
  cfg.profiler.enable_timestamp_queries = ${profiler.enableTimestampQueries ? 'true' : 'false'};
  cfg.profiler.enable_pipeline_stats = ${profiler.enablePipelineStats ? 'true' : 'false'};
  cfg.profiler.enable_debug_utils_labels = ${profiler.enableDebugUtilsLabels ? 'true' : 'false'};
  cfg.profiler.track_adreno_gmem_binning = ${profiler.trackAdrenoGmemBinning ? 'true' : 'false'};
  cfg.profiler.monitor_shader_stalls = ${profiler.monitorShaderStalls ? 'true' : 'false'};
  cfg.profiler.monitor_memory_bandwidth = ${profiler.monitorMemoryBandwidth ? 'true' : 'false'};
  cfg.profiler.trigger_mode = "${profiler.triggerMode}";
  cfg.profiler.spike_threshold_ms = ${profiler.spikeThresholdMs.toFixed(1)}f;
  cfg.profiler.capture_every_n_frames = ${profiler.captureEveryNFrames};
  cfg.profiler.capture_dir = "${cleanLogDir}/captures";

  LOGI("Booting ReXGlue runtime for Title ID 0x${profile.titleId} at %s", game_root.c_str());
  rex::Runtime runtime(cfg);
  state.runtime = &runtime;
  PerfTelemetrySampler perf_sampler;
  perf_sampler.Init();
  PerfHudSnapshot hud_snapshot{};
  logger.WriteDiag("Diagnostic telemetry active (${logging.captureLogcatMirror ? 'logcat mirror ON' : 'logcat mirror OFF'})");

  int events = 0;
  android_poll_source* source = nullptr;
  while (app->destroyRequested == 0) {
    while (ALooper_pollOnce(state.surface_ready ? 0 : -1, nullptr, &events,
                          reinterpret_cast<void**>(&source)) >= 0) {
      if (source != nullptr) {
        source->process(app, source);
      }
      if (app->destroyRequested != 0) {
        logger.WriteDiag("Destroy requested; closing session logs");
        logger.Close();
        return;
      }
    }
    if (state.surface_ready) {
      android_input_buffer* input_buf = android_app_swap_input_buffers(app);
      if (input_buf != nullptr) {
        for (uint64_t i = 0; i < input_buf->keyEventsCount; ++i) {
          const auto& key_ev = input_buf->keyEvents[i];
          if ((key_ev.source & (AINPUT_SOURCE_GAMEPAD | AINPUT_SOURCE_DPAD)) != 0) {
            HandlePhysicalGamepadEvent(&state, true, 0x045E, "Bluetooth/USB-OTG");
          }
          runtime.OnGameActivityKeyEvent(key_ev);
        }
        for (uint64_t i = 0; i < input_buf->motionEventsCount; ++i) {
          const auto& mot_ev = input_buf->motionEvents[i];
          if ((mot_ev.source & (AINPUT_SOURCE_JOYSTICK | AINPUT_SOURCE_GAMEPAD)) != 0) {
            HandlePhysicalGamepadEvent(&state, true, 0x045E, "Bluetooth/USB-OTG");
          }
          runtime.OnGameActivityMotionEvent(mot_ev);
        }
        android_app_clear_key_events(input_buf);
        android_app_clear_motion_events(input_buf);
      }
      runtime.TickFrame();
      state.frame_counter++;
      if (${hud.enabled || hud.logHudSamplesToSdcard ? 'true' : 'false'} &&
          perf_sampler.MaybeSample(state.frame_counter, hud_snapshot)) {
        runtime.UpdatePerfHud(hud_snapshot.fps, hud_snapshot.cpu_pct, hud_snapshot.gpu_pct,
                              hud_snapshot.battery_temp_c, hud_snapshot.battery_charge_pct);
        if (${hud.logHudSamplesToSdcard ? 'true' : 'false'}) {
          std::ostringstream oss;
          oss << std::fixed << std::setprecision(1)
              << "HUD fps=" << hud_snapshot.fps
              << " cpu=" << hud_snapshot.cpu_pct << "%"
              << " gpu=" << hud_snapshot.gpu_pct << "%"
              << " bat_temp=" << hud_snapshot.battery_temp_c << "C"
              << " bat_charge=" << hud_snapshot.battery_charge_pct << "%";
          logger.WriteDiag(oss.str());
        }
      }
      logger.MaybePeriodicFlush();
    }
  }
  logger.Close();
}
`;

  const touchOverlayJson = JSON.stringify(
    {
      titleId: profile.titleId,
      preset: profile.touch.presetName,
      showWhenGamepadConnected: !gamepad.autoHideTouchOverlay,
      hapticFeedback: profile.touch.hapticFeedback,
      stickDeadzone: profile.touch.stickDeadzone,
      gamepadBridge: {
        enabled: gamepad.enabled,
        autoHideTouchOverlay: gamepad.autoHideTouchOverlay,
        transports: {
          bluetoothHid: gamepad.bluetoothEnabled,
          wiredUsbOtg: gamepad.usbOtgEnabled,
        },
        profiles: {
          xbox360: gamepad.supportXbox360,
          nintendoSwitch: gamepad.supportNintendoSwitch,
          classicGenericHid: gamepad.supportClassicGeneric,
        },
        swapNintendoAbxy: gamepad.swapNintendoAbxy,
        rumblePassthrough: gamepad.enableRumblePassthrough,
        triggerThreshold: Number(gamepad.triggerThreshold.toFixed(2)),
        maxPlayers: gamepad.maxPlayers,
      },
      performanceHud: {
        enabled: hud.enabled,
        corner: hud.corner,
        layoutMode: hud.layoutMode,
        refreshIntervalMs: hud.refreshIntervalMs,
        opacity: Number(hud.opacity.toFixed(2)),
        fontScale: Number(hud.fontScale.toFixed(2)),
        metrics: {
          cpu: hud.showCpu,
          gpu: hud.showGpu,
          fps: hud.showFps,
          batteryTempC: hud.showBatteryTempC,
          batteryChargePct: hud.showBatteryChargePct,
        },
      },
      controls: profile.touch.controls.map((c) => ({
        id: c.id,
        label: c.label,
        enabled: c.enabled,
        position: {
          xPercent: Number(c.xPercent.toFixed(1)),
          yPercent: Number(c.yPercent.toFixed(1)),
        },
        scale: Number(c.scale.toFixed(2)),
        opacity: Number(c.opacity.toFixed(2)),
      })),
    },
    null,
    2,
  );

  const readmeMd = `# ${profile.name} — ReXGlue Android Native Port

- **Title ID**: \`${profile.titleId}\` · **Media ID**: \`${profile.mediaId}\`
- **Host Toolchain**: ${profile.hostNdk.distro}${profile.hostNdk.isWsl2 ? ' (WSL2)' : ''}
- **Target Device**: Android API ${profile.hostNdk.androidApiLevel}+ (\`arm64-v8a\`) · Adreno Vulkan (${profile.adreno.driverProfile})

## 1. Host Setup (${profile.hostNdk.distro})

\`\`\`bash
${getDistroInstallCmd(profile.hostNdk.distro)}
\`\`\`

Ensure the ReXGlue SDK is built at \`${profile.hostNdk.rexglueSdkDir}\` and Android NDK \`${profile.hostNdk.androidNdkVersion}\` is installed.

## 2. Run Automated Pipeline

\`\`\`bash
chmod +x port.sh
./port.sh /path/to/${profile.hostNdk.isoFileName}
\`\`\`

## 3. WSL2 ADB & Adreno Driver Notes

${
  profile.hostNdk.isWsl2
    ? `- **WSL2 ADB Tip**: On Windows 11 + WSL2, either enable Wireless Debugging on your Snapdragon phone and run \`adb connect ${profile.hostNdk.adbWirelessAddress}\`, or forward USB via \`usbipd attach --wsl --busid <BUSID>\`.`
    : '- Connect your Snapdragon device with USB Debugging enabled and verify via `adb devices`.'
}
- **Driver Profile**: Configured for \`${profile.adreno.driverProfile}\` (${profile.adreno.targetSocTier}), ${profile.adreno.use16KbPageAlignment ? '16KB ELF page-aligned for Android 15+' : 'standard 4KB page alignment'}.
- **Asset Directory**: Extracted game data is pushed to \`/sdcard/Android/data/${profile.packageName}/files/game/\`.${
    logging.enabled
      ? `\n- **Diagnostic & Boot Logs**: Auto-saved with date/time stamps to \`${cleanLogDir}/\` (pull via \`adb pull ${cleanLogDir} ./rottr-logs\`).`
      : ''
  }
`;

  return [
    {
      path: 'port.sh',
      language: 'bash',
      description: 'End-to-end Linux/WSL2 ISO extract, ReXGlue codegen, NDK build, and ADB deploy script',
      content: portSh,
    },
    {
      path: manifestFileName,
      language: 'toml',
      description: 'ReXGlue static recompilation manifest and function override table',
      content: manifestToml,
    },
    {
      path: 'CMakeLists.txt',
      language: 'cmake',
      description: 'Android NDK + Vulkan + ReXGlue runtime cross-compilation build file',
      content: cmakeLists,
    },
    {
      path: 'CMakePresets.json',
      language: 'json',
      description: 'CMake presets for Android ARM64 Vulkan and Linux x86_64 host checks',
      content: cmakePresets,
    },
    {
      path: 'android/app/build.gradle.kts',
      language: 'kotlin',
      description: 'Android Gradle Kotlin build script targeting arm64-v8a',
      content: buildGradle,
    },
    {
      path: 'android/app/src/main/AndroidManifest.xml',
      language: 'xml',
      description: 'Android manifest requiring Vulkan 1.1+ and landscape GameActivity',
      content: androidManifest,
    },
    {
      path: 'src/android_main.cpp',
      language: 'cpp',
      description: 'Android native entrypoint with Adreno Vulkan tuning and asset mounting',
      content: androidMainCpp,
    },
    {
      path: 'android/app/src/main/res/raw/touch_overlay.json',
      language: 'json',
      description: 'Serialized mobile touch controller layout and deadzone settings',
      content: touchOverlayJson,
    },
    {
      path: 'shaders/adreno_spirv_passes.cfg',
      language: 'toml',
      description: 'Adreno spirv-opt offline/runtime shader optimization pass configuration',
      content: `# Adreno Vulkan SPIR-V Optimization Pipeline
# Target: ${profile.adreno.driverProfile} (${profile.adreno.targetSocTier})

[spirv_opt]
flags = ${JSON.stringify(spirvOptFlags)}
relax_precision_fp16 = ${shaderOpt.relaxPrecisionFp16}
subgroup_ballot_opt = ${shaderOpt.subgroupBallotOpt}

# Batch-optimize translated Xenos SPIR-V blobs on Linux/WSL2 host:
# for f in shaders/raw/*.spv; do
#   spirv-opt ${spirvOptFlags.join(' ')} "$f" -o "shaders/opt/$(basename "$f")"
# done
`,
    },
    {
      path: 'shaders/astc_transcode_profile.toml',
      language: 'toml',
      description: 'Xbox 360 BCn/DXN to Adreno Vulkan ASTC block mapping and cache policy',
      content: `# Adreno Vulkan ASTC Texture Transcoding Profile
# Generated for ${profile.name} (${profile.adreno.targetSocTier})

[policy]
enabled = ${isAstcEnabled}
block_footprint = "${astc.blockFootprint}"
transcode_stage = "${astc.transcodeStage}"
quality_preset = "${astc.qualityPreset}"
srgb_block_preserve = ${astc.srgbColorSpacePreserve}
generate_mipmaps = ${astc.generateMipmapsOnTranscode}
disk_cache_budget_mb = ${astc.cacheBudgetMb}

[format_mapping]
# Xenos DXT1 / BC1 RGB opaque diffuse
bc1_rgb = "${astc.blockFootprint === 'adaptive-by-usage' ? 'VK_FORMAT_ASTC_6x6_SRGB_BLOCK' : `VK_FORMAT_ASTC_${astcBlockTag}_${astc.srgbColorSpacePreserve ? 'SRGB' : 'UNORM'}_BLOCK`}"
# Xenos DXT3 / DXT5 / BC3 RGBA albedo + alpha
bc3_rgba = "${astc.blockFootprint === 'adaptive-by-usage' ? 'VK_FORMAT_ASTC_6x6_SRGB_BLOCK' : `VK_FORMAT_ASTC_${astcBlockTag}_${astc.srgbColorSpacePreserve ? 'SRGB' : 'UNORM'}_BLOCK`}"
# Xenos DXN / BC5 tangent-space normal maps
bc5_normal = "${astc.preserveNormalTwoChannel ? 'VK_FORMAT_ASTC_4x4_UNORM_BLOCK' : `VK_FORMAT_ASTC_${astcBlockTag}_UNORM_BLOCK`}"
# Lightmaps & low-frequency environment masks
lightmap_hdr = "${astc.blockFootprint === 'adaptive-by-usage' ? 'VK_FORMAT_ASTC_8x8_UNORM_BLOCK' : `VK_FORMAT_ASTC_${astcBlockTag}_UNORM_BLOCK`}"
`,
    },
    {
      path: 'profiler/adreno_gpu_profiler.toml',
      language: 'toml',
      description: 'Adreno Vulkan VkQueryPool timestamp, pipeline statistics, and JSON frame capture config',
      content: `# Adreno Vulkan GPU Frame Profiler Configuration
# Target: ${profile.adreno.driverProfile} (${profile.adreno.targetSocTier})

[vk_query_pool]
enabled = ${profiler.enabled}
timestamp_queries = ${profiler.enableTimestampQueries}
pipeline_statistics = ${profiler.enablePipelineStats}
query_stats_flags = ["INPUT_ASSEMBLY_VERTICES", "INPUT_ASSEMBLY_PRIMITIVES", "VERTEX_SHADER_INVOCATIONS", "FRAGMENT_SHADER_INVOCATIONS"]
debug_utils_markers = ${profiler.enableDebugUtilsLabels}
track_adreno_gmem_binning = ${profiler.trackAdrenoGmemBinning}

[adreno_kgsl_counters]
monitor_shader_stalls = ${profiler.monitorShaderStalls}
shader_stall_counters = ["SP_BUSY_CYCLES", "SP_STALL_CYCLES_TP", "SP_ALU_ACTIVE_CYCLES", "SP_GPR_WAVE_OCCUPANCY"]
monitor_memory_bandwidth = ${profiler.monitorMemoryBandwidth}
bandwidth_counters = ["VBIF_AXI_READ_DATA_BEATS", "VBIF_AXI_WRITE_DATA_BEATS", "TP_L1_CACHE_HITS", "RB_GMEM_TILE_HITS"]

[capture_export]
trigger_mode = "${profiler.triggerMode}"
spike_threshold_ms = ${profiler.spikeThresholdMs.toFixed(1)}
capture_every_n_frames = ${profiler.captureEveryNFrames}
output_dir = "${cleanLogDir}/captures"
schema = "rexglue-adreno-frame-v1"

# Pull captured JSON traces from your Snapdragon device and import them in ReXGlue Studio Stage 05:
# adb pull "${cleanLogDir}/captures" ./adreno-captures
`,
    },
    ...(profile.adreno.enableValidationLayers
      ? [
          {
            path: 'vulkan/vk_layer_settings.txt',
            language: 'toml' as const,
            description: 'Khronos VK_LAYER_KHRONOS_validation configuration for Adreno command buffer debugging',
            content: `# Khronos Vulkan Validation Layer Settings
# Target: ${profile.name} (${profile.packageName})
khronos_validation.report_flags = ${vkReportFlags}
khronos_validation.debug_action = ${vkVal.abortOnValidationError ? 'VK_DBG_LAYER_ACTION_LOG_MSG,VK_DBG_LAYER_ACTION_BREAK' : 'VK_DBG_LAYER_ACTION_LOG_MSG'}
khronos_validation.log_filename = ${vkVal.mirrorToSdcardDiagLog ? `${cleanLogDir}/vk_validation_errors.log` : 'stdout'}
khronos_validation.validate_sync = ${vkVal.enableSyncValidation}
khronos_validation.validate_best_practices = ${vkVal.enableBestPracticesAdreno}
khronos_validation.validate_core = true
khronos_validation.check_command_buffer = true
khronos_validation.unique_handles = true
khronos_validation.printf_enable = false
`,
          },
        ]
      : []),
    {
      path: 'drivers/adreno_driver_manifest.json',
      language: 'json',
      description: 'ReXGlue Adreno Driver Chooser & libadrenotools ICD descriptor',
      content: JSON.stringify(
        {
          schema: 'rexglue-adreno-driver-v1',
          driverProfile: profile.adreno.driverProfile,
          selectedPreset: driverCfg.selectedDriverPreset,
          driverName: driverCfg.customDriverMetaName,
          archiveName: driverCfg.customDriverArchiveName,
          libraryEntrypoint: driverCfg.customLibraryEntrypoint,
          deviceDriverDir: cleanDriverDir,
          inAppChooserEnabled: driverCfg.allowInAppDriverChooser,
          libadrenotoolsHook: driverCfg.useAdrenotoolsLibdlHook,
          forceTurboClocks: driverCfg.forceTurboGpuClocks,
          autoFallbackToSystemIcd: driverCfg.autoFallbackToSystemIcd,
          turnipDebugMode: driverCfg.turnipDebugMode,
        },
        null,
        2,
      ),
    },
    {
      path: 'README_WSL2_ADRENO.md',
      language: 'markdown',
      description: 'Host setup and Snapdragon Adreno deployment guide',
      content: readmeMd,
    },
  ];
}
