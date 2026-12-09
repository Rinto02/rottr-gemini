import { AlertTriangle, CheckCircle2, FileSearch, Upload } from 'lucide-react';
import { ChangeEvent, DragEvent, useState } from 'react';
import { BinaryInspectionResult, IsoFormatType, PortProfile } from '../../types/porting';
import { buildSampleXexInspection, inspectXboxBinaryFile } from '../../utils/binaryParser';

interface InspectorStageProps {
  profile: PortProfile;
  inspection: BinaryInspectionResult | null;
  onInspectionChange: (res: BinaryInspectionResult) => void;
  onUpdateProfile: (updater: (prev: PortProfile) => PortProfile) => void;
  onNextStage: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function InspectorStage({
  profile,
  inspection,
  onInspectionChange,
  onUpdateProfile,
  onNextStage,
}: InspectorStageProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [isScanning, setIsScanning] = useState(false);

  async function processFile(file: File) {
    setIsScanning(true);
    try {
      const result = await inspectXboxBinaryFile(file);
      onInspectionChange(result);

      if (result.valid && result.xexDetails) {
        const x = result.xexDetails;
        const baseName = file.name.replace(/\.xex$/i, '').replace(/[^a-zA-Z0-9]+/g, '_');
        onUpdateProfile((prev) => ({
          ...prev,
          titleId: x.titleId,
          mediaId: x.mediaId,
          publisherCode: x.publisherCode,
          version: x.version,
          discNumber: x.discNumber,
          discCount: x.discCount,
          isoFormat: 'extracted-xex',
          recomp: {
            ...prev.recomp,
            xexPath: `extracted/${file.name}`,
            entryPointOverride: x.entryPointHex,
            imageBaseHex: x.imageBaseHex,
            stackSizeKb: Math.max(64, Math.round(x.stackSizeBytes / 1024)),
            heapSizeMb: Math.max(128, Math.round(x.heapSizeBytes / (1024 * 1024))),
          },
          hostNdk: {
            ...prev.hostNdk,
            isoFileName: prev.hostNdk.isoFileName || `${baseName}.iso`,
          },
        }));
      } else if (result.valid && result.isoDetails) {
        const iso = result.isoDetails;
        const cleanBase = file.name.replace(/\.iso$/i, '');
        const slug = cleanBase.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'x360_port';
        onUpdateProfile((prev) => ({
          ...prev,
          name: cleanBase,
          slug,
          packageName: `org.rexglue.ports.${slug.replace(/[^a-z0-9]/g, '')}`,
          isoFormat: iso.format,
          hostNdk: {
            ...prev.hostNdk,
            isoFileName: file.name,
          },
        }));
      }
    } finally {
      setIsScanning(false);
    }
  }

  function handleFileInput(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) {
      void processFile(file);
    }
  }

