import { Router } from 'express';
import multer from 'multer';
import { asyncHandler, AppError } from '../middleware/errorHandler.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { ensureCandidateProfileForUser } from '../services/authService.js';
import { requireCandidate } from '../services/matchService.js';
import {
  addSubmissionToPortfolio,
  createChallenge,
  generateAiReviewDraft,
  getSubmissionAttachment,
  listCandidateSubmissions,
  listChallenges,
  listRecruiterSubmissions,
  reviewSkillProofSubmission,
  submitSkillProof,
  toggleSubmissionSharing,
} from '../services/skillProofService.js';
import {
  createSkillProofChallengeSchema,
  reviewSkillProofSchema,
  submitSkillProofSchema,
  toggleSkillProofShareSchema,
} from '../validation.js';

const router = Router();
router.use(requireAuth);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 10 },
});

function loadCandidate(user: NonNullable<Express.Request['user']>) {
  const candidateId = ensureCandidateProfileForUser(user);
  return requireCandidate(candidateId, true);
}

router.get(
  '/challenges',
  asyncHandler(async (req, res) => {
    const candidateId = req.user!.role === 'candidate' ? ensureCandidateProfileForUser(req.user!) : null;
    const challenges = listChallenges({
      category: typeof req.query.category === 'string' ? req.query.category : undefined,
      difficulty: typeof req.query.difficulty === 'string' ? req.query.difficulty : undefined,
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      candidateId,
    });
    res.json({ challenges });
  }),
);

router.post(
  '/challenges',
  requireRole('recruiter'),
  asyncHandler(async (req, res) => {
    const input = createSkillProofChallengeSchema.parse(req.body);
    const challenge = createChallenge(req.user!, input);
    res.status(201).json({ challenge });
  }),
);

router.post(
  '/challenges/:challengeId/submit',
  requireRole('candidate'),
  upload.single('attachment'),
  asyncHandler(async (req, res) => {
    const candidate = loadCandidate(req.user!);
    const parsed = submitSkillProofSchema.parse(req.body);
    const shared =
      typeof parsed.sharedWithRecruiters === 'boolean'
        ? parsed.sharedWithRecruiters
        : parsed.sharedWithRecruiters !== 'false';
    const submission = await submitSkillProof({
      challengeId: req.params.challengeId,
      candidate,
      user: req.user!,
      writtenResponse: parsed.writtenResponse,
      submissionUrl: parsed.submissionUrl,
      repoUrl: parsed.repoUrl,
      sharedWithRecruiters: shared,
      file: req.file ? { originalname: req.file.originalname, buffer: req.file.buffer, size: req.file.size } : undefined,
    });
    res.status(201).json({ submission });
  }),
);

router.get(
  '/my-submissions',
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const candidate = loadCandidate(req.user!);
    res.json({ submissions: listCandidateSubmissions(candidate.id) });
  }),
);

router.patch(
  '/submissions/:id/sharing',
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const candidate = loadCandidate(req.user!);
    const { sharedWithRecruiters } = toggleSkillProofShareSchema.parse(req.body);
    const submission = toggleSubmissionSharing(candidate.id, req.params.id, sharedWithRecruiters);
    res.json({ submission });
  }),
);

router.post(
  '/submissions/:id/add-to-portfolio',
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const candidate = loadCandidate(req.user!);
    const result = addSubmissionToPortfolio(candidate.id, req.params.id);
    res.json(result);
  }),
);

router.get(
  '/submissions',
  requireRole('recruiter'),
  asyncHandler(async (req, res) => {
    const submissions = listRecruiterSubmissions({
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      category: typeof req.query.category === 'string' ? req.query.category : undefined,
      candidateId: typeof req.query.candidateId === 'string' ? req.query.candidateId : undefined,
    });
    res.json({ submissions });
  }),
);

router.get(
  '/submissions/:id/attachment',
  asyncHandler(async (req, res) => {
    const { filePath, fileName } = getSubmissionAttachment(req.params.id, req.user!);
    res.download(filePath, fileName, (err) => {
      if (err && !res.headersSent) {
        throw new AppError(404, 'FILE_MISSING', 'Attachment could not be downloaded.');
      }
    });
  }),
);

router.post(
  '/submissions/:id/ai-draft',
  requireRole('recruiter'),
  asyncHandler(async (req, res) => {
    const result = await generateAiReviewDraft(req.params.id);
    res.json(result);
  }),
);

router.patch(
  '/submissions/:id/review',
  requireRole('recruiter'),
  asyncHandler(async (req, res) => {
    const input = reviewSkillProofSchema.parse(req.body);
    const submission = reviewSkillProofSubmission({
      submissionId: req.params.id,
      reviewer: req.user!,
      status: input.status,
      reviewerFeedback: input.reviewerFeedback,
      rubricScores: input.rubricScores,
      recordedSkillEvidence: input.recordedSkillEvidence,
    });
    res.json({ submission });
  }),
);

export default router;
