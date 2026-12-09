import { RotateCcw } from 'lucide-react';
import { PointerEvent, useRef, useState } from 'react';
import { createDefaultTouchLayout } from '../../data/presets';
import { PortProfile, VirtualButtonId } from '../../types/porting';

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
            04. Android Touch Overlay & XInput Bridge
          </h1>
          <p className="text-sm text-slate-400 mt-1 max-w-2xl">
            Drag virtual controls directly on the landscape viewport to adjust <span className="font-mono text-slate-300">touch_overlay.json</span>. Physical Bluetooth and USB-C controllers pass through automatically.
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
              checked={profile.touch.showOverlayWhenGamepadConnected}
              onChange={(e) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  touch: {
                    ...prev.touch,
                    showOverlayWhenGamepadConnected: e.target.checked,
                  },
                }))
              }
              className="accent-emerald-500"
            />
            <span>Keep Overlay with Physical Pad</span>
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

          <div className="absolute top-3 left-4 text-[11px] font-mono text-slate-500 pointer-events-none">
            16:9 Landscape · {profile.name} · {profile.adreno.resolutionScale.toFixed(2)}x Vulkan
          </div>

          {profile.touch.controls.map((ctrl) => {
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
          })}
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

          <button
            type="button"
            onClick={onNextStage}
            className="px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 hover:bg-emerald-400 rounded-md transition-colors cursor-pointer"
          >
            Continue to Build & Export
          </button>
        </div>
      </div>
    </div>
  );
}
