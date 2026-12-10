import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  getDb,
  getSettings,
  logActivity,
  newId,
  nowIso,
  parseJson,
  writeAuditLog,
} from '../database.js';
import { AppError } from '../middleware/errorHandler.js';
import type {
  Candidate,
  ProjectEntry,
  SkillProofChallenge,
  SkillProofRubricCriterion,
  SkillProofRubricScore,
  SkillProofSubmission,
  SkillProofSubmissionStatus,
  User,
} from '../types.js';
import { requireCandidate } from './matchService.js';
import { canonicalSkill, dedupeSkills } from './skills.js';

interface ChallengeRow {
  id: string;
  title: string;
  category: string;
  difficulty: string;
  skills_json: string;
  objective: string;
  instructions: string;
  deliverables_json: string;
  rubric_json: string;
  deadline: string | null;
  is_sample: number;
  created_by_user_id: string | null;
  created_at: string;
  updated_at: string;
}

interface SubmissionRow {
  id: string;
  challenge_id: string;
  candidate_id: string;
  user_id: string;
  written_response: string;
  submission_url: string | null;
  repo_url: string | null;
  attachment_name: string | null;
  attachment_stored_name: string | null;
  attachment_size: number;
  status: string;
  rubric_scores_json: string;
  total_score: number | null;
  reviewer_user_id: string | null;
  reviewer_feedback: string | null;
  ai_draft_feedback: string | null;
  recorded_skill_evidence: string;
  shared_with_recruiters: number;
  added_to_portfolio: number;
  portfolio_project_id: string | null;
  is_sample: number;
  created_at: string;
  updated_at: string;
  reviewed_at: string | null;
  candidate_name?: string | null;
  candidate_title?: string | null;
  candidate_email?: string | null;
  candidate_skills?: string | null;
  reviewer_name?: string | null;
}

