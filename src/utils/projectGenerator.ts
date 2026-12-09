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

echo "[4/6] Cross-compiling native ARM64 library for Android NDK..."
cmake --preset android-arm64-vulkan \\
  -DREXGLUE_SDK_DIR="$REXGLUE_SDK"
cmake --build out/build/android-arm64-vulkan --parallel "$NINJA_JOBS"

echo "[5/6] Packaging Android APK (${gradleBuildType})..."
mkdir -p android/app/src/main/jniLibs/arm64-v8a
cp out/build/android-arm64-vulkan/lib${slug}.so android/app/src/main/jniLibs/arm64-v8a/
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
echo "Syncing extracted assets (excluding raw XEX after verification)..."
adb push "${profile.recomp.gameRootDir}/." "/sdcard/Android/data/${profile.packageName}/files/game/"

echo "Port build and deployment complete for ${profile.name}!"
`;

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
resolution_scale = ${profile.adreno.resolutionScale.toFixed(2)}
fsr1_upscaling = ${profile.adreno.enableFsr1}
spirv_disk_cache = ${profile.adreno.enableSpirvDiskCache}
texture_transcode = "${profile.adreno.textureCompressionMode}"
max_draw_threads = ${profile.adreno.maxDrawThreads}
present_mode = "${getPresentModeEnum(profile.adreno.presentMode)}"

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
    $<$<BOOL:${profile.adreno.enableValidationLayers}>:-DREXGLUE_VK_VALIDATION=1>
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
    implementation("androidx.games:games-activity:3.0.5")
}
`;

  const androidManifest = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <uses-feature android:name="android.hardware.vulkan.level" android:required="true" android:version="1" />
    <uses-feature android:name="android.hardware.vulkan.version" android:required="true" android:version="0x00401000" />
    <uses-feature android:name="android.hardware.gamepad" android:required="false" />
    <uses-feature android:name="android.hardware.touchscreen" android:required="false" />

    <application
        android:allowBackup="true"
        android:hasCode="true"
        android:label="${profile.name}"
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

  const androidMainCpp = `#include <android/log.h>
#include <game-activity/native_app_glue/android_native_app_glue.h>
#include <cstdlib>
#include <filesystem>
#include <string>

#include "rex/runtime.h"
#include "rex/gpu/vulkan_config.h"
#include "rex/input/touch_overlay.h"

#define LOG_TAG "ReXGlue_${slug}"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, LOG_TAG, __VA_ARGS__)

namespace {
struct AndroidRuntimeState {
  rex::Runtime* runtime = nullptr;
  bool surface_ready = false;
};

void configure_adreno_environment(const std::string& cache_dir) {
  // Snapdragon Adreno Vulkan tuning
  setenv("REXGLUE_ADRENO_DRIVER", "${profile.adreno.driverProfile}", 1);
  setenv("REXGLUE_VK_PRESENT_MODE", "${getPresentModeEnum(profile.adreno.presentMode)}", 1);
  setenv("REXGLUE_RES_SCALE", "${profile.adreno.resolutionScale.toFixed(2)}", 1);
  setenv("REXGLUE_FSR1_ENABLE", "${profile.adreno.enableFsr1 ? '1' : '0'}", 1);
  setenv("REXGLUE_TEX_TRANSCODE", "${profile.adreno.textureCompressionMode}", 1);
  setenv("REXGLUE_SPIRV_CACHE_DIR", cache_dir.c_str(), 1);
  ${
    profile.adreno.driverProfile === 'mesa-turnip'
      ? '// Mesa Turnip custom Freedreno ICD hook if bundled in nativeLibraryDir\n  setenv("ADRENO_TURNIP_PREFER", "1", 1);'
      : '// Using Qualcomm proprietary Adreno Vulkan ICD'
  }
}

void handle_app_cmd(android_app* app, int32_t cmd) {
  auto* state = static_cast<AndroidRuntimeState*>(app->userData);
  switch (cmd) {
    case APP_CMD_INIT_WINDOW:
      if (app->window != nullptr && state->runtime != nullptr) {
        state->surface_ready = true;
        state->runtime->AttachAndroidWindow(app->window);
      }
      break;
    case APP_CMD_TERM_WINDOW:
      state->surface_ready = false;
      if (state->runtime != nullptr) {
        state->runtime->DetachAndroidWindow();
      }
      break;
    default:
      break;
  }
}
}  // namespace

extern "C" void android_main(android_app* app) {
  AndroidRuntimeState state{};
  app->userData = &state;
  app->onAppCmd = handle_app_cmd;

  const std::string ext_files = app->activity->externalDataPath
      ? app->activity->externalDataPath
      : "/sdcard/Android/data/${profile.packageName}/files";
  const std::string game_root = ext_files + "/game";
  const std::string spirv_cache = ext_files + "/spirv_cache";
  std::filesystem::create_directories(game_root);
  std::filesystem::create_directories(spirv_cache);

  configure_adreno_environment(spirv_cache);

  rex::RuntimeConfig cfg{};
  cfg.title_id = 0x${profile.titleId};
  cfg.game_root = game_root;
  cfg.heap_size_bytes = ${profile.recomp.heapSizeMb}ULL * 1024ULL * 1024ULL;
  cfg.stack_size_bytes = ${profile.recomp.stackSizeKb}ULL * 1024ULL;
  cfg.vulkan.draw_threads = ${profile.adreno.maxDrawThreads};
  cfg.vulkan.enable_validation = ${profile.adreno.enableValidationLayers ? 'true' : 'false'};
  cfg.vulkan.enable_spirv_cache = ${profile.adreno.enableSpirvDiskCache ? 'true' : 'false'};
  cfg.input.load_touch_overlay_from_assets = true;
  cfg.input.haptic_feedback = ${profile.touch.hapticFeedback ? 'true' : 'false'};
  cfg.input.stick_deadzone = ${profile.touch.stickDeadzone.toFixed(2)}f;

  LOGI("Booting ReXGlue runtime for Title ID 0x${profile.titleId} at %s", game_root.c_str());
  rex::Runtime runtime(cfg);
  state.runtime = &runtime;

  int events = 0;
  android_poll_source* source = nullptr;
  while (app->destroyRequested == 0) {
    while (ALooper_pollOnce(state.surface_ready ? 0 : -1, nullptr, &events,
                          reinterpret_cast<void**>(&source)) >= 0) {
      if (source != nullptr) {
        source->process(app, source);
      }
      if (app->destroyRequested != 0) {
        return;
      }
    }
    if (state.surface_ready) {
      runtime.TickFrame();
    }
  }
}
`;

  const touchOverlayJson = JSON.stringify(
    {
      titleId: profile.titleId,
      preset: profile.touch.presetName,
      showWhenGamepadConnected: profile.touch.showOverlayWhenGamepadConnected,
      hapticFeedback: profile.touch.hapticFeedback,
      stickDeadzone: profile.touch.stickDeadzone,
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
- **Asset Directory**: Extracted game data is pushed to \`/sdcard/Android/data/${profile.packageName}/files/game/\`.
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
      path: 'README_WSL2_ADRENO.md',
      language: 'markdown',
      description: 'Host setup and Snapdragon Adreno deployment guide',
      content: readmeMd,
    },
  ];
}
