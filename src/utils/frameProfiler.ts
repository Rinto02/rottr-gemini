import { DEFAULT_ASTC_CONFIG, DEFAULT_SHADER_OPT } from '../data/presets';
import { PortProfile } from '../types/porting';

export type AdrenoTileMode = 'GMEM-binning' | 'SysMem-direct';

export interface DrawCallEntry {
  id: string;
  order: number;
  passId: string;
  marker: string;
  pipeline: string;
  drawCalls: number;
  vertexCount: number;
  primitiveCount: number;
  baseGpuTimeMs: number;
  aluBoundRatio: number;
  texBoundRatio: number;
  fp16Friendly: boolean;
  advisory: 'none' | 'high-overdraw' | 'gmem-resolve' | 'fp32-heavy' | 'uncompressed-rt';
}

export interface RenderPassProfile {
  id: string;
  name: string;
  targetResolution: string;
  colorAttachments: number;
  tileMode: AdrenoTileMode;
  edramResolveCount: number;
  bandwidthMb: number;
  colorHex: string;
}

export interface GpuFrameCapture {
  id: string;
  label: string;
  sceneTag: string;
  frameIndex: number;
  sourceFile: string;
  passes: RenderPassProfile[];
  draws: DrawCallEntry[];
}

export interface EvaluatedRenderPass extends RenderPassProfile {
  gpuTimeMs: number;
  sharePct: number;
  drawCalls: number;
  vertexCount: number;
  primitiveCount: number;
}

export interface EvaluatedDrawCall extends DrawCallEntry {
  passName: string;
  gpuTimeMs: number;
  shareOfFramePct: number;
  estimatedStallPct: number;
  stallCause: 'TEX Fetch' | 'GPR Reg' | 'SysMem / EDRAM' | 'Balanced';
}

export interface FrameAnalysisSummary {
  totalGpuTimeMs: number;
  targetFrameBudgetMs: number;
  budgetUtilizationPct: number;
  totalDrawCalls: number;
  totalVertices: number;
  totalPrimitives: number;
  estimatedBandwidthGbPerSec: number;
  gmemPassCount: number;
  sysmemPassCount: number;
  evaluatedPasses: EvaluatedRenderPass[];
  evaluatedDraws: EvaluatedDrawCall[];
  bottlenecks: { severity: 'warn' | 'ok'; title: string; detail: string }[];
}

export interface LiveGpuTelemetrySample {
  tickIndex: number;
  timestampLabel: string;
  shaderStallPct: number;
  aluBusyPct: number;
  texStallPct: number;
  memStallPct: number;
  regSpillStallPct: number;
  readBandwidthGbPerSec: number;
  writeBandwidthGbPerSec: number;
  totalBandwidthGbPerSec: number;
  peakSocBandwidthGbPerSec: number;
  bandwidthSaturationPct: number;
  l1TexCacheHitPct: number;
  gmemTileHitPct: number;
  frameTimeMs: number;
}

