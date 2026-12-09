import { Gamepad2, RotateCcw } from 'lucide-react';
import { PointerEvent, useEffect, useRef, useState } from 'react';
import {
  createDefaultTouchLayout,
  DEFAULT_GAMEPAD_CONFIG,
  DEFAULT_PERF_HUD_CONFIG,
} from '../../data/presets';
import {
  GamepadMappingConfig,
  PerfHudConfig,
  PerfHudCorner,
  PerfHudLayoutMode,
  PortProfile,
  VirtualButtonId,
} from '../../types/porting';

interface TouchOverlayStageProps {
  profile: PortProfile;
  onUpdateProfile: (updater: (prev: PortProfile) => PortProfile) => void;
  onNextStage: () => void;
}

export function TouchOverlayStage({
  profile,
  onUpdateProfile,
  onNextStage,
}: TouchOverlayStageProps) {
  const canvasRef = useRef<HTMLDivElement>(null);
  const [selectedControlId, setSelectedControlId] = useState<VirtualButtonId>('abxy');
  const [draggingId, setDraggingId] = useState<VirtualButtonId | null>(null);
  const [simulatedPad, setSimulatedPad] = useState<
    'none' | 'xbox-otg' | 'switch-bt' | 'classic-otg'
  >('none');
  const [browserPadName, setBrowserPadName] = useState<string | null>(null);
  const hud: PerfHudConfig = profile.perfHud ?? DEFAULT_PERF_HUD_CONFIG;
  const gamepad: GamepadMappingConfig = {
    ...DEFAULT_GAMEPAD_CONFIG,
    ...(profile.gamepad ?? {}),
    autoHideTouchOverlay:
      profile.gamepad?.autoHideTouchOverlay ?? !profile.touch.showOverlayWhenGamepadConnected,
  };

  useEffect(() => {
    const syncBrowserPads = () => {
      if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
        return;
      }
      const pads = Array.from(navigator.getGamepads()).filter(Boolean) as Gamepad[];
      setBrowserPadName(pads.length > 0 ? pads[0].id : null);
    };
    syncBrowserPads();
    window.addEventListener('gamepadconnected', syncBrowserPads);
    window.addEventListener('gamepaddisconnected', syncBrowserPads);
    return () => {
      window.removeEventListener('gamepadconnected', syncBrowserPads);
      window.removeEventListener('gamepaddisconnected', syncBrowserPads);
    };
  }, []);

  const isPhysicalPadActive = simulatedPad !== 'none' || browserPadName !== null;
  const activePadLabel =
    browserPadName ??
    (simulatedPad === 'xbox-otg'
      ? 'Xbox 360 Controller (Wired USB OTG · VID 045E)'
      : simulatedPad === 'switch-bt'
        ? 'Nintendo Switch Pro (Bluetooth HID · VID 057E)'
        : simulatedPad === 'classic-otg'
          ? 'Classic USB / DirectInput Pad (OTG HID)'
          : null);
  const shouldHideTouchInViewport =
    gamepad.enabled &&
    isPhysicalPadActive &&
    gamepad.autoHideTouchOverlay &&
    !profile.touch.showOverlayWhenGamepadConnected;

  function updateHud(patch: Partial<PerfHudConfig>) {
    onUpdateProfile((prev) => ({
      ...prev,
      perfHud: {
        ...(prev.perfHud ?? DEFAULT_PERF_HUD_CONFIG),
        ...patch,
      },
    }));
  }

  function updateGamepad(patch: Partial<GamepadMappingConfig>) {
    onUpdateProfile((prev) => {
      const nextAutoHide =
        patch.autoHideTouchOverlay !== undefined
          ? patch.autoHideTouchOverlay
          : prev.gamepad?.autoHideTouchOverlay ?? !prev.touch.showOverlayWhenGamepadConnected;
      return {
        ...prev,
        gamepad: {
          ...DEFAULT_GAMEPAD_CONFIG,
          ...(prev.gamepad ?? {}),
          ...patch,
          autoHideTouchOverlay: nextAutoHide,
        },
        touch:
          patch.autoHideTouchOverlay !== undefined
            ? {
                ...prev.touch,
                showOverlayWhenGamepadConnected: !patch.autoHideTouchOverlay,
              }
            : prev.touch,
      };
    });
  }

  const targetFpsPreview = profile.adreno.dynamicResTargetFps === 60 ? 60 : 30;
  const hudItems: { key: string; label: string; value: string }[] = [
    ...(hud.showFps ? [{ key: 'fps', label: 'FPS', value: `${targetFpsPreview}` }] : []),
    ...(hud.showCpu ? [{ key: 'cpu', label: 'CPU', value: '42%' }] : []),
    ...(hud.showGpu
      ? [
          {
            key: 'gpu',
            label: 'GPU',
            value:
              (profile.adreno.resolutionScaleX ?? profile.adreno.resolutionScale) > 1.2
                ? '84%'
                : '67%',
          },
        ]
      : []),
    ...(hud.showBatteryTempC ? [{ key: 'temp', label: 'TEMP', value: '37.4°C' }] : []),
    ...(hud.showBatteryChargePct ? [{ key: 'bat', label: 'BAT', value: '84%' }] : []),
  ];

  const hudPositionClass =
    hud.corner === 'top-left'
      ? 'top-3 left-3'
      : hud.corner === 'top-right'
        ? 'top-3 right-3'
        : hud.corner === 'bottom-left'
          ? 'bottom-3 left-3'
          : 'bottom-3 right-3';

  const selectedControl =
    profile.touch.controls.find((c) => c.id === selectedControlId) ||
    profile.touch.controls[0];

  function updateControl(id: VirtualButtonId, patch: Partial<typeof selectedControl>) {
    onUpdateProfile((prev) => ({
      ...prev,
      touch: {
        ...prev.touch,
        controls: prev.touch.controls.map((c) => (c.id === id ? { ...c, ...patch } : c)),
      },
    }));
  }

  function applyPreset(preset: 'action' | 'racing' | 'gamepad-only') {
    onUpdateProfile((prev) => ({
      ...prev,
      touch: createDefaultTouchLayout(preset),
    }));
  }

  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!draggingId || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const xPct = Math.max(6, Math.min(94, ((e.clientX - rect.left) / rect.width) * 100));
    const yPct = Math.max(10, Math.min(90, ((e.clientY - rect.top) / rect.height) * 100));
    updateControl(draggingId, {
      xPercent: Math.round(xPct * 10) / 10,
      yPercent: Math.round(yPct * 10) / 10,
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800/80 pb-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-100">
            06. Touch Overlay, XInput & Performance HUD
          </h1>
          <p className="text-sm text-slate-400 mt-1 max-w-2xl">
            Drag virtual controls on the landscape viewport and configure the Android on-screen telemetry HUD for CPU, Adreno GPU, FPS, battery temperature (°C), and battery charge (%).
          </p>
        </div>

        <button
          type="button"
          onClick={() => applyPreset(profile.touch.presetName)}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-[#161E2E] hover:bg-slate-800 border border-slate-700 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Reset Layout</span>
        </button>
      </div>

      {/* Preset Bar & Global Input Options */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-800 bg-[#111827] p-4">
        <div className="flex items-center gap-1 p-1 bg-[#0B0F17] border border-slate-800 rounded-md">
          {(
            [
              { id: 'action', label: 'Action / Shooter' },
              { id: 'racing', label: 'Racing' },
              { id: 'gamepad-only', label: 'Gamepad Only' },
            ] as const
          ).map((preset) => {
            const active = profile.touch.presetName === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-emerald-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-5 text-xs text-slate-300">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={profile.touch.hapticFeedback}
              onChange={(e) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  touch: { ...prev.touch, hapticFeedback: e.target.checked },
                }))
              }
              className="accent-emerald-500"
            />
            <span>Haptic Pulse</span>
          </label>

          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={!profile.touch.showOverlayWhenGamepadConnected}
              onChange={(e) =>
                updateGamepad({ autoHideTouchOverlay: e.target.checked })
              }
              className="accent-emerald-500"
            />
            <span>Auto-Hide Touch Controls on Gamepad</span>
          </label>
        </div>
      </div>

      {/* Interactive 16:9 Phone Viewport */}
      <div className="rounded-lg border border-slate-800 bg-[#111827] p-4 space-y-4">
        <div
          ref={canvasRef}
          onPointerMove={handlePointerMove}
          onPointerUp={() => setDraggingId(null)}
          onPointerLeave={() => setDraggingId(null)}
          className="relative w-full aspect-video rounded-xl border-2 border-slate-700 bg-[#070A10] overflow-hidden select-none touch-none"
        >
          {/* Subtle hardware viewport grid */}
          <div
            aria-hidden="true"
            className="absolute inset-0 opacity-20 pointer-events-none"
            style={{
              backgroundImage:
                'linear-gradient(to right, #334155 1px, transparent 1px), linear-gradient(to bottom, #334155 1px, transparent 1px)',
              backgroundSize: '48px 48px',
            }}
          />

          <div
            className={`absolute ${
              hud.enabled && hud.corner === 'top-left' ? 'bottom-3 left-1/2 -translate-x-1/2' : 'top-3 left-4'
            } text-[11px] font-mono text-slate-500 pointer-events-none whitespace-nowrap`}
          >
            {profile.adreno.aspectRatioMode ?? 'native-16-9'} · {profile.name} ·{' '}
            {Math.round(1280 * (profile.adreno.resolutionScaleX ?? profile.adreno.resolutionScale))}×
            {Math.round(720 * (profile.adreno.resolutionScaleY ?? profile.adreno.resolutionScale))} Vulkan
          </div>

          {hud.enabled && hudItems.length > 0 && (
            <div
              style={{
                opacity: hud.opacity,
                transform: `scale(${hud.fontScale})`,
                transformOrigin: hud.corner.replace('-', ' '),
              }}
              className={`absolute ${hudPositionClass} z-10 pointer-events-none rounded-md border border-slate-700/80 bg-[#0B0F17]/90 px-2.5 py-1.5 font-mono text-[11px] tabular-nums text-slate-100`}
            >
              {hud.layoutMode === 'compact-strip' ? (
                <div className="flex items-center gap-2 whitespace-nowrap">
                  {hudItems.map((item, idx) => (
                    <span key={item.key} className="inline-flex items-center gap-1">
                      {idx > 0 && (
                        <span className="text-slate-600 mr-1" aria-hidden="true">
                          ·
                        </span>
                      )}
                      <span className="text-slate-400">{item.label}</span>
                      <span className="text-emerald-400 font-semibold">{item.value}</span>
                    </span>
                  ))}
                </div>
              ) : (
                <div className="space-y-0.5 min-w-[116px]">
                  {hudItems.map((item) => (
                    <div key={item.key} className="flex items-center justify-between gap-4">
                      <span className="text-slate-400">{item.label}</span>
                      <span className="text-emerald-400 font-semibold">{item.value}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {!shouldHideTouchInViewport ? (
            profile.touch.controls.map((ctrl) => {
              if (!ctrl.enabled) return null;
              const isSelected = ctrl.id === selectedControlId;
              const isStick = ctrl.id === 'leftStick' || ctrl.id === 'rightStick';
              const isAbxy = ctrl.id === 'abxy';
              const baseSize = isStick || isAbxy || ctrl.id === 'dpad' ? 68 : 44;

              return (
                <button
                  key={ctrl.id}
                  type="button"
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setSelectedControlId(ctrl.id);
                    setDraggingId(ctrl.id);
                  }}
                  style={{
                    left: `${ctrl.xPercent}%`,
                    top: `${ctrl.yPercent}%`,
                    opacity: ctrl.opacity,
                    width: `${baseSize * ctrl.scale}px`,
                    height: `${(isStick || isAbxy || ctrl.id === 'dpad' ? baseSize : 32) * ctrl.scale}px`,
                    transform: 'translate(-50%, -50%)',
                  }}
                  className={`absolute flex items-center justify-center font-mono text-[11px] font-semibold transition-colors cursor-grab active:cursor-grabbing ${
                    isStick || isAbxy ? 'rounded-full' : 'rounded-md'
                  } ${
                    isSelected
                      ? 'bg-emerald-500/25 border-2 border-emerald-400 text-emerald-200'
                      : 'bg-slate-800/70 border border-slate-500/80 text-slate-200 hover:border-slate-300'
                  }`}
                >
                  {ctrl.label}
                </button>
              );
            })
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6 pointer-events-none">
              <Gamepad2 className="w-7 h-7 text-emerald-400 mb-2" aria-hidden="true" />
              <div className="text-xs font-mono font-semibold text-emerald-300">
                {activePadLabel}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">
                On-screen touch controls auto-hidden while physical gamepad is connected
              </div>
            </div>
          )}
        </div>

        {/* Viewport Controller Test Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs">
          <div className="text-slate-400 font-mono truncate">
            {browserPadName
              ? `Detected browser pad: ${browserPadName}`
              : 'Test auto-hide state in viewport:'}
          </div>
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0B0F17] border border-slate-800 rounded-md">
            {(
              [
                { id: 'none', label: 'No Pad (Touch Active)' },
                { id: 'xbox-otg', label: 'Xbox 360 USB OTG' },
                { id: 'switch-bt', label: 'Switch Pro BT' },
                { id: 'classic-otg', label: 'Classic HID' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSimulatedPad(opt.id)}
                className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  simulatedPad === opt.id
                    ? 'bg-emerald-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Selected Control Inspector */}
        {selectedControl && (
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 pt-2 border-t border-slate-800">
            <label className="block">
              <span className="block text-xs font-medium text-slate-300 mb-1.5">
                Active Control
              </span>
              <select
                value={selectedControlId}
                onChange={(e) => setSelectedControlId(e.target.value as VirtualButtonId)}
                className="w-full px-3 py-2 text-xs bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
              >
                {profile.touch.controls.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label} ({c.enabled ? 'Visible' : 'Hidden'})
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-slate-300 mb-1.5">
                Scale ({selectedControl.scale.toFixed(2)}x)
              </span>
              <input
                type="range"
                min={0.6}
                max={1.5}
                step={0.05}
                value={selectedControl.scale}
                onChange={(e) =>
                  updateControl(selectedControl.id, { scale: Number(e.target.value) })
                }
                className="w-full accent-emerald-500 mt-2"
              />
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-slate-300 mb-1.5">
                Opacity ({Math.round(selectedControl.opacity * 100)}%)
              </span>
              <input
                type="range"
                min={0.2}
                max={1.0}
                step={0.05}
                value={selectedControl.opacity}
                onChange={(e) =>
                  updateControl(selectedControl.id, { opacity: Number(e.target.value) })
                }
                className="w-full accent-emerald-500 mt-2"
              />
            </label>

            <div className="flex items-end justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs text-slate-200 py-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedControl.enabled}
                  onChange={(e) =>
                    updateControl(selectedControl.id, { enabled: e.target.checked })
                  }
                  className="accent-emerald-500"
                />
                <span>Show Control</span>
              </label>
              <span className="text-[11px] font-mono text-slate-400 tabular-nums py-2">
                {selectedControl.xPercent.toFixed(0)}%, {selectedControl.yPercent.toFixed(0)}%
              </span>
            </div>
          </div>
        )}

        <div className="pt-2 flex flex-wrap items-center justify-between gap-4 border-t border-slate-800">
          <label className="flex items-center gap-3 text-xs text-slate-300">
            <span>Analog Stick Deadzone ({Math.round(profile.touch.stickDeadzone * 100)}%)</span>
            <input
              type="range"
              min={0.05}
              max={0.35}
              step={0.01}
              value={profile.touch.stickDeadzone}
              onChange={(e) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  touch: { ...prev.touch, stickDeadzone: Number(e.target.value) },
                }))
              }
              className="w-36 accent-emerald-500"
            />
          </label>
        </div>
      </div>

      {/* On-Screen Performance Telemetry HUD */}
      <div className="rounded-lg border border-slate-800 bg-[#111827] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              On-Screen Performance HUD (CPU · GPU · FPS · Battery)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Reads Android <span className="font-mono text-slate-300">/proc/stat</span>, Adreno KGSL busy %, Vulkan present FPS, and <span className="font-mono text-slate-300">power_supply/battery</span> thermal & charge counters.
            </p>
          </div>
          <div className="text-xs font-mono text-emerald-400 tabular-nums">
            {hud.enabled
              ? `${hud.corner} · ${hud.refreshIntervalMs} ms poll · ${hudItems.length}/5 metrics`
              : 'HUD overlay disabled'}
          </div>
        </div>

        <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
          <input
            type="checkbox"
            checked={hud.enabled}
            onChange={(e) => updateHud({ enabled: e.target.checked })}
            className="mt-0.5 accent-emerald-500"
          />
          <span>
            <span className="block text-xs font-medium text-slate-200">
              Enable Native Vulkan Performance HUD Overlay
            </span>
            <span className="block text-[11px] text-slate-400 mt-0.5">
              Renders a lightweight hardware telemetry bar directly in the Android Vulkan swapchain composite pass.
            </span>
          </span>
        </label>

        {hud.enabled && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className="block">
                <span className="block text-xs font-medium text-slate-300 mb-1.5">
                  Screen Anchor Corner
                </span>
                <select
                  value={hud.corner}
                  onChange={(e) => updateHud({ corner: e.target.value as PerfHudCorner })}
                  className="w-full px-3 py-2 text-sm bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
                >
                  <option value="top-left">Top Left</option>
                  <option value="top-right">Top Right</option>
                  <option value="bottom-left">Bottom Left</option>
                  <option value="bottom-right">Bottom Right</option>
                </select>
              </label>

              <label className="block">
                <span className="block text-xs font-medium text-slate-300 mb-1.5">
                  HUD Layout Style
                </span>
                <select
                  value={hud.layoutMode}
                  onChange={(e) =>
                    updateHud({ layoutMode: e.target.value as PerfHudLayoutMode })
                  }
                  className="w-full px-3 py-2 text-sm bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
                >
                  <option value="compact-strip">Compact Single-Row Strip</option>
                  <option value="stacked-panel">Stacked Key-Value Panel</option>
                </select>
              </label>

              <label className="block">
                <span className="block text-xs font-medium text-slate-300 mb-1.5">
                  Sysfs / FPS Sample Interval
                </span>
                <select
                  value={hud.refreshIntervalMs}
                  onChange={(e) =>
                    updateHud({
                      refreshIntervalMs: Number(
                        e.target.value,
                      ) as PerfHudConfig['refreshIntervalMs'],
                    })
                  }
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
                >
                  <option value={250}>250 ms (Fast Frame Watch)</option>
                  <option value={500}>500 ms (Balanced Overhead)</option>
                  <option value={1000}>1000 ms (Low Power Poll)</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block">
                <span className="flex items-center justify-between text-xs font-medium text-slate-300 mb-1.5">
                  <span>HUD Backdrop Opacity</span>
                  <span className="font-mono text-emerald-400 tabular-nums">
                    {Math.round(hud.opacity * 100)}%
                  </span>
                </span>
                <input
                  type="range"
                  min={0.4}
                  max={1.0}
                  step={0.05}
                  value={hud.opacity}
                  onChange={(e) => updateHud({ opacity: Number(e.target.value) })}
                  className="w-full accent-emerald-500"
                />
              </label>

              <label className="block">
                <span className="flex items-center justify-between text-xs font-medium text-slate-300 mb-1.5">
                  <span>HUD Typography Scale</span>
                  <span className="font-mono text-emerald-400 tabular-nums">
                    {hud.fontScale.toFixed(2)}x
                  </span>
                </span>
                <input
                  type="range"
                  min={0.8}
                  max={1.35}
                  step={0.05}
                  value={hud.fontScale}
                  onChange={(e) => updateHud({ fontScale: Number(e.target.value) })}
                  className="w-full accent-emerald-500"
                />
              </label>
            </div>

            {/* Individual Metric Counters */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
                <input
                  type="checkbox"
                  checked={hud.showCpu}
                  onChange={(e) => updateHud({ showCpu: e.target.checked })}
                  className="mt-0.5 accent-emerald-500"
                />
                <span>
                  <span className="block text-xs font-medium text-slate-200">
                    CPU Usage (%)
                  </span>
                  <span className="block text-[11px] text-slate-400 mt-0.5 font-mono">
                    /proc/stat aggregate delta
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
                <input
                  type="checkbox"
                  checked={hud.showGpu}
                  onChange={(e) => updateHud({ showGpu: e.target.checked })}
                  className="mt-0.5 accent-emerald-500"
                />
                <span>
                  <span className="block text-xs font-medium text-slate-200">
                    Adreno GPU Load (%)
                  </span>
                  <span className="block text-[11px] text-slate-400 mt-0.5 font-mono">
                    kgsl-3d0/gpu_busy_percentage
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
                <input
                  type="checkbox"
                  checked={hud.showFps}
                  onChange={(e) => updateHud({ showFps: e.target.checked })}
                  className="mt-0.5 accent-emerald-500"
                />
                <span>
                  <span className="block text-xs font-medium text-slate-200">
                    Frame Rate (FPS)
                  </span>
                  <span className="block text-[11px] text-slate-400 mt-0.5 font-mono">
                    Vulkan swapchain present counter
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
                <input
                  type="checkbox"
                  checked={hud.showBatteryTempC}
                  onChange={(e) => updateHud({ showBatteryTempC: e.target.checked })}
                  className="mt-0.5 accent-emerald-500"
                />
                <span>
                  <span className="block text-xs font-medium text-slate-200">
                    Battery Temp (°C)
                  </span>
                  <span className="block text-[11px] text-slate-400 mt-0.5 font-mono">
                    power_supply/battery/temp ÷ 10
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
                <input
                  type="checkbox"
                  checked={hud.showBatteryChargePct}
                  onChange={(e) =>
                    updateHud({ showBatteryChargePct: e.target.checked })
                  }
                  className="mt-0.5 accent-emerald-500"
                />
                <span>
                  <span className="block text-xs font-medium text-slate-200">
                    Battery Charged (%)
                  </span>
                  <span className="block text-[11px] text-slate-400 mt-0.5 font-mono">
                    power_supply/battery/capacity
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
                <input
                  type="checkbox"
                  checked={hud.logHudSamplesToSdcard}
                  onChange={(e) =>
                    updateHud({ logHudSamplesToSdcard: e.target.checked })
                  }
                  className="mt-0.5 accent-emerald-500"
                />
                <span>
                  <span className="block text-xs font-medium text-slate-200">
                    Save HUD Telemetry to Log
                  </span>
                  <span className="block text-[11px] text-slate-400 mt-0.5">
                    Streams metrics into diag log
                  </span>
                </span>
              </label>
            </div>
          </div>
        )}
      </div>

      {/* Physical Gamepad Support (Bluetooth, Wired USB OTG, Xbox 360, Switch & Classic) */}
      <div className="rounded-lg border border-slate-800 bg-[#111827] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Physical Gamepad Bridge (Bluetooth · Wired USB OTG · Xbox 360 · Switch · Classic)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Maps Android <span className="font-mono text-slate-300">AINPUT_SOURCE_GAMEPAD</span> &amp; USB Host OTG HID descriptors into Xbox 360 XInput slots and auto-hides virtual buttons when a pad is attached.
            </p>
          </div>
          <div className="text-xs font-mono text-emerald-400 tabular-nums">
            {gamepad.enabled
              ? `${gamepad.autoHideTouchOverlay ? 'Auto-Hide ON' : 'Keep Touch ON'} · ${gamepad.maxPlayers}P XInput · DZ ${Math.round(gamepad.triggerThreshold * 100)}%`
              : 'Hardware pads disabled'}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
            <input
              type="checkbox"
              checked={gamepad.enabled}
              onChange={(e) => updateGamepad({ enabled: e.target.checked })}
              className="mt-0.5 accent-emerald-500"
            />
            <span>
              <span className="block text-xs font-medium text-slate-200">
                Enable Hardware Controller XInput Bridge
              </span>
              <span className="block text-[11px] text-slate-400 mt-0.5">
                Accepts wireless Bluetooth and wired USB-C OTG controllers alongside touch input.
              </span>
            </span>
          </label>

          <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
            <input
              type="checkbox"
              disabled={!gamepad.enabled}
              checked={gamepad.autoHideTouchOverlay}
              onChange={(e) =>
                updateGamepad({ autoHideTouchOverlay: e.target.checked })
              }
              className="mt-0.5 accent-emerald-500 disabled:opacity-45"
            />
            <span>
              <span className="block text-xs font-medium text-slate-200">
                Auto-Hide On-Screen Controls on Connect
              </span>
              <span className="block text-[11px] text-slate-400 mt-0.5">
                Hides virtual buttons immediately when Bluetooth or USB OTG gamepad input arrives; restores on disconnect.
              </span>
            </span>
          </label>
        </div>

        {gamepad.enabled && (
          <div className="space-y-4">
            {/* Transports & Controller Families */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
                <input
                  type="checkbox"
                  checked={gamepad.bluetoothEnabled}
                  onChange={(e) =>
                    updateGamepad({ bluetoothEnabled: e.target.checked })
                  }
                  className="mt-0.5 accent-emerald-500"
                />
                <span>
                  <span className="block text-xs font-medium text-slate-200">
                    Bluetooth HID
                  </span>
                  <span className="block text-[11px] text-slate-400 mt-0.5">
                    Wireless BT / BLE pads
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
                <input
                  type="checkbox"
                  checked={gamepad.usbOtgEnabled}
                  onChange={(e) =>
                    updateGamepad({ usbOtgEnabled: e.target.checked })
                  }
                  className="mt-0.5 accent-emerald-500"
                />
                <span>
                  <span className="block text-xs font-medium text-slate-200">
                    Wired USB OTG
                  </span>
                  <span className="block text-[11px] text-slate-400 mt-0.5">
                    usb.host &amp; Type-C OTG
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
                <input
                  type="checkbox"
                  checked={gamepad.supportXbox360}
                  onChange={(e) =>
                    updateGamepad({ supportXbox360: e.target.checked })
                  }
                  className="mt-0.5 accent-emerald-500"
                />
                <span>
                  <span className="block text-xs font-medium text-slate-200">
                    Xbox 360 / XInput
                  </span>
                  <span className="block text-[11px] text-slate-400 mt-0.5 font-mono">
                    VID 0x045E · xpad
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
                <input
                  type="checkbox"
                  checked={gamepad.supportNintendoSwitch}
                  onChange={(e) =>
                    updateGamepad({ supportNintendoSwitch: e.target.checked })
                  }
                  className="mt-0.5 accent-emerald-500"
                />
                <span>
                  <span className="block text-xs font-medium text-slate-200">
                    Nintendo Switch
                  </span>
                  <span className="block text-[11px] text-slate-400 mt-0.5 font-mono">
                    VID 0x057E · Pro/Joy-Con
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
                <input
                  type="checkbox"
                  checked={gamepad.supportClassicGeneric}
                  onChange={(e) =>
                    updateGamepad({ supportClassicGeneric: e.target.checked })
                  }
                  className="mt-0.5 accent-emerald-500"
                />
                <span>
                  <span className="block text-xs font-medium text-slate-200">
                    Classic / Generic HID
                  </span>
                  <span className="block text-[11px] text-slate-400 mt-0.5">
                    DInput, 8BitDo, PS, Retro
                  </span>
                </span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
              <label className="block">
                <span className="block text-xs font-medium text-slate-300 mb-1.5">
                  XInput Player Slots
                </span>
                <select
                  value={gamepad.maxPlayers}
                  onChange={(e) =>
                    updateGamepad({
                      maxPlayers: Number(e.target.value) as 1 | 2 | 4,
                    })
                  }
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
                >
                  <option value={1}>1 Player (Port 0 Only)</option>
                  <option value={2}>2 Players (Ports 0–1)</option>
                  <option value={4}>4 Players (Ports 0–3)</option>
                </select>
              </label>

              <label className="block">
                <span className="flex items-center justify-between text-xs font-medium text-slate-300 mb-1.5">
                  <span>Trigger (LT/RT) Threshold</span>
                  <span className="font-mono text-emerald-400 tabular-nums">
                    {Math.round(gamepad.triggerThreshold * 100)}%
                  </span>
                </span>
                <input
                  type="range"
                  min={0.05}
                  max={0.35}
                  step={0.01}
                  value={gamepad.triggerThreshold}
                  onChange={(e) =>
                    updateGamepad({ triggerThreshold: Number(e.target.value) })
                  }
                  className="w-full accent-emerald-500"
                />
              </label>

              <div className="space-y-2">
                <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!gamepad.supportNintendoSwitch}
                    checked={gamepad.swapNintendoAbxy}
                    onChange={(e) =>
                      updateGamepad({ swapNintendoAbxy: e.target.checked })
                    }
                    className="accent-emerald-500 disabled:opacity-45"
                  />
                  <span>Swap Switch B/A &amp; Y/X to Xbox Layout</span>
                </label>

                <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={gamepad.enableRumblePassthrough}
                    onChange={(e) =>
                      updateGamepad({ enableRumblePassthrough: e.target.checked })
                    }
                    className="accent-emerald-500"
                  />
                  <span>Forward Xbox 360 Rumble Motors</span>
                </label>
              </div>
            </div>
          </div>
        )}

        <div className="pt-2 flex justify-end border-t border-slate-800">
          <button
            type="button"
            onClick={onNextStage}
            className="px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 hover:bg-emerald-400 rounded-md transition-colors cursor-pointer"
          >
            Continue to Build &amp; Export
          </button>
        </div>
      </div>
    </div>
  );
}
