import { Copy, Plus, Trash2 } from 'lucide-react';
import { PipelineStage, PortProfile } from '../types/porting';

interface SidebarProps {
  profiles: PortProfile[];
  activeProfileId: string;
  activeStage: PipelineStage;
  onSelectProfile: (id: string) => void;
  onCreateProfile: () => void;
  onDuplicateProfile: (id: string) => void;
  onDeleteProfile: (id: string) => void;
  onSelectStage: (stage: PipelineStage) => void;
}

const STAGE_ITEMS: { id: PipelineStage; index: string; title: string; subtitle: string }[] = [
  { id: 'inspector', index: '01', title: 'ISO & XEX Inspector', subtitle: 'Binary slice & metadata' },
  { id: 'manifest', index: '02', title: 'ReXGlue Manifest', subtitle: 'PowerPC lifting & overrides' },
  { id: 'adreno', index: '03', title: 'Host & Adreno NDK', subtitle: 'WSL2, Clang & Vulkan tuning' },
  { id: 'shaders', index: '04', title: 'SPIR-V Shaders', subtitle: 'Disassembly & Adreno passes' },
  { id: 'profiler', index: '05', title: 'GPU Frame Profiler', subtitle: 'Draw calls, vertices & timing' },
  { id: 'touch', index: '06', title: 'Touch & Perf HUD', subtitle: 'Overlay layout, haptics & metrics' },
  { id: 'export', index: '07', title: 'Build & Deploy', subtitle: 'Linux script & ZIP archive' },
];

export function Sidebar({
  profiles,
  activeProfileId,
  activeStage,
  onSelectProfile,
  onCreateProfile,
  onDuplicateProfile,
  onDeleteProfile,
  onSelectStage,
}: SidebarProps) {
  return (
    <aside className="w-full lg:w-[260px] shrink-0 border-b lg:border-b-0 lg:border-r border-slate-800/90 bg-[#0D131F] flex flex-col">
      {/* Pipeline Stages */}
      <div className="p-4 border-b border-slate-800/80">
        <div className="text-xs font-medium text-slate-400 mb-3">Porting Pipeline</div>
        <div className="space-y-1">
          {STAGE_ITEMS.map((stage) => {
            const active = activeStage === stage.id;
            return (
              <button
                key={stage.id}
                type="button"
                onClick={() => onSelectStage(stage.id)}
                className={`w-full text-left px-3 py-2.5 rounded-md transition-colors flex items-start gap-3 cursor-pointer ${
                  active
                    ? 'bg-[#161E2E] text-slate-100 border border-slate-700/80'
                    : 'text-slate-400 hover:bg-slate-800/40 hover:text-slate-200 border border-transparent'
                }`}
              >
                <span
                  className={`font-mono text-xs tabular-nums pt-0.5 ${
                    active ? 'text-emerald-400 font-semibold' : 'text-slate-500'
                  }`}
                >
                  {stage.index}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium leading-tight truncate">
                    {stage.title}
                  </span>
                  <span className="block text-xs text-slate-500 mt-0.5 truncate">
                    {stage.subtitle}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Saved Game Port Profiles */}
      <div className="p-4 flex-1 overflow-y-auto">
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="text-xs font-medium text-slate-400">Saved Port Profiles</span>
          <button
            type="button"
            onClick={onCreateProfile}
            className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 hover:text-emerald-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>New</span>
          </button>
        </div>

        <div className="space-y-1.5">
          {profiles.map((profile) => {
            const isSelected = profile.id === activeProfileId;
            return (
              <div
                key={profile.id}
                className={`group rounded-md border transition-colors ${
                  isSelected
                    ? 'bg-[#161E2E] border-emerald-500/40'
                    : 'bg-transparent border-slate-800/70 hover:border-slate-700'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectProfile(profile.id)}
                  className="w-full text-left px-3 py-2.5 cursor-pointer"
                >
                  <div className="text-sm font-medium text-slate-100 truncate">
                    {profile.name}
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-400 font-mono tabular-nums truncate">
                    <span>{profile.titleId}</span>
                    <span aria-hidden="true">·</span>
                    <span>{profile.isoFormat}</span>
                  </div>
                </button>

                <div className="px-3 pb-2 flex items-center justify-end gap-2 border-t border-slate-800/50 pt-1.5">
                  <button
                    type="button"
                    onClick={() => onDuplicateProfile(profile.id)}
                    title="Duplicate profile"
                    aria-label={`Duplicate ${profile.name}`}
                    className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
                  >
                    <Copy className="w-3 h-3" aria-hidden="true" />
                    <span>Clone</span>
                  </button>
                  {profiles.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteProfile(profile.id)}
                      title="Delete profile"
                      aria-label={`Delete ${profile.name}`}
                      className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-rose-400 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                      <span>Remove</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