export const BUILTIN_FRAME_CAPTURES: GpuFrameCapture[] = [
  {
    id: 'action-exterior',
    label: 'Exterior Action Frame (Shadow Cascades + Foliage + EDRAM)',
    sceneTag: '1280×720 Base · Cascade Shadows · Alpha Foliage',
    frameIndex: 14820,
    sourceFile: 'capture_exterior_14820.json',
    passes: [
      {
        id: 'pass-shadow',
        name: 'Shadow Depth Cascades',
        targetResolution: '2048×2048 D24S8',
        colorAttachments: 0,
        tileMode: 'GMEM-binning',
        edramResolveCount: 1,
        bandwidthMb: 18.4,
        colorHex: '#F59E0B',
      },
      {
        id: 'pass-zpre',
        name: 'Xenos EDRAM Z-Prepass',
        targetResolution: '1280×720 D24S8',
        colorAttachments: 0,
        tileMode: 'GMEM-binning',
        edramResolveCount: 1,
        bandwidthMb: 9.2,
        colorHex: '#38BDF8',
      },
      {
        id: 'pass-opaque',
        name: 'Opaque World & Skinning',
        targetResolution: '1280×720 MRTx3',
        colorAttachments: 3,
        tileMode: 'GMEM-binning',
        edramResolveCount: 3,
        bandwidthMb: 64.5,
        colorHex: '#10B981',
      },
      {
        id: 'pass-alpha',
        name: 'Alpha Foliage & Particles',
        targetResolution: '1280×720 RGBA16F',
        colorAttachments: 1,
        tileMode: 'SysMem-direct',
        edramResolveCount: 2,
        bandwidthMb: 41.2,
        colorHex: '#A78BFA',
      },
      {
        id: 'pass-post',
        name: 'Bloom, Tonemap & FSR1 Present',
        targetResolution: 'Swapchain RGBA8',
        colorAttachments: 1,
        tileMode: 'GMEM-binning',
        edramResolveCount: 1,
        bandwidthMb: 22.8,
        colorHex: '#34D399',
      },
    ],
    draws: [
      {
        id: 'd-01',
        order: 1,
        passId: 'pass-shadow',
        marker: 'ShadowMap::TerrainAndStatic',
        pipeline: 'vs_shadow_depth + ps_null',
        drawCalls: 148,
        vertexCount: 412800,
        primitiveCount: 137600,
        baseGpuTimeMs: 2.15,
        aluBoundRatio: 0.2,
        texBoundRatio: 0.1,
        fp16Friendly: false,
        advisory: 'none',
      },
      {
        id: 'd-02',
        order: 2,
        passId: 'pass-shadow',
        marker: 'ShadowMap::SkinnedCharacters',
        pipeline: 'vs_skin4_shadow + ps_alpha_test',
        drawCalls: 64,
        vertexCount: 168400,
        primitiveCount: 56133,
        baseGpuTimeMs: 1.42,
        aluBoundRatio: 0.35,
        texBoundRatio: 0.45,
        fp16Friendly: true,
        advisory: 'none',
      },
      {
        id: 'd-03',
        order: 3,
        passId: 'pass-zpre',
        marker: 'DepthPrepass::OpaqueScene',
        pipeline: 'vs_world_pos + ps_null',
        drawCalls: 292,
        vertexCount: 520100,
        primitiveCount: 173366,
        baseGpuTimeMs: 1.65,
        aluBoundRatio: 0.25,
        texBoundRatio: 0.1,
        fp16Friendly: false,
        advisory: 'none',
      },
      {
        id: 'd-04',
        order: 4,
        passId: 'pass-opaque',
        marker: 'GBuffer::TerrainChunks',
        pipeline: 'vs_terrain_splat + ps_terrain_4layer',
        drawCalls: 112,
        vertexCount: 384000,
        primitiveCount: 128000,
        baseGpuTimeMs: 4.35,
        aluBoundRatio: 0.45,
        texBoundRatio: 0.55,
        fp16Friendly: true,
        advisory: 'gmem-resolve',
      },
      {
        id: 'd-05',
        order: 5,
        passId: 'pass-opaque',
        marker: 'GBuffer::StaticArchitecture',
        pipeline: 'vs_pbr_rigid + ps_pbr_envmap',
        drawCalls: 426,
        vertexCount: 642900,
        primitiveCount: 214300,
        baseGpuTimeMs: 5.8,
        aluBoundRatio: 0.55,
        texBoundRatio: 0.45,
        fp16Friendly: true,
        advisory: 'fp32-heavy',
      },
      {
        id: 'd-06',
        order: 6,
        passId: 'pass-opaque',
        marker: 'GBuffer::HeroRigAndHair',
        pipeline: 'vs_skin4_tangent + ps_hair_aniso',
        drawCalls: 78,
        vertexCount: 196200,
        primitiveCount: 65400,
        baseGpuTimeMs: 2.68,
        aluBoundRatio: 0.72,
        texBoundRatio: 0.28,
        fp16Friendly: true,
        advisory: 'fp32-heavy',
      },
      {
        id: 'd-07',
        order: 7,
        passId: 'pass-alpha',
        marker: 'Translucency::FoliageCanopy',
        pipeline: 'vs_wind_foliage + ps_foliage_sss',
        drawCalls: 164,
        vertexCount: 218400,
        primitiveCount: 72800,
        baseGpuTimeMs: 3.92,
        aluBoundRatio: 0.4,
        texBoundRatio: 0.6,
        fp16Friendly: true,
        advisory: 'high-overdraw',
      },
      {
        id: 'd-08',
        order: 8,
        passId: 'pass-alpha',
        marker: 'Particles::VolumetricDustAndSparks',
        pipeline: 'vs_billboard_soft + ps_soft_particle',
        drawCalls: 94,
        vertexCount: 48600,
        primitiveCount: 16200,
        baseGpuTimeMs: 2.1,
        aluBoundRatio: 0.3,
        texBoundRatio: 0.7,
        fp16Friendly: true,
        advisory: 'uncompressed-rt',
      },
      {
        id: 'd-09',
        order: 9,
        passId: 'pass-post',
        marker: 'PostFX::BloomAndToneMap',
        pipeline: 'vs_fullscreen_tri + ps_hdr_bloom',
        drawCalls: 14,
        vertexCount: 42,
        primitiveCount: 14,
        baseGpuTimeMs: 1.54,
        aluBoundRatio: 0.65,
        texBoundRatio: 0.35,
        fp16Friendly: true,
        advisory: 'none',
      },
      {
        id: 'd-10',
        order: 10,
        passId: 'pass-post',
        marker: 'Present::FSR1_EASU_RCAS',
        pipeline: 'cs_fsr1_easu + ps_rcas_present',
        drawCalls: 2,
        vertexCount: 6,
        primitiveCount: 2,
        baseGpuTimeMs: 0.95,
        aluBoundRatio: 0.6,
        texBoundRatio: 0.4,
        fp16Friendly: true,
        advisory: 'none',
      },
    ],
  },
  {
    id: 'interior-deferred',
    label: 'Interior PBR Corridor (Deferred Lighting + Volumetrics)',
    sceneTag: 'Multi-MRT Lighting · Tiled Fog · Lower Vertex Count',
    frameIndex: 4219,
    sourceFile: 'capture_interior_4219.json',
    passes: [
      {
        id: 'pass-gbuf',
        name: 'Deferred G-Buffer MRT',
        targetResolution: '1280×720 MRTx4',
        colorAttachments: 4,
        tileMode: 'SysMem-direct',
        edramResolveCount: 4,
        bandwidthMb: 78.0,
        colorHex: '#F59E0B',
      },
      {
        id: 'pass-light',
        name: 'Tiled Point & Spot Lighting',
        targetResolution: '1280×720 RGBA16F',
        colorAttachments: 1,
        tileMode: 'GMEM-binning',
        edramResolveCount: 1,
        bandwidthMb: 34.0,
        colorHex: '#10B981',
      },
      {
        id: 'pass-vol',
        name: 'Volumetric Fog & Godrays',
        targetResolution: '640×360 RGBA16F',
        colorAttachments: 1,
        tileMode: 'GMEM-binning',
        edramResolveCount: 1,
        bandwidthMb: 19.5,
        colorHex: '#A78BFA',
      },
      {
        id: 'pass-ui',
        name: 'HUD & Swapchain Composite',
        targetResolution: 'Swapchain RGBA8',
        colorAttachments: 1,
        tileMode: 'GMEM-binning',
        edramResolveCount: 1,
        bandwidthMb: 14.2,
        colorHex: '#38BDF8',
      },
    ],
    draws: [
      {
        id: 'id-1',
        order: 1,
        passId: 'pass-gbuf',
        marker: 'GBuffer::CorridorModules',
        pipeline: 'vs_static_uv2 + ps_gbuffer_mrt4',
        drawCalls: 318,
        vertexCount: 486200,
        primitiveCount: 162066,
        baseGpuTimeMs: 4.95,
        aluBoundRatio: 0.45,
        texBoundRatio: 0.55,
        fp16Friendly: true,
        advisory: 'gmem-resolve',
      },
      {
        id: 'id-2',
        order: 2,
        passId: 'pass-gbuf',
        marker: 'GBuffer::DecalsAndGrime',
        pipeline: 'vs_decal_box + ps_decal_blend',
        drawCalls: 92,
        vertexCount: 44160,
        primitiveCount: 14720,
        baseGpuTimeMs: 1.88,
        aluBoundRatio: 0.35,
        texBoundRatio: 0.65,
        fp16Friendly: true,
        advisory: 'high-overdraw',
      },
      {
        id: 'id-3',
        order: 3,
        passId: 'pass-light',
        marker: 'Deferred::ClusteredLights',
        pipeline: 'vs_fullscreen_tri + ps_pbr_lights_32',
        drawCalls: 36,
        vertexCount: 18432,
        primitiveCount: 6144,
        baseGpuTimeMs: 5.1,
        aluBoundRatio: 0.82,
        texBoundRatio: 0.18,
        fp16Friendly: true,
        advisory: 'fp32-heavy',
      },
      {
        id: 'id-4',
        order: 4,
        passId: 'pass-vol',
        marker: 'Volumetrics::Raymarch32',
        pipeline: 'cs_froxel_inject + ps_fog_apply',
        drawCalls: 8,
        vertexCount: 24,
        primitiveCount: 8,
        baseGpuTimeMs: 2.74,
        aluBoundRatio: 0.68,
        texBoundRatio: 0.32,
        fp16Friendly: true,
        advisory: 'none',
      },
      {
        id: 'id-5',
        order: 5,
        passId: 'pass-ui',
        marker: 'Composite::ScaleformUI_Present',
        pipeline: 'vs_ui_quad + ps_ui_srgb',
        drawCalls: 84,
        vertexCount: 12600,
        primitiveCount: 4200,
        baseGpuTimeMs: 0.92,
        aluBoundRatio: 0.3,
        texBoundRatio: 0.7,
        fp16Friendly: true,
        advisory: 'none',
      },
    ],
  },
  {
    id: 'racing-cubemap',
    label: 'High-Speed Racing Frame (Dynamic Cubemap + Motion Blur)',
    sceneTag: '60 FPS Target · Planar Reflection · 6-Face Env Pass',
    frameIndex: 8890,
    sourceFile: 'capture_racing_8890.json',
    passes: [
      {
        id: 'pass-env',
        name: 'Car Paint Dynamic Cubemap',
        targetResolution: '512×512×6 RGBA8',
        colorAttachments: 1,
        tileMode: 'GMEM-binning',
        edramResolveCount: 6,
        bandwidthMb: 28.0,
        colorHex: '#F59E0B',
      },
      {
        id: 'pass-track',
        name: 'Track & Vehicle Main Pass',
        targetResolution: '1280×720 MSAA2x',
        colorAttachments: 1,
        tileMode: 'GMEM-binning',
        edramResolveCount: 1,
        bandwidthMb: 42.0,
        colorHex: '#10B981',
      },
      {
        id: 'pass-mblur',
        name: 'Per-Object Velocity Blur',
        targetResolution: '1280×720 RGBA16F',
        colorAttachments: 1,
        tileMode: 'GMEM-binning',
        edramResolveCount: 1,
        bandwidthMb: 21.0,
        colorHex: '#38BDF8',
      },
    ],
    draws: [
      {
        id: 'r-1',
        order: 1,
        passId: 'pass-env',
        marker: 'EnvProbe::Update6Faces',
        pipeline: 'vs_env_simple + ps_env_diffuse',
        drawCalls: 186,
        vertexCount: 194000,
        primitiveCount: 64666,
        baseGpuTimeMs: 2.34,
        aluBoundRatio: 0.4,
        texBoundRatio: 0.6,
        fp16Friendly: true,
        advisory: 'gmem-resolve',
      },
      {
        id: 'r-2',
        order: 2,
        passId: 'pass-track',
        marker: 'Track::AsphaltAndBarriers',
        pipeline: 'vs_track_lod0 + ps_asphalt_aniso',
        drawCalls: 244,
        vertexCount: 412000,
        primitiveCount: 137333,
        baseGpuTimeMs: 3.65,
        aluBoundRatio: 0.35,
        texBoundRatio: 0.65,
        fp16Friendly: true,
        advisory: 'none',
      },
      {
        id: 'r-3',
        order: 3,
        passId: 'pass-track',
        marker: 'Vehicles::HeroAndTrafficLOD0',
        pipeline: 'vs_car_pbr + ps_car_clearcoat',
        drawCalls: 152,
        vertexCount: 368400,
        primitiveCount: 122800,
        baseGpuTimeMs: 3.12,
        aluBoundRatio: 0.7,
        texBoundRatio: 0.3,
        fp16Friendly: true,
        advisory: 'fp32-heavy',
      },
      {
        id: 'r-4',
        order: 4,
        passId: 'pass-mblur',
        marker: 'PostFX::DirectionalMotionBlur',
        pipeline: 'vs_fullscreen_tri + ps_mblur_12tap',
        drawCalls: 6,
        vertexCount: 18,
        primitiveCount: 6,
        baseGpuTimeMs: 1.48,
        aluBoundRatio: 0.35,
        texBoundRatio: 0.65,
        fp16Friendly: true,
        advisory: 'none',
      },
    ],
  },
];

