import { CheckCircle2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { CodeExplorer } from './components/CodeExplorer';
import { Sidebar } from './components/Sidebar';
import { AdrenoNdkStage } from './components/stages/AdrenoNdkStage';
import { ExportBuildStage } from './components/stages/ExportBuildStage';
import { GpuProfilerStage } from './components/stages/GpuProfilerStage';
import { InspectorStage } from './components/stages/InspectorStage';
import { ManifestStage } from './components/stages/ManifestStage';
import { ShaderInspectorStage } from './components/stages/ShaderInspectorStage';
import { TouchOverlayStage } from './components/stages/TouchOverlayStage';
import { TopBar } from './components/TopBar';
import { createBlankProfile, STARTER_PROFILES } from './data/presets';
import { BinaryInspectionResult, PipelineStage, PortProfile } from './types/porting';
import { generateProjectFiles } from './utils/projectGenerator';
import { downloadProjectBundleZip } from './utils/zipExporter';

const STORAGE_KEY = 'rexglue_studio_profiles_v1';

function loadInitialProfiles(): PortProfile[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PortProfile[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Fall back to starter profiles
  }
  return STARTER_PROFILES;
}

export default function App() {
  const [profiles, setProfiles] = useState<PortProfile[]>(loadInitialProfiles);
  const [activeProfileId, setActiveProfileId] = useState<string>(
    () => loadInitialProfiles()[0].id,
  );
  const [activeStage, setActiveStage] = useState<PipelineStage>('inspector');
  const [inspection, setInspection] = useState<BinaryInspectionResult | null>(null);
  const [selectedFilePath, setSelectedFilePath] = useState<string>('port.sh');
  const [isExporting, setIsExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(profiles));
    } catch {
      // Ignore storage quota errors
    }
  }, [profiles]);

  const activeProfile =
    profiles.find((p) => p.id === activeProfileId) || profiles[0];

  const generatedFiles = useMemo(
    () => generateProjectFiles(activeProfile),
    [activeProfile],
  );

  // Keep selected file tab valid if slug changes manifest filename
  useEffect(() => {
    if (!generatedFiles.some((f) => f.path === selectedFilePath)) {
      setSelectedFilePath(generatedFiles[0]?.path || 'port.sh');
    }
  }, [generatedFiles, selectedFilePath]);

  function updateActiveProfile(updater: (prev: PortProfile) => PortProfile) {
    setProfiles((prevList) =>
      prevList.map((p) =>
        p.id === activeProfile.id
          ? { ...updater(p), updatedAt: new Date().toISOString().slice(0, 10) }
          : p,
      ),
    );
  }

  function handleCreateProfile() {
    const created = createBlankProfile(profiles.length + 1);
    setProfiles((prev) => [created, ...prev]);
    setActiveProfileId(created.id);
    setInspection(null);
    setActiveStage('inspector');
  }

  function handleDuplicateProfile(id: string) {
    const src = profiles.find((p) => p.id === id);
    if (!src) return;
    const copy: PortProfile = {
      ...structuredClone(src),
      id: `profile-${Date.now()}`,
      name: `${src.name} (Copy)`,
      slug: `${src.slug}_copy`,
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    setProfiles((prev) => [copy, ...prev]);
    setActiveProfileId(copy.id);
  }

  function handleDeleteProfile(id: string) {
    if (profiles.length <= 1) return;
    const remaining = profiles.filter((p) => p.id !== id);
    setProfiles(remaining);
    if (activeProfileId === id) {
      setActiveProfileId(remaining[0].id);
      setInspection(null);
    }
  }

  async function handleExportBundle() {
    setIsExporting(true);
    try {
      await downloadProjectBundleZip(activeProfile.slug, generatedFiles);
      setExportNotice(`Exported ${activeProfile.slug}-android.zip (${generatedFiles.length} files)`);
      setTimeout(() => setExportNotice(null), 3500);
    } finally {
      setIsExporting(false);
    }
  }

  // Auto-focus relevant generated file when switching stages
  function handleStageChange(stage: PipelineStage) {
    setActiveStage(stage);
    if (stage === 'manifest') {
      setSelectedFilePath(`${activeProfile.slug}_manifest.toml`);
    } else if (stage === 'adreno') {
      setSelectedFilePath('CMakeLists.txt');
    } else if (stage === 'shaders') {
      setSelectedFilePath('shaders/adreno_spirv_passes.cfg');
    } else if (stage === 'profiler') {
      setSelectedFilePath('profiler/adreno_gpu_profiler.toml');
    } else if (stage === 'touch') {
      setSelectedFilePath('android/app/src/main/res/raw/touch_overlay.json');
    } else if (stage === 'export') {
      setSelectedFilePath('port.sh');
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#0B0F17] text-slate-100">
      <TopBar
        activeStage={activeStage}
        onSelectStage={handleStageChange}
        onExportBundle={handleExportBundle}
        isExporting={isExporting}
      />

      {exportNotice && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-2 px-4 py-2.5 rounded-md bg-[#161E2E] border border-emerald-500/50 text-xs font-medium text-emerald-200 shadow-lg"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
          <span>{exportNotice}</span>
        </div>
      )}

      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        <Sidebar
          profiles={profiles}
          activeProfileId={activeProfile.id}
          activeStage={activeStage}
          onSelectProfile={(id) => {
            setActiveProfileId(id);
            setInspection(null);
          }}
          onCreateProfile={handleCreateProfile}
          onDuplicateProfile={handleDuplicateProfile}
          onDeleteProfile={handleDeleteProfile}
          onSelectStage={handleStageChange}
        />

        <main className="flex-1 min-w-0 grid grid-cols-1 xl:grid-cols-12 gap-5 p-5 lg:p-6">
          {/* Active Stage Configuration Panel */}
          <div className="xl:col-span-7 min-w-0">
            {activeStage === 'inspector' && (
              <InspectorStage
                profile={activeProfile}
                inspection={inspection}
                onInspectionChange={setInspection}
                onUpdateProfile={updateActiveProfile}
                onNextStage={() => handleStageChange('manifest')}
              />
            )}

            {activeStage === 'manifest' && (
              <ManifestStage
                profile={activeProfile}
                onUpdateProfile={updateActiveProfile}
                onNextStage={() => handleStageChange('adreno')}
              />
            )}

            {activeStage === 'adreno' && (
              <AdrenoNdkStage
                profile={activeProfile}
                onUpdateProfile={updateActiveProfile}
                onNextStage={() => handleStageChange('shaders')}
              />
            )}

            {activeStage === 'shaders' && (
              <ShaderInspectorStage
                profile={activeProfile}
                onUpdateProfile={updateActiveProfile}
                onNextStage={() => handleStageChange('profiler')}
              />
            )}

            {activeStage === 'profiler' && (
              <GpuProfilerStage
                profile={activeProfile}
                onUpdateProfile={updateActiveProfile}
                onNextStage={() => handleStageChange('touch')}
              />
            )}

            {activeStage === 'touch' && (
              <TouchOverlayStage
                profile={activeProfile}
                onUpdateProfile={updateActiveProfile}
                onNextStage={() => handleStageChange('export')}
              />
            )}

            {activeStage === 'export' && (
              <ExportBuildStage
                profile={activeProfile}
                files={generatedFiles}
                onExportBundle={handleExportBundle}
                isExporting={isExporting}
              />
            )}
          </div>

          {/* Live Generated Output Explorer */}
          <div className="xl:col-span-5 min-w-0 xl:sticky xl:top-6 xl:h-[calc(100vh-6.5rem)] min-h-[480px]">
            <CodeExplorer
              files={generatedFiles}
              selectedPath={selectedFilePath}
              onSelectPath={setSelectedFilePath}
            />
          </div>
        </main>
      </div>
    </div>
  );
}
