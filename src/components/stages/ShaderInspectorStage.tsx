import { AlertTriangle, Check, Copy, Search, Upload } from 'lucide-react';
import { ChangeEvent, useMemo, useState } from 'react';
import { DEFAULT_SHADER_OPT } from '../../data/presets';
import { PortProfile, ShaderOptConfig } from '../../types/porting';
import {
  BUILTIN_SHADER_SAMPLES,
  evaluateShaderOptimization,
  parseSpirvBinary,
  ShaderKind,
  SpirvDisassembly,
  SpirvInstruction,
} from '../../utils/spirvParser';

interface ShaderInspectorStageProps {
  profile: PortProfile;
  onUpdateProfile: (updater: (prev: PortProfile) => PortProfile) => void;
  onNextStage: () => void;
}

type ViewMode = 'spirv' | 'xenos' | 'split';
type CategoryFilter = 'all' | 'alu' | 'tex' | 'memory' | 'control';

export function ShaderInspectorStage({
  profile,
  onUpdateProfile,
  onNextStage,
}: ShaderInspectorStageProps) {
  const [kindFilter, setKindFilter] = useState<'all' | ShaderKind>('all');
  const [selectedSampleId, setSelectedSampleId] = useState<string>(BUILTIN_SHADER_SAMPLES[1].id);
  const [uploadedDisassembly, setUploadedDisassembly] = useState<SpirvDisassembly | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<ViewMode>('split');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showEliminated, setShowEliminated] = useState(true);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const shaderOpt: ShaderOptConfig = profile.shaderOpt ?? DEFAULT_SHADER_OPT;

  const filteredSamples = useMemo(() => {
    if (kindFilter === 'all') return BUILTIN_SHADER_SAMPLES;
    return BUILTIN_SHADER_SAMPLES.filter((s) => s.data.shaderKind === kindFilter);
  }, [kindFilter]);

  const activeSample =
    filteredSamples.find((s) => s.id === selectedSampleId) ||
    filteredSamples[0] ||
    BUILTIN_SHADER_SAMPLES[0];

  const activeDisassembly: SpirvDisassembly = uploadedDisassembly || activeSample.data;

  const { activeInstructions, stats } = useMemo(
    () => evaluateShaderOptimization(activeDisassembly, shaderOpt),
    [activeDisassembly, shaderOpt],
  );

  const displayedInstructions = useMemo(() => {
    const baseList = showEliminated ? activeDisassembly.instructions : activeInstructions;
    const q = searchQuery.trim().toLowerCase();
    return baseList.filter((inst) => {
      if (categoryFilter !== 'all' && inst.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        inst.mnemonic.toLowerCase().includes(q) ||
        inst.operandsText.toLowerCase().includes(q)
      );
    });
  }, [activeDisassembly.instructions, activeInstructions, categoryFilter, searchQuery, showEliminated]);

  function toggleOpt(key: keyof ShaderOptConfig) {
    onUpdateProfile((prev) => {
      const current = prev.shaderOpt ?? { ...DEFAULT_SHADER_OPT };
      return {
        ...prev,
        shaderOpt: {
          ...current,
          [key]: !current[key],
        },
      };
    });
  }

  async function handleSpvUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    const buf = new Uint8Array(await file.slice(0, 512 * 1024).arrayBuffer());
    const parsed = parseSpirvBinary(buf, file.name);
    if (!parsed.ok || !parsed.result) {
      setUploadError(parsed.error || 'Could not parse SPIR-V binary.');
      return;
    }
    setUploadedDisassembly(parsed.result);
  }

  function isInstructionEliminated(inst: SpirvInstruction): boolean {
    if (inst.eliminatedByPass === 'stripDebugNames' && shaderOpt.stripDebugNames) return true;
    if (inst.eliminatedByPass === 'eliminateDeadBranches' && shaderOpt.eliminateDeadBranches) return true;
    if (inst.eliminatedByPass === 'eliminateDeadInserts' && shaderOpt.eliminateDeadInserts) return true;
    return false;
  }

  const spirvOptCli = `spirv-opt ${stats.spirvOptArgs.join(' ')} ${activeDisassembly.sourceName} -o opt_${activeDisassembly.sourceName}`;

  async function copySpirvOpt() {
    try {
      await navigator.clipboard.writeText(spirvOptCli);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1600);
    } catch {
      setCopiedCmd(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800/80 pb-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-100">
            04. Adreno Vulkan SPIR-V Shader Inspector
          </h1>
          <p className="text-sm text-slate-400 mt-1 max-w-2xl">
            Disassemble translated Xbox 360 Xenos vertex and pixel shaders, upload local <span className="font-mono text-slate-300">.spv</span> blobs, and tune <span className="font-mono text-slate-300">spirv-opt</span> passes for Snapdragon Adreno GPUs.
          </p>
        </div>

        <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-100 bg-[#161E2E] hover:bg-slate-800 border border-slate-700 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0">
          <Upload className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
          <span>Inspect Local .spv</span>
          <input
            type="file"
            accept=".spv"
            onChange={handleSpvUpload}
            className="sr-only"
          />
        </label>
      </div>

      {uploadError && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-md border border-rose-800/60 bg-rose-950/30 text-xs text-rose-200">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{uploadError}</span>
        </div>
      )}

      {/* Shader Selection & Type Filter */}
      <div className="rounded-lg border border-slate-800 bg-[#111827] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-[#0B0F17] border border-slate-800 rounded-md">
            {(
              [
                { id: 'all', label: 'All Stages' },
                { id: 'vertex', label: 'Vertex Shaders' },
                { id: 'fragment', label: 'Pixel Shaders' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setUploadedDisassembly(null);
                  setKindFilter(tab.id);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  kindFilter === tab.id && !uploadedDisassembly
                    ? 'bg-emerald-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {uploadedDisassembly ? (
            <button
              type="button"
              onClick={() => setUploadedDisassembly(null)}
              className="text-xs font-medium text-emerald-400 hover:text-emerald-300 cursor-pointer"
            >
              Return to Built-in Xenos Catalog
            </button>
          ) : (
            <select
              value={activeSample.id}
              onChange={(e) => setSelectedSampleId(e.target.value)}
              aria-label="Select translated shader"
              className="px-3 py-2 text-xs font-mono bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100 min-w-[260px]"
            >
              {filteredSamples.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Decoded Binary Header Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-800/80 text-xs">
          <div>
            <div className="text-slate-400">Module / Stage</div>
            <div className="font-mono text-slate-100 mt-0.5 truncate">
              {activeDisassembly.sourceName} · {activeDisassembly.shaderKind}
            </div>
          </div>
          <div>
            <div className="text-slate-400">SPIR-V Version</div>
            <div className="font-mono text-slate-200 tabular-nums mt-0.5">
              v{activeDisassembly.version} · {activeDisassembly.magicHex}
            </div>
          </div>
          <div>
            <div className="text-slate-400">Entry Point</div>
            <div className="font-mono text-emerald-400 mt-0.5 truncate">
              {activeDisassembly.entryPoint}
            </div>
          </div>
          <div>
            <div className="text-slate-400">Capabilities</div>
            <div className="font-mono text-slate-300 mt-0.5 truncate">
              {activeDisassembly.capabilities.join(', ')}
            </div>
          </div>
        </div>
      </div>

      {/* Adreno Optimization Passes */}
      <div className="rounded-lg border border-slate-800 bg-[#111827] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <h2 className="text-sm font-semibold text-slate-100">
            Adreno SPIR-V Optimization Passes
          </h2>
          <span className="text-xs font-mono text-slate-400 tabular-nums">
            {profile.adreno.driverProfile} · {profile.adreno.targetSocTier}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {(
            [
              {
                key: 'relaxPrecisionFp16',
                title: 'RelaxedPrecision FP16',
                desc: 'Lower eligible fragment math to half-float for 2x Adreno ALU rate',
              },
              {
                key: 'eliminateDeadBranches',
                title: 'Dead Branch & Block Merge',
                desc: 'Collapse static Xenos predicate branches into linear blocks',
              },
              {
                key: 'eliminateDeadInserts',
                title: 'Dead Insert & Vector DCE',
                desc: 'Prune redundant swizzle/insert ops to shrink wave GPR count',
              },
              {
                key: 'scalarizeUniformLoads',
                title: 'Scalar Uniform Promotion',
                desc: 'Keep UBO constant loads in Adreno scalar constant RAM',
              },
              {
                key: 'subgroupBallotOpt',
                title: 'Subgroup Wave Intrinsics',
                desc: 'Enable GroupNonUniformBallot for Adreno 7xx/8xx wave ops',
              },
              {
                key: 'stripDebugNames',
                title: 'Strip OpName & Reflection',
                desc: 'Minimize runtime SPIR-V cache footprint on Android flash',
              },
            ] as const
          ).map((pass) => (
            <label
              key={pass.key}
              className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer hover:border-slate-700 transition-colors"
            >
              <input
                type="checkbox"
                checked={shaderOpt[pass.key]}
                onChange={() => toggleOpt(pass.key)}
                className="mt-0.5 accent-emerald-500"
              />
              <span>
                <span className="block text-xs font-medium text-slate-200">{pass.title}</span>
                <span className="block text-[11px] text-slate-400 mt-0.5">{pass.desc}</span>
              </span>
            </label>
          ))}
        </div>

        {/* Deterministic Metrics Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-800">
          <div className="p-3 rounded-md bg-[#0B0F17] border border-slate-800">
            <div className="text-xs text-slate-400">Active / Total Ops</div>
            <div className="text-sm font-mono font-semibold text-slate-100 tabular-nums mt-0.5">
              {stats.optimizedInstructions} / {stats.totalInstructions}
            </div>
          </div>
          <div className="p-3 rounded-md bg-[#0B0F17] border border-slate-800">
            <div className="text-xs text-slate-400">ALU : TEX : Mem</div>
            <div className="text-sm font-mono text-slate-200 tabular-nums mt-0.5">
              {stats.aluOps} : {stats.texOps} : {stats.memoryOps}
            </div>
          </div>
          <div className="p-3 rounded-md bg-[#0B0F17] border border-slate-800">
            <div className="text-xs text-slate-400">FP16-Relaxed Ops</div>
            <div className="text-sm font-mono font-semibold text-emerald-400 tabular-nums mt-0.5">
              {stats.fp16ConvertedOps} ops
            </div>
          </div>
          <div className="p-3 rounded-md bg-[#0B0F17] border border-slate-800">
            <div className="text-xs text-slate-400">Est. Adreno GPRs</div>
            <div className="text-sm font-mono text-slate-200 tabular-nums mt-0.5">
              ~{stats.estimatedGprCount} regs · {stats.occupancyClass.split(' ')[0]}
            </div>
          </div>
        </div>

        {/* spirv-opt CLI line */}
        <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-md bg-[#090D14] border border-slate-800">
          <code className="text-[11px] font-mono text-emerald-300 truncate">
            {spirvOptCli}
          </code>
          <button
            type="button"
            onClick={copySpirvOpt}
            className="inline-flex items-center gap-1 text-xs text-slate-300 hover:text-white shrink-0 cursor-pointer"
          >
            {copiedCmd ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                <span className="text-emerald-300">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Disassembly & Xenos IR Viewer */}
      <div className="rounded-lg border border-slate-800 bg-[#111827] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-800 bg-[#161E2E] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-[#0B0F17] border border-slate-800 rounded-md">
            {(
              [
                { id: 'split', label: 'Xenos + SPIR-V' },
                { id: 'spirv', label: 'SPIR-V Only' },
                { id: 'xenos', label: 'Xenos IR Only' },
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => setViewMode(mode.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  viewMode === mode.id
                    ? 'bg-slate-700 text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter opcodes..."
                className="pl-8 pr-3 py-1.5 text-xs font-mono bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100 w-40 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as CategoryFilter)}
              aria-label="Filter instruction category"
              className="px-2.5 py-1.5 text-xs bg-[#0B0F17] border border-slate-700 rounded-md text-slate-200"
            >
              <option value="all">All Ops</option>
              <option value="alu">ALU Math</option>
              <option value="tex">Texture Fetch</option>
              <option value="memory">Memory / Load-Store</option>
              <option value="control">Control Flow</option>
            </select>

            <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 pl-1 cursor-pointer">
              <input
                type="checkbox"
                checked={showEliminated}
                onChange={(e) => setShowEliminated(e.target.checked)}
                className="accent-emerald-500"
              />
              <span>Show Pruned</span>
            </label>
          </div>
        </div>

        <div
          className={`grid ${
            viewMode === 'split' ? 'grid-cols-1 lg:grid-cols-12' : 'grid-cols-1'
          } divide-y lg:divide-y-0 lg:divide-x divide-slate-800`}
        >
          {(viewMode === 'xenos' || viewMode === 'split') && (
            <div
              className={`${
                viewMode === 'split' ? 'lg:col-span-5' : ''
              } p-4 bg-[#0A0E15] font-mono text-xs leading-6 overflow-x-auto`}
            >
              <div className="text-[11px] font-sans font-medium text-slate-400 mb-2">
                Source Xbox 360 Xenos Microcode
              </div>
              {activeDisassembly.xenosSourceExcerpt.map((line, i) => (
                <div
                  key={i}
                  className={
                    line.trim().startsWith(';') ? 'text-slate-500' : 'text-amber-200/90'
                  }
                >
                  {line}
                </div>
              ))}
            </div>
          )}

          {(viewMode === 'spirv' || viewMode === 'split') && (
            <div
              className={`${
                viewMode === 'split' ? 'lg:col-span-7' : ''
              } p-4 bg-[#090D14] font-mono text-xs overflow-x-auto max-h-[380px] overflow-y-auto`}
            >
              <div className="text-[11px] font-sans font-medium text-slate-400 mb-2">
                Translated Vulkan SPIR-V Stream ({displayedInstructions.length} ops shown)
              </div>
              <table className="w-full border-collapse tabular-nums">
                <tbody>
                  {displayedInstructions.map((inst) => {
                    const pruned = isInstructionEliminated(inst);
                    const fp16Active = shaderOpt.relaxPrecisionFp16 && inst.fp16Eligible && !pruned;
                    return (
                      <tr
                        key={`${inst.wordOffset}-${inst.opcode}`}
                        className={`${
                          pruned ? 'opacity-40 line-through' : 'hover:bg-slate-800/30'
                        }`}
                      >
                        <td className="pr-3 py-0.5 text-slate-600 select-none w-14">
                          0x{inst.wordOffset.toString(16).padStart(4, '0')}
                        </td>
                        <td
                          className={`pr-3 py-0.5 whitespace-nowrap font-medium ${
                            inst.category === 'tex'
                              ? 'text-sky-400'
                              : inst.category === 'alu'
                                ? 'text-emerald-400'
                                : inst.category === 'control'
                                  ? 'text-amber-300'
                                  : 'text-slate-300'
                          }`}
                        >
                          {inst.mnemonic}
                        </td>
                        <td className="py-0.5 text-slate-200 whitespace-pre">
                          {inst.operandsText}
                          {fp16Active && (
                            <span className="ml-2 text-[10px] text-emerald-400/90">
                              [FP16]
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {displayedInstructions.length === 0 && (
                    <tr>
                      <td colSpan={3} className="py-4 text-slate-500 font-sans">
                        No instructions match the current filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Adreno Hardware Advisories */}
      {activeDisassembly.advisories.length > 0 && (
        <div className="rounded-lg border border-slate-800 bg-[#111827] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-100">
            Adreno Hardware Advisories
          </h2>
          <div className="space-y-2.5">
            {activeDisassembly.advisories.map((adv, idx) => (
              <div
                key={idx}
                className="p-3 rounded-md border border-slate-800 bg-[#0B0F17] text-xs"
              >
                <div
                  className={`font-medium ${
                    adv.severity === 'warn' ? 'text-amber-300' : 'text-emerald-300'
                  }`}
                >
                  {adv.title}
                </div>
                <p className="text-slate-400 mt-1">{adv.detail}</p>
              </div>
            ))}
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="button"
              onClick={onNextStage}
              className="px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 hover:bg-emerald-400 rounded-md transition-colors cursor-pointer"
            >
              Continue to GPU Frame Profiler
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