export function parseFrameCaptureJson(
  rawText: string,
  fileName: string,
): { ok: true; capture: GpuFrameCapture } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(rawText) as Partial<GpuFrameCapture>;
    if (!Array.isArray(parsed.passes) || !Array.isArray(parsed.draws)) {
      return {
        ok: false,
        error: 'Capture JSON must contain "passes" and "draws" arrays.',
      };
    }
    if (parsed.passes.length === 0 || parsed.draws.length === 0) {
      return {
        ok: false,
        error: 'Capture JSON passes or draws array is empty.',
      };
    }
    return {
      ok: true,
      capture: {
        id: parsed.id || `upload-${Date.now()}`,
        label: parsed.label || fileName,
        sceneTag: parsed.sceneTag || 'Imported VkQueryPool Capture',
        frameIndex: typeof parsed.frameIndex === 'number' ? parsed.frameIndex : 1,
        sourceFile: fileName,
        passes: parsed.passes,
        draws: parsed.draws,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Invalid JSON syntax.',
    };
  }
}

export function analyzeFrameForProfile(
  capture: GpuFrameCapture,
  profile: PortProfile,
): FrameAnalysisSummary {
  const scaleX = profile.adreno.resolutionScaleX ?? profile.adreno.resolutionScale ?? 1.0;
  const scaleY = profile.adreno.resolutionScaleY ?? profile.adreno.resolutionScale ?? 1.0;
  const pixelScaleFactor = Math.pow(scaleX * scaleY, 0.72);
  const shaderOpt = profile.shaderOpt ?? DEFAULT_SHADER_OPT;
  const astc = profile.adreno.astcTranscode ?? DEFAULT_ASTC_CONFIG;
  const isAstc = profile.adreno.textureCompressionMode === 'bc-to-astc';

  const socMultiplier =
    profile.adreno.targetSocTier === 'adreno-7xx-8xx'
      ? 0.88
      : profile.adreno.targetSocTier === 'adreno-6xx'
        ? 1.24
        : 1.05;
  const usesTurnipFastPath =
    profile.adreno.driverProfile === 'mesa-turnip' ||
    (profile.adreno.driverProfile === 'custom-adreno-zip' &&
      profile.adreno.driverChooser?.customLibraryEntrypoint?.includes('freedreno'));
  const driverMultiplier = usesTurnipFastPath ? 0.94 : 1.03;
  const bandwidthTexMultiplier = isAstc
    ? astc.blockFootprint === '8x8'
      ? 0.78
      : astc.blockFootprint === '6x6'
        ? 0.85
        : 0.92
    : 1.38;

  const targetFrameBudgetMs =
    profile.adreno.dynamicResTargetFps === 60 ? 16.67 : 33.33;

  const passMap = new Map<string, RenderPassProfile>();
  for (const p of capture.passes) {
    passMap.set(p.id, p);
  }

  const evaluatedDrawsRaw = capture.draws.map((d) => {
    const pass = passMap.get(d.passId);
    const fp16Gain = shaderOpt.relaxPrecisionFp16 && d.fp16Friendly ? 0.82 : 1.0;
    const aluPart = d.baseGpuTimeMs * d.aluBoundRatio * fp16Gain;
    const texPart = d.baseGpuTimeMs * d.texBoundRatio * bandwidthTexMultiplier;
    const baseFixed = d.baseGpuTimeMs * Math.max(0, 1 - d.aluBoundRatio - d.texBoundRatio);
    const gpuTimeMs =
      (aluPart + texPart + baseFixed) *
      pixelScaleFactor *
      socMultiplier *
      driverMultiplier;
    return {
      ...d,
      passName: pass?.name || d.passId,
      gpuTimeMs: Math.round(gpuTimeMs * 100) / 100,
    };
  });

  const totalGpuTimeMs =
    Math.round(evaluatedDrawsRaw.reduce((acc, d) => acc + d.gpuTimeMs, 0) * 100) / 100;

  const evaluatedDraws: EvaluatedDrawCall[] = evaluatedDrawsRaw.map((d) => {
    const texFactor = isAstc
      ? astc.blockFootprint === '8x8'
        ? 0.58
        : astc.blockFootprint === '6x6'
          ? 0.68
          : 0.78
      : 1.28;
    const regFactor = shaderOpt.relaxPrecisionFp16 && d.fp16Friendly ? 0.55 : 1.15;
    const texStallWeight = d.texBoundRatio * 34 * texFactor;
    const regStallWeight = d.aluBoundRatio * (d.advisory === 'fp32-heavy' ? 28 : 16) * regFactor;
    const resolveStallWeight = d.advisory === 'gmem-resolve' || d.advisory === 'uncompressed-rt' ? 14 : 3;
    const estimatedStallPct = Math.min(
      68,
      Math.round((texStallWeight + regStallWeight + resolveStallWeight) * 10) / 10,
    );
    const stallCause: EvaluatedDrawCall['stallCause'] =
      resolveStallWeight >= texStallWeight && resolveStallWeight >= regStallWeight
        ? 'SysMem / EDRAM'
        : texStallWeight >= regStallWeight && texStallWeight >= 11
          ? 'TEX Fetch'
          : regStallWeight >= 11
            ? 'GPR Reg'
            : 'Balanced';

    return {
      ...d,
      shareOfFramePct:
        totalGpuTimeMs > 0 ? Math.round((d.gpuTimeMs / totalGpuTimeMs) * 1000) / 10 : 0,
      estimatedStallPct,
      stallCause,
    };
  });

  const evaluatedPasses: EvaluatedRenderPass[] = capture.passes.map((p) => {
    const passDraws = evaluatedDraws.filter((d) => d.passId === p.id);
    const gpuTimeMs =
      Math.round(passDraws.reduce((acc, d) => acc + d.gpuTimeMs, 0) * 100) / 100;
    const drawCalls = passDraws.reduce((acc, d) => acc + d.drawCalls, 0);
    const vertexCount = passDraws.reduce((acc, d) => acc + d.vertexCount, 0);
    const primitiveCount = passDraws.reduce((acc, d) => acc + d.primitiveCount, 0);
    const scaledBandwidthMb =
      Math.round(p.bandwidthMb * pixelScaleFactor * bandwidthTexMultiplier * 10) / 10;

    return {
      ...p,
      bandwidthMb: scaledBandwidthMb,
      gpuTimeMs,
      sharePct:
        totalGpuTimeMs > 0 ? Math.round((gpuTimeMs / totalGpuTimeMs) * 1000) / 10 : 0,
      drawCalls,
      vertexCount,
      primitiveCount,
    };
  });

  const totalDrawCalls = evaluatedPasses.reduce((acc, p) => acc + p.drawCalls, 0);
  const totalVertices = evaluatedPasses.reduce((acc, p) => acc + p.vertexCount, 0);
  const totalPrimitives = evaluatedPasses.reduce((acc, p) => acc + p.primitiveCount, 0);
  const totalBandwidthMb = evaluatedPasses.reduce((acc, p) => acc + p.bandwidthMb, 0);
  const estimatedBandwidthGbPerSec =
    totalGpuTimeMs > 0
      ? Math.round((totalBandwidthMb / 1024 / (totalGpuTimeMs / 1000)) * 10) / 10
      : 0;

  const gmemPassCount = evaluatedPasses.filter((p) => p.tileMode === 'GMEM-binning').length;
  const sysmemPassCount = evaluatedPasses.filter((p) => p.tileMode === 'SysMem-direct').length;
  const budgetUtilizationPct = Math.round((totalGpuTimeMs / targetFrameBudgetMs) * 100);

  const bottlenecks: { severity: 'warn' | 'ok'; title: string; detail: string }[] = [];

  if (totalGpuTimeMs > targetFrameBudgetMs) {
    bottlenecks.push({
      severity: 'warn',
      title: `Exceeds ${profile.adreno.dynamicResTargetFps === 60 ? '60 FPS (16.67ms)' : '30 FPS (33.33ms)'} GPU Budget`,
      detail: `Estimated ${totalGpuTimeMs.toFixed(2)} ms at ${scaleX.toFixed(2)}x/${scaleY.toFixed(2)}x scale. Lower internal draw scale or enable DRS fallback in Adreno NDK.`,
    });
  } else {
    bottlenecks.push({
      severity: 'ok',
      title: `Within ${profile.adreno.dynamicResTargetFps === 60 ? '60 FPS' : '30 FPS'} Adreno Frame Budget`,
      detail: `Running at ${totalGpuTimeMs.toFixed(2)} ms (${budgetUtilizationPct}% of ${targetFrameBudgetMs.toFixed(2)} ms budget) on ${profile.adreno.targetSocTier}.`,
    });
  }

  if (sysmemPassCount > 0) {
    bottlenecks.push({
      severity: 'warn',
      title: `${sysmemPassCount} Pass(es) Falling Back to SysMem Direct Mode`,
      detail:
        '4-MRT or un-tiled EDRAM clears exceed on-chip GMEM tile capacity; expect external LPDDR5 bandwidth pressure.',
    });
  }

  if (!isAstc) {
    bottlenecks.push({
      severity: 'warn',
      title: 'Uncompressed RGBA8 Textures Increasing Memory Traffic',
      detail: `Estimated ${estimatedBandwidthGbPerSec} GB/s texture read rate. Switching to ASTC in Stage 3 cuts texture fetch stalls.`,
    });
  }

  if (!shaderOpt.relaxPrecisionFp16) {
    bottlenecks.push({
      severity: 'warn',
      title: 'FP16 RelaxedPrecision Disabled for Fragment Shaders',
      detail:
        'Enabling RelaxedPrecision FP16 in Stage 4 doubles Adreno ALU throughput on heavy PBR/lighting draws.',
    });
  }

  return {
    totalGpuTimeMs,
    targetFrameBudgetMs,
    budgetUtilizationPct,
    totalDrawCalls,
    totalVertices,
    totalPrimitives,
    estimatedBandwidthGbPerSec,
    gmemPassCount,
    sysmemPassCount,
    evaluatedPasses,
    evaluatedDraws,
    bottlenecks,
  };
}

