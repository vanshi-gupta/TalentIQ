import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Check,
  CheckCircle2,
  ExternalLink,
  FileText,
  FolderGit2,
  Github,
  Pencil,
  Plus,
  Save,
  Sparkles,
  Trash2,
  UploadCloud,
  Wand2,
  X,
} from 'lucide-react';
import { api, ApiError } from '../../services/api';
import { useApi } from '../../hooks/useApi';
import { useToast } from '../../context/ToastContext';
import { PageHeader } from '../../components/PageHeader';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';
import { IntegrityRadarCard } from '../../components/IntegrityRadarCard';
import { SkillsInput } from '../../components/forms/SkillsInput';
import { Badge, Button, Card, Field, inputClass, textareaClass } from '../../components/ui/primitives';
import { ErrorState, LoadingState } from '../../components/ui/states';
import { formatDateTime, formatFileSize } from '../../lib/utils';
import type { CertificationEntry, EducationEntry, ExperienceEntry, ProjectEntry, ResumeImpactDraft } from '../../types';

interface PortfolioFormState {
  id?: string;
  name: string;
  year: string;
  description: string;
  contributions: string;
  technologies: string[];
  demonstratedSkills: string[];
  githubUrl: string;
  demoUrl: string;
  syncSkillsToProfile: boolean;
}

const emptyPortfolioForm: PortfolioFormState = {
  name: '',
  year: '',
  description: '',
  contributions: '',
  technologies: [],
  demonstratedSkills: [],
  githubUrl: '',
  demoUrl: '',
  syncSkillsToProfile: true,
};

