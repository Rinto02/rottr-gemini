import {
  BinaryInspectionResult,
  IsoFormatType,
  XexOptionalHeaderEntry,
} from '../types/porting';

const XBOX_MEDIA_MAGIC = 'MICROSOFT*XBOX*MEDIA';

const ISO_PROBE_CANDIDATES: { offset: number; format: IsoFormatType; label: string }[] = [
  { offset: 0x10000, format: 'trimmed-xiso', label: 'Trimmed XISO (Sector 32)' },
  { offset: 0x2090000, format: 'xgd3', label: 'XGD3 Full Dump (0x2090000)' },
  { offset: 0x2080000, format: 'xgd3', label: 'XGD3 Variant (0x2080000)' },
  { offset: 0xFDA0000, format: 'xgd2', label: 'XGD2 Full Dump (0xFDA0000)' },
];

const PUBLISHER_MAP: Record<string, string> = {
  '4D53': 'MS (Microsoft Game Studios)',
  '4541': 'EA (Electronic Arts)',
  '4156': 'AV (Activision)',
  '5454': 'TT (Take-Two / Rockstar)',
  '5553': 'US (Ubisoft)',
  '4343': 'CC (Capcom)',
  '4253': 'BS (Bethesda)',
  '5345': 'SE (Sega)',
  '5351': 'SQ (Square Enix)',
  '4E4D': 'NM (Bandai Namco)',
  '4B4E': 'KN (Konami)',
  '5752': 'WR (Warner Bros.)',
};

const XEX_OPTIONAL_HEADER_NAMES: Record<number, string> = {
  0x000002ff: 'Resource Info',
  0x000003ff: 'Base File Format',
  0x00010100: 'Image Base Address',
  0x00010200: 'Entry Point',
  0x00018002: 'Original PE Name',
  0x00020104: 'Default Stack Size',
  0x00020200: 'Default Heap Size',
  0x00030000: 'System Flags',
  0x00040006: 'Execution Info (Title ID)',
  0x00040310: 'Game Ratings',
  0x00040404: 'LAN Key',
  0x00040605: 'Multidisc Media IDs',
};

