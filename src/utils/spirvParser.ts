export type ShaderKind = 'vertex' | 'fragment';

export interface SpirvInstruction {
  wordOffset: number;
  opcode: number;
  mnemonic: string;
  wordCount: number;
  operandsText: string;
  category: 'header' | 'type' | 'alu' | 'tex' | 'control' | 'memory' | 'other';
  fp16Eligible?: boolean;
  eliminatedByPass?: string;
}

export interface SpirvDisassembly {
  sourceName: string;
  shaderKind: ShaderKind;
  isUploadedBinary: boolean;
  magicHex: string;
  version: string;
  generatorName: string;
  boundIds: number;
  entryPoint: string;
  capabilities: string[];
  extensions: string[];
  xenosSourceExcerpt: string[];
  instructions: SpirvInstruction[];
  advisories: { severity: 'info' | 'warn'; title: string; detail: string }[];
}

export interface ShaderOptimizationStats {
  totalInstructions: number;
  optimizedInstructions: number;
  aluOps: number;
  texOps: number;
  memoryOps: number;
  fp16ConvertedOps: number;
  estimatedGprCount: number;
  occupancyClass: 'Full Wave (High Occupancy)' | 'Balanced Wave' | 'High Register Pressure';
  spirvOptArgs: string[];
}

import { ShaderOptConfig } from '../types/porting';

const SPIRV_MAGIC = 0x07230203;

const OPCODE_NAMES: Record<number, { name: string; cat: SpirvInstruction['category'] }> = {
  0: { name: 'OpNop', cat: 'other' },
  1: { name: 'OpUndef', cat: 'other' },
  3: { name: 'OpSource', cat: 'header' },
  5: { name: 'OpName', cat: 'header' },
  6: { name: 'OpMemberName', cat: 'header' },
  10: { name: 'OpExtension', cat: 'header' },
  11: { name: 'OpExtInstImport', cat: 'header' },
  12: { name: 'OpExtInst', cat: 'alu' },
  14: { name: 'OpMemoryModel', cat: 'header' },
  15: { name: 'OpEntryPoint', cat: 'header' },
  16: { name: 'OpExecutionMode', cat: 'header' },
  17: { name: 'OpCapability', cat: 'header' },
  19: { name: 'OpTypeVoid', cat: 'type' },
  20: { name: 'OpTypeBool', cat: 'type' },
  21: { name: 'OpTypeInt', cat: 'type' },
  22: { name: 'OpTypeFloat', cat: 'type' },
  23: { name: 'OpTypeVector', cat: 'type' },
  24: { name: 'OpTypeMatrix', cat: 'type' },
  25: { name: 'OpTypeImage', cat: 'type' },
  27: { name: 'OpTypeSampledImage', cat: 'type' },
  28: { name: 'OpTypeArray', cat: 'type' },
  30: { name: 'OpTypeStruct', cat: 'type' },
  32: { name: 'OpTypePointer', cat: 'type' },
  33: { name: 'OpTypeFunction', cat: 'type' },
  43: { name: 'OpConstant', cat: 'type' },
  44: { name: 'OpConstantComposite', cat: 'type' },
  54: { name: 'OpFunction', cat: 'control' },
  56: { name: 'OpFunctionEnd', cat: 'control' },
  59: { name: 'OpVariable', cat: 'memory' },
  61: { name: 'OpLoad', cat: 'memory' },
  62: { name: 'OpStore', cat: 'memory' },
  65: { name: 'OpAccessChain', cat: 'memory' },
  71: { name: 'OpDecorate', cat: 'header' },
  72: { name: 'OpMemberDecorate', cat: 'header' },
  79: { name: 'OpVectorShuffle', cat: 'alu' },
  80: { name: 'OpCompositeConstruct', cat: 'alu' },
  81: { name: 'OpCompositeExtract', cat: 'alu' },
  82: { name: 'OpCompositeInsert', cat: 'alu' },
  87: { name: 'OpImageSampleImplicitLod', cat: 'tex' },
  88: { name: 'OpImageSampleExplicitLod', cat: 'tex' },
  95: { name: 'OpImageFetch', cat: 'tex' },
  109: { name: 'OpConvertFToS', cat: 'alu' },
  111: { name: 'OpConvertSToF', cat: 'alu' },
  129: { name: 'OpFAdd', cat: 'alu' },
  131: { name: 'OpFSub', cat: 'alu' },
  133: { name: 'OpFMul', cat: 'alu' },
  136: { name: 'OpFDiv', cat: 'alu' },
  142: { name: 'OpVectorTimesScalar', cat: 'alu' },
  143: { name: 'OpMatrixTimesScalar', cat: 'alu' },
  144: { name: 'OpVectorTimesMatrix', cat: 'alu' },
  145: { name: 'OpMatrixTimesVector', cat: 'alu' },
  148: { name: 'OpDot', cat: 'alu' },
  180: { name: 'OpFOrdLessThan', cat: 'alu' },
  184: { name: 'OpFOrdGreaterThan', cat: 'alu' },
  245: { name: 'OpPhi', cat: 'control' },
  247: { name: 'OpLoopMerge', cat: 'control' },
  248: { name: 'OpLabel', cat: 'control' },
  249: { name: 'OpBranch', cat: 'control' },
  250: { name: 'OpBranchConditional', cat: 'control' },
  252: { name: 'OpKill', cat: 'control' },
  253: { name: 'OpReturn', cat: 'control' },
};