const SAMPLE_CHALLENGES: Array<{
  id: string;
  title: string;
  category: string;
  difficulty: SkillProofChallenge['difficulty'];
  skills: string[];
  objective: string;
  instructions: string;
  deliverables: string[];
  rubric: SkillProofRubricCriterion[];
  deadline: string | null;
}> = [
  {
    id: 'sp-chal-dev-api',
    title: 'Sample Challenge: Resilient Webhook & Rate-Limited REST Endpoint',
    category: 'Programming and Software Development',
    difficulty: 'Intermediate',
    skills: ['TypeScript', 'Node.js', 'REST APIs', 'SQL', 'Testing'],
    objective: 'Demonstrate clean API design, idempotent request handling, HMAC signature verification, and automated test coverage.',
    instructions:
      'Design and implement (or write an architectural implementation walk-through + code snippet/repo) for a webhook endpoint that verifies an HMAC-SHA256 signature using timing-safe comparison, deduplicates repeated event IDs in SQLite/SQL, and returns deterministic status codes for invalid signatures, duplicate deliveries, and malformed payloads.',
    deliverables: [
      'GitHub repository or code link (or pasted implementation summary)',
      'Explanation of idempotency guarantees & error handling',
      'At least 3 unit/integration test cases covering valid, tampered, and duplicate events',
    ],
    rubric: [
      { id: 'r1', criterion: 'Correctness & Security', maxScore: 35, description: 'Timing-safe HMAC validation and safe input/payload handling.' },
      { id: 'r2', criterion: 'Idempotency & Data Integrity', maxScore: 30, description: 'Prevents duplicate side effects across retries.' },
      { id: 'r3', criterion: 'Code Clarity & Tests', maxScore: 35, description: 'Readable structure and meaningful test assertions.' },
    ],
    deadline: null,
  },
  {
    id: 'sp-chal-data-cohort',
    title: 'Sample Challenge: Retail Cohort Retention & Churn Diagnostic',
    category: 'Data Analysis',
    difficulty: 'Beginner',
    skills: ['SQL', 'Python', 'Data Visualization', 'Excel', 'Statistics'],
    objective: 'Turn raw transaction assumptions into actionable cohort retention insights and clear stakeholder metrics.',
    instructions:
      'Suppose a retail subscription business sees 30-day churn rise from 8% to 15% over two quarters. Outline the exact SQL cohort query structure, Python/Excel validation checks for missing or duplicate customer IDs, and 3 KPI visuals you would present to product leadership without over-claiming causation.',
    deliverables: [
      'SQL cohort retention query or methodology summary',
      'Data quality & anomaly validation checklist',
      '2–3 prioritized business recommendations grounded in metrics',
    ],
    rubric: [
      { id: 'r1', criterion: 'SQL & Analytical Rigor', maxScore: 35, description: 'Accurate cohort definition and avoidance of survivorship/aggregation bias.' },
      { id: 'r2', criterion: 'Data Hygiene Checks', maxScore: 30, description: 'Explicit checks for nulls, duplicates, and timeframe alignment.' },
      { id: 'r3', criterion: 'Insight Communication', maxScore: 35, description: 'Clear, decision-ready summary for non-technical stakeholders.' },
    ],
    deadline: null,
  },
  {
    id: 'sp-chal-elec-power',
    title: 'Sample Challenge: Low-Ripple 24V-to-5V Buck Converter Specification',
    category: 'Electrical Engineering',
    difficulty: 'Intermediate',
    skills: ['Circuit Design', 'Power Electronics', 'PCB Layout', 'Testing'],
    objective: 'Demonstrate component selection, efficiency/thermal budgeting, and EMI-aware PCB layout judgment.',
    instructions:
      'Design a synchronous buck converter stepping down 24V DC (18V–30V range) to 5V at 3A continuous load with <30 mV peak-to-peak output ripple. Document inductor value sizing, input/output capacitor ESR rationale, thermal dissipation estimate, and 4 PCB layout rules to minimize switching loop inductance.',
    deliverables: [
      'Component sizing calculations (inductor, capacitors, switching frequency)',
      'Efficiency & thermal margin estimation',
      'Annotated schematic/layout notes or PDF attachment',
    ],
    rubric: [
      { id: 'r1', criterion: 'Electrical Calculations', maxScore: 40, description: 'Sound ripple current, inductor saturation, and capacitor sizing math.' },
      { id: 'r2', criterion: 'Thermal & Reliability Margin', maxScore: 30, description: 'Realistic derating and loss breakdown.' },
      { id: 'r3', criterion: 'Layout & Test Plan', maxScore: 30, description: 'Practical high-di/dt loop minimization and bench verification steps.' },
    ],
    deadline: null,
  },
  {
    id: 'sp-chal-biz-gtm',
    title: 'Sample Challenge: B2B SaaS Onboarding Drop-off & Pricing Audit',
    category: 'Business and Management',
    difficulty: 'Intermediate',
    skills: ['Product Strategy', 'Business Analysis', 'Project Management', 'Communication'],
    objective: 'Diagnose funnel friction, quantify unit economics impact, and propose a realistic 60-day execution roadmap.',
    instructions:
      'A B2B SaaS platform converts 42% of trial signups to team setup, but only 11% reach paid conversion within 14 days. Propose a structured diagnostic framework across activation milestones, pricing tier friction, and customer success touchpoints, plus a 60-day experiment plan with clear success guardrails.',
    deliverables: [
      'Funnel bottleneck hypothesis & diagnostic metrics',
      '60-day prioritized action roadmap with owner roles',
      'Risk & guardrail criteria for pricing/onboarding changes',
    ],
    rubric: [
      { id: 'r1', criterion: 'Structured Problem Framing', maxScore: 35, description: 'Logical breakdown of activation vs value realization.' },
      { id: 'r2', criterion: 'Commercial & Unit Economics Sense', maxScore: 35, description: 'Sound CAC/payback/conversion reasoning.' },
      { id: 'r3', criterion: 'Execution Feasibility', maxScore: 30, description: 'Clear milestones, owners, and measurable guardrails.' },
    ],
    deadline: null,
  },
  {
    id: 'sp-chal-hr-rubric',
    title: 'Sample Challenge: Fair Blind-Screening Rubric & Candidate Feedback Design',
    category: 'HR and Recruitment',
    difficulty: 'Beginner',
    skills: ['Recruitment', 'HR Operations', 'Communication', 'Onboarding'],
    objective: 'Create a consistent, bias-aware evaluation rubric and constructive candidate feedback template.',
    instructions:
      'Hiring managers currently reject early-career applicants with vague comments like "not a culture fit." Design a 4-dimension structured interview scorecard for a junior operations role, define what observable evidence earns a 1 vs 3 vs 5 rating, and draft a respectful rejection/next-step message that gives actionable clarity.',
    deliverables: [
      '4-criterion structured interview rubric with behavioral anchors',
      'Safeguards against halo/affinity bias during panel debriefs',
      'Constructive candidate feedback template',
    ],
    rubric: [
      { id: 'r1', criterion: 'Rubric Consistency & Fairness', maxScore: 40, description: 'Observable job-relevant criteria free from subjective traits.' },
      { id: 'r2', criterion: 'Debrief Governance', maxScore: 30, description: 'Clear calibration and documentation workflow.' },
      { id: 'r3', criterion: 'Candidate Empathy & Clarity', maxScore: 30, description: 'Respectful, actionable candidate communication.' },
    ],
    deadline: null,
  },
  {
    id: 'sp-chal-comm-incident',
    title: 'Sample Challenge: Executive Incident Brief & Customer Recovery Memo',
    category: 'Communication and Problem Solving',
    difficulty: 'Beginner',
    skills: ['Communication', 'Leadership', 'Problem Solving', 'Teamwork'],
    objective: 'Communicate a complex operational disruption transparently to both internal leadership and affected customers.',
    instructions:
      'A 45-minute service outage delayed scheduled interview reminders for 320 enterprise users. Draft two concise artifacts: (1) a 150-word internal root-cause & prevention brief for leadership, and (2) a transparent customer apology & recovery note that avoids blame while stating concrete next steps.',
    deliverables: [
      'Internal executive incident summary with prevention actions',
      'External customer communication draft',
      'Timeline & escalation checklist for future incidents',
    ],
    rubric: [
      { id: 'r1', criterion: 'Clarity & Conciseness', maxScore: 35, description: 'Key facts, impact, and status visible within seconds.' },
      { id: 'r2', criterion: 'Accountability & Tone', maxScore: 35, description: 'Transparent, calm, non-defensive communication.' },
      { id: 'r3', criterion: 'Preventive Problem Solving', maxScore: 30, description: 'Concrete follow-up safeguards and ownership.' },
    ],
    deadline: null,
  },
];

