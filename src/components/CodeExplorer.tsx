import { Check, Copy, Download, FileCode2 } from 'lucide-react';
import { useState } from 'react';
import { GeneratedFile } from '../types/porting';
import { downloadSingleGeneratedFile } from '../utils/zipExporter';

interface CodeExplorerProps {
  files: GeneratedFile[];
  selectedPath: string;
  onSelectPath: (path: string) => void;
}

export function CodeExplorer({
  files,
  selectedPath,
  onSelectPath,
}: CodeExplorerProps) {
  const [copied, setCopied] = useState(false);

  const activeFile = files.find((f) => f.path === selectedPath) || files[0];
  if (!activeFile) return null;

  const lines = activeFile.content.split('\n');

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section
      aria-label="Generated project files"
      className="flex flex-col h-full bg-[#0D131F] border border-slate-800/90 rounded-lg overflow-hidden"
    >
      {/* File Tabs */}
      <div className="border-b border-slate-800/90 bg-[#0B0F17] px-3 pt-2.5 flex items-center gap-1 overflow-x-auto">
        {files.map((file) => {
          const shortName = file.path.split('/').pop() || file.path;
          const isSelected = file.path === activeFile.path;
          return (
            <button
              key={file.path}
              type="button"
              onClick={() => onSelectPath(file.path)}
              title={file.path}
              className={`px-3 py-2 text-xs font-mono rounded-t-md border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isSelected
                  ? 'bg-[#0D131F] text-emerald-400 border-emerald-400 font-medium'
                  : 'text-slate-400 border-transparent hover:text-slate-200 hover:bg-slate-800/30'
              }`}
            >
              {shortName}
            </button>
          );
        })}
      </div>

      {/* Active File Header */}
      <div className="px-4 py-2.5 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3 bg-[#111827]">
        <div className="min-w-0 flex items-center gap-2">
          <FileCode2 className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <div className="text-xs font-mono text-slate-200 truncate">{activeFile.path}</div>
            <div className="text-xs text-slate-400 truncate">{activeFile.description}</div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? (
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

          <button
            type="button"
            onClick={() => downloadSingleGeneratedFile(activeFile)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Save File</span>
          </button>
        </div>
      </div>

      {/* Line-Numbered Code View */}
      <div className="flex-1 overflow-auto p-4 bg-[#090D14] font-mono text-xs leading-relaxed">
        <table className="w-full border-collapse">
          <tbody>
            {lines.map((line, idx) => (
              <tr key={idx} className="hover:bg-slate-800/30">
                <td className="select-none pr-4 text-right text-slate-600 tabular-nums align-top w-10">
                  {idx + 1}
                </td>
                <td className="text-slate-200 whitespace-pre align-top">{line || ' '}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
