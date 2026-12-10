import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addErrorHandler, createApp } from '../server/app.js';
import { closeDatabase, initDatabase } from '../server/database.js';
import { analyzeResumeIntegrity } from '../server/services/integrityRadarService.js';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'talentiq-features-'));
let app: Express;
let recruiterAgent: ReturnType<typeof request.agent>;
let candidateAgent: ReturnType<typeof request.agent>;
let dataJobId: string;
let analystJobId: string;
let candidateRecordId: string;

beforeAll(async () => {
  process.env.GEMINI_API_KEY = '';
  initDatabase({ dbPath: path.join(tempDir, 'features.db'), seed: false });
  app = createApp();
  addErrorHandler(app);
  recruiterAgent = request.agent(app);
  candidateAgent = request.agent(app);

  await recruiterAgent
    .post('/api/auth/register')
    .send({ email: 'lead.recruiter@india.in', password: 'Password@123', role: 'recruiter', fullName: 'Aarav Mehta' })
    .expect(201);

  await candidateAgent
    .post('/api/auth/register')
    .send({ email: 'kiran.desai@india.in', password: 'Password@123', role: 'candidate', fullName: 'Kiran Desai' })
    .expect(201);

  // Create two genuine active jobs: Senior Data Scientist (high bar) and Junior Data Analyst (adjacent fit)
  const seniorJob = await recruiterAgent
    .post('/api/jobs')
    .send({
      title: 'Senior Data Scientist',
      company: 'Indus AI',
      location: 'Bengaluru, Karnataka',
      workMode: 'Hybrid',
      employmentType: 'Full-time',
      description: 'Lead machine learning systems with Python, PyTorch, Kubernetes, AWS, and Spark.',
      requiredSkills: ['Python', 'PyTorch', 'Kubernetes', 'AWS'],
      preferredSkills: ['Spark', 'SQL'],
      minExperience: 6,
      salaryMinInr: 2200000,
      salaryMaxInr: 3200000,
      educationRequirement: "Master's degree",
      status: 'active',
    })
    .expect(201);
  dataJobId = seniorJob.body.id;

  const jrJob = await recruiterAgent
    .post('/api/jobs')
    .send({
      title: 'Junior Data Analyst',
      company: 'Bharat Insights',
      location: 'Pune, Maharashtra',
      workMode: 'Remote',
      employmentType: 'Full-time',
      description: 'Analyze retail metrics using SQL, Python, Excel, and Power BI dashboards.',
      requiredSkills: ['SQL', 'Python', 'Excel'],
      preferredSkills: ['Power BI', 'Docker'],
      minExperience: 1,
      salaryMinInr: 600000,
      salaryMaxInr: 900000,
      educationRequirement: "Bachelor's degree",
      status: 'active',
    })
    .expect(201);
  analystJobId = jrJob.body.id;

  // Populate candidate profile with overlapping dates to test Integrity Radar + skills for Alternative Job Finder
  const prof = await candidateAgent
    .put('/api/candidate/profile')
    .send({
      phone: '+91 98111 22334',
      location: 'Pune, Maharashtra',
      title: 'Data Operations Associate',
      yearsExperience: 2,
      skills: ['Python', 'SQL', 'Excel'],
      education: [{ degree: 'B.Tech', field: 'Computer Science', institution: 'COEP Pune', year: '2022' }],
      experience: [
        {
          title: 'Data Associate',
          company: 'Alpha Corp',
          start: 'Jan 2023',
          end: 'Dec 2024',
          description: 'Built SQL reporting pipelines and Python automation scripts.',
        },
        {
          title: 'Operations Analyst',
          company: 'Beta Systems',
          start: 'Jun 2024',
          end: 'Mar 2025',
          description: 'Managed Excel dashboards and weekly KPI metrics.',
        },
      ],
    })
    .expect(200);
  candidateRecordId = prof.body.candidate.id;
});