  function handleDrop(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processFile(file);
    }
  }

  function handleLoadSample() {
    const sample = buildSampleXexInspection();
    onInspectionChange(sample);
    if (sample.xexDetails) {
      onUpdateProfile((prev) => ({
        ...prev,
        titleId: sample.xexDetails!.titleId,
        mediaId: sample.xexDetails!.mediaId,
        publisherCode: sample.xexDetails!.publisherCode,
        version: sample.xexDetails!.version,
        recomp: {
          ...prev.recomp,
          entryPointOverride: sample.xexDetails!.entryPointHex,
          imageBaseHex: sample.xexDetails!.imageBaseHex,
        },
      }));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800/80 pb-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-100">
            01. Xbox 360 ISO & XEX2 Binary Inspector
          </h1>
          <p className="text-sm text-slate-400 mt-1 max-w-2xl">
            Inspect a local Xbox 360 disc image or extracted executable using targeted byte-slice reads, or configure your game identity manually below.
          </p>
        </div>

        <button
          type="button"
          onClick={handleLoadSample}
          className="px-3.5 py-2 text-xs font-medium text-slate-200 bg-[#161E2E] hover:bg-slate-800 border border-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Load Sample XEX2 Header
        </button>
      </div>

      {/* Dropzone */}
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`block rounded-lg border border-dashed p-6 transition-colors cursor-pointer ${
          isDragging
            ? 'border-emerald-400 bg-emerald-500/10'
            : 'border-slate-700 bg-[#111827] hover:border-slate-500'
        }`}
      >
        <input
          type="file"
          accept=".iso,.xex"
          onChange={handleFileInput}
          className="sr-only"
        />
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="p-2.5 rounded-md bg-[#161E2E] border border-slate-700/80 text-emerald-400 shrink-0">
              {isScanning ? (
                <FileSearch className="w-5 h-5" aria-hidden="true" />
              ) : (
                <Upload className="w-5 h-5" aria-hidden="true" />
              )}
            </div>
            <div>
              <div className="text-sm font-medium text-slate-100">
                {isScanning
                  ? 'Scanning Xbox 360 binary offsets...'
                  : 'Drop an Xbox 360 .iso or default.xex file to inspect'}
              </div>
              <div className="text-xs text-slate-400 mt-1">
                Zero-upload browser inspection via File.slice(). Probes XISO (0x10000), XGD3 (0x2090000), XGD2 (0xFDA0000), and Big-Endian XEX2 headers.
              </div>
            </div>
          </div>
          <span className="px-3.5 py-2 text-xs font-medium text-slate-100 bg-slate-800 border border-slate-700 rounded-md whitespace-nowrap shrink-0">
            Browse File
          </span>
        </div>
      </label>

      {/* Inspection Output */}
      {inspection && (
        <div className="rounded-lg border border-slate-800 bg-[#111827] overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-[#161E2E]">
            <div className="flex items-center gap-2.5 min-w-0">
              {inspection.valid ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
              )}
              <span className="text-sm font-medium text-slate-100 truncate">
                {inspection.fileName}
              </span>
            </div>
            <div className="text-xs font-mono text-slate-400 tabular-nums">
              {formatBytes(inspection.fileSizeBytes)} · {inspection.kind.toUpperCase()}
            </div>
          </div>

          <div className="p-4 space-y-4">
            <p className="text-xs text-slate-300">{inspection.summary}</p>

            {inspection.errors.length > 0 && (
              <ul className="space-y-1 text-xs text-amber-300 bg-amber-950/30 border border-amber-800/50 rounded-md p-3">
                {inspection.errors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            )}

            {inspection.xexDetails && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                <div>
                  <div className="text-xs text-slate-400">Title ID</div>
                  <div className="text-sm font-mono font-semibold text-emerald-400 tabular-nums mt-0.5">
                    {inspection.xexDetails.titleId}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">Media ID</div>
                  <div className="text-sm font-mono text-slate-200 tabular-nums mt-0.5">
                    {inspection.xexDetails.mediaId}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">Entry Point</div>
                  <div className="text-sm font-mono text-slate-200 tabular-nums mt-0.5">
                    {inspection.xexDetails.entryPointHex}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">Publisher</div>
                  <div className="text-sm text-slate-200 truncate mt-0.5">
                    {inspection.xexDetails.publisherCode}
                  </div>
                </div>
              </div>
            )}

            {inspection.isoDetails && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <div className="text-xs text-slate-400">Disc Layout</div>
                    <div className="text-sm font-mono font-semibold text-emerald-400 mt-0.5">
                      {inspection.isoDetails.format.toUpperCase()}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Partition Base</div>
                    <div className="text-sm font-mono text-slate-200 tabular-nums mt-0.5">
                      {inspection.isoDetails.partitionOffsetHex}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Root Sector</div>
                    <div className="text-sm font-mono text-slate-200 tabular-nums mt-0.5">
                      {inspection.isoDetails.rootSector}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Mastering Time</div>
                    <div className="text-xs font-mono text-slate-300 tabular-nums mt-1">
                      {inspection.isoDetails.masteringDate}
                    </div>
                  </div>
                </div>

                {inspection.isoDetails.discoveredEntries.length > 0 && (
                  <div>
                    <div className="text-xs text-slate-400 mb-1.5">Root XDVDFS Entries</div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-mono text-slate-300 bg-[#0B0F17] border border-slate-800 rounded-md p-2.5">
                      {inspection.isoDetails.discoveredEntries.map((entry, idx) => (
                        <span key={idx}>{entry}</span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Hex Slice Preview */}
            {inspection.hexPreview.length > 0 && (
              <div>
                <div className="text-xs text-slate-400 mb-1.5">Raw Header Hex Slice</div>
                <div className="overflow-x-auto bg-[#090D14] border border-slate-800 rounded-md p-3 font-mono text-[11px] leading-5 text-slate-300 tabular-nums">
                  {inspection.hexPreview.map((row) => (
                    <div key={row.offset} className="whitespace-pre">
                      <span className="text-slate-500">{row.offset}</span>
                      {'  '}
                      <span className="text-slate-200">{row.bytes}</span>
                      {'  '}
                      <span className="text-emerald-400/90">{row.ascii}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Manual / Decoded Game Identity Form */}
      <div className="rounded-lg border border-slate-800 bg-[#111827] p-5 space-y-4">
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <h2 className="text-sm font-semibold text-slate-100">
            Target Title & Android Package Identity
          </h2>
          <span className="text-xs font-mono text-slate-400 tabular-nums">
            {profile.titleId} · {profile.isoFormat}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block">
            <span className="block text-xs font-medium text-slate-300 mb-1.5">
              Game Display Name
            </span>
            <input
              type="text"
              value={profile.name}
              onChange={(e) =>
                onUpdateProfile((prev) => ({ ...prev, name: e.target.value }))
              }
              className="w-full px-3 py-2 text-sm bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-emerald-500"
            />
          </label>

          <label className="block">
            <span className="block text-xs font-medium text-slate-300 mb-1.5">
              CMake Target & Library Slug
            </span>
            <input
              type="text"
              value={profile.slug}
              onChange={(e) => {
                const clean = e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_');
                onUpdateProfile((prev) => ({ ...prev, slug: clean }));
              }}
              className="w-full px-3 py-2 text-sm font-mono bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-emerald-500"
            />
          </label>

          <label className="block">
            <span className="block text-xs font-medium text-slate-300 mb-1.5">
              Android Application Package
            </span>
            <input
              type="text"
              value={profile.packageName}
              onChange={(e) =>
                onUpdateProfile((prev) => ({ ...prev, packageName: e.target.value }))
              }
              className="w-full px-3 py-2 text-sm font-mono bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-emerald-500"
            />
          </label>

          <label className="block">
            <span className="block text-xs font-medium text-slate-300 mb-1.5">
              Source Media Container Format
            </span>
            <select
              value={profile.isoFormat}
              onChange={(e) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  isoFormat: e.target.value as IsoFormatType,
                }))
              }
              className="w-full px-3 py-2 text-sm bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-emerald-500"
            >
              <option value="xgd3">XGD3 Full Disc ISO (0x2090000)</option>
              <option value="xgd2">XGD2 Dual-Layer ISO (0xFDA0000)</option>
              <option value="trimmed-xiso">Trimmed XISO (0x10000)</option>
              <option value="extracted-xex">Pre-Extracted Directory (default.xex)</option>
            </select>
          </label>

          <label className="block">
            <span className="block text-xs font-medium text-slate-300 mb-1.5">
              Xbox 360 Title ID (Hex)
            </span>
            <input
              type="text"
              maxLength={8}
              value={profile.titleId}
              onChange={(e) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  titleId: e.target.value.toUpperCase().replace(/[^0-9A-F]/g, ''),
                }))
              }
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0B0F17] border border-slate-700 rounded-md text-emerald-400 focus:outline-none focus:border-emerald-500"
            />
          </label>

          <label className="block">
            <span className="block text-xs font-medium text-slate-300 mb-1.5">
              Media ID (Hex)
            </span>
            <input
              type="text"
              maxLength={8}
              value={profile.mediaId}
              onChange={(e) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  mediaId: e.target.value.toUpperCase().replace(/[^0-9A-F]/g, ''),
                }))
              }
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0B0F17] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-emerald-500"
            />
          </label>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="button"
            onClick={onNextStage}
            className="px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 hover:bg-emerald-400 rounded-md transition-colors cursor-pointer"
          >
            Continue to ReXGlue Manifest
          </button>
        </div>
      </div>
    </div>
  );
}