function toHex32(val: number): string {
  return (val >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

function formatHexPreview(bytes: Uint8Array, baseOffset = 0, maxRows = 12): { offset: string; bytes: string; ascii: string }[] {
  const rows: { offset: string; bytes: string; ascii: string }[] = [];
  const limit = Math.min(bytes.length, maxRows * 16);
  for (let i = 0; i < limit; i += 16) {
    const slice = bytes.slice(i, i + 16);
    const hexParts: string[] = [];
    let ascii = '';
    for (let j = 0; j < 16; j++) {
      if (j < slice.length) {
        const b = slice[j];
        hexParts.push(b.toString(16).toUpperCase().padStart(2, '0'));
        ascii += b >= 32 && b <= 126 ? String.fromCharCode(b) : '.';
      } else {
        hexParts.push('  ');
        ascii += ' ';
      }
    }
    rows.push({
      offset: `0x${(baseOffset + i).toString(16).toUpperCase().padStart(8, '0')}`,
      bytes: `${hexParts.slice(0, 8).join(' ')}  ${hexParts.slice(8).join(' ')}`,
      ascii,
    });
  }
  return rows;
}

function decodePublisher(titleIdHex: string): string {
  const prefix = titleIdHex.slice(0, 4).toUpperCase();
  if (PUBLISHER_MAP[prefix]) {
    return PUBLISHER_MAP[prefix];
  }
  const c1 = parseInt(prefix.slice(0, 2), 16);
  const c2 = parseInt(prefix.slice(2, 4), 16);
  const a1 = c1 >= 32 && c1 <= 126 ? String.fromCharCode(c1) : '?';
  const a2 = c2 >= 32 && c2 <= 126 ? String.fromCharCode(c2) : '?';
  return `${a1}${a2} (0x${prefix})`;
}

function decodeModuleFlags(flags: number): string[] {
  const result: string[] = [];
  if (flags & 0x00000001) result.push('Title Module');
  if (flags & 0x00000002) result.push('Exports to Title');
  if (flags & 0x00000004) result.push('System Debugger');
  if (flags & 0x00000008) result.push('DLL Module');
  if (flags & 0x00000010) result.push('Module Patch');
  if (flags & 0x00000020) result.push('Patch Full');
  if (flags & 0x00000040) result.push('Patch Delta');
  if (flags & 0x00000080) result.push('User Mode');
  if (result.length === 0) result.push('Standard Executable');
  return result;
}

function decodeVersionWord(v: number): string {
  const major = (v >>> 28) & 0xf;
  const minor = (v >>> 24) & 0xf;
  const build = (v >>> 8) & 0xffff;
  const qfe = v & 0xff;
  return `${major}.${minor}.${build}.${qfe}`;
}

function filetimeToIsoDate(low: number, high: number): string {
  const ticks = (BigInt(high >>> 0) << 32n) | BigInt(low >>> 0);
  if (ticks === 0n) return 'Unspecified';
  const epochDiff = 116444736000000000n;
  if (ticks < epochDiff) return 'Unspecified';
  const ms = Number((ticks - epochDiff) / 10000n);
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return 'Unspecified';
  return d.toISOString().slice(0, 19).replace('T', ' ') + ' UTC';
}

function readAscii(bytes: Uint8Array, start: number, len: number): string {
  let out = '';
  for (let i = 0; i < len && start + i < bytes.length; i++) {
    const c = bytes[start + i];
    if (c === 0) break;
    out += c >= 32 && c <= 126 ? String.fromCharCode(c) : '';
  }
  return out;
}

function parseXdvdfsDirectory(buffer: Uint8Array): string[] {
  const entries: string[] = [];
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const queue: number[] = [0];
  const visited = new Set<number>();

  while (queue.length > 0 && entries.length < 32) {
    const byteOff = queue.shift()!;
    if (visited.has(byteOff) || byteOff + 14 > buffer.length) continue;
    visited.add(byteOff);

    const leftChild = view.getUint16(byteOff, true);
    const rightChild = view.getUint16(byteOff + 2, true);
    const startSector = view.getUint32(byteOff + 4, true);
    const fileSize = view.getUint32(byteOff + 8, true);
    const attrs = buffer[byteOff + 12];
    const nameLen = buffer[byteOff + 13];

    if (nameLen > 0 && byteOff + 14 + nameLen <= buffer.length) {
      const name = readAscii(buffer, byteOff + 14, nameLen);
      if (name) {
        const isDir = (attrs & 0x10) !== 0;
        const sizeLabel = isDir ? '<DIR>' : `${(fileSize / 1024).toFixed(1)} KB`;
        if (startSector >= 0) {
          entries.push(`${name} (${sizeLabel})`);
        }
      }
    }

    if (leftChild !== 0xffff && leftChild !== 0) queue.push(leftChild * 4);
    if (rightChild !== 0xffff && rightChild !== 0) queue.push(rightChild * 4);
  }
  return entries;
}

export function parseXex2Buffer(bytes: Uint8Array, fileName: string, totalSize: number): BinaryInspectionResult {
  if (bytes.length < 24) {
    return {
      kind: 'unknown',
      fileName,
      fileSizeBytes: totalSize,
      valid: false,
      summary: 'File is smaller than the 24-byte XEX2 base header.',
      errors: ['Expected at least 24 bytes for XEX2 header inspection.'],
      hexPreview: formatHexPreview(bytes),
    };
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magicWord = view.getUint32(0, false);
  const magicAscii = readAscii(bytes, 0, 4);

  if (magicWord !== 0x58455832) {
    return {
      kind: 'unknown',
      fileName,
      fileSizeBytes: totalSize,
      valid: false,
      summary: `Invalid XEX2 magic (found 0x${toHex32(magicWord)}, expected 0x58455832 "XEX2").`,
      errors: ['Header magic mismatch. Ensure the executable is an Xbox 360 XEX2 binary.'],
      hexPreview: formatHexPreview(bytes),
    };
  }

  const moduleFlags = view.getUint32(0x04, false);
  const peOffset = view.getUint32(0x08, false);
  const securityOffset = view.getUint32(0x10, false);
  const optionalHeaderCount = view.getUint32(0x14, false);

  let titleId = '00000000';
  let mediaId = '00000000';
  let saveGameId = '00000000';
  let version = '1.0.0.0';
  let baseVersion = '1.0.0.0';
  let discNumber = 1;
  let discCount = 1;
  let entryPointHex = '0x82000000';
  let imageBaseHex = '0x82000000';
  let stackSizeBytes = 262144;
  let heapSizeBytes = 536870912;
  let originalPeName: string | undefined;
  const optionalHeaders: XexOptionalHeaderEntry[] = [];

  const safeCount = Math.min(optionalHeaderCount, 64);
  for (let i = 0; i < safeCount; i++) {
    const entryOffset = 0x18 + i * 8;
    if (entryOffset + 8 > bytes.length) break;
    const key = view.getUint32(entryOffset, false);
    const dataOrOffset = view.getUint32(entryOffset + 4, false);

    optionalHeaders.push({
      keyHex: `0x${toHex32(key)}`,
      name: XEX_OPTIONAL_HEADER_NAMES[key] || 'Optional Header',
      rawValueHex: `0x${toHex32(dataOrOffset)}`,
    });

    if (key === 0x00010100) {
      imageBaseHex = `0x${toHex32(dataOrOffset)}`;
    } else if (key === 0x00010200) {
      entryPointHex = `0x${toHex32(dataOrOffset)}`;
    } else if (key === 0x00020104) {
      stackSizeBytes = dataOrOffset;
    } else if (key === 0x00020200) {
      heapSizeBytes = dataOrOffset;
    } else if (key === 0x00018002 && dataOrOffset + 4 < bytes.length) {
      const strLen = view.getUint32(dataOrOffset, false);
      if (strLen > 0 && strLen < 256 && dataOrOffset + 4 + strLen <= bytes.length) {
        originalPeName = readAscii(bytes, dataOrOffset + 4, strLen);
      }
    } else if (key === 0x00040006 && dataOrOffset + 0x18 <= bytes.length) {
      mediaId = toHex32(view.getUint32(dataOrOffset + 0x00, false));
      version = decodeVersionWord(view.getUint32(dataOrOffset + 0x04, false));
      baseVersion = decodeVersionWord(view.getUint32(dataOrOffset + 0x08, false));
      titleId = toHex32(view.getUint32(dataOrOffset + 0x0c, false));
      discNumber = bytes[dataOrOffset + 0x12] || 1;
      discCount = bytes[dataOrOffset + 0x13] || 1;
      saveGameId = toHex32(view.getUint32(dataOrOffset + 0x14, false));
    }
  }

  return {
    kind: 'xex2',
    fileName,
    fileSizeBytes: totalSize,
    valid: true,
    summary: `Valid Xbox 360 XEX2 binary · Title ID ${titleId} · ${optionalHeaderCount} optional headers decoded.`,
    errors: [],
    hexPreview: formatHexPreview(bytes, 0, 10),
    xexDetails: {
      magic: magicAscii,
      moduleFlagsHex: `0x${toHex32(moduleFlags)}`,
      decodedFlags: decodeModuleFlags(moduleFlags),
      peOffsetHex: `0x${toHex32(peOffset)}`,
      securityOffsetHex: `0x${toHex32(securityOffset)}`,
      optionalHeaderCount,
      titleId,
      publisherCode: decodePublisher(titleId),
      mediaId,
      saveGameId,
      version,
      baseVersion,
      entryPointHex,
      imageBaseHex,
      stackSizeBytes,
      heapSizeBytes,
      discNumber,
      discCount,
      originalPeName,
      optionalHeaders,
    },
  };
}

export async function inspectXboxBinaryFile(file: File): Promise<BinaryInspectionResult> {
  const lower = file.name.toLowerCase();

  // Direct XEX check first (even if file isn't named .xex)
  if (lower.endsWith('.xex') || file.size < 64 * 1024 * 1024) {
    const headBuf = new Uint8Array(await file.slice(0, Math.min(file.size, 65536)).arrayBuffer());
    if (headBuf.length >= 4 && readAscii(headBuf, 0, 4) === 'XEX2') {
      return parseXex2Buffer(headBuf, file.name, file.size);
    }
    if (lower.endsWith('.xex')) {
      return parseXex2Buffer(headBuf, file.name, file.size);
    }
  }

  // ISO / XDVDFS targeted offset probe (zero full-file memory allocation)
  for (const probe of ISO_PROBE_CANDIDATES) {
    if (file.size < probe.offset + 2048) continue;
    const sector = new Uint8Array(await file.slice(probe.offset, probe.offset + 2048).arrayBuffer());
    const signature = readAscii(sector, 0, 20);
    if (signature === XBOX_MEDIA_MAGIC) {
      const view = new DataView(sector.buffer, sector.byteOffset, sector.byteLength);
      const rootSector = view.getUint32(20, true);
      const rootSize = view.getUint32(24, true);
      const ftLow = view.getUint32(28, true);
      const ftHigh = view.getUint32(32, true);
      const masteringDate = filetimeToIsoDate(ftLow, ftHigh);

      // Partition base starts 32 sectors (0x10000) before the XDVDFS volume descriptor
      const partitionBase = probe.offset - 0x10000;
      const rootOffset = partitionBase + rootSector * 2048;
      let discoveredEntries: string[] = [];
      if (rootSize > 0 && rootOffset + Math.min(rootSize, 65536) <= file.size) {
        const dirBuf = new Uint8Array(
          await file.slice(rootOffset, rootOffset + Math.min(rootSize, 65536)).arrayBuffer(),
        );
        discoveredEntries = parseXdvdfsDirectory(dirBuf);
      }

      return {
        kind: 'iso',
        fileName: file.name,
        fileSizeBytes: file.size,
        valid: true,
        summary: `Detected ${probe.label} · XDVDFS signature verified at 0x${probe.offset.toString(16).toUpperCase()}.`,
        errors: [],
        hexPreview: formatHexPreview(sector, probe.offset, 8),
        isoDetails: {
          format: probe.format,
          partitionOffsetHex: `0x${partitionBase.toString(16).toUpperCase()}`,
          rootSector,
          rootSize,
          masteringDate,
          discoveredEntries,
        },
      };
    }
  }

  const fallbackBytes = new Uint8Array(await file.slice(0, Math.min(file.size, 256)).arrayBuffer());
  return {
    kind: 'unknown',
    fileName: file.name,
    fileSizeBytes: file.size,
    valid: false,
    summary: 'No XEX2 header or Xbox 360 XDVDFS partition signature found at standard offsets.',
    errors: [
      'Checked offset 0x00 for XEX2 and offsets 0x10000 / 0x2080000 / 0x2090000 / 0xFDA0000 for MICROSOFT*XBOX*MEDIA.',
      'If this is an encrypted GOD container or STFS package, extract default.xex first or enter metadata manually.',
    ],
    hexPreview: formatHexPreview(fallbackBytes, 0, 8),
  };
}

export function buildSampleXexInspection(): BinaryInspectionResult {
  const buf = new Uint8Array(256);
  const view = new DataView(buf.buffer);
  // "XEX2"
  buf.set([0x58, 0x45, 0x58, 0x32], 0);
  view.setUint32(0x04, 0x00000001, false); // Title Module
  view.setUint32(0x08, 0x00001000, false); // PE Offset
  view.setUint32(0x10, 0x00000200, false); // Security Offset
  view.setUint32(0x14, 5, false); // 5 Optional headers

  // Optional header entries starting at 0x18
  const headers: [number, number][] = [
    [0x00010100, 0x82000000], // Image Base
    [0x00010200, 0x82040000], // Entry Point
    [0x00020104, 0x00040000], // 256 KB stack
    [0x00020200, 0x20000000], // 512 MB heap
    [0x00040006, 0x00000080], // Execution Info at 0x80
  ];
  headers.forEach(([k, v], idx) => {
    view.setUint32(0x18 + idx * 8, k, false);
    view.setUint32(0x18 + idx * 8 + 4, v, false);
  });

  // Execution info block at 0x80
  view.setUint32(0x80 + 0x00, 0x7a3e10b4, false); // Media ID
  view.setUint32(0x80 + 0x04, 0x10000000, false); // Version 1.0.0.0
  view.setUint32(0x80 + 0x08, 0x10000000, false); // Base Version
  view.setUint32(0x80 + 0x0c, 0x4d53085b, false); // Title ID 4D53085B ("MS...")
  buf[0x80 + 0x10] = 0x01;
  buf[0x80 + 0x11] = 0x00;
  buf[0x80 + 0x12] = 0x01; // Disc 1
  buf[0x80 + 0x13] = 0x01; // Of 1
  view.setUint32(0x80 + 0x14, 0x4d53085b, false); // Save ID

  return parseXex2Buffer(buf, 'sample_default.xex', 4_825_088);
}