afterAll(() => {
  closeDatabase();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('Unique TalentIQ Features & AI Fallbacks', () => {
  it('enforces server-side redaction in Blind Screening and audits Identity Reveal', async () => {
    const blindRes = await recruiterAgent.get(`/api/screening/blind?jobId=${analystJobId}`).expect(200);
    expect(blindRes.body.blindModeActive).toBe(true);
    const kiranBlind = blindRes.body.candidates.find((c: { candidateId: string }) => c.candidateId === candidateRecordId);
    expect(kiranBlind).toBeTruthy();
    expect(kiranBlind.revealed).toBe(false);
    expect(kiranBlind.anonymousId).toMatch(/^CAND-/);
    // Personal identifiers must NOT be leaked in blind response
    expect(kiranBlind.identity).toBeUndefined();
    expect(JSON.stringify(kiranBlind)).not.toContain('kiran.desai@india.in');
    expect(JSON.stringify(kiranBlind)).not.toContain('Kiran Desai');
    expect(JSON.stringify(kiranBlind)).not.toContain('98111');
    // Evidence Ledger must still be present
    expect(kiranBlind.match.evidence.length).toBeGreaterThan(0);

    // Reveal with audit reason
    const revealed = await recruiterAgent
      .post('/api/screening/reveal')
      .send({ candidateId: candidateRecordId, jobId: analystJobId, reason: 'Shortlisted for interview round' })
      .expect(201);
    expect(revealed.body.revealed).toBe(true);
    expect(revealed.body.identity.name).toBe('Kiran Desai');

    const auditList = await recruiterAgent.get('/api/screening/reveals').expect(200);
    expect(auditList.body.reveals.some((r: { candidate_id: string; reason: string }) =>
      r.candidate_id === candidateRecordId && r.reason === 'Shortlisted for interview round',
    )).toBe(true);
  });

  it('detects overlapping employment dates and missing info in Resume Integrity Radar', async () => {
    const report = await candidateAgent.get('/api/candidate/integrity').expect(200);
    expect(report.body.dateConflictCount).toBeGreaterThanOrEqual(1);
    expect(report.body.status).toBe('Manual verification recommended');
    expect(report.body.findings.some((f: { category: string; title: string }) =>
      f.category === 'date_conflict' && /overlap/i.test(f.title),
    )).toBe(true);

    const clean = analyzeResumeIntegrity({
      name: 'Clean Profile',
      skills: ['React'],
      education: [{ degree: 'B.Tech', institution: 'IIT Delhi', year: '2021' }],
      experience: [{ title: 'Frontend Engineer', company: 'Tech', start: 'Jul 2021', end: 'Present', description: 'Built React applications.' }],
      yearsExperience: 5,
      resumeText: 'Built React applications.',
    });
    expect(clean.dateConflictCount).toBe(0);
    expect(clean.status).toBe('Information consistent');
  });

  it('recommends genuine alternative jobs and bridges when candidate applies for a high-bar role', async () => {
    const applied = await candidateAgent
      .post('/api/candidate/apply')
      .send({ jobId: dataJobId, coverNote: 'Interested in ML transition.' })
      .expect(201);
    expect(applied.body.application.stage).toBe('applied');
    // Senior Data Scientist match is < 60%, so alternative genuine jobs are surfaced
    expect(applied.body.alternatives).toBeTruthy();
    expect(applied.body.alternatives.recommendations.some((r: { job: { id: string } }) => r.job.id === analystJobId)).toBe(true);
  });

  it('tracks hiring pipeline transitions with history while hiding recruiter notes from candidates', async () => {
    const pipe = await recruiterAgent.get('/api/screening/pipeline').expect(200);
    const appRow = pipe.body.applications.find((a: { jobId: string; candidateId: string }) =>
      a.jobId === dataJobId && a.candidateId === candidateRecordId,
    );
    expect(appRow).toBeTruthy();

    await recruiterAgent
      .patch(`/api/screening/pipeline/${appRow.id}`)
      .send({
        stage: 'shortlisted',
        reason: 'Strong SQL and Python base',
        recruiterNotes: 'CONFIDENTIAL_INTERNAL_NOTE_DO_NOT_EXPOSE',
      })
      .expect(200);

    const candApps = await candidateAgent.get('/api/candidate/applications').expect(200);
    expect(candApps.body.applications[0].statusLabel).toBe('Shortlisted');
    expect(JSON.stringify(candApps.body)).not.toContain('CONFIDENTIAL_INTERNAL_NOTE_DO_NOT_EXPOSE');
  });

  it('provides deterministic AI assistant fallbacks when GEMINI_API_KEY is missing', async () => {
    const summary = await recruiterAgent
      .post('/api/ai/summarize-candidate')
      .send({ candidateId: candidateRecordId })
      .expect(200);
    expect(summary.body.provider).toBe('local-fallback');
    expect(summary.body.suggestion.length).toBeGreaterThan(20);

    const feedback = await recruiterAgent
      .post('/api/ai/draft-feedback')
      .send({ candidateId: candidateRecordId, jobId: analystJobId, tone: 'encouraging' })
      .expect(200);
    expect(feedback.body.provider).toBe('local-fallback');
    expect(feedback.body.suggestion).toContain('Junior Data Analyst');

    // Candidate Career Growth Roadmap & Interview Prep
    const roadmap = await candidateAgent.get('/api/candidate/roadmap').expect(200);
    expect(roadmap.body.roadmap.milestones.length).toBeGreaterThan(0);
    const firstMs = roadmap.body.roadmap.milestones[0];
    const toggled = await candidateAgent
      .patch('/api/candidate/roadmap/milestone')
      .send({ milestoneId: firstMs.id, completed: true })
      .expect(200);
    expect(toggled.body.roadmap.milestones[0].completed).toBe(true);

    const prep = await candidateAgent.get(`/api/candidate/interview-prep?jobId=${analystJobId}`).expect(200);
    expect(prep.body.technicalQuestions.length).toBeGreaterThan(0);
    expect(prep.body.behavioralQuestions.length).toBeGreaterThan(0);
  });

  it('supports Proof-of-Skill Portfolio, Evidence-Backed Match Intelligence, Career Bridge roadmaps, and Resume Impact Lab', async () => {
    // 1. Add Proof-of-Skill Portfolio project with Docker & Power BI evidence
    const createdProj = await candidateAgent
      .post('/api/candidate/portfolio')
      .send({
        name: 'Retail BI Pipeline',
        year: '2026',
        description: 'Built an automated Power BI and Docker analytics pipeline for daily store sales.',
        contributions: 'Containerized ETL runner with Docker and published Power BI dashboards.',
        technologies: ['Docker', 'Power BI'],
        demonstratedSkills: ['Docker', 'Power BI'],
        githubUrl: 'https://github.com/example/retail-bi',
        demoUrl: 'https://demo.example.com/retail-bi',
        syncSkillsToProfile: true,
      })
      .expect(201);
    const projectId = createdProj.body.project.id as string;
    expect(createdProj.body.projects.some((p: { id: string }) => p.id === projectId)).toBe(true);

    // Edit the project and verify persistence
    const updatedProj = await candidateAgent
      .put(`/api/candidate/portfolio/${projectId}`)
      .send({
        name: 'Retail BI Pipeline v2',
        year: '2026',
        description: 'Built an automated Power BI and Docker analytics pipeline with SQL checks.',
        contributions: 'Designed SQL validation and Dockerized deployment.',
        technologies: ['Docker', 'Power BI', 'SQL'],
        demonstratedSkills: ['Docker', 'Power BI'],
        githubUrl: 'https://github.com/example/retail-bi',
        demoUrl: 'https://demo.example.com/retail-bi',
        syncSkillsToProfile: true,
      })
      .expect(200);
    expect(updatedProj.body.project.name).toBe('Retail BI Pipeline v2');

    // Recruiter candidate detail sees the portfolio evidence
    const candDetail = await recruiterAgent.get(`/api/candidates/${candidateRecordId}`).expect(200);
    expect(candDetail.body.projects.some((p: { name: string }) => p.name === 'Retail BI Pipeline v2')).toBe(true);

    // Evidence-Backed Match Intelligence cites the portfolio project on Junior Data Analyst
    const candJobs = await candidateAgent.get('/api/candidate/jobs').expect(200);
    expect(candJobs.body.candidateSummary.projects.length).toBeGreaterThan(0);
    const analystMatch = candJobs.body.jobs.find((item: { job: { id: string } }) => item.job.id === analystJobId);
    expect(analystMatch.match.evidence.some((e: { source: string; status: string }) =>
      e.source.includes('Project (Retail BI Pipeline v2)') && e.status === 'confirmed',
    )).toBe(true);

    // 2. Career Bridge: documented vs needs-evidence classification & multi-roadmap persistence
    const gapAnalysis = await candidateAgent.get(`/api/candidate/skill-gaps?jobId=${dataJobId}`).expect(200);
    expect(Array.isArray(gapAnalysis.body.documentedSkills)).toBe(true);
    expect(gapAnalysis.body.documentedSkills.length).toBeGreaterThan(0);

    const savedMap = await candidateAgent
      .post('/api/candidate/roadmaps')
      .send({ jobId: dataJobId })
      .expect(201);
    expect(savedMap.body.roadmap.jobId).toBe(dataJobId);
    const savedList = await candidateAgent.get('/api/candidate/roadmaps').expect(200);
    expect(savedList.body.roadmaps.some((r: { id: string }) => r.id === savedMap.body.roadmap.id)).toBe(true);

    // 3. Resume Impact Lab: analyze, edit draft, accept, and apply with explicit consent
    const analyzed = await candidateAgent
      .post('/api/candidate/impact-lab/analyze')
      .send({ jobId: analystJobId })
      .expect(200);
    expect(analyzed.body.source).toBe('local-fallback');
    expect(analyzed.body.drafts.length).toBeGreaterThan(0);

    const firstDraft = analyzed.body.drafts[0];
    const editedDraft = await candidateAgent
      .patch(`/api/candidate/impact-lab/drafts/${firstDraft.id}`)
      .send({ status: 'edited', editedText: 'Data analyst skilled in SQL, Python, Excel, Power BI, and Docker pipelines.' })
      .expect(200);
    expect(editedDraft.body.draft.status).toBe('edited');

    const appliedDrafts = await candidateAgent
      .post('/api/candidate/impact-lab/apply')
      .send({ draftIds: [firstDraft.id], consentConfirmed: true })
      .expect(200);
    expect(appliedDrafts.body.appliedCount).toBe(1);

    // Delete temporary portfolio project cleanup works cleanly
    await candidateAgent.delete(`/api/candidate/portfolio/${projectId}`).expect(200);
  });

  it('supports Stage 1 SkillProof challenges, candidate submissions, privacy sharing, recruiter rubric review, and portfolio/evidence/interview integration', async () => {
    // 1. Sample challenges are seeded across the 6 categories
    const initialList = await candidateAgent.get('/api/skillproof/challenges').expect(200);
    expect(Array.isArray(initialList.body.challenges)).toBe(true);
    expect(initialList.body.challenges.length).toBeGreaterThanOrEqual(6);
    expect(initialList.body.challenges.some((c: any) => c.isSample === true)).toBe(true);

    // 2. Recruiter creates a custom SkillProof challenge matching frontend & validation contract
    const createdChallengeRes = await recruiterAgent
      .post('/api/skillproof/challenges')
      .send({
        title: 'Build SQL Funnel & Retention Audit',
        category: 'Data Analysis',
        difficulty: 'Intermediate',
        objective: 'Analyze signup-to-offer funnel conversion, cohort retention, and Power BI dashboard KPIs.',
        instructions: 'Write SQL queries to measure signup-to-offer funnel conversion, weekly cohort retention, and Power BI reporting views.',
        deliverables: ['SQL query snippets', 'Key drop-off summary'],
        skills: ['SQL', 'Data Analysis', 'Python', 'Power BI'],
        rubric: [
          { criterion: 'Query Accuracy', maxScore: 50, description: 'Correct joins, grouping, and funnel math.' },
          { criterion: 'Insight Clarity', maxScore: 50, description: 'Clear diagnosis of drop-off drivers.' },
        ],
        deadline: '2026-12-31',
      })
      .expect(201);

    const customChallenge = createdChallengeRes.body.challenge;
    expect(customChallenge.title).toBe('Build SQL Funnel & Retention Audit');
    expect(customChallenge.isSample).toBe(false);
    expect(customChallenge.rubric).toHaveLength(2);

    // Candidate cannot create recruiter challenges or list all recruiter submissions
    await candidateAgent
      .post('/api/skillproof/challenges')
      .send({
        title: 'Unauthorized Challenge',
        category: 'Data Analysis',
        difficulty: 'Beginner',
        objective: 'Candidate attempt to publish a challenge should be rejected.',
        instructions: 'Long enough instructions to pass validation schema cleanly.',
        deliverables: ['Summary'],
        skills: ['SQL'],
        rubric: [{ criterion: 'Quality', maxScore: 100, description: 'Quality check.' }],
      })
      .expect(403);
    await candidateAgent.get('/api/skillproof/submissions').expect(403);

    // Recruiter cannot submit a candidate SkillProof entry
    await recruiterAgent
      .post(`/api/skillproof/challenges/${customChallenge.id}/submit`)
      .send({ writtenResponse: 'Recruiter attempt that should be rejected by role guard.' })
      .expect(403);

    // 3. Candidate submits work privately first (sharedWithRecruiters: false)
    const submitRes = await candidateAgent
      .post(`/api/skillproof/challenges/${customChallenge.id}/submit`)
      .send({
        writtenResponse:
          'Segmented funnel by acquisition source using SQL CTEs, Power BI cohort views, and window functions. Found 34% drop-off between screening and technical interview.',
        submissionUrl: 'https://github.com/candidate/sql-funnel-audit',
        sharedWithRecruiters: false,
      })
      .expect(201);

    const submissionId = submitRes.body.submission.id;
    expect(submitRes.body.submission.status).toBe('submitted');
    expect(submitRes.body.submission.sharedWithRecruiters).toBe(false);

    // Candidate views own submissions
    const mySubs = await candidateAgent.get('/api/skillproof/my-submissions').expect(200);
    expect(mySubs.body.submissions.some((s: any) => s.id === submissionId)).toBe(true);

    // Recruiter cannot see private (unshared) submission
    const hiddenCheck = await recruiterAgent.get('/api/skillproof/submissions').expect(200);
    expect(hiddenCheck.body.submissions.some((s: any) => s.id === submissionId)).toBe(false);

    // 4. Candidate enables recruiter sharing
    const shareRes = await candidateAgent
      .patch(`/api/skillproof/submissions/${submissionId}/sharing`)
      .send({ sharedWithRecruiters: true })
      .expect(200);
    expect(shareRes.body.submission.sharedWithRecruiters).toBe(true);

    const visibleCheck = await recruiterAgent.get('/api/skillproof/submissions').expect(200);
    expect(visibleCheck.body.submissions.some((s: any) => s.id === submissionId)).toBe(true);

    // 5. Recruiter generates AI/deterministic draft feedback & saves human rubric review
    const draftRes = await recruiterAgent
      .post(`/api/skillproof/submissions/${submissionId}/ai-draft`)
      .send({})
      .expect(200);
    expect(typeof draftRes.body.draftFeedback).toBe('string');
    expect(draftRes.body.draftFeedback.length).toBeGreaterThan(20);
    expect(draftRes.body.disclaimer).toMatch(/human/i);

    const reviewRes = await recruiterAgent
      .patch(`/api/skillproof/submissions/${submissionId}/review`)
      .send({
        status: 'verified',
        reviewerFeedback: 'Verified SQL funnel structure, accurate cohort framing, and clear drop-off analysis.',
        recordedSkillEvidence: ['SQL', 'Power BI'],
        rubricScores: [
          {
            criterionId: customChallenge.rubric[0].id,
            criterion: customChallenge.rubric[0].criterion,
            score: 46,
            maxScore: 50,
            comment: 'Clean CTEs and aggregations.',
          },
          {
            criterionId: customChallenge.rubric[1].id,
            criterion: customChallenge.rubric[1].criterion,
            score: 44,
            maxScore: 50,
            comment: 'Clear executive summary.',
          },
        ],
      })
      .expect(200);

    expect(reviewRes.body.submission.status).toBe('verified');
    expect(reviewRes.body.submission.totalScore).toBe(90);
    expect(reviewRes.body.submission.recordedSkillEvidence).toContain('SQL');
    expect(reviewRes.body.submission.recordedSkillEvidence).toContain('Power BI');

    // 6. Candidate promotes verified SkillProof submission to Proof-of-Skill Portfolio
    const portfolioRes = await candidateAgent
      .post(`/api/skillproof/submissions/${submissionId}/add-to-portfolio`)
      .send({})
      .expect(200);
    expect(portfolioRes.body.submission.addedToPortfolio).toBe(true);
    expect(
      portfolioRes.body.candidate.projects.some((p: any) =>
        p.name.includes('SkillProof: Build SQL Funnel & Retention Audit'),
      ),
    ).toBe(true);

    // 7. Integration checks: Recruiter CandidateDetail, Evidence-Backed Match Intelligence, Interview Prep
    const detailRes = await recruiterAgent.get(`/api/candidates/${candidateRecordId}`).expect(200);
    expect(Array.isArray(detailRes.body.skillProofSubmissions)).toBe(true);
    expect(detailRes.body.skillProofSubmissions.some((s: any) => s.id === submissionId)).toBe(true);

    const jobsRes = await candidateAgent.get('/api/candidate/jobs').expect(200);
    const matchedJob = jobsRes.body.jobs.find((entry: any) => entry.job.id === analystJobId);
    expect(matchedJob).toBeDefined();
    expect(
      matchedJob.match.evidence.some((e: any) => String(e.source).startsWith('SkillProof Portfolio (')),
    ).toBe(true);

    const prepRes = await candidateAgent
      .get(`/api/candidate/interview-prep?jobId=${analystJobId}`)
      .expect(200);
    expect(
      prepRes.body.technicalQuestions.some((q: any) =>
        String(q.question).includes('Build SQL Funnel & Retention Audit'),
      ),
    ).toBe(true);
  });
});
