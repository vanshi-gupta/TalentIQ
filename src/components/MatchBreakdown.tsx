import { useState } from 'react';
import {
  AlertTriangle,
  BriefcaseBusiness,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleAlert,
  ExternalLink,
  FileSearch,
  FolderGit2,
  Github,
  ShieldCheck,
} from 'lucide-react';
import type { Candidate, EvidenceItem, Job, MatchResult, StoredMatch } from '../types';
import { Badge, ProgressBar, ScoreRing } from './ui/primitives';
import { experienceRange, matchRecommendation, scoreColor } from '../lib/utils';

const factorHelp: Record<string, string> = {
  skills: 'Required (80%) and preferred (20%) skills detected in the candidate profile.',
  experience: 'Detected employment years compared against the job experience threshold.',
  education: 'Highest detected qualification compared against the role requirement.',
  keywords: 'Relevant terminology overlap between the job description, resume, and portfolio evidence.',
};

function EvidenceStatusBadge({ status }: { status: EvidenceItem['status'] }) {
  if (status === 'confirmed') return <Badge variant="success">Confirmed in evidence</Badge>;
  if (status === 'inferred') return <Badge variant="warning">Insufficient / inferred</Badge>;
  return <Badge variant="danger">Not found</Badge>;
}

export function MatchBreakdown({
  match,
  candidate,
  job,
  blindLabel,
}: {
  match: MatchResult | StoredMatch;
  candidate?: Partial<Candidate>;
  job?: Job;
  blindLabel?: string;
}) {
  const storedCandidate = 'candidate' in match ? match.candidate : undefined;
  const storedJob = 'job' in match ? match.job : undefined;
  const displayCandidate = candidate ?? storedCandidate;
  const displayJob = job ?? storedJob;
  const [evidenceFilter, setEvidenceFilter] = useState<'all' | 'confirmed' | 'insufficient' | 'missing'>('all');
  const [expandedSkill, setExpandedSkill] = useState<string | null>(null);
  const [showAllEvidence, setShowAllEvidence] = useState(true);

  const factors = match.explanation?.factors?.length
    ? match.explanation.factors
    : [
        { key: 'skills', label: 'Skills', score: match.skillsScore, weight: match.weights.skills, contribution: 0, detail: '' },
        { key: 'experience', label: 'Experience', score: match.experienceScore, weight: match.weights.experience, contribution: 0, detail: '' },
        { key: 'education', label: 'Education', score: match.educationScore, weight: match.weights.education, contribution: 0, detail: '' },
        { key: 'keywords', label: 'Keywords', score: match.keywordScore, weight: match.weights.keywords, contribution: 0, detail: '' },
      ];

  const evidence = match.evidence ?? [];
  const filteredEvidence = evidence.filter((item) => {
    if (evidenceFilter === 'confirmed') return item.status === 'confirmed';
    if (evidenceFilter === 'insufficient') {
      return item.status === 'inferred' || item.source === 'Candidate skills profile' || item.source === 'Skills section';
    }
    if (evidenceFilter === 'missing') return item.status === 'missing';
    return true;
  });

  const jobSkillSet = new Set(
    [...(displayJob?.requiredSkills ?? []), ...(displayJob?.preferredSkills ?? [])].map((s) => s.toLowerCase()),
  );

  const relevantProjects = (displayCandidate?.projects ?? []).filter((proj) => {
    if (!jobSkillSet.size) return true;
    const bag = [
      proj.name,
      proj.description ?? '',
      proj.contributions ?? '',
      ...(proj.technologies ?? []),
      ...(proj.demonstratedSkills ?? []),
    ]
      .join(' ')
      .toLowerCase();
    return [...jobSkillSet].some((skill) => bag.includes(skill));
  });

  const relevantExperience = (displayCandidate?.experience ?? []).slice(0, 3);
  const years = displayCandidate?.yearsExperience ?? 0;

  const findSkillEvidence = (skill: string): EvidenceItem | undefined =>
    evidence.find((item) => item.claim.toLowerCase() === `skill: ${skill.toLowerCase()}`);

  const insufficientEvidenceSkills = evidence
    .filter(
      (item) =>
        (item.category === 'skill' || item.category === 'project') &&
        (item.status === 'missing' ||
          item.status === 'inferred' ||
          item.source === 'Candidate skills profile' ||
          item.source === 'Skills section'),
    )
    .map((item) => ({
      skill: item.claim.replace(/^Skill:\s*/i, ''),
      status: item.status,
      source: item.source,
      excerpt: item.excerpt,
    }));

  return (
    <div className="space-y-5">
      {/* TalentIQ Match DNA Header */}
      <div className="flex flex-col gap-4 rounded-2xl border border-lavender-200 bg-gradient-to-br from-lavender-50 via-white to-babyblue-100/50 p-5 sm:flex-row sm:items-center">
        <ScoreRing score={match.overallScore} size={84} stroke={6} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-display text-lg font-bold text-plum-950">
              {blindLabel ?? displayCandidate?.name ?? 'Your Profile'}
            </p>
            <Badge variant="info">Evidence-Backed Match DNA</Badge>
          </div>
          <p className="mt-0.5 text-xs font-medium text-plum-600">{displayJob?.title ?? 'Job opening'}</p>
          <p className="mt-2 text-sm font-semibold" style={{ color: scoreColor(match.overallScore) }}>
            {matchRecommendation(match.overallScore)}
          </p>
        </div>
      </div>

      {/* Interactive Matched vs Missing Skills (click any skill to inspect evidence) */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-[#A8DFCA] bg-mint-100/45 p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-mint-700">Matched skills ({match.matchedSkills.length})</p>
            <span className="text-[10px] text-mint-700">Click skill to view evidence</span>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {match.matchedSkills.length > 0 ? (
              match.matchedSkills.map((skill) => {
                const active = expandedSkill === skill;
                return (
                  <button
                    key={skill}
                    type="button"
                    onClick={() => setExpandedSkill(active ? null : skill)}
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                      active
                        ? 'border-mint-700 bg-mint-700 text-white'
                        : 'border-[#A8DFCA] bg-white text-mint-700 hover:bg-mint-50'
                    }`}
                  >
                    {skill}
                  </button>
                );
              })
            ) : (
              <span className="text-xs text-plum-600">No direct skill matches detected.</span>
            )}
          </div>
        </div>
        <div className="rounded-2xl border border-[#F7BCAA] bg-peach-100/45 p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-peach-700">Missing / unverified skills ({match.missingSkills.length})</p>
            <span className="text-[10px] text-peach-700">Click to inspect</span>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {match.missingSkills.length > 0 ? (
              match.missingSkills.map((skill) => {
                const active = expandedSkill === skill;
                return (
                  <button
                    key={skill}
                    type="button"
                    onClick={() => setExpandedSkill(active ? null : skill)}
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                      active
                        ? 'border-peach-700 bg-peach-700 text-white'
                        : 'border-[#F7BCAA] bg-white text-peach-700 hover:bg-peach-50'
                    }`}
                  >
                    {skill}
                  </button>
                );
              })
            ) : (
              <span className="text-xs text-mint-700">All listed job skills are covered.</span>
            )}
          </div>
        </div>
      </div>

      {/* Expanded Skill Detail Drawer */}
      {expandedSkill && (
        <div className="rounded-2xl border border-lavender-300 bg-lavender-50/70 p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-plum-950">Skill Detail: {expandedSkill}</p>
            <button type="button" onClick={() => setExpandedSkill(null)} className="text-[11px] font-semibold text-accent hover:underline">
              Close detail
            </button>
          </div>
          {(() => {
            const ev = findSkillEvidence(expandedSkill);
            if (!ev) {
              return (
                <p className="mt-1.5 text-xs text-plum-700">
                  No explicit resume or portfolio excerpt recorded yet for {expandedSkill}.
                </p>
              );
            }
            return (
              <div className="mt-2 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <EvidenceStatusBadge status={ev.status} />
                  <span className="text-[11px] font-medium text-accent">{ev.source}</span>
                </div>
                <p className="text-xs leading-5 text-plum-800">“{ev.excerpt}”</p>
              </div>
            );
          })()}
        </div>
      )}

      {/* Dimension Breakdown */}
      <div className="rounded-2xl border border-lavender-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-sm font-bold text-plum-950">Scoring Breakdown & Weights</h3>
          <span className="text-[11px] text-plum-600">Deterministic rule-based scoring</span>
        </div>
        <div className="mt-3.5 space-y-3.5">
          {factors.map((factor) => (
            <div key={factor.key}>
              <div className="mb-1 flex items-center justify-between gap-3 text-xs">
                <span className="font-semibold text-plum-950">
                  {factor.label} <span className="font-normal text-plum-600">({factor.weight}% weight)</span>
                </span>
                <span className="font-bold tabular-nums" style={{ color: scoreColor(factor.score) }}>
                  {Math.round(factor.score)}%
                </span>
              </div>
              <ProgressBar value={factor.score} color={scoreColor(factor.score)} height="h-2" />
              <p className="mt-1 text-[11px] leading-4 text-plum-600">{factor.detail || factorHelp[factor.key]}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Snapshot Summary */}
      {!blindLabel && (
        <div className="grid gap-3 rounded-2xl border border-lavender-100 bg-ivory p-4 sm:grid-cols-3">
          <div>
            <p className="text-[11px] font-medium text-plum-600">Experience Fit</p>
            <p className="mt-1 text-sm font-semibold text-plum-950">{years} years detected</p>
            {displayJob && <p className="mt-0.5 text-[11px] text-plum-600">Role asks {experienceRange(displayJob.minExperience, displayJob.maxExperience)}</p>}
          </div>
          <div>
            <p className="text-[11px] font-medium text-plum-600">Education Fit</p>
            <p className="mt-1 text-sm font-semibold text-plum-950">{displayCandidate?.education?.[0]?.degree || 'Not detected'}</p>
            {displayJob && <p className="mt-0.5 text-[11px] text-plum-600">Role asks {displayJob.educationRequirement || 'no specific degree'}</p>}
          </div>
          <div>
            <p className="text-[11px] font-medium text-plum-600">Current Role</p>
            <p className="mt-1 text-sm font-semibold text-plum-950">{displayCandidate?.title || 'Not specified'}</p>
            <p className="mt-0.5 text-[11px] text-plum-600">{displayCandidate?.location || 'Location not listed'}</p>
          </div>
        </div>
      )}

      {/* Relevant Projects & Experience */}
      {(relevantProjects.length > 0 || relevantExperience.length > 0) && (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-lavender-200 bg-white p-4">
            <div className="mb-2.5 flex items-center gap-2">
              <FolderGit2 className="h-4 w-4 text-accent" />
              <h3 className="font-display text-xs font-bold uppercase tracking-wide text-plum-950">
                Relevant Projects ({relevantProjects.length})
              </h3>
            </div>
            {relevantProjects.length > 0 ? (
              <div className="space-y-2.5">
                {relevantProjects.slice(0, 3).map((proj, i) => (
                  <div key={proj.id ?? `${proj.name}-${i}`} className="rounded-xl border border-lavender-100 bg-ivory p-3 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-bold text-plum-950">{proj.name}</p>
                      {!blindLabel && (proj.githubUrl || proj.demoUrl || proj.url) && (
                        <div className="flex items-center gap-1.5">
                          {proj.githubUrl && (
                            <a href={proj.githubUrl} target="_blank" rel="noreferrer" className="text-accent hover:underline" aria-label="GitHub link">
                              <Github className="h-3.5 w-3.5" />
                            </a>
                          )}
                          {(proj.demoUrl || proj.url) && (
                            <a href={proj.demoUrl || proj.url} target="_blank" rel="noreferrer" className="text-accent hover:underline" aria-label="Demo link">
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                    {proj.description && <p className="mt-1 text-plum-700">{proj.description}</p>}
                    {proj.contributions && <p className="mt-1 text-[11px] text-plum-600"><strong>Contribution:</strong> {proj.contributions}</p>}
                    {(proj.demonstratedSkills?.length || proj.technologies?.length) ? (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {[...new Set([...(proj.demonstratedSkills ?? []), ...(proj.technologies ?? [])])].slice(0, 5).map((tech) => (
                          <span key={tech} className="rounded-full border border-lavender-200 bg-white px-2 py-0.5 text-[10px] font-medium text-plum-900">
                            {tech}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-plum-600">No project entries matched this job’s skill set yet.</p>
            )}
          </div>

          <div className="rounded-2xl border border-lavender-200 bg-white p-4">
            <div className="mb-2.5 flex items-center gap-2">
              <BriefcaseBusiness className="h-4 w-4 text-accent" />
              <h3 className="font-display text-xs font-bold uppercase tracking-wide text-plum-950">
                Experience Context ({relevantExperience.length})
              </h3>
            </div>
            {relevantExperience.length > 0 ? (
              <div className="space-y-2.5">
                {relevantExperience.map((exp, i) => (
                  <div key={i} className="rounded-xl border border-lavender-100 bg-ivory p-3 text-xs">
                    <p className="font-bold text-plum-950">
                      {exp.title}{!blindLabel && exp.company ? ` · ${exp.company}` : ''}
                    </p>
                    <p className="text-[11px] text-plum-600">{exp.start || '?'} – {exp.end || '?'}</p>
                    {exp.description && <p className="mt-1 leading-5 text-plum-800">{exp.description}</p>}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-plum-600">No dated employment entries recorded.</p>
            )}
          </div>
        </div>
      )}

      {/* Skills with Insufficient Evidence Callout */}
      {insufficientEvidenceSkills.length > 0 && (
        <div className="rounded-2xl border border-[#F2D57A] bg-butter-100/45 p-4">
          <p className="text-xs font-bold text-butter-700">
            Skills with Insufficient or Missing Evidence ({insufficientEvidenceSkills.length})
          </p>
          <p className="mt-0.5 text-[11px] text-plum-700">
            These skills were either not found in the resume or only appear in a bare skill list without supporting project or work excerpts.
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {insufficientEvidenceSkills.map((item) => (
              <span key={item.skill} className="rounded-full border border-[#F2D57A] bg-white px-2.5 py-0.5 text-[11px] font-medium text-plum-900">
                {item.skill} · {item.status === 'missing' ? 'missing' : 'list only'}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Evidence Ledger */}
      {evidence.length > 0 && (
        <div className="rounded-2xl border border-lavender-200 bg-white p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <button
              type="button"
              onClick={() => setShowAllEvidence((v) => !v)}
              className="flex items-center gap-2 text-left"
            >
              <FileSearch className="h-4 w-4 text-accent" />
              <div>
                <h3 className="flex items-center gap-1.5 font-display text-sm font-bold text-plum-950">
                  Evidence Ledger ({filteredEvidence.length})
                  {showAllEvidence ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                </h3>
                <p className="text-[11px] text-plum-600">Inspect exact resume & portfolio sources supporting each qualification claim.</p>
              </div>
            </button>
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'confirmed', 'insufficient', 'missing'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setEvidenceFilter(tab)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-medium capitalize transition ${
                    evidenceFilter === tab
                      ? 'bg-accent text-white'
                      : 'border border-lavender-200 bg-lavender-50 text-plum-700 hover:bg-lavender-100'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          {showAllEvidence && (
            <div className="mt-3.5 space-y-2.5">
              {filteredEvidence.length === 0 ? (
                <p className="text-xs text-plum-600">No evidence items match this filter.</p>
              ) : (
                filteredEvidence.map((item, idx) => (
                  <div key={`${item.claim}-${idx}`} className="rounded-xl border border-lavender-100 bg-ivory p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-plum-950">{item.claim}</span>
                      <EvidenceStatusBadge status={item.status} />
                    </div>
                    <p className="mt-1 text-[11px] font-medium text-accent">{item.source}</p>
                    <p className="mt-1 text-xs leading-5 text-plum-700">“{item.excerpt}”</p>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* Strengths & Gaps */}
      {(match.strengths.length > 0 || match.gaps.length > 0) && (
        <div className="grid gap-4 sm:grid-cols-2">
          {match.strengths.length > 0 && (
            <div className="rounded-2xl border border-[#A8DFCA] bg-mint-100/40 p-4">
              <div className="mb-2 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-mint-700" />
                <h3 className="text-xs font-bold text-mint-700">Additional Strengths</h3>
              </div>
              <ul className="space-y-1.5">
                {match.strengths.map((item, index) => (
                  <li key={index} className="text-xs leading-5 text-plum-900">• {item}</li>
                ))}
              </ul>
            </div>
          )}
          {match.gaps.length > 0 && (
            <div className="rounded-2xl border border-[#F2D57A] bg-butter-100/55 p-4">
              <div className="mb-2 flex items-center gap-2">
                <CircleAlert className="h-4 w-4 text-butter-700" />
                <h3 className="text-xs font-bold text-butter-700">Gaps & Review Notes</h3>
              </div>
              <ul className="space-y-1.5">
                {match.gaps.map((item, index) => (
                  <li key={index} className="text-xs leading-5 text-plum-900">• {item}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Methodology & Trust Notice */}
      <div className="rounded-2xl border border-lavender-100 bg-lavender-50/70 p-3.5 text-[11px] leading-5 text-plum-700">
        <div className="flex items-start gap-2">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
          <div>
            <p className="font-semibold text-plum-950">Methodology & Human Oversight</p>
            <p>{match.explanation.methodology}</p>
            {match.reviewFlags.length > 0 && (
              <ul className="mt-1 space-y-0.5">
                {match.reviewFlags.map((flag, i) => (
                  <li key={i} className="flex items-center gap-1.5">
                    <AlertTriangle className="h-3 w-3 shrink-0 text-butter-700" />
                    <span>{flag}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
