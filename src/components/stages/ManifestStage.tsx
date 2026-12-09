import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { FunctionOverride, PortProfile, SwitchTableMode } from '../../types/porting';

interface ManifestStageProps {
  profile: PortProfile;
  onUpdateProfile: (updater: (prev: PortProfile) => PortProfile) => void;
  onNextStage: () => void;
}

export function ManifestStage({
  profile,
  onUpdateProfile,
  onNextStage,
}: ManifestStageProps) {
  const [newAddress, setNewAddress] = useState('0x82000000');
  const [newSymbol, setNewSymbol] = useState('sub_82000000');
  const [newAction, setNewAction] = useState<FunctionOverride['action']>('stub-zero');
  const [newNote, setNewNote] = useState('');

  function handleAddOverride() {
    if (!newAddress.trim() || !newSymbol.trim()) return;
    const item: FunctionOverride = {
      id: `ov-${Date.now()}`,
      address: newAddress.trim(),
      symbol: newSymbol.trim(),
      action: newAction,
      note: newNote.trim() || 'Manual PowerPC function override',
    };
    onUpdateProfile((prev) => ({
      ...prev,
      recomp: {
        ...prev.recomp,
        functionOverrides: [...prev.recomp.functionOverrides, item],
      },
    }));
    setNewNote('');
  }

  function handleRemoveOverride(id: string) {
    onUpdateProfile((prev) => ({
      ...prev,
      recomp: {
        ...prev.recomp,
        functionOverrides: prev.recomp.functionOverrides.filter((o) => o.id !== id),
      },
    }));
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-800/80 pb-4">
        <h1 className="text-xl font-semibold text-slate-100">
          02. ReXGlue Static Recompilation Manifest
        </h1>
        <p className="text-sm text-slate-400 mt-1 max-w-2xl">
          Configure PowerPC-to-C++ lifting parameters written to <span className="font-mono text-slate-300">{profile.slug}_manifest.toml</span>, including memory bounds, switch-table resolution, and function stubs.
        </p>
      </div>

      {/* Binary & Memory Layout */}
      <div className="rounded-lg border border-slate-800 bg-[#111827] p-5 space-y-4">
        <h2 className="text-sm font-semibold text-slate-100 border-b border-slate-800 pb-3">
          Executable & Memory Parameters
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block">
            <span className="block text-xs font-medium text-slate-300 mb-1.5">
              XEX Executable Relative Path
            </span>
            <input
              type="text"
              value={profile.recomp.xexPath}
              onChange={(e) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  recomp: { ...prev.recomp, xexPath: e.target.value },
                }))
              }
              className="w-full px-3 py-2 text-sm font-mono bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-emerald-500"
            />
          </label>

          <label className="block">
            <span className="block text-xs font-medium text-slate-300 mb-1.5">
              Extracted Game Root Directory
            </span>
            <input
              type="text"
              value={profile.recomp.gameRootDir}
              onChange={(e) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  recomp: { ...prev.recomp, gameRootDir: e.target.value },
                }))
              }
              className="w-full px-3 py-2 text-sm font-mono bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-emerald-500"
            />
          </label>

          <label className="block">
            <span className="block text-xs font-medium text-slate-300 mb-1.5">
              Image Base Address
            </span>
            <input
              type="text"
              value={profile.recomp.imageBaseHex}
              onChange={(e) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  recomp: { ...prev.recomp, imageBaseHex: e.target.value },
                }))
              }
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-emerald-500"
            />
          </label>

          <label className="block">
            <span className="block text-xs font-medium text-slate-300 mb-1.5">
              Entry Point Override
            </span>
            <input
              type="text"
              value={profile.recomp.entryPointOverride}
              onChange={(e) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  recomp: { ...prev.recomp, entryPointOverride: e.target.value },
                }))
              }
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-emerald-500"
            />
          </label>

          <label className="block">
            <span className="block text-xs font-medium text-slate-300 mb-1.5">
              Default Thread Stack (KB)
            </span>
            <input
              type="number"
              min={64}
              max={2048}
              step={64}
              value={profile.recomp.stackSizeKb}
              onChange={(e) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  recomp: { ...prev.recomp, stackSizeKb: Number(e.target.value) || 256 },
                }))
              }
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-emerald-500"
            />
          </label>

          <label className="block">
            <span className="block text-xs font-medium text-slate-300 mb-1.5">
              Xbox 360 Virtual Heap Reservation (MB)
            </span>
            <input
              type="number"
              min={128}
              max={1024}
              step={64}
              value={profile.recomp.heapSizeMb}
              onChange={(e) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  recomp: { ...prev.recomp, heapSizeMb: Number(e.target.value) || 512 },
                }))
              }
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-emerald-500"
            />
          </label>
        </div>
      </div>

      {/* Codegen Behavior */}
      <div className="rounded-lg border border-slate-800 bg-[#111827] p-5 space-y-4">
        <h2 className="text-sm font-semibold text-slate-100 border-b border-slate-800 pb-3">
          PowerPC Lifting & Codegen Options
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block">
            <span className="block text-xs font-medium text-slate-300 mb-1.5">
              Switch-Table Resolution Strategy
            </span>
            <select
              value={profile.recomp.switchTableMode}
              onChange={(e) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  recomp: {
                    ...prev.recomp,
                    switchTableMode: e.target.value as SwitchTableMode,
                  },
                }))
              }
              className="w-full px-3 py-2 text-sm bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-emerald-500"
            >
              <option value="auto">Automatic Heuristic Discovery</option>
              <option value="strict-jump-tables">Strict Jump-Table Bounds</option>
              <option value="dynamic-fallback">Dynamic Indirect Branch Fallback</option>
            </select>
          </label>

          <label className="block">
            <span className="block text-xs font-medium text-slate-300 mb-1.5">
              C++ Translation Unit Splits (for Parallel NDK Compile)
            </span>
            <input
              type="number"
              min={1}
              max={64}
              value={profile.recomp.splitCodegenUnits}
              onChange={(e) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  recomp: {
                    ...prev.recomp,
                    splitCodegenUnits: Math.max(1, Math.min(64, Number(e.target.value) || 8)),
                  },
                }))
              }
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-emerald-500"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
            <input
              type="checkbox"
              checked={profile.recomp.longjmpFallback}
              onChange={(e) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  recomp: { ...prev.recomp, longjmpFallback: e.target.checked },
                }))
              }
              className="mt-0.5 accent-emerald-500"
            />
            <span>
              <span className="block text-xs font-medium text-slate-200">Longjmp Fallback</span>
              <span className="block text-[11px] text-slate-400 mt-0.5">
                Handles C++ exception unwind across recompiled frames
              </span>
            </span>
          </label>

          <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
            <input
              type="checkbox"
              checked={profile.recomp.skipUnreachableData}
              onChange={(e) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  recomp: { ...prev.recomp, skipUnreachableData: e.target.checked },
                }))
              }
              className="mt-0.5 accent-emerald-500"
            />
            <span>
              <span className="block text-xs font-medium text-slate-200">Prune Unreachable Data</span>
              <span className="block text-[11px] text-slate-400 mt-0.5">
                Reduces generated C++ size for faster ARM64 linking
              </span>
            </span>
          </label>

          <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
            <input
              type="checkbox"
              checked={profile.recomp.generateDebugSymbols}
              onChange={(e) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  recomp: { ...prev.recomp, generateDebugSymbols: e.target.checked },
                }))
              }
              className="mt-0.5 accent-emerald-500"
            />
            <span>
              <span className="block text-xs font-medium text-slate-200">Emit Line Symbols</span>
              <span className="block text-[11px] text-slate-400 mt-0.5">
                Include PPC address comments for NDK tombstone traces
              </span>
            </span>
          </label>
        </div>
      </div>

      {/* Function Overrides */}
      <div className="rounded-lg border border-slate-800 bg-[#111827] p-5 space-y-4">
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <h2 className="text-sm font-semibold text-slate-100">
            PowerPC Function Overrides & Stubs
          </h2>
          <span className="text-xs font-mono text-slate-400 tabular-nums">
            {profile.recomp.functionOverrides.length} configured
          </span>
        </div>

        {profile.recomp.functionOverrides.length > 0 ? (
          <div className="overflow-x-auto border border-slate-800 rounded-md">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#161E2E] text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="px-3 py-2 font-medium">Address</th>
                  <th className="px-3 py-2 font-medium">Symbol</th>
                  <th className="px-3 py-2 font-medium">Action</th>
                  <th className="px-3 py-2 font-medium">Notes</th>
                  <th className="px-3 py-2 text-right font-medium">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {profile.recomp.functionOverrides.map((ov) => (
                  <tr key={ov.id} className="hover:bg-slate-800/30">
                    <td className="px-3 py-2.5 font-mono text-emerald-400 tabular-nums whitespace-nowrap">
                      {ov.address}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-slate-200 whitespace-nowrap">
                      {ov.symbol}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-amber-300 whitespace-nowrap">
                      {ov.action}
                    </td>
                    <td className="px-3 py-2.5 text-slate-400">{ov.note}</td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleRemoveOverride(ov.id)}
                        aria-label={`Remove ${ov.symbol}`}
                        className="text-slate-500 hover:text-rose-400 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5 inline" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-xs text-slate-400 py-3 px-4 rounded-md border border-dashed border-slate-800 bg-[#0B0F17]">
            No function overrides added yet. Use overrides to stub Xbox Live network checks or hook custom HLE handlers.
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-1">
          <input
            type="text"
            value={newAddress}
            onChange={(e) => setNewAddress(e.target.value)}
            placeholder="0x8211A4C0"
            className="sm:col-span-2 px-2.5 py-2 text-xs font-mono tabular-nums bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
          />
          <input
            type="text"
            value={newSymbol}
            onChange={(e) => setNewSymbol(e.target.value)}
            placeholder="sub_8211A4C0"
            className="sm:col-span-3 px-2.5 py-2 text-xs font-mono bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
          />
          <select
            value={newAction}
            onChange={(e) => setNewAction(e.target.value as FunctionOverride['action'])}
            className="sm:col-span-2 px-2.5 py-2 text-xs bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
          >
            <option value="stub-zero">stub-zero</option>
            <option value="stub-one">stub-one</option>
            <option value="hle-hook">hle-hook</option>
            <option value="skip-recomp">skip-recomp</option>
          </select>
          <input
            type="text"
            value={newNote}
            onChange={(e) => setNewNote(e.target.value)}
            placeholder="Reason (e.g., Skip Xbox Live check)"
            className="sm:col-span-3 px-2.5 py-2 text-xs bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
          />
          <button
            type="button"
            onClick={handleAddOverride}
            className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-100 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add Stub</span>
          </button>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="button"
            onClick={onNextStage}
            className="px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 hover:bg-emerald-400 rounded-md transition-colors cursor-pointer"
          >
            Continue to Host & Adreno NDK
          </button>
        </div>
      </div>
    </div>
  );
}