export function getAdrenoPeakBandwidthGbPerSec(tier: PortProfile['adreno']['targetSocTier']): number {
  if (tier === 'adreno-7xx-8xx') return 68.0; // LPDDR5X-8533 sustained GPU share
  if (tier === 'adreno-6xx') return 44.0; // LPDDR5-6400 sustained GPU share
  return 34.0; // Conservative Adreno 6xx/7xx fallback ceiling
}

export function generateLiveTelemetrySample(
  analysis: FrameAnalysisSummary,
  profile: PortProfile,
  tickIndex: number,
  sampleIntervalMs: number,
): LiveGpuTelemetrySample {
  const shaderOpt = profile.shaderOpt ?? DEFAULT_SHADER_OPT;
  const astc = profile.adreno.astcTranscode ?? DEFAULT_ASTC_CONFIG;
  const isAstc = profile.adreno.textureCompressionMode === 'bc-to-astc';
  const peakBw = getAdrenoPeakBandwidthGbPerSec(profile.adreno.targetSocTier);

  // Weighted draw-level averages across the active frame capture
  const totalTime = Math.max(0.1, analysis.totalGpuTimeMs);
  let weightedTexRatio = 0;
  let weightedAluRatio = 0;
  for (const d of analysis.evaluatedDraws) {
    const w = d.gpuTimeMs / totalTime;
    weightedTexRatio += d.texBoundRatio * w;
    weightedAluRatio += d.aluBoundRatio * w;
  }

  const astcTexRelief = isAstc
    ? astc.blockFootprint === '8x8'
      ? 0.62
      : astc.blockFootprint === '6x6'
        ? 0.72
        : 0.82
    : 1.32;
  const fp16RegRelief = shaderOpt.relaxPrecisionFp16 ? 0.62 : 1.18;
  const insertRelief = shaderOpt.eliminateDeadInserts ? 0.91 : 1.05;
  const uniformRelief = shaderOpt.scalarizeUniformLoads ? 0.92 : 1.04;
  const sysmemRatio =
    analysis.evaluatedPasses.length > 0
      ? analysis.sysmemPassCount / analysis.evaluatedPasses.length
      : 0;

  // Deterministic multi-harmonic micro-jitter representing camera pan + shader wave variance
  const phase = tickIndex * 0.43;
  const waveTex = Math.sin(phase) * 2.1 + Math.cos(phase * 0.57) * 1.1;
  const waveReg = Math.cos(phase * 0.81) * 1.6 + Math.sin(phase * 1.29) * 0.8;
  const waveMem = Math.sin(phase * 0.64 + 0.9) * 1.4;
  const waveBw = Math.sin(phase * 0.72 + 0.4) * 0.065 + Math.cos(phase * 1.18) * 0.035;

  const baseTexStall = Math.max(
    3.2,
    Math.min(44, weightedTexRatio * 36 * astcTexRelief * uniformRelief + waveTex),
  );
  const baseRegStall = Math.max(
    2.4,
    Math.min(34, weightedAluRatio * 22 * fp16RegRelief * insertRelief + waveReg),
  );
  const baseMemStall = Math.max(
    1.8,
    Math.min(28, (4.2 + sysmemRatio * 22 + (isAstc ? 0 : 4.5)) + waveMem),
  );

  const texStallPct = Math.round(baseTexStall * 10) / 10;
  const regSpillStallPct = Math.round(baseRegStall * 10) / 10;
  const memStallPct = Math.round(baseMemStall * 10) / 10;
  const shaderStallPct = Math.min(
    86,
    Math.round((texStallPct + regSpillStallPct + memStallPct) * 10) / 10,
  );
  const aluBusyPct = Math.max(
    12,
    Math.round((100 - shaderStallPct) * 10) / 10,
  );

  const baseBw = Math.max(2.5, analysis.estimatedBandwidthGbPerSec);
  const readWriteRatio = isAstc ? 0.67 : 0.73;
  const totalBandwidthGbPerSec = Math.max(
    2.0,
    Math.min(peakBw * 0.98, Math.round(baseBw * (1 + waveBw) * 10) / 10),
  );
  const readBandwidthGbPerSec =
    Math.round(totalBandwidthGbPerSec * readWriteRatio * 10) / 10;
  const writeBandwidthGbPerSec =
    Math.round((totalBandwidthGbPerSec - readBandwidthGbPerSec) * 10) / 10;
  const bandwidthSaturationPct = Math.min(
    100,
    Math.round((totalBandwidthGbPerSec / peakBw) * 1000) / 10,
  );

  const l1TexCacheHitPct = Math.max(
    42,
    Math.min(
      96.5,
      Math.round(
        ((isAstc ? 86.5 : 68.2) + Math.cos(phase * 0.5) * 2.4 - sysmemRatio * 7.5) * 10,
      ) / 10,
    ),
  );
  const gmemTileHitPct = Math.max(
    48,
    Math.min(
      99.0,
      Math.round(((1 - sysmemRatio * 0.72) * 96.2 + Math.sin(phase * 0.35) * 1.1) * 10) / 10,
    ),
  );
  const frameTimeMs = Math.max(
    2.0,
    Math.round((analysis.totalGpuTimeMs * (1 + waveBw * 0.6)) * 100) / 100,
  );

  const elapsedSec = (tickIndex * sampleIntervalMs) / 1000;
  const timestampLabel = `${elapsedSec.toFixed(1)}s`;

  return {
    tickIndex,
    timestampLabel,
    shaderStallPct,
    aluBusyPct,
    texStallPct,
    memStallPct,
    regSpillStallPct,
    readBandwidthGbPerSec,
    writeBandwidthGbPerSec,
    totalBandwidthGbPerSec,
    peakSocBandwidthGbPerSec: peakBw,
    bandwidthSaturationPct,
    l1TexCacheHitPct,
    gmemTileHitPct,
    frameTimeMs,
  };
}

