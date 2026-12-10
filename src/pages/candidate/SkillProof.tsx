import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  CalendarClock,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileCode2,
  FolderPlus,
  Github,
  Search,
  Send,
  Sparkles,
  UploadCloud,
} from 'lucide-react';
import { api, ApiError } from '../../services/api';
import { useApi } from '../../hooks/useApi';
import { useToast } from '../../context/ToastContext';
import { PageHeader } from '../../components/PageHeader';
import { Modal } from '../../components/ui/Modal';
import { Badge, Button, Card, Field, inputClass, SampleTag, textareaClass } from '../../components/ui/primitives';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/states';
import { formatDateTime, formatFileSize } from '../../lib/utils';
import type { SkillProofChallenge, SkillProofSubmission, SkillProofSubmissionStatus } from '../../types';

const CATEGORIES = [
  'All',
  'Programming and Software Development',
  'Data Analysis',
  'Electrical Engineering',
  'Business and Management',
  'HR and Recruitment',
  'Communication and Problem Solving',
];

const STATUS_BADGE: Record<SkillProofSubmissionStatus, { label: string; variant: 'info' | 'warning' | 'success' | 'danger' | 'violet' }> = {
  submitted: { label: 'Submitted', variant: 'info' },
  under_review: { label: 'Under Review', variant: 'warning' },
  needs_revision: { label: 'Needs Revision', variant: 'danger' },
  reviewed: { label: 'Reviewed', variant: 'violet' },
  verified: { label: 'Verified by Reviewer', variant: 'success' },
};

