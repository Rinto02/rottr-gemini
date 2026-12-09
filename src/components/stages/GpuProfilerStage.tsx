import { AlertTriangle, Download, Pause, Play, RotateCcw, Search, Upload } from 'lucide-react';
import { ChangeEvent, useEffect, useMemo, useState } from 'react';
import { DEFAULT_GPU_PROFILER_CONFIG, DEFAULT_LOGGING_CONFIG } from '../../data/presets';
import { GpuProfilerConfig, PortProfile, ProfilerTriggerMode } from '../../types/porting';
import {
  analyzeFrameForProfile,
  BUILTIN_FRAME_CAPTURES,
  generateLiveTelemetrySample,
  GpuFrameCapture,
  LiveGpuTelemetrySample,
  parseFrameCaptureJson,
} from '../../utils/frameProfiler';

interface GpuProfilerStageProps {
  profile: PortProfile;
  onUpdateProfile: (updater: (prev: PortProfile) => PortProfile) => void;
  onNextStage: () => void;
}

type DrawSortKey = 'order' | 'time' | 'vertices' | 'draws';

export function GpuProfilerStage({
  profile,
  onUpdateProfile,
  onNextStage,
}: GpuProfilerStageProps) {
  const [selectedCaptureId, setSelectedCaptureId] = useState<string>(
    BUILTIN_FRAME_CAPTURES[0].id,
  );
  const [uploadedCapture, setUploadedCapture] = useState<GpuFrameCapture | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [selectedPassId, setSelectedPassId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<DrawSortKey>('time');
  const [isStreaming, setIsStreaming] = useState<boolean>(true);
  const [sampleIntervalMs, setSampleIntervalMs] = useState<250 | 500 | 1000>(500);
  const [hoveredSampleIdx, setHoveredSampleIdx] = useState<number | null>(null);
  const [resetCounter, setResetCounter] = useState<number>(0);

  const profiler: GpuProfilerConfig = {
    ...DEFAULT_GPU_PROFILER_CONFIG,
    ...(profile.gpuProfiler ?? {}),
  };
  const logDir =
    (profile.logging?.logDirPath || DEFAULT_LOGGING_CONFIG.logDirPath).replace(/\/+$/, '');

  function updateProfiler(patch: Partial<GpuProfilerConfig>) {
    onUpdateProfile((prev) => ({
      ...prev,
      gpuProfiler: {
        ...DEFAULT_GPU_PROFILER_CONFIG,
        ...(prev.gpuProfiler ?? {}),
        ...patch,
      },
    }));
  }

  const activeCapture: GpuFrameCapture =
    uploadedCapture ||
    BUILTIN_FRAME_CAPTURES.find((c) => c.id === selectedCaptureId) ||
    BUILTIN_FRAME_CAPTURES[0];

  const analysis = useMemo(
    () => analyzeFrameForProfile(activeCapture, profile),
    [activeCapture, profile],
  );

  const [telemetryWindow, setTelemetryWindow] = useState<LiveGpuTelemetrySample[]>(() =>
    Array.from({ length: 16 }, (_, idx) =>
      generateLiveTelemetrySample(analysis, profile, idx + 1, 500),
    ),
  );

  useEffect(() => {
    const seeded = Array.from({ length: 16 }, (_, idx) =>
      generateLiveTelemetrySample(analysis, profile, idx + 1, sampleIntervalMs),
    );
    setTelemetryWindow(seeded);
    setHoveredSampleIdx(null);
  }, [analysis, profile, sampleIntervalMs, resetCounter]);

  useEffect(() => {
    if (!isStreaming) return;
    const timer = window.setInterval(() => {
      setTelemetryWindow((prev) => {
        const nextTick = (prev[prev.length - 1]?.tickIndex ?? 0) + 1;
        const nextSample = generateLiveTelemetrySample(
          analysis,
          profile,
          nextTick,
          sampleIntervalMs,
        );
        const updated = [...prev, nextSample];
        return updated.length > 24 ? updated.slice(updated.length - 24) : updated;
      });
    }, sampleIntervalMs);

    return () => window.clearInterval(timer);
  }, [isStreaming, analysis, profile, sampleIntervalMs]);

  const filteredDraws = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = analysis.evaluatedDraws.filter((d) => {
      if (selectedPassId !== 'all' && d.passId !== selectedPassId) return false;
      if (!q) return true;
      return (
        d.marker.toLowerCase().includes(q) ||
        d.pipeline.toLowerCase().includes(q) ||
        d.passName.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'time') return b.gpuTimeMs - a.gpuTimeMs;
      if (sortBy === 'vertices') return b.vertexCount - a.vertexCount;
      if (sortBy === 'draws') return b.drawCalls - a.drawCalls;
      return a.order - b.order;
    });
  }, [analysis.evaluatedDraws, searchQuery, selectedPassId, sortBy]);

  async function handleCaptureUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    const text = await file.text();
    const parsed = parseFrameCaptureJson(text, file.name);
    if (!parsed.ok) {
      setUploadError(parsed.error);
      return;
    }
    setUploadedCapture(parsed.capture);
    setSelectedPassId('all');
  }

  function handleExportTemplateJson() {
    const blob = new Blob([JSON.stringify(activeCapture, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeCapture.sourceFile;
    a.click();
    URL.revokeObjectURL(url);
  }

  const scaleX = profile.adreno.resolutionScaleX ?? profile.adreno.resolutionScale ?? 1.0;
  const scaleY = profile.adreno.resolutionScaleY ?? profile.adreno.resolutionScale ?? 1.0;
  const overBudget = analysis.totalGpuTimeMs > analysis.targetFrameBudgetMs;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800/80 pb-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-100">
            05. Adreno Vulkan GPU Frame Profiler
          </h1>
          <p className="text-sm text-slate-400 mt-1 max-w-2xl">
            Analyze draw calls, vertex throughput, GMEM tile binning, and render pass timings across your active Adreno resolution scale, ASTC compression, and SPIR-V FP16 settings.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportTemplateJson}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-[#161E2E] hover:bg-slate-800 border border-slate-700 rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            <span>Export JSON</span>
          </button>

          <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-100 bg-[#161E2E] hover:bg-slate-800 border border-slate-700 rounded-md transition-colors cursor-pointer whitespace-nowrap">
            <Upload className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
            <span>Import Capture .json</span>
            <input
              type="file"
              accept=".json,application/json"
              onChange={handleCaptureUpload}
              className="sr-only"
            />
          </label>
        </div>
      </div>

      {uploadError && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-md border border-rose-800/60 bg-rose-950/30 text-xs text-rose-200">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{uploadError}</span>
        </div>
      )}

      {/* Frame Capture Selector & Profile Context */}
      <div className="rounded-lg border border-slate-800 bg-[#111827] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {uploadedCapture ? (
            <div className="flex items-center gap-3 text-xs">
              <span className="font-mono text-emerald-300 font-medium">
                Imported: {uploadedCapture.sourceFile}
              </span>
              <button
                type="button"
                onClick={() => {
                  setUploadedCapture(null);
                  setSelectedPassId('all');
                }}
                className="text-slate-300 hover:text-white underline cursor-pointer whitespace-nowrap"
              >
                Return to Built-in Captures
              </button>
            </div>
          ) : (
            <select
              value={activeCapture.id}
              onChange={(e) => {
                setSelectedCaptureId(e.target.value);
                setSelectedPassId('all');
              }}
              aria-label="Select GPU frame capture trace"
              className="px-3 py-2 text-xs font-mono bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100 min-w-[280px] max-w-full"
            >
              {BUILTIN_FRAME_CAPTURES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          )}

          <div className="text-xs font-mono text-slate-400 tabular-nums">
            Frame #{activeCapture.frameIndex} · {profile.adreno.targetSocTier} · {scaleX.toFixed(2)}x/{scaleY.toFixed(2)}x ·{' '}
            {profile.adreno.textureCompressionMode === 'bc-to-astc' ? 'ASTC' : 'RGBA8'}
          </div>
        </div>

        {/* 4-Metric Frame Telemetry Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-800/80">
          <div className="p-3 rounded-md bg-[#0B0F17] border border-slate-800">
            <div className="text-xs text-slate-400">GPU Frame Time</div>
            <div
              className={`text-sm font-mono font-semibold tabular-nums mt-0.5 ${
                overBudget ? 'text-amber-300' : 'text-emerald-400'
              }`}
            >
              {analysis.totalGpuTimeMs.toFixed(2)} ms
            </div>
            <div className="text-[11px] font-mono text-slate-500 tabular-nums mt-0.5">
              {analysis.budgetUtilizationPct}% of {analysis.targetFrameBudgetMs.toFixed(2)} ms
            </div>
          </div>

          <div className="p-3 rounded-md bg-[#0B0F17] border border-slate-800">
            <div className="text-xs text-slate-400">Total Draw Calls</div>
            <div className="text-sm font-mono font-semibold text-slate-100 tabular-nums mt-0.5">
              {analysis.totalDrawCalls.toLocaleString()} draws
            </div>
            <div className="text-[11px] font-mono text-slate-500 tabular-nums mt-0.5">
              {analysis.evaluatedPasses.length} render passes
            </div>
          </div>

          <div className="p-3 rounded-md bg-[#0B0F17] border border-slate-800">
            <div className="text-xs text-slate-400">Vertex Throughput</div>
            <div className="text-sm font-mono font-semibold text-slate-100 tabular-nums mt-0.5">
              {analysis.totalVertices.toLocaleString()}
            </div>
            <div className="text-[11px] font-mono text-slate-500 tabular-nums mt-0.5">
              {analysis.totalPrimitives.toLocaleString()} tris
            </div>
          </div>

          <div className="p-3 rounded-md bg-[#0B0F17] border border-slate-800">
            <div className="text-xs text-slate-400">Adreno Tiling &amp; BW</div>
            <div className="text-sm font-mono font-semibold text-slate-100 tabular-nums mt-0.5">
              {analysis.gmemPassCount} GMEM · {analysis.sysmemPassCount} SysMem
            </div>
            <div className="text-[11px] font-mono text-slate-500 tabular-nums mt-0.5">
              ~{analysis.estimatedBandwidthGbPerSec.toFixed(1)} GB/s LPDDR
            </div>
          </div>
        </div>
      </div>

      {/* Real-Time Shader Stall & Memory Bandwidth Monitor */}
      {(() => {
        const latestSample = telemetryWindow[telemetryWindow.length - 1];
        const inspectedSample =
          hoveredSampleIdx !== null && telemetryWindow[hoveredSampleIdx]
            ? telemetryWindow[hoveredSampleIdx]
            : latestSample;
        const chartW = 720;
        const chartH = 180;
        const padLeft = 38;
        const padRight = 44;
        const padTop = 14;
        const padBottom = 22;
        const plotW = chartW - padLeft - padRight;
        const plotH = chartH - padTop - padBottom;
        const sampleCount = Math.max(2, telemetryWindow.length);
        const maxBw = latestSample?.peakSocBandwidthGbPerSec || 44;

        const stallPoints = telemetryWindow.map((s, idx) => {
          const x = padLeft + (idx / (sampleCount - 1)) * plotW;
          const y = padTop + plotH - (Math.min(100, s.shaderStallPct) / 100) * plotH;
          return { x, y };
        });

        const bwPoints = telemetryWindow.map((s, idx) => {
          const x = padLeft + (idx / (sampleCount - 1)) * plotW;
          const y =
            padTop + plotH - (Math.min(maxBw, s.totalBandwidthGbPerSec) / maxBw) * plotH;
          return { x, y };
        });

        const stallPath = stallPoints
          .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
          .join(' ');
        const bwPath = bwPoints
          .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
          .join(' ');
        const bwAreaPath =
          bwPoints.length > 0
            ? `${bwPath} L ${bwPoints[bwPoints.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${bwPoints[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
            : '';

        const dominantStall =
          inspectedSample.texStallPct >= inspectedSample.regSpillStallPct &&
          inspectedSample.texStallPct >= inspectedSample.memStallPct
            ? 'Texture L1/L2 Fetch Bound'
            : inspectedSample.regSpillStallPct >= inspectedSample.memStallPct
              ? 'GPR Wave Occupancy Bound'
              : 'SysMem / EDRAM Resolve Bound';

        const stallRows = [
          {
            label: 'Texture L1/L2 Fetch Stalls',
            pct: inspectedSample.texStallPct,
            colorClass: 'bg-amber-400',
            hint:
              profile.adreno.textureCompressionMode === 'bc-to-astc'
                ? 'ASTC block compression active'
                : 'Enable ASTC transcoding in Stage 03',
          },
          {
            label: 'GPR Register & Wave Occupancy',
            pct: inspectedSample.regSpillStallPct,
            colorClass: 'bg-sky-400',
            hint: profile.shaderOpt?.relaxPrecisionFp16
              ? 'FP16 RelaxedPrecision enabled'
              : 'Enable RelaxedPrecision FP16 in Stage 04',
          },
          {
            label: 'SysMem / EDRAM Tile Stalls',
            pct: inspectedSample.memStallPct,
            colorClass: 'bg-rose-400',
            hint:
              analysis.sysmemPassCount > 0
                ? `${analysis.sysmemPassCount} pass(es) spilling out of GMEM`
                : 'All passes fit inside Adreno GMEM',
          },
        ];

        return (
          <div className="rounded-lg border border-slate-800 bg-[#111827] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-100">
                  Real-Time Shader Stall &amp; Bandwidth Monitor
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Rolling KGSL / <span className="font-mono text-slate-300">SP_STALL_CYCLES_TP</span> and <span className="font-mono text-slate-300">VBIF_AXI</span> LPDDR throughput telemetry across active port settings.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`text-xs font-mono tabular-nums px-2 py-1 rounded border ${
                    isStreaming
                      ? 'border-emerald-800/80 bg-emerald-950/30 text-emerald-400'
                      : 'border-slate-700 bg-[#0B0F17] text-slate-400'
                  }`}
                >
                  {isStreaming ? `Streaming · ${sampleIntervalMs}ms` : 'Paused'}
                </span>

                <button
                  type="button"
                  onClick={() => setIsStreaming((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-[#161E2E] hover:bg-slate-800 border border-slate-700 rounded-md transition-colors cursor-pointer"
                >
                  {isStreaming ? (
                    <>
                      <Pause className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                      <span>Pause</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                      <span>Resume</span>
                    </>
                  )}
                </button>

                <select
                  value={sampleIntervalMs}
                  onChange={(e) =>
                    setSampleIntervalMs(Number(e.target.value) as 250 | 500 | 1000)
                  }
                  aria-label="Telemetry sampling interval"
                  className="px-2.5 py-1.5 text-xs font-mono bg-[#0B0F17] border border-slate-700 rounded-md text-slate-200"
                >
                  <option value={250}>250 ms</option>
                  <option value={500}>500 ms</option>
                  <option value={1000}>1000 ms</option>
                </select>

                <button
                  type="button"
                  onClick={() => setResetCounter((c) => c + 1)}
                  title="Reset rolling telemetry window"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-300 bg-[#0B0F17] hover:bg-slate-800 border border-slate-700 rounded-md transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            {/* Live 4-Metric Telemetry Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-3 rounded-md bg-[#0B0F17] border border-slate-800">
                <div className="text-xs text-slate-400">Shader Stall Ratio</div>
                <div
                  className={`text-base font-mono font-semibold tabular-nums mt-0.5 ${
                    !profiler.monitorShaderStalls
                      ? 'text-slate-500'
                      : inspectedSample.shaderStallPct >= 38
                        ? 'text-amber-300'
                        : 'text-emerald-400'
                  }`}
                >
                  {profiler.monitorShaderStalls
                    ? `${inspectedSample.shaderStallPct.toFixed(1)}%`
                    : 'Counter Off'}
                </div>
                <div className="text-[11px] font-mono text-slate-400 truncate mt-0.5">
                  {profiler.monitorShaderStalls ? dominantStall : 'Enable below to collect'}
                </div>
              </div>

              <div className="p-3 rounded-md bg-[#0B0F17] border border-slate-800">
                <div className="text-xs text-slate-400">LPDDR Read / Write BW</div>
                <div
                  className={`text-base font-mono font-semibold tabular-nums mt-0.5 ${
                    !profiler.monitorMemoryBandwidth
                      ? 'text-slate-500'
                      : inspectedSample.bandwidthSaturationPct >= 75
                        ? 'text-amber-300'
                        : 'text-slate-100'
                  }`}
                >
                  {profiler.monitorMemoryBandwidth
                    ? `${inspectedSample.totalBandwidthGbPerSec.toFixed(1)} GB/s`
                    : 'Counter Off'}
                </div>
                <div className="text-[11px] font-mono text-slate-400 tabular-nums mt-0.5">
                  {profiler.monitorMemoryBandwidth
                    ? `R ${inspectedSample.readBandwidthGbPerSec.toFixed(1)} · W ${inspectedSample.writeBandwidthGbPerSec.toFixed(1)} GB/s (${inspectedSample.bandwidthSaturationPct}%)`
                    : 'AXI counters disabled'}
                </div>
              </div>

              <div className="p-3 rounded-md bg-[#0B0F17] border border-slate-800">
                <div className="text-xs text-slate-400">L1 Tex &amp; GMEM Hit Rate</div>
                <div className="text-base font-mono font-semibold text-slate-100 tabular-nums mt-0.5">
                  {inspectedSample.l1TexCacheHitPct.toFixed(1)}% L1
                </div>
                <div className="text-[11px] font-mono text-slate-400 tabular-nums mt-0.5">
                  {inspectedSample.gmemTileHitPct.toFixed(1)}% on-chip GMEM tile hit
                </div>
              </div>

              <div className="p-3 rounded-md bg-[#0B0F17] border border-slate-800">
                <div className="text-xs text-slate-400">SP ALU Active Occupancy</div>
                <div className="text-base font-mono font-semibold text-emerald-400 tabular-nums mt-0.5">
                  {inspectedSample.aluBusyPct.toFixed(1)}%
                </div>
                <div className="text-[11px] font-mono text-slate-400 tabular-nums mt-0.5">
                  Sample {inspectedSample.timestampLabel} · {inspectedSample.frameTimeMs.toFixed(2)} ms
                </div>
              </div>
            </div>

            {/* Dual-Trace Rolling Time-Series SVG Chart */}
            <div className="rounded-md border border-slate-800 bg-[#0B0F17] p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                <div className="flex flex-wrap items-center gap-4 text-slate-300">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-0.5 bg-amber-400 inline-block" aria-hidden="true" />
                    <span>Shader Stall % (Left Axis)</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-0.5 bg-emerald-400 inline-block" aria-hidden="true" />
                    <span>Memory Bandwidth GB/s (Right Axis · {maxBw} GB/s Peak)</span>
                  </span>
                </div>
                <div className="text-slate-400 tabular-nums">
                  {hoveredSampleIdx !== null ? 'Inspecting ' : 'Latest '}
                  t={inspectedSample.timestampLabel} · Stall {inspectedSample.shaderStallPct.toFixed(1)}% · BW{' '}
                  {inspectedSample.totalBandwidthGbPerSec.toFixed(1)} GB/s
                </div>
              </div>

              <svg
                viewBox={`0 0 ${chartW} ${chartH}`}
                className="w-full h-44 select-none"
                role="img"
                aria-label="Real-time Adreno shader stall percentage and memory bandwidth chart"
                onMouseLeave={() => setHoveredSampleIdx(null)}
              >
                {/* Gridlines at 25%, 50%, 75%, 100% */}
                {[25, 50, 75, 100].map((pct) => {
                  const y = padTop + plotH - (pct / 100) * plotH;
                  const bwTick = Math.round((pct / 100) * maxBw);
                  return (
                    <g key={pct}>
                      <line
                        x1={padLeft}
                        y1={y}
                        x2={chartW - padRight}
                        y2={y}
                        stroke="#1E293B"
                        strokeDasharray="3 3"
                        strokeWidth={1}
                      />
                      <text
                        x={padLeft - 6}
                        y={y + 3}
                        textAnchor="end"
                        fill="#64748B"
                        fontSize="10"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {pct}%
                      </text>
                      <text
                        x={chartW - padRight + 6}
                        y={y + 3}
                        textAnchor="start"
                        fill="#64748B"
                        fontSize="10"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {bwTick}G
                      </text>
                    </g>
                  );
                })}

                {/* Baseline */}
                <line
                  x1={padLeft}
                  y1={padTop + plotH}
                  x2={chartW - padRight}
                  y2={padTop + plotH}
                  stroke="#334155"
                  strokeWidth={1}
                />

                {/* Bandwidth Fill + Line */}
                {profiler.monitorMemoryBandwidth && bwAreaPath && (
                  <>
                    <path d={bwAreaPath} fill="#10B981" fillOpacity={0.1} />
                    <path
                      d={bwPath}
                      fill="none"
                      stroke="#10B981"
                      strokeWidth={2}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                  </>
                )}

                {/* Shader Stall Line */}
                {profiler.monitorShaderStalls && stallPath && (
                  <path
                    d={stallPath}
                    fill="none"
                    stroke="#F59E0B"
                    strokeWidth={2}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                )}

                {/* Hover guide line + interactive hit targets */}
                {telemetryWindow.map((sample, idx) => {
                  const x = padLeft + (idx / (sampleCount - 1)) * plotW;
                  const colW = plotW / sampleCount;
                  const isHovered = hoveredSampleIdx === idx;
                  return (
                    <g key={sample.tickIndex}>
                      {isHovered && (
                        <>
                          <line
                            x1={x}
                            y1={padTop}
                            x2={x}
                            y2={padTop + plotH}
                            stroke="#475569"
                            strokeWidth={1}
                          />
                          {profiler.monitorShaderStalls && (
                            <circle
                              cx={x}
                              cy={stallPoints[idx].y}
                              r={3.5}
                              fill="#F59E0B"
                              stroke="#0B0F17"
                              strokeWidth={1.5}
                            />
                          )}
                          {profiler.monitorMemoryBandwidth && (
                            <circle
                              cx={x}
                              cy={bwPoints[idx].y}
                              r={3.5}
                              fill="#10B981"
                              stroke="#0B0F17"
                              strokeWidth={1.5}
                            />
                          )}
                        </>
                      )}
                      <rect
                        x={x - colW / 2}
                        y={padTop}
                        width={colW}
                        height={plotH}
                        fill="transparent"
                        className="cursor-crosshair"
                        onMouseEnter={() => setHoveredSampleIdx(idx)}
                      />
                    </g>
                  );
                })}

                {/* Start / End Time Labels */}
                {telemetryWindow.length > 0 && (
                  <>
                    <text
                      x={padLeft}
                      y={chartH - 5}
                      fill="#64748B"
                      fontSize="10"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {telemetryWindow[0].timestampLabel}
                    </text>
                    <text
                      x={chartW - padRight}
                      y={chartH - 5}
                      textAnchor="end"
                      fill="#64748B"
                      fontSize="10"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {telemetryWindow[telemetryWindow.length - 1].timestampLabel}
                    </text>
                  </>
                )}
              </svg>
            </div>

            {/* Shader Stall Root-Cause Breakdown Bars */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {stallRows.map((row) => (
                <div
                  key={row.label}
                  className="p-3 rounded-md border border-slate-800 bg-[#0B0F17] space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-200">{row.label}</span>
                    <span className="font-mono font-semibold text-slate-100 tabular-nums">
                      {row.pct.toFixed(1)}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full ${row.colorClass} transition-all duration-200`}
                      style={{ width: `${Math.min(100, Math.round(row.pct * 2.1))}%` }}
                    />
                  </div>
                  <div className="text-[11px] text-slate-400">{row.hint}</div>
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {/* Render Pass Waterfall & Timing Breakdown */}
      <div className="rounded-lg border border-slate-800 bg-[#111827] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Vulkan Render Pass Timeline ({analysis.totalGpuTimeMs.toFixed(2)} ms total)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Click any render pass segment or row to inspect its draw calls and vertex workload below.
            </p>
          </div>
          {selectedPassId !== 'all' && (
            <button
              type="button"
              onClick={() => setSelectedPassId('all')}
              className="text-xs font-medium text-emerald-400 hover:text-emerald-300 cursor-pointer whitespace-nowrap"
            >
              Show All Passes
            </button>
          )}
        </div>

        {/* Proportional Pass Timeline Strip */}
        <div className="h-7 w-full rounded-md overflow-hidden border border-slate-800 bg-[#0B0F17] flex">
          {analysis.evaluatedPasses.map((pass) => {
            const isSelected = selectedPassId === pass.id;
            const dimmed = selectedPassId !== 'all' && !isSelected;
            return (
              <button
                key={pass.id}
                type="button"
                onClick={() =>
                  setSelectedPassId((prev) => (prev === pass.id ? 'all' : pass.id))
                }
                title={`${pass.name}: ${pass.gpuTimeMs.toFixed(2)} ms (${pass.sharePct}%)`}
                style={{
                  width: `${Math.max(4, pass.sharePct)}%`,
                  backgroundColor: pass.colorHex,
                }}
                className={`h-full transition-opacity border-r border-[#0B0F17] last:border-r-0 cursor-pointer flex items-center justify-center px-1 overflow-hidden ${
                  dimmed ? 'opacity-35' : 'opacity-90 hover:opacity-100'
                }`}
              >
                {pass.sharePct >= 14 && (
                  <span className="text-[10px] font-mono font-semibold text-slate-950 truncate tabular-nums">
                    {pass.gpuTimeMs.toFixed(1)}ms
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Render Pass Rows */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs tabular-nums">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2 pr-3 font-medium">Render Pass</th>
                <th className="py-2 px-3 font-medium">Target / Format</th>
                <th className="py-2 px-3 font-medium">Adreno Mode</th>
                <th className="py-2 px-3 font-medium text-right">Draws</th>
                <th className="py-2 px-3 font-medium text-right">Vertices</th>
                <th className="py-2 pl-3 font-medium text-right">Time (ms)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {analysis.evaluatedPasses.map((pass) => {
                const isSelected = selectedPassId === pass.id;
                return (
                  <tr
                    key={pass.id}
                    onClick={() =>
                      setSelectedPassId((prev) => (prev === pass.id ? 'all' : pass.id))
                    }
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[#161E2E] text-slate-100'
                        : 'hover:bg-slate-800/40 text-slate-300'
                    }`}
                  >
                    <td className="py-2.5 pr-3 font-medium text-slate-100 whitespace-nowrap">
                      <span className="inline-flex items-center gap-2">
                        <span
                          aria-hidden="true"
                          className="w-2.5 h-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: pass.colorHex }}
                        />
                        <span>{pass.name}</span>
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-400 whitespace-nowrap">
                      {pass.targetResolution}
                    </td>
                    <td
                      className={`py-2.5 px-3 font-mono whitespace-nowrap ${
                        pass.tileMode === 'SysMem-direct'
                          ? 'text-amber-300'
                          : 'text-emerald-400'
                      }`}
                    >
                      {pass.tileMode === 'GMEM-binning' ? 'GMEM Tile' : 'SysMem Direct'}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-right">
                      {pass.drawCalls.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-right">
                      {pass.vertexCount.toLocaleString()}
                    </td>
                    <td className="py-2.5 pl-3 font-mono text-right font-semibold text-slate-100 whitespace-nowrap">
                      {pass.gpuTimeMs.toFixed(2)} ms{' '}
                      <span className="text-slate-500 font-normal">({pass.sharePct}%)</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Draw Call & Vertex Breakdown Table */}
      <div className="rounded-lg border border-slate-800 bg-[#111827] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-800 bg-[#161E2E] flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-100">
            Draw Call &amp; Vertex Breakdown ({filteredDraws.length} groups)
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter marker or shader..."
                className="pl-8 pr-3 py-1.5 text-xs font-mono bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100 w-44 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <select
              value={selectedPassId}
              onChange={(e) => setSelectedPassId(e.target.value)}
              aria-label="Filter by render pass"
              className="px-2.5 py-1.5 text-xs bg-[#0B0F17] border border-slate-700 rounded-md text-slate-200"
            >
              <option value="all">All Passes</option>
              {analysis.evaluatedPasses.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as DrawSortKey)}
              aria-label="Sort draw call table"
              className="px-2.5 py-1.5 text-xs bg-[#0B0F17] border border-slate-700 rounded-md text-slate-200"
            >
              <option value="time">Sort: GPU Time (ms)</option>
              <option value="vertices">Sort: Vertex Count</option>
              <option value="draws">Sort: Draw Calls</option>
              <option value="order">Sort: Execution Order</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs tabular-nums">
            <thead className="sticky top-0 bg-[#111827] border-b border-slate-800 text-slate-400">
              <tr>
                <th className="py-2.5 pl-4 pr-2 font-medium w-10">#</th>
                <th className="py-2.5 px-2 font-medium">Debug Marker &amp; Shader Pipeline</th>
                <th className="py-2.5 px-2 font-medium text-right">Draws</th>
                <th className="py-2.5 px-2 font-medium text-right">Vertices</th>
                <th className="py-2.5 px-2 font-medium text-right">GPU ms</th>
                <th className="py-2.5 px-2 font-medium text-right">Est. Stall</th>
                <th className="py-2.5 pl-2 pr-4 font-medium text-right">Adreno Advisory</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filteredDraws.map((d) => {
                const advisoryLabel =
                  d.advisory === 'high-overdraw'
                    ? 'High Overdraw'
                    : d.advisory === 'gmem-resolve'
                      ? 'EDRAM Resolve'
                      : d.advisory === 'fp32-heavy'
                        ? profile.shaderOpt?.relaxPrecisionFp16
                          ? 'FP16 Relaxed'
                          : 'FP32 Heavy'
                        : d.advisory === 'uncompressed-rt'
                          ? 'High Alpha Fill'
                          : 'Nominal';

                const isWarn =
                  d.advisory === 'high-overdraw' ||
                  d.advisory === 'uncompressed-rt' ||
                  (d.advisory === 'fp32-heavy' && !profile.shaderOpt?.relaxPrecisionFp16);

                return (
                  <tr key={d.id} className="hover:bg-slate-800/35">
                    <td className="py-2.5 pl-4 pr-2 font-mono text-slate-500">
                      {d.order.toString().padStart(2, '0')}
                    </td>
                    <td className="py-2.5 px-2">
                      <div className="font-mono font-medium text-slate-100">{d.marker}</div>
                      <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                        {d.pipeline} · {d.passName}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 font-mono text-right text-slate-200">
                      {d.drawCalls.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-2 font-mono text-right text-slate-200">
                      {d.vertexCount.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-2 font-mono text-right whitespace-nowrap">
                      <span className="font-semibold text-slate-100">
                        {d.gpuTimeMs.toFixed(2)}
                      </span>{' '}
                      <span className="text-slate-500">({d.shareOfFramePct}%)</span>
                    </td>
                    <td className="py-2.5 px-2 font-mono text-right whitespace-nowrap">
                      <span
                        className={
                          d.estimatedStallPct >= 30 ? 'text-amber-300' : 'text-slate-300'
                        }
                      >
                        {d.estimatedStallPct.toFixed(1)}%
                      </span>{' '}
                      <span className="text-slate-500 text-[10px]">({d.stallCause})</span>
                    </td>
                    <td
                      className={`py-2.5 pl-2 pr-4 font-mono text-right whitespace-nowrap ${
                        isWarn ? 'text-amber-300' : 'text-emerald-400'
                      }`}
                    >
                      {advisoryLabel}
                    </td>
                  </tr>
                );
              })}
              {filteredDraws.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-500">
                    No draw calls match the current pass or search filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* On-Device Vulkan VkQueryPool Instrumentation Config */}
      <div className="rounded-lg border border-slate-800 bg-[#111827] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              On-Device Adreno VkQueryPool Instrumentation
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Emits real <span className="font-mono text-slate-300">VK_QUERY_TYPE_TIMESTAMP</span> and <span className="font-mono text-slate-300">PIPELINE_STATISTICS</span> capture code saving JSON traces to{' '}
              <span className="font-mono text-slate-300">{logDir}/captures</span>.
            </p>
          </div>
          <div className="text-xs font-mono text-emerald-400 tabular-nums">
            {profiler.enabled
              ? `${profiler.triggerMode} · ${profiler.triggerMode === 'frame-spike-auto' ? `>${profiler.spikeThresholdMs.toFixed(1)}ms` : profiler.triggerMode === 'periodic-interval' ? `every ${profiler.captureEveryNFrames}f` : 'manual'}`
              : 'Profiler disabled'}
          </div>
        </div>

        <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
          <input
            type="checkbox"
            checked={profiler.enabled}
            onChange={(e) => updateProfiler({ enabled: e.target.checked })}
            className="mt-0.5 accent-emerald-500"
          />
          <span>
            <span className="block text-xs font-medium text-slate-200">
              Compile Adreno Vulkan Frame Profiler Into Android Binary
            </span>
            <span className="block text-[11px] text-slate-400 mt-0.5">
              Exports timestamped draw-call and render-pass JSON captures pullable via ADB and inspectable in this tab.
            </span>
          </span>
        </label>

        {profiler.enabled && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block">
                <span className="block text-xs font-medium text-slate-300 mb-1.5">
                  JSON Frame Capture Trigger
                </span>
                <select
                  value={profiler.triggerMode}
                  onChange={(e) =>
                    updateProfiler({
                      triggerMode: e.target.value as ProfilerTriggerMode,
                    })
                  }
                  className="w-full px-3 py-2 text-sm bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
                >
                  <option value="frame-spike-auto">
                    Auto-Capture on GPU Frame Spike (&gt; Threshold ms)
                  </option>
                  <option value="periodic-interval">
                    Periodic Snapshot Every N Frames
                  </option>
                  <option value="manual-overlay">
                    Manual Capture via In-Game Pause Overlay
                  </option>
                </select>
              </label>

              {profiler.triggerMode === 'periodic-interval' ? (
                <label className="block">
                  <span className="block text-xs font-medium text-slate-300 mb-1.5">
                    Periodic Snapshot Interval (Frames)
                  </span>
                  <input
                    type="number"
                    min={60}
                    max={3600}
                    step={60}
                    value={profiler.captureEveryNFrames}
                    onChange={(e) =>
                      updateProfiler({
                        captureEveryNFrames: Math.max(
                          60,
                          Math.min(3600, Number(e.target.value) || 600),
                        ),
                      })
                    }
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100"
                  />
                </label>
              ) : (
                <label className="block">
                  <span className="block text-xs font-medium text-slate-300 mb-1.5">
                    Frame Spike Capture Threshold (ms)
                  </span>
                  <input
                    type="number"
                    min={10}
                    max={100}
                    step={0.5}
                    disabled={profiler.triggerMode === 'manual-overlay'}
                    value={profiler.spikeThresholdMs}
                    onChange={(e) =>
                      updateProfiler({
                        spikeThresholdMs: Math.max(
                          10,
                          Math.min(100, Number(e.target.value) || 22),
                        ),
                      })
                    }
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100 disabled:opacity-45"
                  />
                </label>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
                <input
                  type="checkbox"
                  checked={profiler.enableTimestampQueries}
                  onChange={(e) =>
                    updateProfiler({ enableTimestampQueries: e.target.checked })
                  }
                  className="mt-0.5 accent-emerald-500"
                />
                <span>
                  <span className="block text-xs font-medium text-slate-200">
                    VkQueryPool Timestamps
                  </span>
                  <span className="block text-[11px] text-slate-400 mt-0.5">
                    Per-pass GPU nanosecond deltas
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
                <input
                  type="checkbox"
                  checked={profiler.enablePipelineStats}
                  onChange={(e) =>
                    updateProfiler({ enablePipelineStats: e.target.checked })
                  }
                  className="mt-0.5 accent-emerald-500"
                />
                <span>
                  <span className="block text-xs font-medium text-slate-200">
                    Pipeline Statistics
                  </span>
                  <span className="block text-[11px] text-slate-400 mt-0.5">
                    IA vertices, primitives &amp; VS/FS ops
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
                <input
                  type="checkbox"
                  checked={profiler.enableDebugUtilsLabels}
                  onChange={(e) =>
                    updateProfiler({ enableDebugUtilsLabels: e.target.checked })
                  }
                  className="mt-0.5 accent-emerald-500"
                />
                <span>
                  <span className="block text-xs font-medium text-slate-200">
                    VK_EXT_debug_utils Labels
                  </span>
                  <span className="block text-[11px] text-slate-400 mt-0.5">
                    Tags Xenos pass names in RenderDoc
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
                <input
                  type="checkbox"
                  checked={profiler.trackAdrenoGmemBinning}
                  onChange={(e) =>
                    updateProfiler({ trackAdrenoGmemBinning: e.target.checked })
                  }
                  className="mt-0.5 accent-emerald-500"
                />
                <span>
                  <span className="block text-xs font-medium text-slate-200">
                    GMEM Binning Telemetry
                  </span>
                  <span className="block text-[11px] text-slate-400 mt-0.5">
                    Flags SysMem fallback passes
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
                <input
                  type="checkbox"
                  checked={profiler.monitorShaderStalls}
                  onChange={(e) =>
                    updateProfiler({ monitorShaderStalls: e.target.checked })
                  }
                  className="mt-0.5 accent-emerald-500"
                />
                <span>
                  <span className="block text-xs font-medium text-slate-200">
                    Shader Stall Counters
                  </span>
                  <span className="block text-[11px] text-slate-400 mt-0.5">
                    SP texture fetch &amp; GPR wave occupancy
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-md border border-slate-800 bg-[#0B0F17] cursor-pointer">
                <input
                  type="checkbox"
                  checked={profiler.monitorMemoryBandwidth}
                  onChange={(e) =>
                    updateProfiler({ monitorMemoryBandwidth: e.target.checked })
                  }
                  className="mt-0.5 accent-emerald-500"
                />
                <span>
                  <span className="block text-xs font-medium text-slate-200">
                    AXI / LPDDR Bandwidth
                  </span>
                  <span className="block text-[11px] text-slate-400 mt-0.5">
                    Read/write GB/s &amp; L1 tex hit counters
                  </span>
                </span>
              </label>
            </div>
          </div>
        )}
      </div>

      {/* Bottleneck Diagnostics & Next Stage */}
      <div className="rounded-lg border border-slate-800 bg-[#111827] p-5 space-y-3">
        <h2 className="text-sm font-semibold text-slate-100">
          Adreno Architecture Bottleneck Analysis
        </h2>
        <div className="space-y-2.5">
          {analysis.bottlenecks.map((item, idx) => (
            <div
              key={idx}
              className="p-3 rounded-md border border-slate-800 bg-[#0B0F17] text-xs"
            >
              <div
                className={`font-medium ${
                  item.severity === 'warn' ? 'text-amber-300' : 'text-emerald-300'
                }`}
              >
                {item.title}
              </div>
              <p className="text-slate-400 mt-1">{item.detail}</p>
            </div>
          ))}
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="button"
            onClick={onNextStage}
            className="px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 hover:bg-emerald-400 rounded-md transition-colors cursor-pointer"
          >
            Continue to Touch &amp; Perf HUD
          </button>
        </div>
      </div>
    </div>
  );
}
