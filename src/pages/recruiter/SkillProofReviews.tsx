import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  CheckCircle2,
  ClipboardCheck,
  Download,
  ExternalLink,
  Github,
  Plus,
  Sparkles,
} from 'lucide-react';
import { api, ApiError } from '../../services/api';
import { useApi } from '../../hooks/useApi';
import { useToast } from '../../context/ToastContext';
import { PageHeader } from '../../components/PageHeader';
import { Modal } from '../../components/ui/Modal';
import { SkillsInput } from '../../components/forms/SkillsInput';
import { Badge, Button, Card, Field, inputClass, textareaClass } from '../../components/ui/primitives';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/states';
import { formatDateTime, formatFileSize } from '../../lib/utils';
import type { SkillProofRubricScore, SkillProofSubmission, SkillProofSubmissionStatus } from '../../types';

const CATEGORIES = [
  'Programming and Software Development',
  'Data Analysis',
  'Electrical Engineering',
  'Business and Management',
  'HR and Recruitment',
  'Communication and Problem Solving',
] as const;

const STATUS_META: Record<SkillProofSubmissionStatus, { label: string; variant: 'info' | 'warning' | 'success' | 'danger' | 'violet' }> = {
  submitted: { label: 'Submitted', variant: 'info' },
  under_review: { label: 'Under Review', variant: 'warning' },
  needs_revision: { label: 'Needs Revision', variant: 'danger' },
  reviewed: { label: 'Reviewed', variant: 'violet' },
  verified: { label: 'Verified', variant: 'success' },
};