export default function MyResume() {
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const { data, loading, error, reload } = useApi(api.candidate.resume, []);
  const jobsApi = useApi(() => api.candidate.jobs(), []);
  const draftsApi = useApi(() => api.candidate.impactDrafts(), []);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [location, setLocation] = useState('');
  const [title, setTitle] = useState('');
  const [yearsExperience, setYearsExperience] = useState('0');
  const [expectedSalaryInr, setExpectedSalaryInr] = useState('');
  const [summary, setSummary] = useState('');
  const [skills, setSkills] = useState<string[]>([]);
  const [education, setEducation] = useState<EducationEntry[]>([]);
  const [experience, setExperience] = useState<ExperienceEntry[]>([]);
  const [projects, setProjects] = useState<ProjectEntry[]>([]);
  const [certifications, setCertifications] = useState<CertificationEntry[]>([]);
  const [saving, setSaving] = useState(false);

  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [replacePromptOpen, setReplacePromptOpen] = useState(false);
  const [uploading, setUploading] = useState(false);

  // Proof-of-Skill Portfolio state
  const [portfolioModalOpen, setPortfolioModalOpen] = useState(false);
  const [portfolioForm, setPortfolioForm] = useState<PortfolioFormState>(emptyPortfolioForm);
  const [savingProject, setSavingProject] = useState(false);

  // Resume Impact Lab state
  const [impactJobId, setImpactJobId] = useState('');
  const [analyzingImpact, setAnalyzingImpact] = useState(false);
  const [impactNotice, setImpactNotice] = useState<string | null>(null);
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [editingDraftText, setEditingDraftText] = useState('');
  const [applyingDrafts, setApplyingDrafts] = useState(false);

  useEffect(() => {
    if (!data?.candidate) return;
    const c = data.candidate;
    setName(c.name || '');
    setPhone(c.phone || '');
    setLocation(c.location || '');
    setTitle(c.title || '');
    setYearsExperience(String(c.yearsExperience ?? 0));
    setExpectedSalaryInr(c.expectedSalaryInr ? String(c.expectedSalaryInr) : '');
    setSummary(c.summary || '');
    setSkills(c.skills || []);
    setEducation(c.education || []);
    setExperience(c.experience || []);
    setProjects(c.projects || []);
    setCertifications(c.certifications || []);
  }, [data]);

  const uploadFile = async (file: File, confirmReplace: boolean) => {
    setUploading(true);
    try {
      const res = await api.candidate.uploadResume(file, confirmReplace);
      toast.success('Resume parsed and profile updated!');
      if (res.warnings.length > 0) {
        toast.info(res.warnings[0], 'Parsing notes');
      }
      setReplacePromptOpen(false);
      setPendingFile(null);
      reload();
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === 'REPLACE_CONFIRMATION_REQUIRED') {
        setPendingFile(file);
        setReplacePromptOpen(true);
      } else {
        toast.error(caught instanceof ApiError ? caught.message : 'Unable to upload resume.');
      }
    } finally {
      setUploading(false);
    }
  };

  const onFileSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    uploadFile(file, false);
  };

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.candidate.updateProfile({
        name: name.trim(),
        phone: phone.trim(),
        location: location.trim(),
        title: title.trim(),
        yearsExperience: Number(yearsExperience) || 0,
        expectedSalaryInr: expectedSalaryInr.trim() ? Number(expectedSalaryInr) : null,
        summary: summary.trim(),
        skills,
        education: education.filter((ed) => ed.degree.trim()),
        experience: experience.filter((ex) => ex.title.trim()),
        projects: projects.filter((p) => p.name.trim()),
        certifications: certifications.filter((c) => c.name.trim()),
      });
      toast.success('Profile details saved and Resume Integrity Radar refreshed.');
      reload();
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const openAddProject = () => {
    setPortfolioForm(emptyPortfolioForm);
    setPortfolioModalOpen(true);
  };

  const openEditProject = (proj: ProjectEntry) => {
    setPortfolioForm({
      id: proj.id,
      name: proj.name || '',
      year: proj.year || '',
      description: proj.description || '',
      contributions: proj.contributions || '',
      technologies: proj.technologies || [],
      demonstratedSkills: proj.demonstratedSkills || [],
      githubUrl: proj.githubUrl || '',
      demoUrl: proj.demoUrl || proj.url || '',
      syncSkillsToProfile: true,
    });
    setPortfolioModalOpen(true);
  };

  const savePortfolioProject = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProject(true);
    try {
      const payload = {
        name: portfolioForm.name.trim(),
        year: portfolioForm.year.trim(),
        description: portfolioForm.description.trim(),
        contributions: portfolioForm.contributions.trim(),
        technologies: portfolioForm.technologies,
        demonstratedSkills: portfolioForm.demonstratedSkills,
        githubUrl: portfolioForm.githubUrl.trim(),
        demoUrl: portfolioForm.demoUrl.trim(),
        syncSkillsToProfile: portfolioForm.syncSkillsToProfile,
      };
      if (portfolioForm.id) {
        await api.candidate.updatePortfolioProject(portfolioForm.id, payload);
        toast.success('Portfolio project updated and synced with match evidence.');
      } else {
        await api.candidate.addPortfolioProject(payload);
        toast.success('Proof-of-Skill project saved and linked to your profile!');
      }
      setPortfolioModalOpen(false);
      reload();
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : 'Unable to save portfolio project.');
    } finally {
      setSavingProject(false);
    }
  };

  const removePortfolioProject = async (projectId: string, projectName: string) => {
    try {
      await api.candidate.deletePortfolioProject(projectId);
      toast.info(`Removed "${projectName}" from portfolio.`);
      reload();
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : 'Unable to remove project.');
    }
  };

  const runImpactAnalysis = async () => {
    setAnalyzingImpact(true);
    try {
      const res = await api.candidate.analyzeImpact(impactJobId || undefined);
      draftsApi.setData({ drafts: res.drafts });
      setImpactNotice(res.notice);
      toast.success('Resume Impact Lab analysis complete.');
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : 'Unable to analyze resume impact.');
    } finally {
      setAnalyzingImpact(false);
    }
  };

  const updateDraftStatus = async (draft: ResumeImpactDraft, status: 'accepted' | 'rejected' | 'edited', editedText?: string) => {
    try {
      const res = await api.candidate.updateImpactDraft(draft.id, { status, ...(editedText ? { editedText } : {}) });
      draftsApi.setData({
        drafts: (draftsApi.data?.drafts ?? []).map((d) => (d.id === res.draft.id ? res.draft : d)),
      });
      setEditingDraftId(null);
      if (status === 'edited') toast.success('Improvement draft saved.');
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : 'Unable to update draft.');
    }
  };

  const applyApprovedDrafts = async () => {
    const approvedIds = (draftsApi.data?.drafts ?? [])
      .filter((d) => d.status === 'accepted' || d.status === 'edited')
      .map((d) => d.id);
    if (!approvedIds.length) {
      toast.warning('Accept or edit at least one suggestion first.');
      return;
    }
    setApplyingDrafts(true);
    try {
      const res = await api.candidate.applyImpactDrafts(approvedIds);
      draftsApi.setData({ drafts: res.drafts });
      toast.success(`Applied ${res.appliedCount} approved edit(s) to your profile. Original resume file preserved.`);
      reload();
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : 'Unable to apply drafts.');
    } finally {
      setApplyingDrafts(false);
    }
  };

  if (loading && !data) return <LoadingState label="Loading your resume, portfolio & Impact Lab…" />;
  if (error || !data) return <ErrorState message={error ?? 'Unable to load resume.'} onRetry={reload} />;

  const drafts = draftsApi.data?.drafts ?? [];
  const approvedCount = drafts.filter((d) => d.status === 'accepted' || d.status === 'edited').length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Candidate Portal · Intelligence Suite"
        title="My Resume, Proof-of-Skill & Impact Lab"
        description="Upload your PDF or DOCX resume, add Proof-of-Skill portfolio projects, and refine resume clarity in Resume Impact Lab."
        actions={
          <>
            <input ref={fileRef} type="file" accept=".pdf,.docx" className="hidden" onChange={onFileSelect} />
            <Button icon={UploadCloud} loading={uploading} onClick={() => fileRef.current?.click()}>
              {data.resumes.length > 0 ? 'Replace Resume (PDF/DOCX)' : 'Upload Resume (PDF/DOCX)'}
            </Button>
          </>
        }
      />

      {data.resumes.length > 0 && (
        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <FileText className="h-5 w-5 text-accent" />
              <div>
                <p className="text-sm font-bold text-plum-950">{data.resumes[0].originalName}</p>
                <p className="text-xs text-plum-600">{formatFileSize(data.resumes[0].fileSize)} · Uploaded {formatDateTime(data.resumes[0].createdAt)}</p>
              </div>
            </div>
            <Badge variant="success"><CheckCircle2 className="h-3 w-3" /> Parsed & Preserved</Badge>
          </div>
        </Card>
      )}

      {/* Resume Integrity Radar */}
      <IntegrityRadarCard report={data.integrityReport} perspective="candidate" />

      {/* Proof-of-Skill Portfolio */}
      <Card id="portfolio" className="p-6 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <div className="rounded-xl bg-lavender-100 p-2 text-accent">
              <FolderGit2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-plum-950">Proof-of-Skill Portfolio</h2>
              <p className="text-xs text-plum-600">
                Add verified projects with GitHub/demo links and demonstrated skills — recruiters and Match Intelligence see this evidence directly.
              </p>
            </div>
          </div>
          <Button size="sm" icon={Plus} onClick={openAddProject}>Add Project</Button>
        </div>

        {projects.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-lavender-300 bg-ivory p-6 text-center">
            <p className="text-sm font-semibold text-plum-950">No portfolio projects added yet</p>
            <p className="mt-1 text-xs text-plum-600">
              Add a real project with technologies, your contributions, and GitHub/demo links to back up your skills with verifiable proof.
            </p>
            <Button size="sm" variant="secondary" className="mt-3" icon={Plus} onClick={openAddProject}>
              Add First Project
            </Button>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {projects.map((proj, idx) => (
              <div key={proj.id ?? `${proj.name}-${idx}`} className="flex flex-col justify-between rounded-2xl border border-lavender-200 bg-ivory p-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-plum-950">{proj.name}</h3>
                      {proj.year && <p className="text-[11px] text-plum-600">Year: {proj.year}</p>}
                    </div>
                    <div className="flex gap-1">
                      <Button size="icon" variant="ghost" onClick={() => openEditProject(proj)} aria-label={`Edit ${proj.name}`}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      {proj.id && (
                        <Button size="icon" variant="danger" onClick={() => removePortfolioProject(proj.id!, proj.name)} aria-label={`Delete ${proj.name}`}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                  {proj.description && <p className="mt-2 text-xs leading-5 text-plum-900">{proj.description}</p>}
                  {proj.contributions && (
                    <p className="mt-1.5 text-xs leading-5 text-plum-700">
                      <strong>Contributions:</strong> {proj.contributions}
                    </p>
                  )}
                  {(proj.demonstratedSkills?.length || proj.technologies?.length) ? (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {(proj.demonstratedSkills ?? []).map((skill) => (
                        <span key={`ds-${skill}`} className="rounded-full border border-[#A8DFCA] bg-mint-100 px-2.5 py-0.5 text-[10px] font-semibold text-mint-700">
                          {skill}
                        </span>
                      ))}
                      {(proj.technologies ?? []).map((tech) => (
                        <span key={`tc-${tech}`} className="rounded-full border border-lavender-200 bg-white px-2.5 py-0.5 text-[10px] font-medium text-plum-900">
                          {tech}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>

                {(proj.githubUrl || proj.demoUrl || proj.url) && (
                  <div className="mt-3 flex flex-wrap gap-2 border-t border-lavender-100 pt-2.5">
                    {proj.githubUrl && (
                      <a href={proj.githubUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-plum-900 hover:text-accent">
                        <Github className="h-3.5 w-3.5" /> GitHub
                      </a>
                    )}
                    {(proj.demoUrl || proj.url) && (
                      <a href={proj.demoUrl || proj.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline">
                        <ExternalLink className="h-3.5 w-3.5" /> Live Demo
                      </a>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Resume Impact Lab */}
      <Card id="impact-lab" className="p-6 space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2.5">
            <div className="rounded-xl bg-babyblue-100 p-2 text-babyblue-700">
              <Wand2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-plum-950">Resume Impact Lab</h2>
              <p className="text-xs text-plum-600">
                Detects vague descriptions, passive phrasing, and missing project context — never fabricates metrics or overwrites your original file without consent.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              className={`${inputClass} sm:w-56`}
              value={impactJobId}
              onChange={(e) => setImpactJobId(e.target.value)}
              aria-label="Target job for Resume Impact Lab"
            >
              <option value="">General resume clarity</option>
              {(jobsApi.data?.jobs ?? []).map(({ job }) => (
                <option key={job.id} value={job.id}>Align to: {job.title}</option>
              ))}
            </select>
            <Button size="sm" icon={Sparkles} loading={analyzingImpact} onClick={runImpactAnalysis}>
              Analyze Resume Impact
            </Button>
          </div>
        </div>

        {impactNotice && (
          <div className="rounded-xl border border-lavender-200 bg-lavender-50/70 px-3.5 py-2.5 text-xs text-plum-800">
            {impactNotice}
          </div>
        )}

        {drafts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-lavender-200 bg-ivory p-5 text-xs text-plum-700">
            Click <strong>Analyze Resume Impact</strong> to inspect your summary, experience, and projects for clarity improvements and job alignment.
          </div>
        ) : (
          <>
            <div className="space-y-3">
              {drafts.map((draft) => {
                const isEditing = editingDraftId === draft.id;
                const displaySuggestion = draft.editedText || draft.suggestedText;
                return (
                  <div key={draft.id} className="rounded-2xl border border-lavender-200 bg-ivory p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="violet">{draft.section}</Badge>
                        <span className="text-xs font-bold text-plum-950">{draft.targetLabel}</span>
                        <Badge
                          variant={
                            draft.status === 'accepted' || draft.status === 'edited' || draft.status === 'applied'
                              ? 'success'
                              : draft.status === 'rejected'
                                ? 'danger'
                                : 'warning'
                          }
                        >
                          {draft.status}
                        </Badge>
                      </div>
                      <span className="text-[11px] font-medium text-plum-600">
                        Source: {draft.source === 'gemini' ? 'Gemini AI' : 'Deterministic Fallback'}
                      </span>
                    </div>

                    <p className="text-xs font-medium text-plum-800">{draft.issueSummary}</p>

                    <div className="grid gap-3 md:grid-cols-2">
                      <div className="rounded-xl border border-lavender-100 bg-white p-3 text-xs">
                        <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-plum-500">Current Text</p>
                        <p className="text-plum-800">{draft.originalText}</p>
                      </div>
                      <div className="rounded-xl border border-[#A8DFCA] bg-white p-3 text-xs">
                        <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-mint-700">
                          {draft.editedText ? 'Saved Draft' : 'Suggested Improvement'}
                        </p>
                        {isEditing ? (
                          <div className="space-y-2">
                            <textarea
                              className={textareaClass}
                              rows={3}
                              value={editingDraftText}
                              onChange={(e) => setEditingDraftText(e.target.value)}
                            />
                            <div className="flex gap-2">
                              <Button
                                size="sm"
                                onClick={() => updateDraftStatus(draft, 'edited', editingDraftText)}
                              >
                                Save Draft
                              </Button>
                              <Button size="sm" variant="secondary" onClick={() => setEditingDraftId(null)}>
                                Cancel
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <p className="text-plum-950">{displaySuggestion}</p>
                        )}
                      </div>
                    </div>

                    {draft.status !== 'applied' && !isEditing && (
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          size="sm"
                          variant={draft.status === 'accepted' ? 'primary' : 'secondary'}
                          icon={Check}
                          onClick={() => updateDraftStatus(draft, 'accepted')}
                        >
                          Accept
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          icon={Pencil}
                          onClick={() => {
                            setEditingDraftId(draft.id);
                            setEditingDraftText(displaySuggestion);
                          }}
                        >
                          Edit Draft
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          icon={X}
                          onClick={() => updateDraftStatus(draft, 'rejected')}
                        >
                          Reject
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-lavender-100 pt-3">
              <p className="text-xs text-plum-600">
                {approvedCount} accepted/edited draft(s) ready. Applying updates your editable TalentIQ profile only; your uploaded resume file stays intact.
              </p>
              <Button
                size="sm"
                icon={Save}
                disabled={approvedCount === 0}
                loading={applyingDrafts}
                onClick={applyApprovedDrafts}
              >
                Apply Approved Edits ({approvedCount})
              </Button>
            </div>
          </>
        )}
      </Card>

      {/* Editable Extracted Profile */}
      <form onSubmit={saveProfile}>
        <Card className="p-6 space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg font-bold text-plum-950">Review & Correct Extracted Information</h2>
              <p className="text-xs text-plum-600">Indian formats supported (+91 phone, INR package, Indian cities & degrees).</p>
            </div>
            <Button type="submit" icon={Save} loading={saving}>Save Corrections</Button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Full name *"><input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} required /></Field>
            <Field label="Phone (+91)"><input className={inputClass} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98765 43210" /></Field>
            <Field label="City & State"><input className={inputClass} value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Bengaluru, Karnataka" /></Field>
            <Field label="Target / Current Title"><input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Full Stack Developer" /></Field>
            <Field label="Experience (years)"><input type="number" min="0" max="50" step="0.5" className={inputClass} value={yearsExperience} onChange={(e) => setYearsExperience(e.target.value)} /></Field>
            <Field label="Expected Annual Package (INR ₹)" hint="e.g. 1000000 for ₹10 LPA">
              <input type="number" min="0" step="50000" className={inputClass} value={expectedSalaryInr} onChange={(e) => setExpectedSalaryInr(e.target.value)} placeholder="e.g. 1000000" />
            </Field>
          </div>

          <Field label="Professional Summary">
            <textarea className={textareaClass} rows={3} value={summary} onChange={(e) => setSummary(e.target.value)} />
          </Field>

          <SkillsInput label="Skills" value={skills} onChange={setSkills} />

          {/* Experience Section */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-bold text-plum-950">Work Experience</h3>
              <Button size="sm" variant="secondary" icon={Plus} onClick={() => setExperience([...experience, { title: '', company: '', start: '', end: '', description: '' }])}>
                Add Role
              </Button>
            </div>
            <div className="space-y-3">
              {experience.map((exp, idx) => (
                <div key={idx} className="grid gap-3 rounded-xl border border-lavender-100 bg-ivory p-3 sm:grid-cols-2">
                  <input className={inputClass} value={exp.title} onChange={(e) => setExperience(experience.map((x, i) => (i === idx ? { ...x, title: e.target.value } : x)))} placeholder="Role title" />
                  <input className={inputClass} value={exp.company ?? ''} onChange={(e) => setExperience(experience.map((x, i) => (i === idx ? { ...x, company: e.target.value } : x)))} placeholder="Company" />
                  <div className="flex gap-2">
                    <input className={inputClass} value={exp.start ?? ''} onChange={(e) => setExperience(experience.map((x, i) => (i === idx ? { ...x, start: e.target.value } : x)))} placeholder="Start (e.g. Jan 2023)" />
                    <input className={inputClass} value={exp.end ?? ''} onChange={(e) => setExperience(experience.map((x, i) => (i === idx ? { ...x, end: e.target.value } : x)))} placeholder="End (e.g. Present)" />
                  </div>
                  <div className="flex gap-2">
                    <input className={inputClass} value={exp.description ?? ''} onChange={(e) => setExperience(experience.map((x, i) => (i === idx ? { ...x, description: e.target.value } : x)))} placeholder="Key responsibilities & outcomes" />
                    <Button size="icon" variant="danger" onClick={() => setExperience(experience.filter((_, i) => i !== idx))} aria-label="Remove role"><Trash2 className="h-4 w-4" /></Button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Education Section */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-bold text-plum-950">Education</h3>
              <Button size="sm" variant="secondary" icon={Plus} onClick={() => setEducation([...education, { degree: '', field: '', institution: '', year: '' }])}>
                Add Education
              </Button>
            </div>
            <div className="space-y-3">
              {education.map((ed, idx) => (
                <div key={idx} className="grid gap-3 rounded-xl border border-lavender-100 bg-ivory p-3 sm:grid-cols-4">
                  <input className={inputClass} value={ed.degree} onChange={(e) => setEducation(education.map((x, i) => (i === idx ? { ...x, degree: e.target.value } : x)))} placeholder="Degree (B.Tech, MCA)" />
                  <input className={inputClass} value={ed.field ?? ''} onChange={(e) => setEducation(education.map((x, i) => (i === idx ? { ...x, field: e.target.value } : x)))} placeholder="Field" />
                  <input className={inputClass} value={ed.institution ?? ''} onChange={(e) => setEducation(education.map((x, i) => (i === idx ? { ...x, institution: e.target.value } : x)))} placeholder="College / University" />
                  <div className="flex gap-2">
                    <input className={inputClass} value={ed.year ?? ''} onChange={(e) => setEducation(education.map((x, i) => (i === idx ? { ...x, year: e.target.value } : x)))} placeholder="Year" />
                    <Button size="icon" variant="danger" onClick={() => setEducation(education.filter((_, i) => i !== idx))} aria-label="Remove education"><Trash2 className="h-4 w-4" /></Button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end border-t border-lavender-100 pt-4">
            <Button type="submit" icon={Save} loading={saving}>Save & Re-run Integrity Radar</Button>
          </div>
        </Card>
      </form>

      {/* Proof-of-Skill Project Modal */}
      <Modal
        open={portfolioModalOpen}
        onClose={() => setPortfolioModalOpen(false)}
        title={portfolioForm.id ? 'Edit Proof-of-Skill Project' : 'Add Proof-of-Skill Project'}
        description="Connect real projects, technologies, and repository/demo links to your Evidence Ledger."
        size="lg"
      >
        <form onSubmit={savePortfolioProject} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Field label="Project Name *">
                <input
                  className={inputClass}
                  required
                  value={portfolioForm.name}
                  onChange={(e) => setPortfolioForm({ ...portfolioForm, name: e.target.value })}
                  placeholder="e.g. Real-Time Fraud Detection Pipeline"
                />
              </Field>
            </div>
            <Field label="Year">
              <input
                className={inputClass}
                value={portfolioForm.year}
                onChange={(e) => setPortfolioForm({ ...portfolioForm, year: e.target.value })}
                placeholder="2026"
              />
            </Field>
          </div>

          <Field label="Project Description *">
            <textarea
              className={textareaClass}
              rows={3}
              required
              minLength={10}
              value={portfolioForm.description}
              onChange={(e) => setPortfolioForm({ ...portfolioForm, description: e.target.value })}
              placeholder="What problem does it solve and what did you build?"
            />
          </Field>

          <Field label="Your Contributions">
            <textarea
              className={textareaClass}
              rows={2}
              value={portfolioForm.contributions}
              onChange={(e) => setPortfolioForm({ ...portfolioForm, contributions: e.target.value })}
              placeholder="Specific architecture, APIs, tests, or performance work you owned"
            />
          </Field>

          <SkillsInput
            label="Technologies Used"
            value={portfolioForm.technologies}
            onChange={(technologies) => setPortfolioForm({ ...portfolioForm, technologies })}
          />

          <SkillsInput
            label="Skills Demonstrated"
            value={portfolioForm.demonstratedSkills}
            onChange={(demonstratedSkills) => setPortfolioForm({ ...portfolioForm, demonstratedSkills })}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="GitHub URL">
              <input
                type="url"
                className={inputClass}
                value={portfolioForm.githubUrl}
                onChange={(e) => setPortfolioForm({ ...portfolioForm, githubUrl: e.target.value })}
                placeholder="https://github.com/username/project"
              />
            </Field>
            <Field label="Live Demo URL">
              <input
                type="url"
                className={inputClass}
                value={portfolioForm.demoUrl}
                onChange={(e) => setPortfolioForm({ ...portfolioForm, demoUrl: e.target.value })}
                placeholder="https://demo.example.com"
              />
            </Field>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-plum-900">
            <input
              type="checkbox"
              checked={portfolioForm.syncSkillsToProfile}
              onChange={(e) => setPortfolioForm({ ...portfolioForm, syncSkillsToProfile: e.target.checked })}
              className="h-4 w-4 rounded border-lavender-300 text-accent"
            />
            Also add demonstrated skills & technologies to my searchable profile skills
          </label>

          <div className="flex justify-end gap-2 border-t border-lavender-100 pt-3">
            <Button type="button" variant="secondary" onClick={() => setPortfolioModalOpen(false)}>Cancel</Button>
            <Button type="submit" icon={Save} loading={savingProject}>
              {portfolioForm.id ? 'Update Project' : 'Save Project'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={replacePromptOpen}
        onClose={() => { setReplacePromptOpen(false); setPendingFile(null); }}
        onConfirm={() => pendingFile && uploadFile(pendingFile, true)}
        loading={uploading}
        destructive={false}
        title="Replace your existing resume?"
        description={`Uploading "${pendingFile?.name ?? 'new file'}" will update your extracted resume text and profile fields. Confirm to continue.`}
        confirmLabel="Confirm & Replace"
      />
    </div>
  );
}
