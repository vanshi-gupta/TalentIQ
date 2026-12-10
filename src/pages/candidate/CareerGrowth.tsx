import { useEffect, useState } from 'react';
import {
  BookmarkPlus,
  CheckCircle2,
  Circle,
  Compass,
  FileCheck2,
  GraduationCap,
  Lightbulb,
  RefreshCw,
  ShieldAlert,
  Target,
  Trash2,
} from 'lucide-react';
import { api, ApiError } from '../../services/api';
import { useApi } from '../../hooks/useApi';
import { useToast } from '../../context/ToastContext';
import { PageHeader } from '../../components/PageHeader';
import { Badge, Button, Card, inputClass, ProgressBar } from '../../components/ui/primitives';
import { ErrorState, LoadingState } from '../../components/ui/states';
import type { CandidateRoadmap } from '../../types';

export default function CareerGrowth() {
  const toast = useToast();
  const [selectedJobId, setSelectedJobId] = useState('');
  const [targetRoleInput, setTargetRoleInput] = useState('');
  const [activeRoadmapId, setActiveRoadmapId] = useState<string | null>(null);
  const [savingRoadmap, setSavingRoadmap] = useState(false);

  const jobsApi = useApi(() => api.candidate.jobs(), []);
  const gapsApi = useApi(() => api.candidate.skillGaps(selectedJobId || undefined), [selectedJobId]);
  const roadmapsApi = useApi(() => api.candidate.roadmaps(), []);

  const roadmaps = roadmapsApi.data?.roadmaps ?? [];

  useEffect(() => {
    if (!roadmaps.length) return;
    if (!activeRoadmapId || !roadmaps.some((r) => r.id === activeRoadmapId)) {
      setActiveRoadmapId(roadmaps[0].id);
    }
  }, [roadmaps, activeRoadmapId]);

  const activeRoadmap: CandidateRoadmap | undefined =
    roadmaps.find((r) => r.id === activeRoadmapId) ?? roadmaps[0];

  const toggleMilestone = async (milestoneId: string, completed: boolean) => {
    if (!activeRoadmap) return;
    try {
      const res = await api.candidate.toggleMilestone(milestoneId, completed, activeRoadmap.id);
      roadmapsApi.setData({
        roadmaps: roadmaps.map((r) => (r.id === res.roadmap.id ? res.roadmap : r)),
      });
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : 'Unable to update milestone.');
    }
  };

  const saveNewRoadmap = async (mode: 'job' | 'custom') => {
    if (mode === 'custom' && !targetRoleInput.trim()) {
      return toast.warning('Enter a target role first.');
    }
    if (mode === 'job' && !selectedJobId) {
      return toast.warning('Select a specific job above to save its tailored roadmap.');
    }
    setSavingRoadmap(true);
    try {
      const res = await api.candidate.saveRoadmap(
        mode === 'job' ? { jobId: selectedJobId } : { targetRole: targetRoleInput.trim() },
      );
      roadmapsApi.setData({ roadmaps: res.roadmaps });
      setActiveRoadmapId(res.roadmap.id);
      if (mode === 'custom') setTargetRoleInput('');
      toast.success(`Saved Career Bridge roadmap for ${res.roadmap.targetRole}.`);
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : 'Unable to save roadmap.');
    } finally {
      setSavingRoadmap(false);
    }
  };

  const removeRoadmap = async (id: string) => {
    try {
      const res = await api.candidate.deleteRoadmap(id);
      roadmapsApi.setData({ roadmaps: res.roadmaps });
      if (activeRoadmapId === id) setActiveRoadmapId(res.roadmaps[0]?.id ?? null);
      toast.info('Saved roadmap removed.');
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : 'Unable to delete roadmap.');
    }
  };

  if (gapsApi.error) return <ErrorState message={gapsApi.error} onRetry={gapsApi.reload} />;

  const documentedSkills = gapsApi.data?.documentedSkills ?? [];
  const needsMoreEvidence = gapsApi.data?.needsMoreEvidence ?? [];
  const completedCount = activeRoadmap?.milestones.filter((m) => m.completed).length ?? 0;
  const totalCount = activeRoadmap?.milestones.length ?? 0;
  const pct = totalCount ? Math.round((completedCount / totalCount) * 100) : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Career Bridge · Skill & Roadmap Engine"
        title="Career Bridge: Skill Gaps & Saved Roadmaps"
        description="See which skills have documented evidence, which need stronger project proof, and build persistent learning roadmaps for your target jobs."
      />

      {/* Skill Gap & Evidence Classification */}
      <Card className="p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <div className="rounded-xl bg-lavender-100 p-2 text-accent">
              <Target className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-plum-950">Career Bridge Skill Analysis</h2>
              <p className="text-xs text-plum-600">Grounded in your resume, portfolio evidence, and real open jobs — never fabricates progress.</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              className={`${inputClass} sm:w-64`}
              value={selectedJobId}
              onChange={(e) => setSelectedJobId(e.target.value)}
              aria-label="Target job for skill gap"
            >
              <option value="">Across all active roles</option>
              {(jobsApi.data?.jobs ?? []).map(({ job }) => (
                <option key={job.id} value={job.id}>{job.title}</option>
              ))}
            </select>
            {selectedJobId && (
              <Button size="sm" variant="secondary" icon={BookmarkPlus} loading={savingRoadmap} onClick={() => saveNewRoadmap('job')}>
                Save Job Roadmap
              </Button>
            )}
          </div>
        </div>

        {/* Documented Evidence vs Needs More Evidence */}
        {!gapsApi.loading && (
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-[#A8DFCA] bg-mint-100/40 p-4">
              <div className="flex items-center gap-2 text-xs font-bold text-mint-700">
                <FileCheck2 className="h-4 w-4" />
                Skills with Documented Evidence ({documentedSkills.length})
              </div>
              <p className="mt-0.5 text-[11px] text-plum-700">Confirmed in your work experience or Proof-of-Skill portfolio projects.</p>
              {documentedSkills.length > 0 ? (
                <div className="mt-2.5 space-y-1.5">
                  {documentedSkills.slice(0, 6).map((item) => (
                    <div key={item.skill} className="rounded-xl border border-[#A8DFCA] bg-white px-3 py-2 text-xs">
                      <span className="font-bold text-plum-950">{item.skill}</span>
                      <span className="ml-2 text-[11px] font-medium text-mint-700">· {item.source}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-xs text-plum-600">Add projects or role descriptions in My Resume & Portfolio to document skill proof.</p>
              )}
            </div>

            <div className="rounded-2xl border border-[#F2D57A] bg-butter-100/45 p-4">
              <div className="flex items-center gap-2 text-xs font-bold text-butter-700">
                <ShieldAlert className="h-4 w-4" />
                Skills Requiring More Evidence ({needsMoreEvidence.length})
              </div>
              <p className="mt-0.5 text-[11px] text-plum-700">Listed on your profile without supporting project or work excerpts yet.</p>
              {needsMoreEvidence.length > 0 ? (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {needsMoreEvidence.map((skill) => (
                    <span key={skill} className="rounded-full border border-[#F2D57A] bg-white px-2.5 py-1 text-xs font-medium text-plum-900">
                      {skill}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-xs text-mint-700">Your listed skills are well backed by work or project evidence.</p>
              )}
            </div>
          </div>
        )}

        {/* Skills to Develop */}
        {gapsApi.loading ? (
          <LoadingState label="Analyzing skill gaps…" />
        ) : (gapsApi.data?.gaps ?? []).length === 0 ? (
          <div className="mt-4 rounded-2xl border border-[#A8DFCA] bg-mint-100/50 p-4 text-xs font-medium text-mint-700">
            Your skills already cover the core requirements of this target! Focus on deepening project impact and interview prep.
          </div>
        ) : (
          <div className="mt-5">
            <h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-plum-700">
              Skills You Could Develop & Practical Projects ({gapsApi.data?.gaps.length})
            </h3>
            <div className="grid gap-4 md:grid-cols-2">
              {(gapsApi.data?.gaps ?? []).map((gap) => (
                <div key={gap.skill} className="rounded-2xl border border-lavender-200 bg-ivory p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-display text-sm font-bold text-plum-950">{gap.skill}</h4>
                    <Badge variant={gap.priority === 'required' ? 'danger' : 'warning'}>
                      {gap.priority === 'required' ? 'High Priority' : 'Preferred'}
                    </Badge>
                  </div>
                  <p className="text-xs text-plum-800"><strong>Why it matters:</strong> {gap.whyItMatters}</p>
                  <p className="text-xs text-plum-700"><strong>Current status:</strong> {gap.currentLevel}</p>
                  <div className="rounded-xl border border-lavender-100 bg-white p-3 text-xs space-y-1.5">
                    <p className="font-semibold text-accent flex items-center gap-1"><Lightbulb className="h-3.5 w-3.5" /> Practical Project Idea</p>
                    <p className="text-plum-900">{gap.projectIdea}</p>
                    <p className="text-[11px] text-plum-600"><strong>How to demonstrate:</strong> {gap.demonstrationTip}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>

      {/* Persisted Career Roadmaps */}
      <Card className="p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <div className="rounded-xl bg-mint-100 p-2 text-mint-700">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-plum-950">
                Saved Career Roadmaps {activeRoadmap ? `· ${activeRoadmap.targetRole}` : ''}
              </h2>
              <p className="text-xs text-plum-600">Generate, save, and track progress across multiple target roles — saved in SQLite across refreshes.</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              className={`${inputClass} sm:w-52`}
              value={targetRoleInput}
              onChange={(e) => setTargetRoleInput(e.target.value)}
              placeholder="New target role (e.g. ML Engineer)"
            />
            <Button size="sm" variant="secondary" icon={RefreshCw} loading={savingRoadmap} onClick={() => saveNewRoadmap('custom')}>
              Generate & Save
            </Button>
          </div>
        </div>

        {/* Saved Roadmaps Switcher */}
        {roadmaps.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-b border-lavender-100 pb-4">
            {roadmaps.map((rm) => {
              const isSelected = rm.id === activeRoadmap?.id;
              const done = rm.milestones.filter((m) => m.completed).length;
              return (
                <div
                  key={rm.id}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                    isSelected
                      ? 'border-accent bg-accent text-white'
                      : 'border-lavender-200 bg-ivory text-plum-800 hover:bg-lavender-50'
                  }`}
                >
                  <button type="button" onClick={() => setActiveRoadmapId(rm.id)}>
                    {rm.targetRole} ({done}/{rm.milestones.length})
                  </button>
                  {roadmaps.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeRoadmap(rm.id)}
                      className={`ml-1 rounded-full p-0.5 ${isSelected ? 'hover:bg-white/20' : 'text-plum-500 hover:text-peach-700'}`}
                      aria-label={`Delete ${rm.targetRole} roadmap`}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {activeRoadmap && (
          <>
            <div className="mt-4 flex items-center justify-between text-xs font-semibold text-plum-900">
              <span>Progress: {completedCount} of {totalCount} milestones completed</span>
              <span>{pct}%</span>
            </div>
            <ProgressBar value={pct} color="#236B50" className="mt-2" height="h-2.5" />

            <div className="mt-5 space-y-3">
              {activeRoadmap.milestones.map((ms) => (
                <button
                  key={ms.id}
                  type="button"
                  onClick={() => toggleMilestone(ms.id, !ms.completed)}
                  className={`flex w-full items-start gap-3 rounded-2xl border p-4 text-left transition ${
                    ms.completed
                      ? 'border-[#A8DFCA] bg-mint-100/45'
                      : 'border-lavender-200 bg-ivory hover:bg-lavender-50/70'
                  }`}
                >
                  {ms.completed ? (
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-mint-700" />
                  ) : (
                    <Circle className="mt-0.5 h-5 w-5 shrink-0 text-plum-400" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`text-sm font-bold ${ms.completed ? 'text-mint-700 line-through' : 'text-plum-950'}`}>
                        {ms.title}
                      </span>
                      <Badge variant="violet">{ms.skill}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-plum-700">{ms.description}</p>
                    <p className="mt-1.5 flex items-center gap-1 text-[11px] font-medium text-accent">
                      <Compass className="h-3 w-3" /> Project: {ms.projectIdea}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