export default function SkillProof() {
  const toast = useToast();
  const [tab, setTab] = useState<'challenges' | 'submissions'>('challenges');
  const [category, setCategory] = useState('All');
  const [difficulty, setDifficulty] = useState('');
  const [search, setSearch] = useState('');

  const challengesApi = useApi(() => api.skillProof.challenges(), []);
  const subsApi = useApi(() => api.skillProof.mySubmissions(), []);

  const [activeChallenge, setActiveChallenge] = useState<SkillProofChallenge | null>(null);
  const [writtenResponse, setWrittenResponse] = useState('');
  const [repoUrl, setRepoUrl] = useState('');
  const [submissionUrl, setSubmissionUrl] = useState('');
  const [sharedWithRecruiters, setSharedWithRecruiters] = useState(true);
  const [attachment, setAttachment] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [addingPortfolioId, setAddingPortfolioId] = useState<string | null>(null);

  const challenges = challengesApi.data?.challenges ?? [];
  const submissions = subsApi.data?.submissions ?? [];

  const filteredChallenges = useMemo(() => {
    const q = search.trim().toLowerCase();
    return challenges.filter((c) => {
      if (category !== 'All' && c.category !== category) return false;
      if (difficulty && c.difficulty !== difficulty) return false;
      if (!q) return true;
      return [c.title, c.category, c.objective, c.skills.join(' ')].join(' ').toLowerCase().includes(q);
    });
  }, [challenges, category, difficulty, search]);

  const openChallenge = (challenge: SkillProofChallenge) => {
    setActiveChallenge(challenge);
    const existing = challenge.mySubmission;
    setWrittenResponse(existing?.writtenResponse ?? '');
    setRepoUrl(existing?.repoUrl ?? '');
    setSubmissionUrl(existing?.submissionUrl ?? '');
    setSharedWithRecruiters(existing ? existing.sharedWithRecruiters : true);
    setAttachment(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeChallenge) return;
    setSubmitting(true);
    try {
      await api.skillProof.submitChallenge(activeChallenge.id, {
        writtenResponse: writtenResponse.trim(),
        repoUrl: repoUrl.trim(),
        submissionUrl: submissionUrl.trim(),
        sharedWithRecruiters,
        attachment,
      });
      toast.success(`Submission saved for "${activeChallenge.title}".`);
      setActiveChallenge(null);
      challengesApi.reload();
      subsApi.reload();
      setTab('submissions');
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : 'Unable to submit SkillProof work.');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleSharing = async (sub: SkillProofSubmission) => {
    try {
      await api.skillProof.toggleSharing(sub.id, !sub.sharedWithRecruiters);
      toast.info(!sub.sharedWithRecruiters ? 'Submission shared with authorized recruiters.' : 'Submission set to private.');
      subsApi.reload();
      challengesApi.reload();
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : 'Unable to update sharing permission.');
    }
  };

  const addToPortfolio = async (sub: SkillProofSubmission) => {
    setAddingPortfolioId(sub.id);
    try {
      await api.skillProof.addToPortfolio(sub.id);
      toast.success('Added SkillProof project to your Proof-of-Skill Portfolio & Evidence Ledger!');
      subsApi.reload();
      challengesApi.reload();
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : 'Unable to add to portfolio.');
    } finally {
      setAddingPortfolioId(null);
    }
  };

  if (challengesApi.loading && !challengesApi.data) return <LoadingState label="Loading SkillProof challenges…" />;
  if (challengesApi.error) return <ErrorState message={challengesApi.error} onRetry={challengesApi.reload} />;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="TalentIQ SkillProof Intelligence"
        title="Demonstrate Skills with Practical Challenges"
        description="Complete role-specific challenges, attach code or project artifacts, receive human rubric feedback, and promote verified work into your Proof-of-Skill Portfolio."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant={tab === 'challenges' ? 'primary' : 'secondary'} onClick={() => setTab('challenges')}>
              Explore Challenges ({challenges.length})
            </Button>
            <Button variant={tab === 'submissions' ? 'primary' : 'secondary'} onClick={() => setTab('submissions')}>
              My Submissions ({submissions.length})
            </Button>
          </div>
        }
      />

      <Card className="border-[#F2D57A] bg-butter-100/45 p-4 text-xs text-plum-900">
        <div className="flex flex-wrap items-center gap-2">
          <SampleTag />
          <span>
            Initial challenges are clearly labelled sample challenges for demonstrating skills. Formal skill verification is recorded only after human reviewer evaluation.
          </span>
        </div>
      </Card>

      {tab === 'challenges' ? (
        <>
          <Card className="space-y-3 p-4">
            <div className="grid gap-3 md:grid-cols-3">
              <div className="relative md:col-span-2">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-plum-400" />
                <input
                  className={`${inputClass} pl-9`}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search challenges by title, category, or skill…"
                />
              </div>
              <select className={inputClass} value={difficulty} onChange={(e) => setDifficulty(e.target.value)} aria-label="Filter by difficulty">
                <option value="">All difficulties</option>
                <option value="Beginner">Beginner</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced">Advanced</option>
              </select>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                    category === cat
                      ? 'border-accent bg-accent text-white'
                      : 'border-lavender-200 bg-ivory text-plum-800 hover:bg-lavender-50'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </Card>

          {filteredChallenges.length === 0 ? (
            <EmptyState
              icon={Award}
              title="No challenges match these filters"
              description="Try choosing All categories or clearing the search text."
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {filteredChallenges.map((ch) => {
                const sub = ch.mySubmission;
                const badge = sub ? STATUS_BADGE[sub.status] : null;
                return (
                  <Card key={ch.id} className="flex flex-col justify-between p-5">
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Badge variant="violet">{ch.category}</Badge>
                        <div className="flex items-center gap-1.5">
                          <Badge variant={ch.difficulty === 'Beginner' ? 'success' : ch.difficulty === 'Intermediate' ? 'info' : 'warning'}>
                            {ch.difficulty}
                          </Badge>
                          {ch.isSample && <SampleTag />}
                        </div>
                      </div>

                      <h2 className="mt-3 font-display text-base font-bold text-plum-950">{ch.title}</h2>
                      <p className="mt-1.5 text-xs leading-5 text-plum-700">{ch.objective}</p>

                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {ch.skills.map((skill) => (
                          <span key={skill} className="rounded-full border border-lavender-200 bg-lavender-50 px-2.5 py-0.5 text-[11px] font-medium text-plum-900">
                            {skill}
                          </span>
                        ))}
                      </div>

                      {ch.deadline && (
                        <p className="mt-2.5 flex items-center gap-1.5 text-[11px] text-plum-600">
                          <CalendarClock className="h-3.5 w-3.5 text-accent" /> Deadline: {ch.deadline}
                        </p>
                      )}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-lavender-100 pt-3">
                      {badge ? (
                        <Badge variant={badge.variant} dot>{badge.label}</Badge>
                      ) : (
                        <span className="text-xs font-medium text-plum-600">Not submitted yet</span>
                      )}
                      <Button size="sm" onClick={() => openChallenge(ch)}>
                        {sub ? 'View / Update Work' : 'Open Challenge'}
                      </Button>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </>
      ) : submissions.length === 0 ? (
        <Card>
          <EmptyState
            className="border-0 bg-transparent py-14"
            icon={FileCode2}
            title="No SkillProof submissions yet"
            description="Select a challenge from Explore Challenges to submit your practical work."
            action={<Button size="sm" onClick={() => setTab('challenges')}>Explore Challenges</Button>}
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {submissions.map((sub) => {
            const meta = STATUS_BADGE[sub.status];
            return (
              <Card key={sub.id} className="p-5 space-y-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-base font-bold text-plum-950">
                        {sub.challenge?.title ?? 'SkillProof Challenge'}
                      </h2>
                      <Badge variant={meta.variant} dot>{meta.label}</Badge>
                      {sub.totalScore !== null && (
                        <Badge variant="success">{sub.totalScore}% Rubric Score</Badge>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-plum-600">
                      {sub.challenge?.category} · Updated {formatDateTime(sub.updatedAt)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={sub.sharedWithRecruiters ? Eye : EyeOff}
                      onClick={() => toggleSharing(sub)}
                    >
                      {sub.sharedWithRecruiters ? 'Shared with Recruiters' : 'Private'}
                    </Button>
                    <Button
                      size="sm"
                      variant={sub.addedToPortfolio ? 'secondary' : 'primary'}
                      icon={sub.addedToPortfolio ? CheckCircle2 : FolderPlus}
                      loading={addingPortfolioId === sub.id}
                      onClick={() => addToPortfolio(sub)}
                    >
                      {sub.addedToPortfolio ? 'In Portfolio (Sync Again)' : 'Add to Portfolio'}
                    </Button>
                  </div>
                </div>

                <div className="rounded-xl border border-lavender-100 bg-ivory p-3.5 text-xs leading-5 text-plum-900">
                  <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-plum-600">Your Submitted Response</p>
                  <p className="whitespace-pre-wrap">{sub.writtenResponse}</p>
                  <div className="mt-2.5 flex flex-wrap gap-3">
                    {sub.repoUrl && (
                      <a href={sub.repoUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-accent hover:underline">
                        <Github className="h-3.5 w-3.5" /> Repository
                      </a>
                    )}
                    {sub.submissionUrl && (
                      <a href={sub.submissionUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-accent hover:underline">
                        <ExternalLink className="h-3.5 w-3.5" /> Project Link
                      </a>
                    )}
                    {sub.attachmentName && (
                      <a href={api.skillProof.attachmentUrl(sub.id)} className="inline-flex items-center gap-1 font-semibold text-plum-900 hover:text-accent">
                        <Download className="h-3.5 w-3.5" /> {sub.attachmentName} ({formatFileSize(sub.attachmentSize)})
                      </a>
                    )}
                  </div>
                </div>

                {sub.reviewerFeedback && (
                  <div className="rounded-xl border border-[#A8DFCA] bg-mint-100/45 p-4 text-xs space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-mint-700">
                        Reviewer Feedback {sub.reviewerName ? `(${sub.reviewerName})` : ''}
                      </span>
                      {sub.reviewedAt && <span className="text-[11px] text-plum-600">Reviewed {formatDateTime(sub.reviewedAt)}</span>}
                    </div>
                    <p className="leading-5 text-plum-950">{sub.reviewerFeedback}</p>
                    {sub.rubricScores.length > 0 && (
                      <div className="grid gap-2 pt-1 sm:grid-cols-3">
                        {sub.rubricScores.map((r) => (
                          <div key={r.criterionId} className="rounded-lg border border-[#A8DFCA] bg-white px-2.5 py-2">
                            <p className="font-semibold text-plum-950">{r.criterion}</p>
                            <p className="text-[11px] font-bold text-mint-700">{r.score} / {r.maxScore}</p>
                          </div>
                        ))}
                      </div>
                    )}
                    {sub.recordedSkillEvidence.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <span className="font-semibold text-plum-800">Recorded skill evidence:</span>
                        {sub.recordedSkillEvidence.map((s) => (
                          <Badge key={s} variant="success">{s}</Badge>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {sub.addedToPortfolio && (
                  <div className="text-xs text-plum-700">
                    Synced with your Proof-of-Skill Portfolio.{' '}
                    <Link to="/candidate/resume#portfolio" className="font-semibold text-accent hover:underline">
                      View in My Resume & Portfolio →
                    </Link>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* Challenge Workspace & Submission Modal */}
      <Modal
        open={Boolean(activeChallenge)}
        onClose={() => setActiveChallenge(null)}
        title={activeChallenge?.title ?? 'SkillProof Challenge'}
        description={activeChallenge ? `${activeChallenge.category} · ${activeChallenge.difficulty}` : undefined}
        size="xl"
      >
        {activeChallenge && (
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="rounded-2xl border border-lavender-200 bg-ivory p-4 space-y-3 text-xs">
              <div>
                <p className="font-bold uppercase tracking-wide text-plum-600">Objective</p>
                <p className="mt-1 text-sm text-plum-950">{activeChallenge.objective}</p>
              </div>
              <div>
                <p className="font-bold uppercase tracking-wide text-plum-600">Instructions</p>
                <p className="mt-1 whitespace-pre-wrap leading-5 text-plum-900">{activeChallenge.instructions}</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <p className="font-bold uppercase tracking-wide text-plum-600">Expected Deliverables</p>
                  <ul className="mt-1 list-disc space-y-1 pl-4 text-plum-800">
                    {activeChallenge.deliverables.map((d, i) => <li key={i}>{d}</li>)}
                  </ul>
                </div>
                <div>
                  <p className="font-bold uppercase tracking-wide text-plum-600">Evaluation Rubric</p>
                  <ul className="mt-1 space-y-1 text-plum-800">
                    {activeChallenge.rubric.map((r) => (
                      <li key={r.id}>
                        <strong>{r.criterion} ({r.maxScore} pts):</strong> {r.description}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>

            <Field label="Written Response / Solution Walkthrough *" hint="Explain your approach, tradeoffs, and verification steps (min 20 characters).">
              <textarea
                className={textareaClass}
                rows={5}
                required
                minLength={20}
                value={writtenResponse}
                onChange={(e) => setWrittenResponse(e.target.value)}
                placeholder="Describe your solution, architecture, or analysis clearly…"
              />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="GitHub / Repository URL">
                <input
                  type="url"
                  className={inputClass}
                  value={repoUrl}
                  onChange={(e) => setRepoUrl(e.target.value)}
                  placeholder="https://github.com/username/solution"
                />
              </Field>
              <Field label="Project / Demo / Document Link">
                <input
                  type="url"
                  className={inputClass}
                  value={submissionUrl}
                  onChange={(e) => setSubmissionUrl(e.target.value)}
                  placeholder="https://demo.example.com"
                />
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 sm:items-center">
              <Field label="Attach Artifact (optional · PDF, DOCX, TXT, ZIP, Image)">
                <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-lavender-300 bg-ivory px-3 py-2 text-xs text-plum-800 hover:bg-lavender-50">
                  <UploadCloud className="h-4 w-4 text-accent" />
                  <span className="truncate">{attachment ? attachment.name : 'Choose a file to attach…'}</span>
                  <input
                    type="file"
                    accept=".pdf,.docx,.txt,.md,.zip,.png,.jpg,.jpeg"
                    className="hidden"
                    onChange={(e) => setAttachment(e.target.files?.[0] ?? null)}
                  />
                </label>
              </Field>

              <label className="flex items-center gap-2 pt-3 text-xs font-medium text-plum-900">
                <input
                  type="checkbox"
                  checked={sharedWithRecruiters}
                  onChange={(e) => setSharedWithRecruiters(e.target.checked)}
                  className="h-4 w-4 rounded border-lavender-300 text-accent"
                />
                Authorize recruiters to view & review this submission
              </label>
            </div>

            <div className="flex justify-end gap-2 border-t border-lavender-100 pt-3">
              <Button type="button" variant="secondary" onClick={() => setActiveChallenge(null)}>Cancel</Button>
              <Button type="submit" icon={Send} loading={submitting}>
                {activeChallenge.mySubmission ? 'Update Submission' : 'Submit Challenge Work'}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
