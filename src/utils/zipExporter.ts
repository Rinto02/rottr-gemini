import JSZip from 'jszip';
import { GeneratedFile } from '../types/porting';

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadProjectBundleZip(
  slug: string,
  files: GeneratedFile[],
): Promise<void> {
  const zip = new JSZip();
  const rootFolderName = `${slug || 'rexglue_port'}-android`;
  const root = zip.folder(rootFolderName);
  if (!root) return;

  for (const file of files) {
    const isExecutable = file.path.endsWith('.sh');
    root.file(file.path, file.content, {
      unixPermissions: isExecutable ? '755' : '644',
    });
  }

  const blob = await zip.generateAsync({
    type: 'blob',
    platform: 'UNIX',
  });
  triggerDownload(blob, `${rootFolderName}.zip`);
}

export function downloadSingleGeneratedFile(file: GeneratedFile): void {
  const baseName = file.path.split('/').pop() || 'file.txt';
  const blob = new Blob([file.content], { type: 'text/plain;charset=utf-8' });
  triggerDownload(blob, baseName);
}