const CAPABILITY_NAMES: Record<number, string> = {
  0: 'Matrix',
  1: 'Shader',
  4: 'Tessellation',
  9: 'Float16',
  10: 'Float64',
  11: 'Int64',
  22: 'Int16',
  4433: 'StorageBuffer16BitAccess',
  4434: 'UniformAndStorageBuffer16BitAccess',
  61: 'GroupNonUniform',
  64: 'GroupNonUniformBallot',
};

const EXEC_MODEL_KIND: Record<number, ShaderKind> = {
  0: 'vertex',
  4: 'fragment',
};

function readSpirvString(words: Uint32Array, startIdx: number, maxWords: number): { text: string; nextIdx: number } {
  let out = '';
  let idx = startIdx;
  while (idx < startIdx + maxWords && idx < words.length) {
    const w = words[idx];
    idx++;
    for (let b = 0; b < 4; b++) {
      const ch = (w >>> (b * 8)) & 0xff;
      if (ch === 0) {
        return { text: out, nextIdx: idx };
      }
      out += ch >= 32 && ch <= 126 ? String.fromCharCode(ch) : '.';
    }
  }
  return { text: out, nextIdx: idx };
}

export function parseSpirvBinary(bytes: Uint8Array, fileName: string): { ok: boolean; error?: string; result?: SpirvDisassembly } {
  if (bytes.length < 20 || bytes.length % 4 !== 0) {
    return {
      ok: false,
      error: 'Invalid SPIR-V stream length (must be at least 20 bytes and 4-byte word aligned).',
    };
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magicLE = view.getUint32(0, true);
  const magicBE = view.getUint32(0, false);
  const isLE = magicLE === SPIRV_MAGIC;
  const isBE = magicBE === SPIRV_MAGIC;

  if (!isLE && !isBE) {
    return {
      ok: false,
      error: `Invalid SPIR-V magic 0x${magicLE.toString(16).toUpperCase().padStart(8, '0')} (expected 0x07230203).`,
    };
  }

  const wordCountTotal = bytes.length / 4;
  const words = new Uint32Array(wordCountTotal);
  for (let i = 0; i < wordCountTotal; i++) {
    words[i] = view.getUint32(i * 4, isLE);
  }

  const versionWord = words[1];
  const verMajor = (versionWord >>> 16) & 0xff;
  const verMinor = (versionWord >>> 8) & 0xff;
  const generatorWord = words[2];
  const boundIds = words[3];

  const capabilities: string[] = [];
  const extensions: string[] = [];
  const instructions: SpirvInstruction[] = [];
  let shaderKind: ShaderKind = 'fragment';
  let entryPoint = 'main';

  let cursor = 5;
  while (cursor < words.length && instructions.length < 400) {
    const header = words[cursor];
    const wc = header >>> 16;
    const opcode = header & 0xffff;
    if (wc === 0 || cursor + wc > words.length) break;

    const meta = OPCODE_NAMES[opcode] || { name: `OpCode_${opcode}`, cat: 'other' as const };
    const operandWords: string[] = [];
    for (let k = 1; k < wc && k <= 6; k++) {
      operandWords.push(`%${words[cursor + k]}`);
    }
    let operandsText = operandWords.join(' ');

    if (opcode === 17 && wc >= 2) {
      const cap = CAPABILITY_NAMES[words[cursor + 1]] || `Cap_${words[cursor + 1]}`;
      capabilities.push(cap);
      operandsText = cap;
    } else if (opcode === 10 && wc >= 2) {
      const ext = readSpirvString(words, cursor + 1, wc - 1).text;
      if (ext) extensions.push(ext);
      operandsText = `"${ext}"`;
    } else if (opcode === 15 && wc >= 4) {
      const execModel = words[cursor + 1];
      shaderKind = EXEC_MODEL_KIND[execModel] || shaderKind;
      const epStr = readSpirvString(words, cursor + 3, wc - 3).text;
      if (epStr) entryPoint = epStr;
      operandsText = `${shaderKind === 'vertex' ? 'Vertex' : 'Fragment'} %${words[cursor + 2]} "${entryPoint}"`;
    } else if (opcode === 5 && wc >= 3) {
      const nameStr = readSpirvString(words, cursor + 2, wc - 2).text;
      operandsText = `%${words[cursor + 1]} "${nameStr}"`;
    }

    const fp16Eligible =
      meta.cat === 'alu' &&
      (opcode === 129 || opcode === 131 || opcode === 133 || opcode === 142 || opcode === 148 || opcode === 79);

    instructions.push({
      wordOffset: cursor,
      opcode,
      mnemonic: meta.name,
      wordCount: wc,
      operandsText,
      category: meta.cat,
      fp16Eligible,
      eliminatedByPass: opcode === 5 || opcode === 6 || opcode === 3 ? 'stripDebugNames' : undefined,
    });

    cursor += wc;
  }

  return {
    ok: true,
    result: {
      sourceName: fileName,
      shaderKind,
      isUploadedBinary: true,
      magicHex: '0x07230203',
      version: `${verMajor}.${verMinor}`,
      generatorName: `0x${generatorWord.toString(16).toUpperCase().padStart(8, '0')}`,
      boundIds,
      entryPoint,
      capabilities: capabilities.length ? capabilities : ['Shader'],
      extensions,
      xenosSourceExcerpt: [
        '; Decoded directly from user-supplied .spv binary',
        `; Entry point: ${entryPoint} (${shaderKind === 'vertex' ? 'Vertex' : 'Fragment'})`,
      ],
      instructions,
      advisories: buildAdvisoriesFromInstructions(instructions, shaderKind),
    },
  };
}

function buildAdvisoriesFromInstructions(
  instructions: SpirvInstruction[],
  kind: ShaderKind,
): { severity: 'info' | 'warn'; title: string; detail: string }[] {
  const advisories: { severity: 'info' | 'warn'; title: string; detail: string }[] = [];
  const fp16Count = instructions.filter((i) => i.fp16Eligible).length;
  const texCount = instructions.filter((i) => i.category === 'tex').length;
  const branchCount = instructions.filter((i) => i.mnemonic === 'OpBranchConditional').length;

  if (fp16Count > 0) {
    advisories.push({
      severity: 'info',
      title: `${fp16Count} ALU ops eligible for Adreno FP16 relaxation`,
      detail:
        kind === 'fragment'
          ? 'Adreno 6xx/7xx/8xx dual-issue FP16 pipes double pixel shader math throughput when RelaxedPrecision is active.'
          : 'Selectively apply FP16 only to color/UV interpolants; keep vertex clip-space transforms in FP32.',
    });
  }
  if (texCount >= 3) {
    advisories.push({
      severity: 'warn',
      title: `High texture fetch density (${texCount} sampling ops)`,
      detail:
        'Use BCn-to-ASTC transcoding and persistent SPIR-V pipeline caching to minimize Adreno TP/L1 cache stalls.',
    });
  }
  if (branchCount > 0) {
    advisories.push({
      severity: 'warn',
      title: `Conditional branching detected (${branchCount} branches)`,
      detail:
        'Enable Dead Branch Elimination and Block Merging to collapse static Xenos predicate checks into straight-line code.',
    });
  }
  return advisories;
}

export interface BuiltinShaderSample {
  id: string;
  label: string;
  xenosHash: string;
  data: SpirvDisassembly;
}

export const BUILTIN_SHADER_SAMPLES: BuiltinShaderSample[] = [
  {
    id: 'vs-skinning',
    label: 'VS_Skinning_4Bone_Xenos (Vertex)',
    xenosHash: 'XENOS_VS_9A41E02B',
    data: {
      sourceName: 'vs_9a41e02b_skinning.spv',
      shaderKind: 'vertex',
      isUploadedBinary: false,
      magicHex: '0x07230203',
      version: '1.3',
      generatorName: 'ReXGlue Xenos-to-SPIRV Lifter',
      boundIds: 64,
      entryPoint: 'main_vs_9a41e02b',
      capabilities: ['Shader', 'Matrix'],
      extensions: ['SPV_KHR_storage_buffer_storage_class'],
      xenosSourceExcerpt: [
        '; Xbox 360 Xenos Vertex Shader (0x9A41E02B)',
        'vfetch r1.xyzw, r0.x, vf0        ; position + bone weights',
        'vfetch r2.xyzw, r0.x, vf1        ; packed normal + tangent',
        'mul r3, r1.x, c[a0 + 0]          ; bone matrix row 0',
        'mad r3, r1.y, c[a0 + 1], r3      ; blend bone 1',
        'dp4 o0.x, r3, c240               ; clip-space WVP.x',
        'dp4 o0.y, r3, c241               ; clip-space WVP.y',
        'dp4 o0.z, r3, c242               ; clip-space WVP.z',
        'dp4 o0.w, r3, c243               ; clip-space WVP.w',
        'alloc position',
        'exece',
      ],
      instructions: [
        { wordOffset: 5, opcode: 17, mnemonic: 'OpCapability', wordCount: 2, operandsText: 'Shader', category: 'header' },
        { wordOffset: 7, opcode: 14, mnemonic: 'OpMemoryModel', wordCount: 3, operandsText: 'Logical GLSL450', category: 'header' },
        { wordOffset: 10, opcode: 15, mnemonic: 'OpEntryPoint', wordCount: 6, operandsText: 'Vertex %4 "main_vs_9a41e02b" %gl_Position %in_pos %in_weights', category: 'header' },
        { wordOffset: 16, opcode: 5, mnemonic: 'OpName', wordCount: 4, operandsText: '%18 "xenos_bone_ubo"', category: 'header', eliminatedByPass: 'stripDebugNames' },
        { wordOffset: 20, opcode: 5, mnemonic: 'OpName', wordCount: 4, operandsText: '%24 "world_view_proj"', category: 'header', eliminatedByPass: 'stripDebugNames' },
        { wordOffset: 24, opcode: 71, mnemonic: 'OpDecorate', wordCount: 4, operandsText: '%18 DescriptorSet 0', category: 'header' },
        { wordOffset: 28, opcode: 71, mnemonic: 'OpDecorate', wordCount: 4, operandsText: '%18 Binding 0', category: 'header' },
        { wordOffset: 32, opcode: 54, mnemonic: 'OpFunction', wordCount: 5, operandsText: '%void %4 None %fn_type', category: 'control' },
        { wordOffset: 37, opcode: 248, mnemonic: 'OpLabel', wordCount: 2, operandsText: '%30', category: 'control' },
        { wordOffset: 39, opcode: 61, mnemonic: 'OpLoad', wordCount: 4, operandsText: '%v4float %31 %in_pos', category: 'memory' },
        { wordOffset: 43, opcode: 61, mnemonic: 'OpLoad', wordCount: 4, operandsText: '%v4float %32 %in_weights', category: 'memory' },
        { wordOffset: 47, opcode: 65, mnemonic: 'OpAccessChain', wordCount: 5, operandsText: '%ptr_mat4 %33 %18 %uint_0', category: 'memory' },
        { wordOffset: 52, opcode: 145, mnemonic: 'OpMatrixTimesVector', wordCount: 5, operandsText: '%v4float %35 %34 %31', category: 'alu' },
        { wordOffset: 57, opcode: 142, mnemonic: 'OpVectorTimesScalar', wordCount: 5, operandsText: '%v4float %36 %35 %weight_x', category: 'alu', fp16Eligible: true },
        { wordOffset: 62, opcode: 82, mnemonic: 'OpCompositeInsert', wordCount: 5, operandsText: '%v4float %37 %36 0', category: 'alu', eliminatedByPass: 'eliminateDeadInserts' },
        { wordOffset: 67, opcode: 129, mnemonic: 'OpFAdd', wordCount: 5, operandsText: '%v4float %38 %36 %37', category: 'alu', fp16Eligible: true },
        { wordOffset: 72, opcode: 148, mnemonic: 'OpDot', wordCount: 5, operandsText: '%float %39 %38 %c240', category: 'alu' },
        { wordOffset: 77, opcode: 148, mnemonic: 'OpDot', wordCount: 5, operandsText: '%float %40 %38 %c241', category: 'alu' },
        { wordOffset: 82, opcode: 148, mnemonic: 'OpDot', wordCount: 5, operandsText: '%float %41 %38 %c242', category: 'alu' },
        { wordOffset: 87, opcode: 148, mnemonic: 'OpDot', wordCount: 5, operandsText: '%float %42 %38 %c243', category: 'alu' },
        { wordOffset: 92, opcode: 80, mnemonic: 'OpCompositeConstruct', wordCount: 7, operandsText: '%v4float %43 %39 %40 %41 %42', category: 'alu' },
        { wordOffset: 99, opcode: 62, mnemonic: 'OpStore', wordCount: 3, operandsText: '%gl_Position %43', category: 'memory' },
        { wordOffset: 102, opcode: 253, mnemonic: 'OpReturn', wordCount: 1, operandsText: '', category: 'control' },
        { wordOffset: 103, opcode: 56, mnemonic: 'OpFunctionEnd', wordCount: 1, operandsText: '', category: 'control' },
      ],
      advisories: [
        {
          severity: 'info',
          title: 'Keep Clip-Space Dot Products in FP32',
          detail: 'Transform matrix dot products (OpDot) must stay FP32 on Adreno to avoid vertex jitter on distant geometry.',
        },
        {
          severity: 'info',
          title: 'Promote Bone Palette UBO Reads',
          detail: 'Scalar uniform promotion keeps skinning matrix fetches inside Adreno constant RAM rather than global L2.',
        },
      ],
    },
  },
  {
    id: 'ps-gbuffer-pbr',
    label: 'PS_Deferred_Gbuffer_AlbedoNorm (Pixel)',
    xenosHash: 'XENOS_PS_44C8B10F',
    data: {
      sourceName: 'ps_44c8b10f_gbuffer.spv',
      shaderKind: 'fragment',
      isUploadedBinary: false,
      magicHex: '0x07230203',
      version: '1.3',
      generatorName: 'ReXGlue Xenos-to-SPIRV Lifter',
      boundIds: 88,
      entryPoint: 'main_ps_44c8b10f',
      capabilities: ['Shader', 'Float16'],
      extensions: ['SPV_KHR_16bit_storage'],
      xenosSourceExcerpt: [
        '; Xbox 360 Xenos Pixel Shader (0x44C8B10F)',
        'tfetch2D r0, r4.xy, tf0          ; diffuse albedo (DXT5 -> ASTC)',
        'tfetch2D r1, r4.xy, tf1          ; tangent-space normal map',
        'tfetch2D r2, r4.xy, tf2          ; specular power / AO',
        'mad r1.xyz, r1.xyz, 2.0, -1.0    ; unpack [0,1] -> [-1,1]',
        'dp3 r3.x, r1.xyz, r5.xyz         ; N dot L diffuse',
        'cndgt r3.w, r0.w, c12.x, r3.w    ; alpha test predicate',
        'kill_gt -r3.w                    ; discard alpha-clipped pixel',
        'alloc colors',
        'exece',
      ],
      instructions: [
        { wordOffset: 5, opcode: 17, mnemonic: 'OpCapability', wordCount: 2, operandsText: 'Shader', category: 'header' },
        { wordOffset: 7, opcode: 17, mnemonic: 'OpCapability', wordCount: 2, operandsText: 'Float16', category: 'header' },
        { wordOffset: 9, opcode: 15, mnemonic: 'OpEntryPoint', wordCount: 6, operandsText: 'Fragment %4 "main_ps_44c8b10f" %out_rt0 %out_rt1 %uv0', category: 'header' },
        { wordOffset: 15, opcode: 16, mnemonic: 'OpExecutionMode', wordCount: 3, operandsText: '%4 OriginUpperLeft', category: 'header' },
        { wordOffset: 18, opcode: 5, mnemonic: 'OpName', wordCount: 4, operandsText: '%12 "tf0_albedo"', category: 'header', eliminatedByPass: 'stripDebugNames' },
        { wordOffset: 22, opcode: 5, mnemonic: 'OpName', wordCount: 4, operandsText: '%14 "tf1_normal"', category: 'header', eliminatedByPass: 'stripDebugNames' },
        { wordOffset: 26, opcode: 54, mnemonic: 'OpFunction', wordCount: 5, operandsText: '%void %4 None %fn_type', category: 'control' },
        { wordOffset: 31, opcode: 248, mnemonic: 'OpLabel', wordCount: 2, operandsText: '%40', category: 'control' },
        { wordOffset: 33, opcode: 61, mnemonic: 'OpLoad', wordCount: 4, operandsText: '%v2float %41 %uv0', category: 'memory' },
        { wordOffset: 37, opcode: 87, mnemonic: 'OpImageSampleImplicitLod', wordCount: 5, operandsText: '%v4float %42 %tf0_albedo %41', category: 'tex' },
        { wordOffset: 42, opcode: 87, mnemonic: 'OpImageSampleImplicitLod', wordCount: 5, operandsText: '%v4float %43 %tf1_normal %41', category: 'tex' },
        { wordOffset: 47, opcode: 87, mnemonic: 'OpImageSampleImplicitLod', wordCount: 5, operandsText: '%v4float %44 %tf2_spec %41', category: 'tex' },
        { wordOffset: 52, opcode: 133, mnemonic: 'OpFMul', wordCount: 5, operandsText: '%v3float %45 %43_xyz %const_2_0', category: 'alu', fp16Eligible: true },
        { wordOffset: 57, opcode: 131, mnemonic: 'OpFSub', wordCount: 5, operandsText: '%v3float %46 %45 %const_1_0', category: 'alu', fp16Eligible: true },
        { wordOffset: 62, opcode: 148, mnemonic: 'OpDot', wordCount: 5, operandsText: '%float %47 %46 %light_dir', category: 'alu', fp16Eligible: true },
        { wordOffset: 67, opcode: 184, mnemonic: 'OpFOrdGreaterThan', wordCount: 5, operandsText: '%bool %48 %42_w %alpha_ref', category: 'alu', fp16Eligible: true },
        { wordOffset: 72, opcode: 250, mnemonic: 'OpBranchConditional', wordCount: 4, operandsText: '%48 %50 %49', category: 'control', eliminatedByPass: 'eliminateDeadBranches' },
        { wordOffset: 76, opcode: 248, mnemonic: 'OpLabel', wordCount: 2, operandsText: '%49', category: 'control', eliminatedByPass: 'eliminateDeadBranches' },
        { wordOffset: 78, opcode: 252, mnemonic: 'OpKill', wordCount: 1, operandsText: '', category: 'control' },
        { wordOffset: 79, opcode: 248, mnemonic: 'OpLabel', wordCount: 2, operandsText: '%50', category: 'control' },
        { wordOffset: 81, opcode: 133, mnemonic: 'OpFMul', wordCount: 5, operandsText: '%v3float %51 %42_xyz %47', category: 'alu', fp16Eligible: true },
        { wordOffset: 86, opcode: 79, mnemonic: 'OpVectorShuffle', wordCount: 7, operandsText: '%v4float %52 %51 %44 0 1 2 4', category: 'alu', fp16Eligible: true },
        { wordOffset: 93, opcode: 82, mnemonic: 'OpCompositeInsert', wordCount: 5, operandsText: '%v4float %53 %52 3', category: 'alu', eliminatedByPass: 'eliminateDeadInserts' },
        { wordOffset: 98, opcode: 62, mnemonic: 'OpStore', wordCount: 3, operandsText: '%out_rt0 %51', category: 'memory' },
        { wordOffset: 101, opcode: 62, mnemonic: 'OpStore', wordCount: 3, operandsText: '%out_rt1 %52', category: 'memory' },
        { wordOffset: 104, opcode: 253, mnemonic: 'OpReturn', wordCount: 1, operandsText: '', category: 'control' },
        { wordOffset: 105, opcode: 56, mnemonic: 'OpFunctionEnd', wordCount: 1, operandsText: '', category: 'control' },
      ],
      advisories: [
        {
          severity: 'info',
          title: 'Strong Adreno FP16 Candidate',
          detail: 'Unpacking normal maps and computing N-dot-L in RelaxedPrecision halves GPR footprint on Adreno 7xx/8xx.',
        },
        {
          severity: 'warn',
          title: 'Early-Z Disabled by OpKill',
          detail: 'Alpha-tested fragments disable Early-Z/LRZ on Qualcomm tile-based GPUs; keep non-alpha passes separated.',
        },
      ],
    },
  },
  {
    id: 'vs-memexport-particles',
    label: 'VS_ParticleSim_MemExport (Vertex)',
    xenosHash: 'XENOS_VS_D10922F8',
    data: {
      sourceName: 'vs_d10922f8_memexport.spv',
      shaderKind: 'vertex',
      isUploadedBinary: false,
      magicHex: '0x07230203',
      version: '1.5',
      generatorName: 'ReXGlue Xenos-to-SPIRV Lifter',
      boundIds: 54,
      entryPoint: 'main_vs_d10922f8',
      capabilities: ['Shader', 'GroupNonUniformBallot'],
      extensions: ['SPV_KHR_vulkan_memory_model'],
      xenosSourceExcerpt: [
        '; Xbox 360 Xenos MemExport Vertex Shader (0xD10922F8)',
        'vfetch r0.xyzw, r1.x, vf0        ; particle pos + lifetime',
        'add r0.w, r0.w, -c0.x            ; decrement dt',
        'mad r0.xyz, r2.xyz, c0.x, r0.xyz ; integrate velocity',
        'alloc export=1                   ; Xenos stream-out memexport',
        'mad eA, r1.x, c1.x, c1.y         ; compute ring-buffer address',
        'mov eM0, r0                      ; write back to SSBO',
        'exece',
      ],
      instructions: [
        { wordOffset: 5, opcode: 17, mnemonic: 'OpCapability', wordCount: 2, operandsText: 'Shader', category: 'header' },
        { wordOffset: 7, opcode: 17, mnemonic: 'OpCapability', wordCount: 2, operandsText: 'GroupNonUniformBallot', category: 'header' },
        { wordOffset: 9, opcode: 15, mnemonic: 'OpEntryPoint', wordCount: 5, operandsText: 'Vertex %4 "main_vs_d10922f8" %ssbo_memexport', category: 'header' },
        { wordOffset: 14, opcode: 71, mnemonic: 'OpDecorate', wordCount: 4, operandsText: '%ssbo_memexport DescriptorSet 1', category: 'header' },
        { wordOffset: 18, opcode: 71, mnemonic: 'OpDecorate', wordCount: 4, operandsText: '%ssbo_memexport Binding 2', category: 'header' },
        { wordOffset: 22, opcode: 54, mnemonic: 'OpFunction', wordCount: 5, operandsText: '%void %4 None %fn_type', category: 'control' },
        { wordOffset: 27, opcode: 248, mnemonic: 'OpLabel', wordCount: 2, operandsText: '%20', category: 'control' },
        { wordOffset: 29, opcode: 61, mnemonic: 'OpLoad', wordCount: 4, operandsText: '%v4float %21 %in_particle', category: 'memory' },
        { wordOffset: 33, opcode: 131, mnemonic: 'OpFSub', wordCount: 5, operandsText: '%float %22 %21_w %dt', category: 'alu', fp16Eligible: true },
        { wordOffset: 38, opcode: 133, mnemonic: 'OpFMul', wordCount: 5, operandsText: '%v3float %23 %vel %dt', category: 'alu' },
        { wordOffset: 43, opcode: 129, mnemonic: 'OpFAdd', wordCount: 5, operandsText: '%v3float %24 %21_xyz %23', category: 'alu' },
        { wordOffset: 48, opcode: 65, mnemonic: 'OpAccessChain', wordCount: 5, operandsText: '%ptr_v4 %25 %ssbo_memexport %idx', category: 'memory' },
        { wordOffset: 53, opcode: 62, mnemonic: 'OpStore', wordCount: 3, operandsText: '%25 %24', category: 'memory' },
        { wordOffset: 56, opcode: 253, mnemonic: 'OpReturn', wordCount: 1, operandsText: '', category: 'control' },
        { wordOffset: 57, opcode: 56, mnemonic: 'OpFunctionEnd', wordCount: 1, operandsText: '', category: 'control' },
      ],
      advisories: [
        {
          severity: 'warn',
          title: 'Vertex-Stage Storage Buffer Write (Xenos MemExport)',
          detail: 'Requires vertexPipelineStoresAndAtomics enabled on VkPhysicalDeviceFeatures; verified supported on Adreno 6xx/7xx/8xx and Mesa Turnip.',
        },
      ],
    },
  },
  {
    id: 'ps-postfx-tonemap',
    label: 'PS_HDR_Tonemap_Bloom (Pixel)',
    xenosHash: 'XENOS_PS_78F3019A',
    data: {
      sourceName: 'ps_78f3019a_tonemap.spv',
      shaderKind: 'fragment',
      isUploadedBinary: false,
      magicHex: '0x07230203',
      version: '1.3',
      generatorName: 'ReXGlue Xenos-to-SPIRV Lifter',
      boundIds: 48,
      entryPoint: 'main_ps_78f3019a',
      capabilities: ['Shader', 'Float16'],
      extensions: [],
      xenosSourceExcerpt: [
        '; Xbox 360 Xenos HDR Post-Process (0x78F3019A)',
        'tfetch2D r0, r2.xy, tf0          ; 7e3 float HDR scene buffer',
        'tfetch2D r1, r2.xy, tf1          ; 1/4-res bloom mip',
        'mad r0.xyz, r1.xyz, c0.x, r0.xyz ; add bloom contribution',
        'mul r0.xyz, r0.xyz, c0.y         ; exposure scale',
        'rcp r3.x, r0.x + 1.0             ; Reinhard curve',
        'alloc colors',
        'exece',
      ],
      instructions: [
        { wordOffset: 5, opcode: 17, mnemonic: 'OpCapability', wordCount: 2, operandsText: 'Shader', category: 'header' },
        { wordOffset: 7, opcode: 17, mnemonic: 'OpCapability', wordCount: 2, operandsText: 'Float16', category: 'header' },
        { wordOffset: 9, opcode: 15, mnemonic: 'OpEntryPoint', wordCount: 5, operandsText: 'Fragment %4 "main_ps_78f3019a" %out_color %uv0', category: 'header' },
        { wordOffset: 14, opcode: 5, mnemonic: 'OpName', wordCount: 4, operandsText: '%10 "hdr_scene_tex"', category: 'header', eliminatedByPass: 'stripDebugNames' },
        { wordOffset: 18, opcode: 54, mnemonic: 'OpFunction', wordCount: 5, operandsText: '%void %4 None %fn_type', category: 'control' },
        { wordOffset: 23, opcode: 248, mnemonic: 'OpLabel', wordCount: 2, operandsText: '%30', category: 'control' },
        { wordOffset: 25, opcode: 87, mnemonic: 'OpImageSampleImplicitLod', wordCount: 5, operandsText: '%v4float %31 %hdr_scene_tex %uv0', category: 'tex' },
        { wordOffset: 30, opcode: 87, mnemonic: 'OpImageSampleImplicitLod', wordCount: 5, operandsText: '%v4float %32 %bloom_tex %uv0', category: 'tex' },
        { wordOffset: 35, opcode: 133, mnemonic: 'OpFMul', wordCount: 5, operandsText: '%v3float %33 %32_xyz %bloom_intensity', category: 'alu', fp16Eligible: true },
        { wordOffset: 40, opcode: 129, mnemonic: 'OpFAdd', wordCount: 5, operandsText: '%v3float %34 %31_xyz %33', category: 'alu', fp16Eligible: true },
        { wordOffset: 45, opcode: 133, mnemonic: 'OpFMul', wordCount: 5, operandsText: '%v3float %35 %34 %exposure', category: 'alu', fp16Eligible: true },
        { wordOffset: 50, opcode: 129, mnemonic: 'OpFAdd', wordCount: 5, operandsText: '%v3float %36 %35 %const_vec_1', category: 'alu', fp16Eligible: true },
        { wordOffset: 55, opcode: 136, mnemonic: 'OpFDiv', wordCount: 5, operandsText: '%v3float %37 %35 %36', category: 'alu' },
        { wordOffset: 60, opcode: 62, mnemonic: 'OpStore', wordCount: 3, operandsText: '%out_color %37', category: 'memory' },
        { wordOffset: 63, opcode: 253, mnemonic: 'OpReturn', wordCount: 1, operandsText: '', category: 'control' },
        { wordOffset: 64, opcode: 56, mnemonic: 'OpFunctionEnd', wordCount: 1, operandsText: '', category: 'control' },
      ],
      advisories: [
        {
          severity: 'info',
          title: 'Tile-Local GMEM Bandwidth Savings',
          detail: 'Post-FX tonemapping runs cleanly in FP16 on Adreno tile memory (GMEM) with zero system RAM round-trips.',
        },
      ],
    },
  },
];

export function evaluateShaderOptimization(
  disassembly: SpirvDisassembly,
  opt: ShaderOptConfig,
): { activeInstructions: SpirvInstruction[]; stats: ShaderOptimizationStats } {
  const activeInstructions = disassembly.instructions.filter((inst) => {
    if (inst.eliminatedByPass === 'stripDebugNames' && opt.stripDebugNames) return false;
    if (inst.eliminatedByPass === 'eliminateDeadBranches' && opt.eliminateDeadBranches) return false;
    if (inst.eliminatedByPass === 'eliminateDeadInserts' && opt.eliminateDeadInserts) return false;
    return true;
  });

  const aluOps = activeInstructions.filter((i) => i.category === 'alu').length;
  const texOps = activeInstructions.filter((i) => i.category === 'tex').length;
  const memoryOps = activeInstructions.filter((i) => i.category === 'memory').length;
  const fp16ConvertedOps = opt.relaxPrecisionFp16
    ? activeInstructions.filter((i) => i.fp16Eligible).length
    : 0;

  const baseGpr = Math.max(4, Math.ceil((aluOps * 1.4 + texOps * 2 + memoryOps * 1.2) / 2));
  const fp16Reduction = Math.floor(fp16ConvertedOps * 0.45);
  const scalarReduction = opt.scalarizeUniformLoads ? 2 : 0;
  const estimatedGprCount = Math.max(4, baseGpr - fp16Reduction - scalarReduction);

  const occupancyClass: ShaderOptimizationStats['occupancyClass'] =
    estimatedGprCount <= 12
      ? 'Full Wave (High Occupancy)'
      : estimatedGprCount <= 22
        ? 'Balanced Wave'
        : 'High Register Pressure';

  const spirvOptArgs: string[] = [];
  if (opt.eliminateDeadBranches) spirvOptArgs.push('--eliminate-dead-branches', '--merge-blocks');
  if (opt.eliminateDeadInserts) spirvOptArgs.push('--eliminate-dead-inserts', '--vector-dce');
  if (opt.scalarizeUniformLoads) spirvOptArgs.push('--scalar-replacement=100');
  if (opt.relaxPrecisionFp16) spirvOptArgs.push('--convert-relaxed-to-half');
  if (opt.stripDebugNames) spirvOptArgs.push('--strip-debug', '--strip-reflect');

  return {
    activeInstructions,
    stats: {
      totalInstructions: disassembly.instructions.length,
      optimizedInstructions: activeInstructions.length,
      aluOps,
      texOps,
      memoryOps,
      fp16ConvertedOps,
      estimatedGprCount,
      occupancyClass,
      spirvOptArgs,
    },
  };
}
