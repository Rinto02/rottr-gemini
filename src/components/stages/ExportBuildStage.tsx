import { Check, Copy, Download, Terminal } from 'lucide-react';
import { useState } from 'react';
import { GeneratedFile, PortProfile } from '../../types/porting';

interface ExportBuildStageProps {
  profile: PortProfile;
  files: GeneratedFile[];
  onExportBundle: () => void;
  isExporting: boolean;
}

export function ExportBuildStage({
  profile,
  files,
  onExportBundle,
  isExporting,
}: ExportBuildStageProps) {
  const [copiedCmd, setCopiedCmd] = useState(false);

  const quickRunCmd = `unzip ${profile.slug}-android.zip -d ${profile.slug}-android && cd ${profile.slug}-android && chmod +x port.sh && ./port.sh /path/to/${profile.hostNdk.isoFileName}`;

  async function copyQuickCmd() {
    try {
      await navigator.clipboard.writeText(quickRunCmd);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1600);
    } catch {
      setCopiedCmd(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-800/80 pb-4">
        <h1 className="text-xl font-semibold text-slate-100">
          07. Build Bundle & Linux/WSL2 Execution Playbook
        </h1>
        <p className="text-sm text-slate-400 mt-1 max-w-2xl">
          Download the generated project bundle, extract it inside your Linux or WSL2 terminal, and run <span className="font-mono text-slate-300">port.sh</span> to lift PowerPC code, compile the ARM64 Vulkan library, and deploy to your Snapdragon device.
        </p>
      </div>

      {/* Primary Bundle Summary */}
      <div className="rounded-lg border border-slate-800 bg-[#111827] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              {profile.name}
            </h2>
            <div className="mt-1 text-xs font-mono text-slate-400 tabular-nums">
              Title ID {profile.titleId} · {profile.packageName} · NDK {profile.hostNdk.androidNdkVersion} · {profile.adreno.driverProfile}
            </div>
          </div>

          <button
            type="button"
            onClick={onExportBundle}
            disabled={isExporting}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-slate-950 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>{isExporting ? 'Generating ZIP...' : `Download ${profile.slug}-android.zip`}</span>
          </button>
        </div>

        {/* One-line WSL2 / Linux bootstrap command */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300">
              <Terminal className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              <span>Linux / WSL2 Build & Deploy Command</span>
            </span>
            <button
              type="button"
              onClick={copyQuickCmd}
              className="inline-flex items-center gap-1.5 text-xs text-slate-300 hover:text-white cursor-pointer"
            >
              {copiedCmd ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                  <span className="text-emerald-300">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copy Command</span>
                </>
              )}
            </button>
          </div>
          <pre className="p-3.5 rounded-md bg-[#090D14] border border-slate-800 font-mono text-xs text-emerald-300 overflow-x-auto">
            {quickRunCmd}
          </pre>
        </div>
      </div>

      {/* Generated Manifest Table */}
      <div className="rounded-lg border border-slate-800 bg-[#111827] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-800 bg-[#161E2E] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-100">
            Included Project Files ({files.length})
          </h2>
          <span className="text-xs font-mono text-slate-400">
            UNIX LF line endings · 0755 on port.sh
          </span>
        </div>

        <div className="divide-y divide-slate-800/80">
          {files.map((f) => (
            <div
              key={f.path}
              className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0">
                <div className="font-mono font-medium text-slate-100 truncate">
                  {f.path}
                </div>
                <div className="text-slate-400 mt-0.5">{f.description}</div>
              </div>
              <div className="font-mono text-slate-500 tabular-nums shrink-0">
                {f.content.split('\n').length} lines
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Checklist */}
      <div className="rounded-lg border border-slate-800 bg-[#111827] p-5 space-y-3">
        <h2 className="text-sm font-semibold text-slate-100">
          Pre-Flight Verification Notes
        </h2>
        <ol className="list-decimal list-inside space-y-2 text-xs text-slate-300 leading-relaxed">
          <li>
            Confirm <span className="font-mono text-slate-200">rexglue</span> and <span className="font-mono text-slate-200">extract-xiso</span> are built on your {profile.hostNdk.distro} host and exported in <span className="font-mono text-slate-200">$PATH</span>.
          </li>
          <li>
            Supply your own legally dumped Xbox 360 ISO or extracted <span className="font-mono text-slate-200">default.xex</span> plus any required Title Updates before invoking <span className="font-mono text-slate-200">rexglue codegen</span>.
          </li>
          <li>
            {profile.hostNdk.adbTargetMode === 'wireless'
              ? `Enable Wireless Debugging on your Snapdragon phone and verify adb connect ${profile.hostNdk.adbWirelessAddress} succeeds inside WSL2.`
              : 'Connect your Snapdragon phone over USB Debugging and verify adb devices lists your device.'}
          </li>
          <li>
            If shaders hit Adreno proprietary compiler quirks, keep <span className="font-mono text-slate-200">Mesa Turnip</span> selected in Stage 3 and place <span className="font-mono text-slate-200">libvulkan_freedreno.so</span> in your runtime driver loader path.
          </li>
          {profile.logging?.enabled !== false && (
            <li>
              Timestamped boot and diagnostic logs auto-save on device to{' '}
              <span className="font-mono text-slate-200">
                {profile.logging?.logDirPath || '/sdcard/rottr-logs'}
              </span>{' '}
              — retrieve them anytime with{' '}
              <span className="font-mono text-slate-200">
                adb pull {profile.logging?.logDirPath || '/sdcard/rottr-logs'}
              </span>
              .
            </li>
          )}
        </ol>
      </div>
    </div>
  );
}