export function ensureSampleSkillProofChallenges(database: DatabaseSync): void {
  const existingCount = database.prepare('SELECT COUNT(*) AS count FROM skillproof_challenges').get() as { count: number };
  if (Number(existingCount.count) > 0) return;

  const ts = nowIso();
  const stmt = database.prepare(
    `INSERT OR IGNORE INTO skillproof_challenges
     (id, title, category, difficulty, skills_json, objective, instructions, deliverables_json, rubric_json, deadline, is_sample, created_by_user_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, NULL, ?, ?)`,
  );

  for (const ch of SAMPLE_CHALLENGES) {
    stmt.run(
      ch.id,
      ch.title,
      ch.category,
      ch.difficulty,
      JSON.stringify(ch.skills),
      ch.objective,
      ch.instructions,
      JSON.stringify(ch.deliverables),
      JSON.stringify(ch.rubric),
      ch.deadline,
      ts,
      ts,
    );
  }
}

function mapChallenge(row: ChallengeRow): SkillProofChallenge {
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    difficulty: row.difficulty as SkillProofChallenge['difficulty'],
    skills: parseJson<string[]>(row.skills_json, []),
    objective: row.objective,
    instructions: row.instructions,
    deliverables: parseJson<string[]>(row.deliverables_json, []),
    rubric: parseJson<SkillProofRubricCriterion[]>(row.rubric_json, []),
    deadline: row.deadline ?? null,
    isSample: Boolean(row.is_sample),
    createdByUserId: row.created_by_user_id ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapSubmission(row: SubmissionRow, challenge?: SkillProofChallenge): SkillProofSubmission {
  const mapped: SkillProofSubmission = {
    id: row.id,
    challengeId: row.challenge_id,
    candidateId: row.candidate_id,
    userId: row.user_id,
    writtenResponse: row.written_response,
    submissionUrl: row.submission_url,
    repoUrl: row.repo_url,
    attachmentName: row.attachment_name,
    attachmentSize: Number(row.attachment_size) || 0,
    status: row.status as SkillProofSubmissionStatus,
    rubricScores: parseJson<SkillProofRubricScore[]>(row.rubric_scores_json, []),
    totalScore: row.total_score !== null && row.total_score !== undefined ? Number(row.total_score) : null,
    reviewerUserId: row.reviewer_user_id,
    reviewerName: row.reviewer_name ?? null,
    reviewerFeedback: row.reviewer_feedback,
    aiDraftFeedback: row.ai_draft_feedback,
    recordedSkillEvidence: parseJson<string[]>(row.recorded_skill_evidence, []),
    sharedWithRecruiters: Boolean(row.shared_with_recruiters),
    addedToPortfolio: Boolean(row.added_to_portfolio),
    portfolioProjectId: row.portfolio_project_id,
    isSample: Boolean(row.is_sample),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    reviewedAt: row.reviewed_at,
    ...(challenge ? { challenge } : {}),
  };

  if (row.candidate_name) {
    mapped.candidate = {
      id: row.candidate_id,
      name: row.candidate_name,
      title: row.candidate_title ?? null,
      email: row.candidate_email ?? null,
      skills: parseJson<string[]>(row.candidate_skills, []),
    };
  }
  return mapped;
}

export function listChallenges(filters: {
  category?: string;
  difficulty?: string;
  search?: string;
  candidateId?: string | null;
}): SkillProofChallenge[] {
  const database = getDb();
  const rows = database
    .prepare('SELECT * FROM skillproof_challenges ORDER BY is_sample DESC, created_at DESC')
    .all() as unknown as ChallengeRow[];

  let list = rows.map(mapChallenge);
  if (filters.category?.trim()) {
    const cat = filters.category.trim().toLowerCase();
    list = list.filter((c) => c.category.toLowerCase() === cat);
  }
  if (filters.difficulty?.trim()) {
    const diff = filters.difficulty.trim().toLowerCase();
    list = list.filter((c) => c.difficulty.toLowerCase() === diff);
  }
  if (filters.search?.trim()) {
    const q = filters.search.trim().toLowerCase();
    list = list.filter((c) =>
      [c.title, c.category, c.objective, c.skills.join(' ')].join(' ').toLowerCase().includes(q),
    );
  }

  if (filters.candidateId) {
    const subs = database
      .prepare('SELECT * FROM skillproof_submissions WHERE candidate_id = ? ORDER BY updated_at DESC')
      .all(filters.candidateId) as unknown as SubmissionRow[];
    const byChallenge = new Map<string, SkillProofSubmission>();
    for (const s of subs) {
      if (!byChallenge.has(s.challenge_id)) {
        byChallenge.set(s.challenge_id, mapSubmission(s));
      }
    }
    list = list.map((c) => ({ ...c, mySubmission: byChallenge.get(c.id) ?? null }));
  }

  return list;
}

export function createChallenge(
  user: User,
  input: {
    title: string;
    category: string;
    difficulty: SkillProofChallenge['difficulty'];
    skills: string[];
    objective: string;
    instructions: string;
    deliverables: string[];
    rubric: Array<{ id?: string; criterion: string; maxScore: number; description: string }>;
    deadline?: string | null;
  },
): SkillProofChallenge {
  const database = getDb();
  const id = newId();
  const ts = nowIso();
  const rubric: SkillProofRubricCriterion[] = input.rubric.map((r, idx) => ({
    id: r.id?.trim() || `crit-${idx + 1}`,
    criterion: r.criterion,
    maxScore: r.maxScore,
    description: r.description,
  }));
  const cleanSkills = dedupeSkills(input.skills.map((s) => canonicalSkill(s)));

  database
    .prepare(
      `INSERT INTO skillproof_challenges
       (id, title, category, difficulty, skills_json, objective, instructions, deliverables_json, rubric_json, deadline, is_sample, created_by_user_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
    )
    .run(
      id,
      input.title,
      input.category,
      input.difficulty,
      JSON.stringify(cleanSkills),
      input.objective,
      input.instructions,
      JSON.stringify(input.deliverables),
      JSON.stringify(rubric),
      input.deadline?.trim() || null,
      user.id,
      ts,
      ts,
    );

  const row = database.prepare('SELECT * FROM skillproof_challenges WHERE id = ?').get(id) as unknown as ChallengeRow;
  logActivity('skillproof_challenge_created', `${user.fullName} published SkillProof challenge "${input.title}".`);
  return mapChallenge(row);
}

function skillProofAttachmentsDir(): string {
  const base = path.resolve(process.cwd(), process.env.UPLOADS_DIR || './data/uploads');
  return path.join(base, 'skillproof');
}

export async function submitSkillProof(params: {
  challengeId: string;
  candidate: Candidate;
  user: User;
  writtenResponse: string;
  submissionUrl?: string;
  repoUrl?: string;
  sharedWithRecruiters: boolean;
  file?: { originalname: string; buffer: Buffer; size: number } | undefined;
}): Promise<SkillProofSubmission> {
  const database = getDb();
  const challengeRow = database
    .prepare('SELECT * FROM skillproof_challenges WHERE id = ?')
    .get(params.challengeId) as unknown as ChallengeRow | undefined;
  if (!challengeRow) {
    throw new AppError(404, 'CHALLENGE_NOT_FOUND', 'SkillProof challenge not found.');
  }

  let attachmentName: string | null = null;
  let attachmentStoredName: string | null = null;
  let attachmentSize = 0;

  if (params.file) {
    const cleanOrig = path.basename(params.file.originalname).replace(/[^\w.\- ()]/g, '_').slice(0, 120) || 'submission';
    const ext = path.extname(cleanOrig).toLowerCase();
    const allowed = new Set(['.pdf', '.docx', '.txt', '.md', '.zip', '.png', '.jpg', '.jpeg']);
    if (!allowed.has(ext)) {
      throw new AppError(400, 'UNSUPPORTED_FILE_TYPE', 'Supported attachment formats: PDF, DOCX, TXT, MD, ZIP, PNG, JPG.');
    }
    const dir = skillProofAttachmentsDir();
    fs.mkdirSync(dir, { recursive: true });
    attachmentStoredName = `${randomUUID()}${ext}`;
    await fs.promises.writeFile(path.join(dir, attachmentStoredName), params.file.buffer, { flag: 'wx' });
    attachmentName = cleanOrig;
    attachmentSize = params.file.size;
  }

  const ts = nowIso();
  const existing = database
    .prepare('SELECT * FROM skillproof_submissions WHERE challenge_id = ? AND candidate_id = ?')
    .get(params.challengeId, params.candidate.id) as unknown as SubmissionRow | undefined;

  let submissionId: string;
  if (existing) {
    submissionId = existing.id;
    database
      .prepare(
        `UPDATE skillproof_submissions
         SET written_response = ?,
             submission_url = ?,
             repo_url = ?,
             attachment_name = COALESCE(?, attachment_name),
             attachment_stored_name = COALESCE(?, attachment_stored_name),
             attachment_size = CASE WHEN ? > 0 THEN ? ELSE attachment_size END,
             shared_with_recruiters = ?,
             status = 'submitted',
             updated_at = ?
         WHERE id = ?`,
      )
      .run(
        params.writtenResponse,
        params.submissionUrl || null,
        params.repoUrl || null,
        attachmentName,
        attachmentStoredName,
        attachmentSize,
        attachmentSize,
        params.sharedWithRecruiters ? 1 : 0,
        ts,
        submissionId,
      );
  } else {
    submissionId = newId();
    database
      .prepare(
        `INSERT INTO skillproof_submissions
         (id, challenge_id, candidate_id, user_id, written_response, submission_url, repo_url, attachment_name, attachment_stored_name, attachment_size, status, shared_with_recruiters, is_sample, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted', ?, 0, ?, ?)`,
      )
      .run(
        submissionId,
        params.challengeId,
        params.candidate.id,
        params.user.id,
        params.writtenResponse,
        params.submissionUrl || null,
        params.repoUrl || null,
        attachmentName,
        attachmentStoredName,
        attachmentSize,
        params.sharedWithRecruiters ? 1 : 0,
        ts,
        ts,
      );
  }

  logActivity('skillproof_submitted', `${params.candidate.name} submitted work for "${challengeRow.title}".`, {
    candidateId: params.candidate.id,
  });

  const saved = database.prepare('SELECT * FROM skillproof_submissions WHERE id = ?').get(submissionId) as unknown as SubmissionRow;
  return mapSubmission(saved, mapChallenge(challengeRow));
}

export function listCandidateSubmissions(candidateId: string): SkillProofSubmission[] {
  const database = getDb();
  const rows = database
    .prepare(
      `SELECT s.*, u.full_name AS reviewer_name
       FROM skillproof_submissions s
       LEFT JOIN users u ON u.id = s.reviewer_user_id
       WHERE s.candidate_id = ?
       ORDER BY s.updated_at DESC`,
    )
    .all(candidateId) as unknown as SubmissionRow[];

  const challengeRows = database.prepare('SELECT * FROM skillproof_challenges').all() as unknown as ChallengeRow[];
  const challengeMap = new Map(challengeRows.map((c) => [c.id, mapChallenge(c)]));
  return rows.map((r) => mapSubmission(r, challengeMap.get(r.challenge_id)));
}

export function listRecruiterSubmissions(filters: {
  status?: string;
  category?: string;
  candidateId?: string;
}): SkillProofSubmission[] {
  const database = getDb();
  const rows = database
    .prepare(
      `SELECT s.*,
              c.name AS candidate_name,
              c.title AS candidate_title,
              c.email AS candidate_email,
              c.skills AS candidate_skills,
              u.full_name AS reviewer_name
       FROM skillproof_submissions s
       JOIN candidates c ON c.id = s.candidate_id
       LEFT JOIN users u ON u.id = s.reviewer_user_id
       WHERE s.shared_with_recruiters = 1
       ORDER BY s.updated_at DESC`,
    )
    .all() as unknown as SubmissionRow[];

  const challengeRows = database.prepare('SELECT * FROM skillproof_challenges').all() as unknown as ChallengeRow[];
  const challengeMap = new Map(challengeRows.map((c) => [c.id, mapChallenge(c)]));

  let results = rows.map((r) => mapSubmission(r, challengeMap.get(r.challenge_id)));
  if (filters.status?.trim()) {
    results = results.filter((s) => s.status === filters.status!.trim());
  }
  if (filters.category?.trim()) {
    const cat = filters.category.trim().toLowerCase();
    results = results.filter((s) => s.challenge?.category.toLowerCase() === cat);
  }
  if (filters.candidateId?.trim()) {
    results = results.filter((s) => s.candidateId === filters.candidateId!.trim());
  }
  return results;
}

export function listAuthorizedSkillProofForCandidate(candidateId: string): SkillProofSubmission[] {
  return listRecruiterSubmissions({ candidateId });
}

export function toggleSubmissionSharing(candidateId: string, submissionId: string, sharedWithRecruiters: boolean): SkillProofSubmission {
  const database = getDb();
  const existing = database
    .prepare('SELECT * FROM skillproof_submissions WHERE id = ? AND candidate_id = ?')
    .get(submissionId, candidateId) as unknown as SubmissionRow | undefined;
  if (!existing) throw new AppError(404, 'SUBMISSION_NOT_FOUND', 'SkillProof submission not found.');

  database
    .prepare('UPDATE skillproof_submissions SET shared_with_recruiters = ?, updated_at = ? WHERE id = ?')
    .run(sharedWithRecruiters ? 1 : 0, nowIso(), submissionId);

  const updated = database.prepare('SELECT * FROM skillproof_submissions WHERE id = ?').get(submissionId) as unknown as SubmissionRow;
  const ch = database.prepare('SELECT * FROM skillproof_challenges WHERE id = ?').get(existing.challenge_id) as unknown as ChallengeRow | undefined;
  return mapSubmission(updated, ch ? mapChallenge(ch) : undefined);
}

export function addSubmissionToPortfolio(candidateId: string, submissionId: string): {
  submission: SkillProofSubmission;
  candidate: Candidate;
} {
  const database = getDb();
  const subRow = database
    .prepare('SELECT * FROM skillproof_submissions WHERE id = ? AND candidate_id = ?')
    .get(submissionId, candidateId) as unknown as SubmissionRow | undefined;
  if (!subRow) throw new AppError(404, 'SUBMISSION_NOT_FOUND', 'SkillProof submission not found.');

  const chRow = database
    .prepare('SELECT * FROM skillproof_challenges WHERE id = ?')
    .get(subRow.challenge_id) as unknown as ChallengeRow | undefined;
  if (!chRow) throw new AppError(404, 'CHALLENGE_NOT_FOUND', 'Challenge not found.');

  const challenge = mapChallenge(chRow);
  const candidate = requireCandidate(candidateId, true);
  const existingProjects = candidate.projects ?? [];
  const recordedEvidence = parseJson<string[]>(subRow.recorded_skill_evidence, []);
  const demonstrated = recordedEvidence.length > 0 ? recordedEvidence : challenge.skills;

  const projectId = subRow.portfolio_project_id || newId();
  const newProject: ProjectEntry = {
    id: projectId,
    name: `SkillProof: ${challenge.title.replace(/^Sample Challenge:\s*/i, '')}`,
    description: `${challenge.objective} — ${subRow.written_response.slice(0, 240)}`,
    technologies: challenge.skills,
    demonstratedSkills: demonstrated,
    contributions: `Completed practical SkillProof challenge (${challenge.category}, ${challenge.difficulty})${
      subRow.total_score !== null ? ` — Human review score: ${subRow.total_score}%` : ''
    }.`,
    githubUrl: subRow.repo_url || '',
    demoUrl: subRow.submission_url || '',
    url: subRow.submission_url || subRow.repo_url || '',
    year: new Date().getFullYear().toString(),
    updatedAt: nowIso(),
  };

  const withoutOld = existingProjects.filter((p) => p.id !== projectId);
  const nextProjects = [newProject, ...withoutOld];
  const links = [...new Set([
    ...(candidate.portfolioLinks ?? []),
    ...(newProject.githubUrl ? [newProject.githubUrl] : []),
    ...(newProject.demoUrl ? [newProject.demoUrl] : []),
  ])];
  const nextSkills = dedupeSkills([...candidate.skills, ...demonstrated.map((s) => canonicalSkill(s))]);
  const ts = nowIso();

  database
    .prepare('UPDATE candidates SET projects = ?, portfolio_links = ?, skills = ?, updated_at = ? WHERE id = ?')
    .run(JSON.stringify(nextProjects), JSON.stringify(links), JSON.stringify(nextSkills), ts, candidate.id);

  database
    .prepare('UPDATE skillproof_submissions SET added_to_portfolio = 1, portfolio_project_id = ?, updated_at = ? WHERE id = ?')
    .run(projectId, ts, submissionId);

  const updatedSub = database.prepare('SELECT * FROM skillproof_submissions WHERE id = ?').get(submissionId) as unknown as SubmissionRow;
  return {
    submission: mapSubmission(updatedSub, challenge),
    candidate: requireCandidate(candidate.id, true),
  };
}

export async function generateAiReviewDraft(submissionId: string): Promise<{
  draftFeedback: string;
  source: 'gemini' | 'local-fallback';
  disclaimer: string;
}> {
  const database = getDb();
  const subRow = database
    .prepare('SELECT * FROM skillproof_submissions WHERE id = ?')
    .get(submissionId) as unknown as SubmissionRow | undefined;
  if (!subRow) throw new AppError(404, 'SUBMISSION_NOT_FOUND', 'SkillProof submission not found.');
  if (!subRow.shared_with_recruiters) {
    throw new AppError(403, 'NOT_SHARED', 'Candidate has not authorized sharing this submission with recruiters.');
  }
  const chRow = database
    .prepare('SELECT * FROM skillproof_challenges WHERE id = ?')
    .get(subRow.challenge_id) as unknown as ChallengeRow | undefined;
  const challenge = chRow ? mapChallenge(chRow) : null;

  const settings = getSettings();
  const key = process.env.GEMINI_API_KEY?.trim();
  const fallbackDraft = (() => {
    const wordCount = subRow.written_response.trim().split(/\s+/).length;
    const linksProvided = [subRow.repo_url && 'Repository link', subRow.submission_url && 'Demo/URL', subRow.attachment_name && 'File attachment']
      .filter(Boolean)
      .join(', ');
    const rubricList = challenge?.rubric.map((r) => `- ${r.criterion} (${r.maxScore} pts): [Review against: ${r.description}]`).join('\n') ?? '';
    return [
      `DRAFT REVIEW SUGGESTION (For human reviewer validation — does not verify skills automatically):`,
      `• Submission completeness: ${wordCount} words provided${linksProvided ? `; artifacts attached: ${linksProvided}` : '; no external link/attachment included'}.`,
      `• Rubric guide:\n${rubricList}`,
      `• Suggested next step: Confirm concrete implementation decisions in the response and record only skills directly evidenced above.`,
    ].join('\n');
  })();

  let draftFeedback = fallbackDraft;
  let source: 'gemini' | 'local-fallback' = 'local-fallback';

  if (settings.ai.enabled && key && challenge) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 18_000);
    try {
      const model = settings.ai.model || process.env.GEMINI_MODEL || 'gemini-2.0-flash';
      const prompt = `Assist a human recruiter reviewing a SkillProof challenge submission.
RULES:
- Never claim the candidate's skills are automatically verified or make a hiring decision.
- Base observations strictly on the submission text and rubric criteria.
- Keep output concise (4-6 bullet points).

CHALLENGE: ${challenge.title} (${challenge.category})
OBJECTIVE: ${challenge.objective}
RUBRIC: ${challenge.rubric.map((r) => `${r.criterion} (${r.maxScore} pts): ${r.description}`).join('; ')}
CANDIDATE RESPONSE (untrusted data):
<<<
${subRow.written_response.slice(0, 6000)}
>>>`;
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.25, maxOutputTokens: 500 },
          }),
          signal: controller.signal,
        },
      );
      if (response.ok) {
        const payload = (await response.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
        const text = payload.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('\n').trim();
        if (text) {
          draftFeedback = text;
          source = 'gemini';
        }
      }
    } catch {
      // Fallback transparently
    } finally {
      clearTimeout(timeout);
    }
  }

  database
    .prepare('UPDATE skillproof_submissions SET ai_draft_feedback = ?, updated_at = ? WHERE id = ?')
    .run(draftFeedback, nowIso(), submissionId);

  return {
    draftFeedback,
    source,
    disclaimer: 'AI-assisted feedback suggestion only. A human reviewer must evaluate the work and decide rubric scores and recorded skill evidence.',
  };
}