export default function SkillProofReviews() {
  const toast = useToast();
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');

  const subsApi = useApi(
    () =>
      api.skillProof.submissions({
        status: statusFilter || undefined,
        category: categoryFilter || undefined,
      }),
    [statusFilter, categoryFilter],
  );
  const challengesApi = useApi(() => api.skillProof.challenges(), []);

  // Review Modal state
  const [reviewTarget, setReviewTarget] = useState<SkillProofSubmission | null>(null);
  const [reviewStatus, setReviewStatus] = useState<Exclude<SkillProofSubmissionStatus, 'submitted'>>('reviewed');
  const [reviewerFeedback, setReviewerFeedback] = useState('');
  const [rubricScores, setRubricScores] = useState<SkillProofRubricScore[]>([]);
  const [recordedSkills, setRecordedSkills] = useState<string[]>([]);
  const [aiDraftText, setAiDraftText] = useState<string | null>(null);
  const [aiDraftMeta, setAiDraftMeta] = useState<string | null>(null);
  const [loadingDraft, setLoadingDraft] = useState(false);
  const [savingReview, setSavingReview] = useState(false);

  // Create Challenge Modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState<string>(CATEGORIES[0]);
  const [newDifficulty, setNewDifficulty] = useState<'Beginner' | 'Intermediate' | 'Advanced'>('Intermediate');
  const [newSkills, setNewSkills] = useState<string[]>([]);
  const [newObjective, setNewObjective] = useState('');
  const [newInstructions, setNewInstructions] = useState('');
  const [newDeliverables, setNewDeliverables] = useState('');
  const [creatingChallenge, setCreatingChallenge] = useState(false);

  const submissions = subsApi.data?.submissions ?? [];

  const openReview = (sub: SkillProofSubmission) => {
    setReviewTarget(sub);
    setReviewStatus(sub.status === 'submitted' ? 'reviewed' : sub.status);
    setReviewerFeedback(sub.reviewerFeedback ?? '');
    setAiDraftText(sub.aiDraftFeedback ?? null);
    setAiDraftMeta(null);

    const criteria = sub.challenge?.rubric ?? [];
    if (sub.rubricScores.length > 0) {
      setRubricScores(sub.rubricScores);
    } else {
      setRubricScores(
        criteria.map((c) => ({
          criterionId: c.id,
          criterion: c.criterion,
          score: Math.round(c.maxScore * 0.8),
          maxScore: c.maxScore,
        })),
      );
    }

    setRecordedSkills(
      sub.recordedSkillEvidence.length > 0 ? sub.recordedSkillEvidence : (sub.challenge?.skills ?? []),
    );
  };

  const generateDraft = async () => {
    if (!reviewTarget) return;
    setLoadingDraft(true);
    try {
      const res = await api.skillProof.aiDraft(reviewTarget.id);
      setAiDraftText(res.draftFeedback);
      setAiDraftMeta(`${res.source === 'gemini' ? 'Gemini AI Draft' : 'Deterministic Rubric Draft'} — ${res.disclaimer}`);
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : 'Unable to generate feedback draft.');
    } finally {
      setLoadingDraft(false);
    }
  };

  const submitReview = async (e: FormEvent) => {
    e.preventDefault();
    if (!reviewTarget) return;
    setSavingReview(true);
    try {
      await api.skillProof.reviewSubmission(reviewTarget.id, {
        status: reviewStatus,
        reviewerFeedback: reviewerFeedback.trim(),
        rubricScores,
        recordedSkillEvidence: recordedSkills,
      });
      toast.success('Human review and skill evidence recorded.');
      setReviewTarget(null);
      subsApi.reload();
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : 'Unable to save review.');
    } finally {
      setSavingReview(false);
    }
  };

  const handleCreateChallenge = async (e: FormEvent) => {
    e.preventDefault();
    setCreatingChallenge(true);
    try {
      const deliverables = newDeliverables
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
      await api.skillProof.createChallenge({
        title: newTitle.trim(),
        category: newCategory,
        difficulty: newDifficulty,
        skills: newSkills.length ? newSkills : ['Problem Solving'],
        objective: newObjective.trim(),
        instructions: newInstructions.trim(),
        deliverables: deliverables.length ? deliverables : ['Written solution summary'],
        rubric: [
          { criterion: 'Technical / Domain Accuracy', maxScore: 40, description: 'Sound reasoning and valid solution design.' },
          { criterion: 'Completeness & Evidence', maxScore: 35, description: 'Covers expected deliverables and edge cases.' },
          { criterion: 'Clarity & Communication', maxScore: 25, description: 'Clear documentation and structure.' },
        ],
      });
      toast.success('SkillProof challenge published.');
      setCreateOpen(false);
      setNewTitle('');
      setNewObjective('');
      setNewInstructions('');
      setNewDeliverables('');
      setNewSkills([]);
      challengesApi.reload();
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : 'Unable to create challenge.');
    } finally {
      setCreatingChallenge(false);
    }
  };

  if (subsApi.error) return <ErrorState message={subsApi.error} onRetry={subsApi.reload} />;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="TalentIQ SkillProof Intelligence"
        title="SkillProof Reviews & Challenges"
        description="Evaluate candidate-submitted SkillProof challenges with a consistent rubric, record verified skill evidence, and publish custom challenges."
        actions={
          <Button icon={Plus} onClick={() => setCreateOpen(true)}>Create Challenge</Button>
        }
      />

      <Card className="p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <select className={inputClass} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by review status">
            <option value="">All submission statuses</option>
            <option value="submitted">Submitted</option>
            <option value="under_review">Under Review</option>
            <option value="needs_revision">Needs Revision</option>
            <option value="reviewed">Reviewed</option>
            <option value="verified">Verified</option>
          </select>
          <select className={inputClass} value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} aria-label="Filter by category">
            <option value="">All challenge categories</option>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
      </Card>

      {subsApi.loading && !subsApi.data ? (
        <LoadingState label="Loading authorized SkillProof submissions…" />
      ) : submissions.length === 0 ? (
        <Card>
          <EmptyState
            className="border-0 bg-transparent py-14"
            icon={Award}
            title="No SkillProof submissions to review yet"
            description="Only submissions authorized by candidates appear here. Candidates can complete challenges in the Candidate Portal."
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {submissions.map((sub) => {
            const meta = STATUS_META[sub.status];
            return (
              <Card key={sub.id} className="p-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link to={`/recruiter/candidates/${sub.candidateId}`} className="font-display text-base font-bold text-plum-950 hover:text-accent">
                        {sub.candidate?.name ?? 'Candidate'}
                      </Link>
                      <Badge variant={meta.variant} dot>{meta.label}</Badge>
                      {sub.totalScore !== null && <Badge variant="success">{sub.totalScore}% Rubric Score</Badge>}
                    </div>
                    <p className="text-xs font-semibold text-accent">
                      {sub.challenge?.title ?? 'Challenge'} · {sub.challenge?.category}
                    </p>
                    <p className="text-xs text-plum-600">
                      {sub.candidate?.title || 'Candidate'} · Submitted {formatDateTime(sub.updatedAt)}
                    </p>
                    <p className="line-clamp-2 text-xs leading-5 text-plum-800">{sub.writtenResponse}</p>
                    {sub.recordedSkillEvidence.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {sub.recordedSkillEvidence.map((s) => (
                          <Badge key={s} variant="success"><CheckCircle2 className="h-3 w-3" /> {s}</Badge>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-wrap gap-2">
                    <Button size="sm" icon={ClipboardCheck} onClick={() => openReview(sub)}>
                      Review Work
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Human Review Modal */}
      <Modal
        open={Boolean(reviewTarget)}
        onClose={() => setReviewTarget(null)}
        title={`Evaluate Submission · ${reviewTarget?.candidate?.name ?? 'Candidate'}`}
        description={reviewTarget?.challenge?.title}
        size="xl"
      >
        {reviewTarget && (
          <form onSubmit={submitReview} className="space-y-5">
            <div className="rounded-2xl border border-lavender-200 bg-ivory p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wide text-plum-600">Submitted Work</p>
                <div className="flex flex-wrap gap-3 text-xs">
                  {reviewTarget.repoUrl && (
                    <a href={reviewTarget.repoUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-accent hover:underline">
                      <Github className="h-3.5 w-3.5" /> Open Repo
                    </a>
                  )}
                  {reviewTarget.submissionUrl && (
                    <a href={reviewTarget.submissionUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-accent hover:underline">
                      <ExternalLink className="h-3.5 w-3.5" /> Open Project URL
                    </a>
                  )}
                  {reviewTarget.attachmentName && (
                    <a href={api.skillProof.attachmentUrl(reviewTarget.id)} className="inline-flex items-center gap-1 font-semibold text-plum-900 hover:text-accent">
                      <Download className="h-3.5 w-3.5" /> {reviewTarget.attachmentName} ({formatFileSize(reviewTarget.attachmentSize)})
                    </a>
                  )}
                </div>
              </div>
              <p className="whitespace-pre-wrap text-xs leading-5 text-plum-950">{reviewTarget.writtenResponse}</p>
            </div>

            {/* Rubric Scores */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold uppercase tracking-wide text-plum-700">Evaluation Rubric</p>
                <Button type="button" size="sm" variant="outline" icon={Sparkles} loading={loadingDraft} onClick={generateDraft}>
                  Draft AI Feedback Suggestion
                </Button>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                {rubricScores.map((r, idx) => (
                  <div key={r.criterionId} className="rounded-xl border border-lavender-200 bg-white p-3 space-y-1.5">
                    <p className="text-xs font-bold text-plum-950">{r.criterion}</p>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={0}
                        max={r.maxScore}
                        className={inputClass}
                        value={r.score}
                        onChange={(e) => {
                          const val = Math.min(r.maxScore, Math.max(0, Number(e.target.value) || 0));
                          setRubricScores(rubricScores.map((x, i) => (i === idx ? { ...x, score: val } : x)));
                        }}
                      />
                      <span className="shrink-0 text-xs font-semibold text-plum-600">/ {r.maxScore}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {aiDraftText && (
              <div className="rounded-2xl border border-[#A7CCF7] bg-babyblue-100/45 p-4 text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-babyblue-700">AI Feedback Draft (Human Review Required)</span>
                  <Button type="button" size="sm" variant="secondary" onClick={() => setReviewerFeedback(aiDraftText)}>
                    Copy Draft to Feedback
                  </Button>
                </div>
                <p className="whitespace-pre-wrap text-plum-900">{aiDraftText}</p>
                {aiDraftMeta && <p className="text-[11px] text-plum-600">{aiDraftMeta}</p>}
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Review Status *">
                <select
                  className={inputClass}
                  value={reviewStatus}
                  onChange={(e) => setReviewStatus(e.target.value as Exclude<SkillProofSubmissionStatus, 'submitted'>)}
                >
                  <option value="under_review">Under Review</option>
                  <option value="needs_revision">Needs Revision</option>
                  <option value="reviewed">Reviewed</option>
                  <option value="verified">Verified by Reviewer</option>
                </select>
              </Field>

              <SkillsInput
                label="Recorded Skill Evidence (confirmed by human reviewer)"
                value={recordedSkills}
                onChange={setRecordedSkills}
              />
            </div>

            <Field label="Reviewer Feedback *">
              <textarea
                className={textareaClass}
                rows={4}
                required
                minLength={5}
                value={reviewerFeedback}
                onChange={(e) => setReviewerFeedback(e.target.value)}
                placeholder="Provide specific rubric-based feedback and clarify which skills were demonstrated…"
              />
            </Field>

            <div className="flex justify-end gap-2 border-t border-lavender-100 pt-3">
              <Button type="button" variant="secondary" onClick={() => setReviewTarget(null)}>Cancel</Button>
              <Button type="submit" icon={CheckCircle2} loading={savingReview}>Save Human Evaluation</Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Create Challenge Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Role-Specific SkillProof Challenge"
        size="lg"
      >
        <form onSubmit={handleCreateChallenge} className="space-y-4">
          <Field label="Challenge Title *">
            <input className={inputClass} required value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="e.g. REST API Pagination & Auth Review" />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Category *">
              <select className={inputClass} value={newCategory} onChange={(e) => setNewCategory(e.target.value)}>
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="Difficulty *">
              <select className={inputClass} value={newDifficulty} onChange={(e) => setNewDifficulty(e.target.value as 'Beginner' | 'Intermediate' | 'Advanced')}>
                <option value="Beginner">Beginner</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced">Advanced</option>
              </select>
            </Field>
          </div>

          <SkillsInput label="Target Skills *" value={newSkills} onChange={setNewSkills} />

          <Field label="Objective *">
            <input className={inputClass} required minLength={10} value={newObjective} onChange={(e) => setNewObjective(e.target.value)} placeholder="What skill or engineering judgment should this demonstrate?" />
          </Field>

          <Field label="Instructions *">
            <textarea className={textareaClass} rows={4} required minLength={20} value={newInstructions} onChange={(e) => setNewInstructions(e.target.value)} placeholder="Step-by-step challenge prompt…" />
          </Field>

          <Field label="Expected Deliverables (one per line) *">
            <textarea className={textareaClass} rows={3} required value={newDeliverables} onChange={(e) => setNewDeliverables(e.target.value)} placeholder={'GitHub repo link\nBrief design write-up'} />
          </Field>

          <div className="flex justify-end gap-2 border-t border-lavender-100 pt-3">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" loading={creatingChallenge}>Publish Challenge</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
