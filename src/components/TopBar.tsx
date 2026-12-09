import { Download } from 'lucide-react';
import { PipelineStage } from '../types/porting';

interface TopBarProps {
  activeStage: PipelineStage;
  onSelectStage: (stage: PipelineStage) => void;
  onExportBundle: () => void;
  isExporting: boolean;
}

const NAV_ITEMS: { id: PipelineStage; label: string }[] = [
  { id: 'inspector', label: 'Inspector' },
  { id: 'adreno', label: 'Adreno NDK' },
  { id: 'shaders', label: 'SPIR-V' },
  { id: 'profiler', label: 'GPU Profiler' },
  { id: 'export', label: 'Build' },
];

export function TopBar({
  activeStage,
  onSelectStage,
  onExportBundle,
  isExporting,
}: TopBarProps) {
  return (
    <header className="h-14 border-b border-slate-800/90 bg-[#0D131F] px-6 flex items-center justify-between gap-8 shrink-0">
      {/* Zone 1: Single text element wordmark */}
      <button
        type="button"
        onClick={() => onSelectStage('inspector')}
        className="text-base font-bold tracking-tight text-slate-100 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        ReXGlue Studio
      </button>

      {/* Zone 2: 5 concise single-line text links */}
      <nav className="hidden md:flex items-center gap-6" aria-label="Pipeline stages">
        {NAV_ITEMS.map((item) => {
          const isActive = activeStage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectStage(item.id)}
              className={`py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 border-b-2 cursor-pointer ${
                isActive
                  ? 'text-emerald-400 border-emerald-400'
                  : 'text-slate-400 border-transparent hover:text-slate-100 hover:border-slate-700'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: 1 primary action */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onExportBundle}
          disabled={isExporting}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 hover:bg-emerald-400 active:bg-emerald-600 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{isExporting ? 'Packaging...' : 'Export Bundle'}</span>
        </button>
      </div>
    </header>
  );
}