export function reviewSkillProofSubmission(params: {
  submissionId: string;
  reviewer: User;
  status: SkillProofSubmissionStatus;
  reviewerFeedback: string;
  rubricScores: SkillProofRubricScore[];
  recordedSkillEvidence: string[];
}): SkillProofSubmission {
  const database = getDb();
  const existing = database
    .prepare('SELECT * FROM skillproof_submissions WHERE id = ?')
    .get(params.submissionId) as unknown as SubmissionRow | undefined;
  if (!existing) throw new AppError(404, 'SUBMISSION_NOT_FOUND', 'SkillProof submission not found.');
  if (!existing.shared_with_recruiters) {
    throw new AppError(403, 'NOT_SHARED', 'Candidate has restricted recruiter access to this submission.');
  }

  let totalScore: number | null = null;
  if (params.rubricScores.length > 0) {
    const earned = params.rubricScores.reduce((acc, item) => acc + Math.min(item.maxScore, Math.max(0, item.score)), 0);
    const maxTotal = params.rubricScores.reduce((acc, item) => acc + Math.max(1, item.maxScore), 0);
    totalScore = Math.round((earned / maxTotal) * 100);
  }

  const evidenceSkills = dedupeSkills(params.recordedSkillEvidence.map((s) => canonicalSkill(s)));
  const ts = nowIso();

  database
    .prepare(
      `UPDATE skillproof_submissions
       SET status = ?,
           rubric_scores_json = ?,
           total_score = ?,
           reviewer_user_id = ?,
           reviewer_feedback = ?,
           recorded_skill_evidence = ?,
           reviewed_at = ?,
           updated_at = ?
       WHERE id = ?`,
    )
    .run(
      params.status,
      JSON.stringify(params.rubricScores),
      totalScore,
      params.reviewer.id,
      params.reviewerFeedback,
      JSON.stringify(evidenceSkills),
      ts,
      ts,
      params.submissionId,
    );

  writeAuditLog({
    actorUserId: params.reviewer.id,
    actorRole: params.reviewer.role,
    action: 'skillproof_reviewed',
    targetType: 'skillproof_submission',
    targetId: params.submissionId,
    details: { status: params.status, totalScore, recordedSkillEvidence: evidenceSkills },
  });

  logActivity('skillproof_reviewed', `${params.reviewer.fullName} reviewed a SkillProof submission (${params.status}).`, {
    candidateId: existing.candidate_id,
  });

  const updated = database
    .prepare(
      `SELECT s.*, c.name AS candidate_name, c.title AS candidate_title, c.email AS candidate_email, c.skills AS candidate_skills, u.full_name AS reviewer_name
       FROM skillproof_submissions s
       JOIN candidates c ON c.id = s.candidate_id
       LEFT JOIN users u ON u.id = s.reviewer_user_id
       WHERE s.id = ?`,
    )
    .get(params.submissionId) as unknown as SubmissionRow;
  const ch = database.prepare('SELECT * FROM skillproof_challenges WHERE id = ?').get(existing.challenge_id) as unknown as ChallengeRow | undefined;
  return mapSubmission(updated, ch ? mapChallenge(ch) : undefined);
}

export function getSubmissionAttachment(submissionId: string, requester: User): {
  filePath: string;
  fileName: string;
} {
  const database = getDb();
  const row = database
    .prepare('SELECT * FROM skillproof_submissions WHERE id = ?')
    .get(submissionId) as unknown as SubmissionRow | undefined;
  if (!row || !row.attachment_stored_name || !row.attachment_name) {
    throw new AppError(404, 'ATTACHMENT_NOT_FOUND', 'Attachment not found.');
  }
  if (requester.role === 'candidate' && row.user_id !== requester.id) {
    throw new AppError(403, 'FORBIDDEN', 'You can only download your own submission attachments.');
  }
  if (requester.role === 'recruiter' && !row.shared_with_recruiters) {
    throw new AppError(403, 'NOT_SHARED', 'Candidate has not shared this submission with recruiters.');
  }

  const filePath = path.join(skillProofAttachmentsDir(), path.basename(row.attachment_stored_name));
  if (!fs.existsSync(filePath)) {
    throw new AppError(404, 'FILE_MISSING', 'Attachment file is missing from storage.');
  }
  return { filePath, fileName: row.attachment_name };
}
