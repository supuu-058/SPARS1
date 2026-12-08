import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import multer from 'multer';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { db, ensureDatabaseReady } from './src/db/index.ts';
import {
  applications,
  candidates,
  companies,
  jobs,
  notifications,
  recruiterNotes,
  resumeAnalysis,
  resumes,
  savedJobs,
  users,
} from './src/db/schema.ts';
import {
  type AuthRequest,
  hashPassword,
  hashResetToken,
  optionalAuth,
  requireAuth,
  requireRole,
  signSessionToken,
  verifyPassword,
} from './src/server/auth.ts';
import { extractTextFromResumeBuffer } from './src/server/resume-parser.ts';
import {
  analyzeResumeAgainstJobWithAI,
  extractResumeProfileWithAI,
  formatAIScreenerError,
  isTransientAIScreenerError,
} from './src/server/ai-screener.ts';
import {
  ensurePublicSampleData,
  seedSamplePipelineForRecruiter,
} from './src/server/seed.ts';
import { matchesIndiaLocationFilter } from './src/lib/india.ts';

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '10mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 6 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = [
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'text/plain',
    ];
    const lower = file.originalname.toLowerCase();
    if (
      allowed.includes(file.mimetype) ||
      lower.endsWith('.pdf') ||
      lower.endsWith('.docx') ||
      lower.endsWith('.txt')
    ) {
      cb(null, true);
    } else {
      cb(new Error('Only PDF, DOCX, and TXT resumes are supported.'));
    }
  },
});

function sanitizeUser(u: typeof users.$inferSelect) {
  return {
    id: u.id,
    uid: u.uid,
    email: u.email,
    role: u.role,
    fullName: u.fullName,
    avatarUrl: u.avatarUrl,
    phone: u.phone,
    location: u.location,
    createdAt: u.createdAt,
  };
}

async function ensureRoleProvisioned(
  user: typeof users.$inferSelect,
  role: 'recruiter' | 'candidate',
  companyName?: string
) {
  if (role === 'recruiter') {
    const existingCo = await db
      .select()
      .from(companies)
      .where(eq(companies.ownerUserId, user.id))
      .limit(1);
    if (existingCo.length === 0) {
      const name = companyName?.trim() || `${user.fullName || 'SPARS'} Recruiting`;
      const initials = name
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() || '')
        .join('') || 'SP';
      await db.insert(companies).values({
        ownerUserId: user.id,
        name,
        logoInitials: initials,
        headquarters: user.location || 'Bengaluru, Karnataka',
        description: 'Growing organization in India hiring via SPARS.',
      });
    }
  } else if (role === 'candidate') {
    const existingCand = await db
      .select()
      .from(candidates)
      .where(eq(candidates.userId, user.id))
      .limit(1);
    if (existingCand.length === 0) {
      await db.insert(candidates).values({
        userId: user.id,
        fullName: user.fullName || user.email.split('@')[0],
        email: user.email,
        location: user.location || '',
        skills: [],
      });
    }
  }
}

async function runAndStoreScreening(
  applicationId: number,
  jobId: number,
  resumeId: number
) {
  const [jobRow] = await db.select().from(jobs).where(eq(jobs.id, jobId)).limit(1);
  const [resumeRow] = await db
    .select()
    .from(resumes)
    .where(eq(resumes.id, resumeId))
    .limit(1);
  if (!jobRow || !resumeRow) {
    throw new Error('Job or resume not found for screening.');
  }

  const pdfBase64 =
    resumeRow.mimeType === 'application/pdf' ? resumeRow.fileContentBase64 : undefined;

  const result = await analyzeResumeAgainstJobWithAI(
    resumeRow.extractedText,
    resumeRow.parsedProfile || null,
    {
      id: jobRow.id,
      jobCode: jobRow.jobCode,
      title: jobRow.title,
      description: jobRow.description,
      requiredSkills: jobRow.requiredSkills || [],
      preferredSkills: jobRow.preferredSkills || [],
      minExperienceYears: jobRow.minExperienceYears,
      educationRequirement: jobRow.educationRequirement,
      location: jobRow.location,
      employmentType: jobRow.employmentType,
    },
    pdfBase64
  );

  const [saved] = await db
    .insert(resumeAnalysis)
    .values({
      applicationId,
      jobId,
      resumeId,
      matchScore: result.matchScore,
      scoreBreakdown: result.scoreBreakdown,
      matchedSkills: result.matchedSkills,
      missingSkills: result.missingSkills,
      additionalSkills: result.additionalSkills,
      experienceComparison: result.experienceComparison,
      suitabilityExplanation: result.suitabilityExplanation,
      strengths: result.strengths,
      weaknesses: result.weaknesses,
      candidateImprovements: result.candidateImprovements,
      extractedResumeData: result.extractedResumeData,
      modelUsed: result.modelUsed,
      analyzedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: resumeAnalysis.applicationId,
      set: {
        resumeId,
        matchScore: result.matchScore,
        scoreBreakdown: result.scoreBreakdown,
        matchedSkills: result.matchedSkills,
        missingSkills: result.missingSkills,
        additionalSkills: result.additionalSkills,
        experienceComparison: result.experienceComparison,
        suitabilityExplanation: result.suitabilityExplanation,
        strengths: result.strengths,
        weaknesses: result.weaknesses,
        candidateImprovements: result.candidateImprovements,
        extractedResumeData: result.extractedResumeData,
        modelUsed: result.modelUsed,
        analyzedAt: new Date(),
      },
    })
    .returning();

  return saved;
}

// ======================= AUTH ROUTES =======================

app.post('/api/auth/register', async (req, res) => {
  try {
    const { email, password, fullName, role, companyName } = req.body as {
      email?: string;
      password?: string;
      fullName?: string;
      role?: string;
      companyName?: string;
    };

    const normalizedEmail = (email || '').trim().toLowerCase();
    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (!password || password.length < 8) {
      return res
        .status(400)
        .json({ error: 'Password must be at least 8 characters long.' });
    }
    if (role !== 'recruiter' && role !== 'candidate') {
      return res
        .status(400)
        .json({ error: 'Please choose either "I Want to Hire" or "I Want to Work".' });
    }

    const existing = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);
    if (existing.length > 0) {
      return res.status(409).json({
        error: 'An account with this email already exists. Please sign in instead.',
      });
    }

    const uid = `usr_${crypto.randomUUID()}`;
    const passwordHash = hashPassword(password);
    const displayName = (fullName || '').trim() || normalizedEmail.split('@')[0];

    const [created] = await db
      .insert(users)
      .values({
        uid,
        email: normalizedEmail,
        passwordHash,
        role,
        fullName: displayName,
      })
      .returning();

    await ensureRoleProvisioned(created, role, companyName);

    const token = signSessionToken(created.uid, created.email);
    res.status(201).json({
      token,
      user: sanitizeUser(created),
    });
  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({ error: 'Failed to create account. Please try again.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body as { email?: string; password?: string };
    const normalizedEmail = (email || '').trim().toLowerCase();
    if (!normalizedEmail || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const rows = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (rows.length === 0 || !rows[0].passwordHash) {
      return res.status(401).json({
        error:
          'Invalid credentials. If you originally signed up with Google, please use Continue with Google.',
      });
    }

    const valid = verifyPassword(password, rows[0].passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = signSessionToken(rows[0].uid, rows[0].email);
    res.json({ token, user: sanitizeUser(rows[0]) });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Failed to sign in.' });
  }
});

app.post('/api/auth/google-sync', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const { role, fullName, companyName } = req.body as {
      role?: string;
      fullName?: string;
      companyName?: string;
    };

    let updatedUser = user;
    if (
      (role === 'recruiter' || role === 'candidate') &&
      (user.role === 'pending' || user.role !== role)
    ) {
      // Only allow setting role if pending (prevent silent role switching on existing account)
      const targetRole = user.role === 'pending' ? role : user.role;
      const [row] = await db
        .update(users)
        .set({
          role: targetRole,
          fullName: fullName?.trim() || user.fullName,
          updatedAt: new Date(),
        })
        .where(eq(users.id, user.id))
        .returning();
      updatedUser = row;
      if (targetRole === 'recruiter' || targetRole === 'candidate') {
        await ensureRoleProvisioned(updatedUser, targetRole, companyName);
      }
    } else if (updatedUser.role === 'recruiter' || updatedUser.role === 'candidate') {
      await ensureRoleProvisioned(updatedUser, updatedUser.role, companyName);
    }

    res.json({ user: sanitizeUser(updatedUser) });
  } catch (error) {
    console.error('Google sync error:', error);
    res.status(500).json({ error: 'Failed to synchronize Google account.' });
  }
});

app.post('/api/auth/forgot-password', async (req, res) => {
  try {
    const { email } = req.body as { email?: string };
    const normalizedEmail = (email || '').trim().toLowerCase();
    if (!normalizedEmail) {
      return res.status(400).json({ error: 'Please provide your account email.' });
    }

    const rows = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (rows.length === 0) {
      return res.json({
        message:
          'If an account exists for that email, a password recovery token has been generated.',
      });
    }

    const rawToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = hashResetToken(rawToken);
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

    await db
      .update(users)
      .set({
        resetTokenHash: tokenHash,
        resetTokenExpiresAt: expiresAt,
        updatedAt: new Date(),
      })
      .where(eq(users.id, rows[0].id));

    res.json({
      message: 'Recovery code generated. Use the verification token below within 30 minutes.',
      recoveryToken: rawToken,
    });
  } catch (error) {
    console.error('Forgot password error:', error);
    res.status(500).json({ error: 'Failed to initiate password recovery.' });
  }
});

app.post('/api/auth/reset-password', async (req, res) => {
  try {
    const { email, token, newPassword } = req.body as {
      email?: string;
      token?: string;
      newPassword?: string;
    };
    const normalizedEmail = (email || '').trim().toLowerCase();
    if (!normalizedEmail || !token || !newPassword || newPassword.length < 8) {
      return res.status(400).json({
        error: 'Valid email, recovery token, and new password (8+ chars) are required.',
      });
    }

    const rows = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (rows.length === 0 || !rows[0].resetTokenHash || !rows[0].resetTokenExpiresAt) {
      return res.status(400).json({ error: 'Invalid or expired recovery token.' });
    }

    if (new Date() > rows[0].resetTokenExpiresAt) {
      return res.status(400).json({ error: 'Recovery token has expired.' });
    }

    const providedHash = hashResetToken(token.trim());
    if (
      providedHash.length !== rows[0].resetTokenHash.length ||
      !crypto.timingSafeEqual(
        Buffer.from(providedHash),
        Buffer.from(rows[0].resetTokenHash)
      )
    ) {
      return res.status(400).json({ error: 'Invalid recovery token.' });
    }

    await db
      .update(users)
      .set({
        passwordHash: hashPassword(newPassword),
        resetTokenHash: null,
        resetTokenExpiresAt: null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, rows[0].id));

    res.json({ message: 'Password updated successfully. You can now sign in.' });
  } catch (error) {
    console.error('Reset password error:', error);
    res.status(500).json({ error: 'Failed to reset password.' });
  }
});

app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    let company = null;
    let candidateProfile = null;

    if (user.role === 'recruiter') {
      const cos = await db
        .select()
        .from(companies)
        .where(eq(companies.ownerUserId, user.id))
        .limit(1);
      company = cos[0] || null;
    } else if (user.role === 'candidate') {
      const cands = await db
        .select()
        .from(candidates)
        .where(eq(candidates.userId, user.id))
        .limit(1);
      candidateProfile = cands[0] || null;
    }

    const unreadNotifs = await db
      .select({ id: notifications.id })
      .from(notifications)
      .where(and(eq(notifications.userId, user.id), eq(notifications.isRead, false)));

    res.json({
      user: sanitizeUser(user),
      company,
      candidateProfile,
      unreadNotificationsCount: unreadNotifs.length,
    });
  } catch (error) {
    console.error('Get me error:', error);
    res.status(500).json({ error: 'Failed to load profile.' });
  }
});

app.patch('/api/auth/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const { fullName, phone, location, role, companyName, currentPassword, newPassword } =
      req.body as {
        fullName?: string;
        phone?: string;
        location?: string;
        role?: string;
        companyName?: string;
        currentPassword?: string;
        newPassword?: string;
      };

    const updates: Partial<typeof users.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (typeof fullName === 'string') updates.fullName = fullName.trim();
    if (typeof phone === 'string') updates.phone = phone.trim();
    if (typeof location === 'string') updates.location = location.trim();

    if (
      user.role === 'pending' &&
      (role === 'recruiter' || role === 'candidate')
    ) {
      updates.role = role;
    }

    if (newPassword) {
      if (newPassword.length < 8) {
        return res
          .status(400)
          .json({ error: 'New password must be at least 8 characters.' });
      }
      if (user.passwordHash) {
        if (!currentPassword || !verifyPassword(currentPassword, user.passwordHash)) {
          return res.status(400).json({ error: 'Current password is incorrect.' });
        }
      }
      updates.passwordHash = hashPassword(newPassword);
    }

    const [updated] = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, user.id))
      .returning();

    if (updated.role === 'recruiter' || updated.role === 'candidate') {
      await ensureRoleProvisioned(updated, updated.role, companyName);
    }

    if (updated.role === 'candidate' && typeof fullName === 'string') {
      await db
        .update(candidates)
        .set({
          fullName: fullName.trim() || updated.fullName,
          location: typeof location === 'string' ? location.trim() : undefined,
          updatedAt: new Date(),
        })
        .where(eq(candidates.userId, updated.id));
    }

    res.json({ user: sanitizeUser(updated) });
  } catch (error) {
    console.error('Update profile error:', error);
    res.status(500).json({ error: 'Failed to update profile.' });
  }
});

// ======================= COMPANY & CANDIDATE PROFILES =======================

app.get('/api/company', requireAuth, requireRole('recruiter'), async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    await ensureRoleProvisioned(user, 'recruiter');
    const [company] = await db
      .select()
      .from(companies)
      .where(eq(companies.ownerUserId, user.id))
      .limit(1);
    res.json({ company });
  } catch (error) {
    console.error('Get company error:', error);
    res.status(500).json({ error: 'Failed to fetch company profile.' });
  }
});

app.put('/api/company', requireAuth, requireRole('recruiter'), async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    await ensureRoleProvisioned(user, 'recruiter');
    const { name, industry, size, website, headquarters, description } = req.body as {
      name?: string;
      industry?: string;
      size?: string;
      website?: string;
      headquarters?: string;
      description?: string;
    };

    const trimmedName = (name || '').trim();
    if (!trimmedName) {
      return res.status(400).json({ error: 'Company name is required.' });
    }

    const initials =
      trimmedName
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() || '')
        .join('') || 'MT';

    const [updated] = await db
      .update(companies)
      .set({
        name: trimmedName,
        industry: (industry || '').trim(),
        size: (size || '').trim(),
        website: (website || '').trim(),
        headquarters: (headquarters || '').trim(),
        description: (description || '').trim(),
        logoInitials: initials,
        updatedAt: new Date(),
      })
      .where(eq(companies.ownerUserId, user.id))
      .returning();

    res.json({ company: updated });
  } catch (error) {
    console.error('Update company error:', error);
    res.status(500).json({ error: 'Failed to update company profile.' });
  }
});

app.get(
  '/api/candidate/profile',
  requireAuth,
  requireRole('candidate'),
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      await ensureRoleProvisioned(user, 'candidate');
      const [profile] = await db
        .select()
        .from(candidates)
        .where(eq(candidates.userId, user.id))
        .limit(1);
      res.json({ profile });
    } catch (error) {
      console.error('Get candidate profile error:', error);
      res.status(500).json({ error: 'Failed to fetch candidate profile.' });
    }
  }
);

app.put(
  '/api/candidate/profile',
  requireAuth,
  requireRole('candidate'),
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      await ensureRoleProvisioned(user, 'candidate');
      const {
        fullName,
        headline,
        location,
        yearsExperience,
        highestEducation,
        skills,
        summary,
        linkedinUrl,
        portfolioUrl,
      } = req.body as {
        fullName?: string;
        headline?: string;
        location?: string;
        yearsExperience?: number;
        highestEducation?: string;
        skills?: string[];
        summary?: string;
        linkedinUrl?: string;
        portfolioUrl?: string;
      };

      const cleanName = (fullName || '').trim() || user.fullName;
      const cleanSkills = Array.isArray(skills)
        ? skills.map((s) => String(s).trim()).filter(Boolean)
        : [];

      const [updated] = await db
        .update(candidates)
        .set({
          fullName: cleanName,
          headline: (headline || '').trim(),
          location: (location || '').trim(),
          yearsExperience: Math.max(0, Math.round(Number(yearsExperience) || 0)),
          highestEducation: (highestEducation || '').trim(),
          skills: cleanSkills,
          summary: (summary || '').trim(),
          linkedinUrl: (linkedinUrl || '').trim(),
          portfolioUrl: (portfolioUrl || '').trim(),
          updatedAt: new Date(),
        })
        .where(eq(candidates.userId, user.id))
        .returning();

      await db
        .update(users)
        .set({
          fullName: cleanName,
          location: (location || '').trim(),
          updatedAt: new Date(),
        })
        .where(eq(users.id, user.id));

      res.json({ profile: updated });
    } catch (error) {
      console.error('Update candidate profile error:', error);
      res.status(500).json({ error: 'Failed to update candidate profile.' });
    }
  }
);

// ======================= PUBLIC & CANDIDATE JOBS =======================

app.get('/api/jobs', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensurePublicSampleData();

    const { q, location, workMode, employmentType, minSalary, maxExp, skill } =
      req.query as Record<string, string | undefined>;

    const rows = await db
      .select({
        job: jobs,
        company: companies,
      })
      .from(jobs)
      .innerJoin(companies, eq(jobs.companyId, companies.id))
      .where(eq(jobs.status, 'open'))
      .orderBy(desc(jobs.createdAt));

    let savedIds = new Set<number>();
    let appliedIds = new Set<number>();

    if (req.dbUser) {
      const saved = await db
        .select({ jobId: savedJobs.jobId })
        .from(savedJobs)
        .where(eq(savedJobs.userId, req.dbUser.id));
      savedIds = new Set(saved.map((s) => s.jobId));

      if (req.dbUser.role === 'candidate') {
        const [cand] = await db
          .select({ id: candidates.id })
          .from(candidates)
          .where(eq(candidates.userId, req.dbUser.id))
          .limit(1);
        if (cand) {
          const apps = await db
            .select({ jobId: applications.jobId })
            .from(applications)
            .where(eq(applications.candidateId, cand.id));
          appliedIds = new Set(apps.map((a) => a.jobId));
        }
      }
    }

    const searchLower = (q || '').trim().toLowerCase();
    const locLower = (location || '').trim().toLowerCase();
    const skillLower = (skill || '').trim().toLowerCase();
    const minSalNum = minSalary ? Number(minSalary) : 0;
    const maxExpNum = maxExp !== undefined && maxExp !== '' ? Number(maxExp) : null;

    const filtered = rows
      .filter(({ job, company }) => {
        if (searchLower) {
          const hay = [
            job.title,
            job.description,
            job.department,
            company.name,
            ...(job.requiredSkills || []),
            ...(job.preferredSkills || []),
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(searchLower)) return false;
        }
        if (locLower && !matchesIndiaLocationFilter(job.location, locLower)) {
          return false;
        }
        if (workMode && workMode !== 'All' && job.workMode !== workMode) {
          return false;
        }
        if (
          employmentType &&
          employmentType !== 'All' &&
          job.employmentType !== employmentType
        ) {
          return false;
        }
        if (minSalNum > 0 && (job.salaryMax || job.salaryMin || 0) < minSalNum) {
          return false;
        }
        if (maxExpNum !== null && job.minExperienceYears > maxExpNum) {
          return false;
        }
        if (skillLower) {
          const allSkills = [
            ...(job.requiredSkills || []),
            ...(job.preferredSkills || []),
          ].map((s) => s.toLowerCase());
          if (!allSkills.some((s) => s.includes(skillLower))) return false;
        }
        return true;
      })
      .map(({ job, company }) => ({
        ...job,
        company: {
          id: company.id,
          name: company.name,
          industry: company.industry,
          size: company.size,
          headquarters: company.headquarters,
          logoInitials: company.logoInitials,
          description: company.description,
          website: company.website,
        },
        isSaved: savedIds.has(job.id),
        hasApplied: appliedIds.has(job.id),
      }));

    res.json({ jobs: filtered });
  } catch (error) {
    console.error('List jobs error:', error);
    res.status(500).json({ error: 'Failed to load job listings.' });
  }
});

app.get('/api/jobs/:id', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const jobId = Number(req.params.id);
    if (!Number.isInteger(jobId)) {
      return res.status(400).json({ error: 'Invalid job ID.' });
    }

    const rows = await db
      .select({ job: jobs, company: companies })
      .from(jobs)
      .innerJoin(companies, eq(jobs.companyId, companies.id))
      .where(eq(jobs.id, jobId))
      .limit(1);

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Job posting not found.' });
    }

    const { job, company } = rows[0];
    let isSaved = false;
    let hasApplied = false;
    let myApplicationId: number | null = null;

    if (req.dbUser) {
      const saved = await db
        .select({ id: savedJobs.id })
        .from(savedJobs)
        .where(and(eq(savedJobs.userId, req.dbUser.id), eq(savedJobs.jobId, job.id)))
        .limit(1);
      isSaved = saved.length > 0;

      if (req.dbUser.role === 'candidate') {
        const [cand] = await db
          .select({ id: candidates.id })
          .from(candidates)
          .where(eq(candidates.userId, req.dbUser.id))
          .limit(1);
        if (cand) {
          const apps = await db
            .select({ id: applications.id })
            .from(applications)
            .where(
              and(eq(applications.jobId, job.id), eq(applications.candidateId, cand.id))
            )
            .limit(1);
          if (apps.length > 0) {
            hasApplied = true;
            myApplicationId = apps[0].id;
          }
        }
      }
    }

    res.json({
      job: {
        ...job,
        company,
        isSaved,
        hasApplied,
        myApplicationId,
      },
    });
  } catch (error) {
    console.error('Get job detail error:', error);
    res.status(500).json({ error: 'Failed to load job details.' });
  }
});

// ======================= RECRUITER JOB MANAGEMENT =======================

app.get(
  '/api/recruiter/jobs',
  requireAuth,
  requireRole('recruiter'),
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const recruiterJobs = await db
        .select({ job: jobs, company: companies })
        .from(jobs)
        .innerJoin(companies, eq(jobs.companyId, companies.id))
        .where(eq(jobs.recruiterUserId, user.id))
        .orderBy(desc(jobs.createdAt));

      const jobIds = recruiterJobs.map((r) => r.job.id);
      const apps =
        jobIds.length > 0
          ? await db
              .select({
                app: applications,
                analysis: resumeAnalysis,
              })
              .from(applications)
              .leftJoin(resumeAnalysis, eq(resumeAnalysis.applicationId, applications.id))
              .where(inArray(applications.jobId, jobIds))
          : [];

      const enriched = recruiterJobs.map(({ job, company }) => {
        const jobApps = apps.filter((a) => a.app.jobId === job.id);
        const scores = jobApps
          .map((a) => a.analysis?.matchScore)
          .filter((s): s is number => typeof s === 'number');
        const avgMatchScore =
          scores.length > 0
            ? Math.round(scores.reduce((sum, s) => sum + s, 0) / scores.length)
            : null;
        const shortlistedCount = jobApps.filter(
          (a) => a.app.stage === 'shortlisted' || a.app.stage === 'interview' || a.app.stage === 'offer'
        ).length;

        return {
          ...job,
          company,
          applicantCount: jobApps.length,
          shortlistedCount,
          avgMatchScore,
        };
      });

      res.json({ jobs: enriched });
    } catch (error) {
      console.error('List recruiter jobs error:', error);
      res.status(500).json({ error: 'Failed to load your job postings.' });
    }
  }
);

app.post(
  '/api/recruiter/jobs',
  requireAuth,
  requireRole('recruiter'),
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      await ensureRoleProvisioned(user, 'recruiter');
      const [company] = await db
        .select()
        .from(companies)
        .where(eq(companies.ownerUserId, user.id))
        .limit(1);

      const {
        title,
        department,
        description,
        requiredSkills,
        preferredSkills,
        minExperienceYears,
        educationRequirement,
        salaryMin,
        salaryMax,
        location,
        workMode,
        employmentType,
      } = req.body as Record<string, unknown>;

      if (!String(title || '').trim() || !String(description || '').trim()) {
        return res
          .status(400)
          .json({ error: 'Job title and description are required.' });
      }

      const jobCode = `MT-${Math.floor(1000 + Math.random() * 8999)}-${Date.now()
        .toString()
        .slice(-3)}`;

      const [created] = await db
        .insert(jobs)
        .values({
          jobCode,
          companyId: company.id,
          recruiterUserId: user.id,
          title: String(title).trim(),
          department: String(department || 'Engineering').trim(),
          description: String(description).trim(),
          requiredSkills: Array.isArray(requiredSkills)
            ? requiredSkills.map((s) => String(s).trim()).filter(Boolean)
            : [],
          preferredSkills: Array.isArray(preferredSkills)
            ? preferredSkills.map((s) => String(s).trim()).filter(Boolean)
            : [],
          minExperienceYears: Math.max(0, Number(minExperienceYears) || 0),
          educationRequirement: String(
            educationRequirement || "Bachelor's Degree"
          ).trim(),
          salaryMin: salaryMin ? Number(salaryMin) : null,
          salaryMax: salaryMax ? Number(salaryMax) : null,
          salaryCurrency: 'INR',
          location: String(location || 'Remote (India)').trim(),
          workMode: String(workMode || 'Hybrid'),
          employmentType: String(employmentType || 'Full-time'),
          status: 'open',
        })
        .returning();

      res.status(201).json({ job: created });
    } catch (error) {
      console.error('Create job error:', error);
      res.status(500).json({ error: 'Failed to create job posting.' });
    }
  }
);

app.put(
  '/api/recruiter/jobs/:id',
  requireAuth,
  requireRole('recruiter'),
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const jobId = Number(req.params.id);
      const existing = await db
        .select()
        .from(jobs)
        .where(and(eq(jobs.id, jobId), eq(jobs.recruiterUserId, user.id)))
        .limit(1);

      if (existing.length === 0) {
        return res.status(404).json({ error: 'Job not found or access denied.' });
      }

      const body = req.body as Record<string, unknown>;
      const [updated] = await db
        .update(jobs)
        .set({
          title: body.title ? String(body.title).trim() : existing[0].title,
          department: body.department
            ? String(body.department).trim()
            : existing[0].department,
          description: body.description
            ? String(body.description).trim()
            : existing[0].description,
          requiredSkills: Array.isArray(body.requiredSkills)
            ? body.requiredSkills.map((s) => String(s).trim()).filter(Boolean)
            : existing[0].requiredSkills,
          preferredSkills: Array.isArray(body.preferredSkills)
            ? body.preferredSkills.map((s) => String(s).trim()).filter(Boolean)
            : existing[0].preferredSkills,
          minExperienceYears:
            body.minExperienceYears !== undefined
              ? Math.max(0, Number(body.minExperienceYears) || 0)
              : existing[0].minExperienceYears,
          educationRequirement: body.educationRequirement
            ? String(body.educationRequirement).trim()
            : existing[0].educationRequirement,
          salaryMin:
            body.salaryMin !== undefined
              ? body.salaryMin
                ? Number(body.salaryMin)
                : null
              : existing[0].salaryMin,
          salaryMax:
            body.salaryMax !== undefined
              ? body.salaryMax
                ? Number(body.salaryMax)
                : null
              : existing[0].salaryMax,
          salaryCurrency: 'INR',
          location: body.location
            ? String(body.location).trim()
            : existing[0].location,
          workMode: body.workMode ? String(body.workMode) : existing[0].workMode,
          employmentType: body.employmentType
            ? String(body.employmentType)
            : existing[0].employmentType,
          status: body.status ? String(body.status) : existing[0].status,
          updatedAt: new Date(),
        })
        .where(eq(jobs.id, jobId))
        .returning();

      let reanalyzedCount = 0;
      if (body.reanalyze) {
        const jobApps = await db
          .select()
          .from(applications)
          .where(eq(applications.jobId, jobId));
        for (const appRow of jobApps) {
          await runAndStoreScreening(appRow.id, jobId, appRow.resumeId);
          reanalyzedCount++;
        }
      }

      res.json({ job: updated, reanalyzedCount });
    } catch (error) {
      console.error('Update job error:', error);
      res.status(500).json({ error: 'Failed to update job posting.' });
    }
  }
);

app.post(
  '/api/recruiter/jobs/:id/reanalyze',
  requireAuth,
  requireRole('recruiter'),
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const jobId = Number(req.params.id);
      const existing = await db
        .select()
        .from(jobs)
        .where(and(eq(jobs.id, jobId), eq(jobs.recruiterUserId, user.id)))
        .limit(1);

      if (existing.length === 0) {
        return res.status(404).json({ error: 'Job not found or access denied.' });
      }

      const jobApps = await db
        .select()
        .from(applications)
        .where(eq(applications.jobId, jobId));

      let reanalyzedCount = 0;
      for (const appRow of jobApps) {
        await runAndStoreScreening(appRow.id, jobId, appRow.resumeId);
        reanalyzedCount++;
      }

      res.json({ reanalyzedCount });
    } catch (error) {
      console.error('Reanalyze job applications error:', error);
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'Failed to re-analyze job applications.',
      });
    }
  }
);

app.delete(
  '/api/recruiter/jobs/:id',
  requireAuth,
  requireRole('recruiter'),
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const jobId = Number(req.params.id);
      const deleted = await db
        .delete(jobs)
        .where(and(eq(jobs.id, jobId), eq(jobs.recruiterUserId, user.id)))
        .returning();

      if (deleted.length === 0) {
        return res.status(404).json({ error: 'Job not found or access denied.' });
      }
      res.json({ deleted: true });
    } catch (error) {
      console.error('Delete job error:', error);
      res.status(500).json({ error: 'Failed to delete job.' });
    }
  }
);

app.post(
  '/api/recruiter/seed-demo',
  requireAuth,
  requireRole('recruiter'),
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      await ensureRoleProvisioned(user, 'recruiter');
      const [company] = await db
        .select()
        .from(companies)
        .where(eq(companies.ownerUserId, user.id))
        .limit(1);
      const createdJob = await seedSamplePipelineForRecruiter(user.id, company.id);
      res.status(201).json({ job: createdJob });
    } catch (error) {
      console.error('Seed recruiter demo error:', error);
      res.status(500).json({ error: 'Failed to create sample pipeline.' });
    }
  }
);

// ======================= SAVED JOBS & RECOMMENDATIONS =======================

app.get(
  '/api/candidate/saved-jobs',
  requireAuth,
  requireRole('candidate'),
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const rows = await db
        .select({ job: jobs, company: companies })
        .from(savedJobs)
        .innerJoin(jobs, eq(savedJobs.jobId, jobs.id))
        .innerJoin(companies, eq(jobs.companyId, companies.id))
        .where(eq(savedJobs.userId, user.id))
        .orderBy(desc(savedJobs.createdAt));

      res.json({
        jobs: rows.map((r) => ({ ...r.job, company: r.company, isSaved: true })),
      });
    } catch (error) {
      console.error('Saved jobs error:', error);
      res.status(500).json({ error: 'Failed to fetch saved jobs.' });
    }
  }
);

app.post(
  '/api/candidate/saved-jobs/:jobId',
  requireAuth,
  requireRole('candidate'),
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const jobId = Number(req.params.jobId);
      const existing = await db
        .select()
        .from(savedJobs)
        .where(and(eq(savedJobs.userId, user.id), eq(savedJobs.jobId, jobId)))
        .limit(1);

      if (existing.length > 0) {
        await db.delete(savedJobs).where(eq(savedJobs.id, existing[0].id));
        return res.json({ saved: false });
      }

      await db.insert(savedJobs).values({ userId: user.id, jobId });
      res.json({ saved: true });
    } catch (error) {
      console.error('Toggle saved job error:', error);
      res.status(500).json({ error: 'Failed to update saved job.' });
    }
  }
);

app.get(
  '/api/candidate/recommendations',
  requireAuth,
  requireRole('candidate'),
  async (req: AuthRequest, res) => {
    try {
      await ensurePublicSampleData();
      const user = req.dbUser!;
      const [cand] = await db
        .select()
        .from(candidates)
        .where(eq(candidates.userId, user.id))
        .limit(1);

      const candResumes = cand
        ? await db
            .select()
            .from(resumes)
            .where(eq(resumes.candidateId, cand.id))
            .orderBy(desc(resumes.isPrimary), desc(resumes.createdAt))
        : [];
      const primaryResume = candResumes[0];

      const candidateSkills = Array.from(
        new Set([
          ...(cand?.skills || []),
          ...(primaryResume?.parsedProfile?.skills || []),
        ])
      ).map((s) => s.toLowerCase());
      const candidateExp =
        primaryResume?.parsedProfile?.totalExperienceYears ||
        cand?.yearsExperience ||
        0;

      const openJobs = await db
        .select({ job: jobs, company: companies })
        .from(jobs)
        .innerJoin(companies, eq(jobs.companyId, companies.id))
        .where(eq(jobs.status, 'open'));

      const appliedRows = cand
        ? await db
            .select({ jobId: applications.jobId })
            .from(applications)
            .where(eq(applications.candidateId, cand.id))
        : [];
      const appliedSet = new Set(appliedRows.map((a) => a.jobId));

      const recommendations = openJobs
        .map(({ job, company }) => {
          const reqSkills = (job.requiredSkills || []).map((s) => s.toLowerCase());
          const prefSkills = (job.preferredSkills || []).map((s) => s.toLowerCase());

          const matchedReq = (job.requiredSkills || []).filter((s) =>
            candidateSkills.some(
              (cs) => cs.includes(s.toLowerCase()) || s.toLowerCase().includes(cs)
            )
          );
          const matchedPref = (job.preferredSkills || []).filter((s) =>
            candidateSkills.some(
              (cs) => cs.includes(s.toLowerCase()) || s.toLowerCase().includes(cs)
            )
          );

          const reqRatio =
            reqSkills.length > 0 ? matchedReq.length / reqSkills.length : 0.5;
          const prefRatio =
            prefSkills.length > 0 ? matchedPref.length / prefSkills.length : 0.5;
          const expRatio =
            job.minExperienceYears > 0
              ? Math.min(1, candidateExp / job.minExperienceYears)
              : 1;

          const estimatedFit =
            candidateSkills.length === 0
              ? null
              : Math.round(reqRatio * 55 + prefRatio * 20 + expRatio * 25);

          return {
            ...job,
            company,
            hasApplied: appliedSet.has(job.id),
            estimatedFit,
            matchedSkills: [...matchedReq, ...matchedPref],
            missingSkills: (job.requiredSkills || []).filter(
              (s) => !matchedReq.includes(s)
            ),
          };
        })
        .sort((a, b) => (b.estimatedFit ?? 0) - (a.estimatedFit ?? 0))
        .slice(0, 6);

      res.json({
        recommendations,
        hasResumeOrSkills: candidateSkills.length > 0,
      });
    } catch (error) {
      console.error('Recommendations error:', error);
      res.status(500).json({ error: 'Failed to generate job recommendations.' });
    }
  }
);

// ======================= RESUMES UPLOAD, PREVIEW, DOWNLOAD, UPDATE =======================

app.get('/api/resumes', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;

    if (user.role === 'candidate') {
      await ensureRoleProvisioned(user, 'candidate');
      const [cand] = await db
        .select()
        .from(candidates)
        .where(eq(candidates.userId, user.id))
        .limit(1);

      const list = await db
        .select({
          id: resumes.id,
          candidateId: resumes.candidateId,
          jobId: resumes.jobId,
          title: resumes.title,
          fileName: resumes.fileName,
          mimeType: resumes.mimeType,
          fileSize: resumes.fileSize,
          parsedProfile: resumes.parsedProfile,
          isPrimary: resumes.isPrimary,
          createdAt: resumes.createdAt,
          updatedAt: resumes.updatedAt,
        })
        .from(resumes)
        .where(eq(resumes.candidateId, cand.id))
        .orderBy(desc(resumes.isPrimary), desc(resumes.createdAt));

      return res.json({ resumes: list });
    }

    if (user.role === 'recruiter') {
      const recruiterJobs = await db
        .select({ id: jobs.id, title: jobs.title, jobCode: jobs.jobCode })
        .from(jobs)
        .where(eq(jobs.recruiterUserId, user.id));

      const jobIds = recruiterJobs.map((j) => j.id);
      if (jobIds.length === 0) {
        return res.json({ resumes: [] });
      }

      const rows = await db
        .select({
          id: resumes.id,
          candidateId: resumes.candidateId,
          jobId: resumes.jobId,
          title: resumes.title,
          fileName: resumes.fileName,
          mimeType: resumes.mimeType,
          fileSize: resumes.fileSize,
          parsedProfile: resumes.parsedProfile,
          isPrimary: resumes.isPrimary,
          createdAt: resumes.createdAt,
          updatedAt: resumes.updatedAt,
          candidateName: candidates.fullName,
          candidateEmail: candidates.email,
          jobTitle: jobs.title,
          jobCode: jobs.jobCode,
          applicationId: applications.id,
          matchScore: resumeAnalysis.matchScore,
          stage: applications.stage,
        })
        .from(applications)
        .innerJoin(resumes, eq(applications.resumeId, resumes.id))
        .innerJoin(candidates, eq(applications.candidateId, candidates.id))
        .innerJoin(jobs, eq(applications.jobId, jobs.id))
        .leftJoin(resumeAnalysis, eq(resumeAnalysis.applicationId, applications.id))
        .where(inArray(applications.jobId, jobIds))
        .orderBy(desc(resumes.createdAt));

      return res.json({ resumes: rows });
    }

    res.json({ resumes: [] });
  } catch (error) {
    console.error('List resumes error:', error);
    res.status(500).json({ error: 'Failed to load resumes.' });
  }
});

app.post(
  '/api/resumes/upload',
  requireAuth,
  upload.array('files', 10),
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const files = (req.files as Express.Multer.File[]) || [];
      const jobIdParam = req.body.jobId ? Number(req.body.jobId) : null;

      if (files.length === 0) {
        return res.status(400).json({ error: 'Please select at least one PDF or DOCX file.' });
      }

      if (user.role === 'recruiter') {
        if (!jobIdParam) {
          return res.status(400).json({
            error: 'Please select a job posting to organize and screen the uploaded resumes.',
          });
        }
        const ownedJob = await db
          .select()
          .from(jobs)
          .where(and(eq(jobs.id, jobIdParam), eq(jobs.recruiterUserId, user.id)))
          .limit(1);
        if (ownedJob.length === 0) {
          return res.status(403).json({ error: 'Job not found or access denied.' });
        }

        const jobRow = ownedJob[0];
        const results = [];
        let pendingCount = 0;

        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          if (i > 0) {
            await new Promise((resolve) => setTimeout(resolve, 250));
          }
          const extractedText = await extractTextFromResumeBuffer(
            file.buffer,
            file.mimetype,
            file.originalname
          );
          const base64 = file.buffer.toString('base64');
          const lowerName = file.originalname.toLowerCase();
          const isPdf =
            file.mimetype === 'application/pdf' || lowerName.endsWith('.pdf');
          const resolvedMimeType = isPdf
            ? 'application/pdf'
            : lowerName.endsWith('.docx')
            ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
            : lowerName.endsWith('.txt')
            ? 'text/plain'
            : file.mimetype || 'application/pdf';
          const pdfBase64 = isPdf ? base64 : undefined;

          if (!extractedText.trim() && !pdfBase64) {
            return res.status(400).json({
              error: `Could not extract readable text from "${file.originalname}". Please upload a valid PDF, DOCX, or TXT resume.`,
            });
          }

          let aiResult: Awaited<ReturnType<typeof analyzeResumeAgainstJobWithAI>> | null = null;
          try {
            aiResult = await analyzeResumeAgainstJobWithAI(
              extractedText,
              null,
              {
                id: jobRow.id,
                jobCode: jobRow.jobCode,
                title: jobRow.title,
                description: jobRow.description,
                requiredSkills: jobRow.requiredSkills || [],
                preferredSkills: jobRow.preferredSkills || [],
                minExperienceYears: jobRow.minExperienceYears,
                educationRequirement: jobRow.educationRequirement,
                location: jobRow.location,
                employmentType: jobRow.employmentType,
              },
              pdfBase64
            );
          } catch (aiErr) {
            if (!isTransientAIScreenerError(aiErr)) {
              throw aiErr;
            }
            console.warn(
              `Transient AI unavailability during recruiter upload for "${file.originalname}"; saving resume as pending screening.`
            );
          }

          const parsedProfile = aiResult?.extractedResumeData || null;
          const fallbackName = file.originalname
            .replace(/\.(pdf|docx|txt)$/i, '')
            .replace(/[_-]+/g, ' ')
            .trim();
          const emailMatch = extractedText.match(
            /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i
          );
          const candName = parsedProfile?.candidateName || fallbackName || 'Candidate';
          const candEmail =
            parsedProfile?.email ||
            emailMatch?.[0]?.toLowerCase() ||
            `${candName.toLowerCase().replace(/[^a-z0-9]/g, '.')}@candidate.local`;

          const [cand] = await db
            .insert(candidates)
            .values({
              userId: null,
              fullName: candName,
              email: candEmail,
              headline: parsedProfile?.workHistory?.[0]?.title || 'Candidate',
              location: parsedProfile?.location || '',
              yearsExperience: Math.max(
                0,
                Math.round(Number(parsedProfile?.totalExperienceYears) || 0)
              ),
              highestEducation: parsedProfile?.education?.[0]?.degree || '',
              skills: parsedProfile?.skills || [],
              summary: parsedProfile?.summary || '',
            })
            .returning();

          const [savedResume] = await db
            .insert(resumes)
            .values({
              candidateId: cand.id,
              uploadedByUserId: user.id,
              jobId: jobIdParam,
              title: file.originalname,
              fileName: file.originalname,
              mimeType: resolvedMimeType,
              fileSize: file.size,
              fileContentBase64: base64,
              extractedText: extractedText || parsedProfile?.summary || candName,
              parsedProfile,
              isPrimary: true,
            })
            .returning();

          const [application] = await db
            .insert(applications)
            .values({
              jobId: jobIdParam,
              candidateId: cand.id,
              resumeId: savedResume.id,
              source: 'recruiter_uploaded',
              stage: aiResult ? 'screening' : 'new',
            })
            .returning();

          if (aiResult) {
            const [analysis] = await db
              .insert(resumeAnalysis)
              .values({
                applicationId: application.id,
                jobId: jobIdParam,
                resumeId: savedResume.id,
                matchScore: aiResult.matchScore,
                scoreBreakdown: aiResult.scoreBreakdown,
                matchedSkills: aiResult.matchedSkills,
                missingSkills: aiResult.missingSkills,
                additionalSkills: aiResult.additionalSkills,
                experienceComparison: aiResult.experienceComparison,
                suitabilityExplanation: aiResult.suitabilityExplanation,
                strengths: aiResult.strengths,
                weaknesses: aiResult.weaknesses,
                candidateImprovements: aiResult.candidateImprovements,
                extractedResumeData: aiResult.extractedResumeData,
                modelUsed: aiResult.modelUsed,
                analyzedAt: new Date(),
              })
              .returning();

            results.push({
              resumeId: savedResume.id,
              applicationId: application.id,
              candidateName: cand.fullName,
              matchScore: analysis.matchScore,
              aiScreened: true,
            });
          } else {
            pendingCount++;
            results.push({
              resumeId: savedResume.id,
              applicationId: application.id,
              candidateName: cand.fullName,
              matchScore: null,
              aiScreened: false,
            });
          }
        }

        return res.status(201).json({
          uploaded: results,
          warning:
            pendingCount > 0
              ? `${pendingCount} resume(s) were saved, but AI screening is temporarily busy due to high demand. Click "Screen with AI" on pending rows to run analysis.`
              : undefined,
        });
      }

      if (user.role === 'candidate') {
        await ensureRoleProvisioned(user, 'candidate');
        const [cand] = await db
          .select()
          .from(candidates)
          .where(eq(candidates.userId, user.id))
          .limit(1);

        const existingResumes = await db
          .select({ id: resumes.id })
          .from(resumes)
          .where(eq(resumes.candidateId, cand.id));

        const uploaded = [];
        let pendingParseCount = 0;

        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          if (i > 0) {
            await new Promise((resolve) => setTimeout(resolve, 250));
          }
          const extractedText = await extractTextFromResumeBuffer(
            file.buffer,
            file.mimetype,
            file.originalname
          );
          const base64 = file.buffer.toString('base64');
          const lowerName = file.originalname.toLowerCase();
          const isPdf =
            file.mimetype === 'application/pdf' || lowerName.endsWith('.pdf');
          const resolvedMimeType = isPdf
            ? 'application/pdf'
            : lowerName.endsWith('.docx')
            ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
            : lowerName.endsWith('.txt')
            ? 'text/plain'
            : file.mimetype || 'application/pdf';
          const pdfBase64 = isPdf ? base64 : undefined;

          if (!extractedText.trim() && !pdfBase64) {
            return res.status(400).json({
              error: `Could not extract readable text from "${file.originalname}". Please upload a valid PDF, DOCX, or TXT resume.`,
            });
          }

          let parsedProfile: Awaited<ReturnType<typeof extractResumeProfileWithAI>> | null =
            null;
          try {
            parsedProfile = await extractResumeProfileWithAI(
              extractedText,
              file.originalname,
              pdfBase64
            );
          } catch (aiErr) {
            if (!isTransientAIScreenerError(aiErr)) {
              throw aiErr;
            }
            pendingParseCount++;
            console.warn(
              `Transient AI unavailability during candidate upload for "${file.originalname}"; saving resume without AI profile.`
            );
          }

          const shouldBePrimary = existingResumes.length === 0 && i === 0;
          const [savedResume] = await db
            .insert(resumes)
            .values({
              candidateId: cand.id,
              uploadedByUserId: user.id,
              jobId: null,
              title: req.body.title || file.originalname,
              fileName: file.originalname,
              mimeType: resolvedMimeType,
              fileSize: file.size,
              fileContentBase64: base64,
              extractedText: extractedText || parsedProfile?.summary || file.originalname,
              parsedProfile,
              isPrimary: shouldBePrimary,
            })
            .returning();

          // Enrich candidate profile if AI parsing succeeded and fields were sparse
          if (parsedProfile && (shouldBePrimary || cand.skills.length === 0)) {
            await db
              .update(candidates)
              .set({
                skills:
                  parsedProfile.skills.length > 0 ? parsedProfile.skills : cand.skills,
                yearsExperience: Math.max(
                  0,
                  Math.round(
                    Number(parsedProfile.totalExperienceYears) ||
                      cand.yearsExperience ||
                      0
                  )
                ),
                highestEducation:
                  parsedProfile.education?.[0]?.degree || cand.highestEducation,
                summary: cand.summary || parsedProfile.summary,
                location: cand.location || parsedProfile.location,
                updatedAt: new Date(),
              })
              .where(eq(candidates.id, cand.id));
          }

          uploaded.push({
            id: savedResume.id,
            title: savedResume.title,
            fileName: savedResume.fileName,
            parsedProfile: savedResume.parsedProfile,
            isPrimary: savedResume.isPrimary,
          });
        }

        return res.status(201).json({
          uploaded,
          warning:
            pendingParseCount > 0
              ? 'Resume saved to your library, but AI profile parsing is temporarily busy. You can still preview, download, or apply with this resume.'
              : undefined,
        });
      }

      return res.status(403).json({ error: 'Please complete role selection first.' });
    } catch (error) {
      console.error('Resume upload error:', error);
      const friendlyMessage = formatAIScreenerError(error);
      const isBusy = /high demand|temporarily|quota|rate limit/i.test(friendlyMessage);
      res.status(isBusy ? 503 : 500).json({ error: friendlyMessage });
    }
  }
);

app.put(
  '/api/resumes/:id',
  requireAuth,
  upload.single('file'),
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const resumeId = Number(req.params.id);
      const existingRows = await db
        .select()
        .from(resumes)
        .where(eq(resumes.id, resumeId))
        .limit(1);

      if (existingRows.length === 0) {
        return res.status(404).json({ error: 'Resume not found.' });
      }
      const existing = existingRows[0];

      // Authorization check
      let authorized = existing.uploadedByUserId === user.id;
      if (!authorized && user.role === 'candidate') {
        const [cand] = await db
          .select()
          .from(candidates)
          .where(eq(candidates.userId, user.id))
          .limit(1);
        if (cand && existing.candidateId === cand.id) authorized = true;
      }
      if (!authorized) {
        return res.status(403).json({ error: 'Access denied.' });
      }

      const updates: Partial<typeof resumes.$inferInsert> = {
        updatedAt: new Date(),
      };
      if (req.body.title) updates.title = String(req.body.title).trim();

      if (req.body.isPrimary === 'true' || req.body.isPrimary === true) {
        if (existing.candidateId) {
          await db
            .update(resumes)
            .set({ isPrimary: false })
            .where(eq(resumes.candidateId, existing.candidateId));
        }
        updates.isPrimary = true;
      }

      let fileChanged = false;
      if (req.file) {
        fileChanged = true;
        const extractedText = await extractTextFromResumeBuffer(
          req.file.buffer,
          req.file.mimetype,
          req.file.originalname
        );
        const base64 = req.file.buffer.toString('base64');
        const pdfBase64 =
          req.file.mimetype === 'application/pdf' ||
          req.file.originalname.toLowerCase().endsWith('.pdf')
            ? base64
            : undefined;
        const parsedProfile = await extractResumeProfileWithAI(
          extractedText,
          req.file.originalname,
          pdfBase64
        );
        updates.fileName = req.file.originalname;
        updates.mimeType = req.file.mimetype || 'application/pdf';
        updates.fileSize = req.file.size;
        updates.fileContentBase64 = base64;
        updates.extractedText = extractedText || parsedProfile.summary || req.file.originalname;
        updates.parsedProfile = parsedProfile;
      }

      const [updated] = await db
        .update(resumes)
        .set(updates)
        .where(eq(resumes.id, resumeId))
        .returning();

      let reanalyzedCount = 0;
      if (fileChanged) {
        const linkedApps = await db
          .select()
          .from(applications)
          .where(eq(applications.resumeId, resumeId));
        for (const appRow of linkedApps) {
          await runAndStoreScreening(appRow.id, appRow.jobId, resumeId);
          reanalyzedCount++;
        }
      }

      res.json({
        resume: {
          id: updated.id,
          title: updated.title,
          fileName: updated.fileName,
          mimeType: updated.mimeType,
          fileSize: updated.fileSize,
          parsedProfile: updated.parsedProfile,
          isPrimary: updated.isPrimary,
          updatedAt: updated.updatedAt,
        },
        reanalyzedCount,
      });
    } catch (error) {
      console.error('Update resume error:', error);
      const friendlyMessage = formatAIScreenerError(error);
      const isBusy = /high demand|temporarily|quota|rate limit/i.test(friendlyMessage);
      res.status(isBusy ? 503 : 500).json({ error: friendlyMessage });
    }
  }
);

async function canAccessResume(user: typeof users.$inferSelect, resumeRow: typeof resumes.$inferSelect) {
  if (resumeRow.uploadedByUserId === user.id) return true;
  if (user.role === 'candidate') {
    const [cand] = await db
      .select()
      .from(candidates)
      .where(eq(candidates.userId, user.id))
      .limit(1);
    return Boolean(cand && resumeRow.candidateId === cand.id);
  }
  if (user.role === 'recruiter') {
    const linked = await db
      .select({ jobId: applications.jobId })
      .from(applications)
      .innerJoin(jobs, eq(applications.jobId, jobs.id))
      .where(
        and(eq(applications.resumeId, resumeRow.id), eq(jobs.recruiterUserId, user.id))
      )
      .limit(1);
    return linked.length > 0;
  }
  return false;
}

app.get('/api/resumes/:id/preview', requireAuth, async (req: AuthRequest, res) => {
  try {
    const resumeId = Number(req.params.id);
    const [row] = await db
      .select()
      .from(resumes)
      .where(eq(resumes.id, resumeId))
      .limit(1);
    if (!row) return res.status(404).json({ error: 'Resume not found.' });

    const allowed = await canAccessResume(req.dbUser!, row);
    if (!allowed) return res.status(403).json({ error: 'Access denied.' });

    res.json({
      id: row.id,
      title: row.title,
      fileName: row.fileName,
      mimeType: row.mimeType,
      fileSize: row.fileSize,
      extractedText: row.extractedText,
      parsedProfile: row.parsedProfile,
      base64Pdf:
        row.mimeType === 'application/pdf' || row.fileName.toLowerCase().endsWith('.pdf')
          ? row.fileContentBase64
          : null,
    });
  } catch (error) {
    console.error('Preview resume error:', error);
    res.status(500).json({ error: 'Failed to load resume preview.' });
  }
});

app.get('/api/resumes/:id/download', requireAuth, async (req: AuthRequest, res) => {
  try {
    const resumeId = Number(req.params.id);
    const [row] = await db
      .select()
      .from(resumes)
      .where(eq(resumes.id, resumeId))
      .limit(1);
    if (!row) return res.status(404).json({ error: 'Resume not found.' });

    const allowed = await canAccessResume(req.dbUser!, row);
    if (!allowed) return res.status(403).json({ error: 'Access denied.' });

    const buf = Buffer.from(row.fileContentBase64, 'base64');
    const safeName = row.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader('Content-Type', row.mimeType || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.send(buf);
  } catch (error) {
    console.error('Download resume error:', error);
    res.status(500).json({ error: 'Failed to download resume.' });
  }
});

app.delete('/api/resumes/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const resumeId = Number(req.params.id);
    const [row] = await db
      .select()
      .from(resumes)
      .where(eq(resumes.id, resumeId))
      .limit(1);
    if (!row) return res.status(404).json({ error: 'Resume not found.' });

    const allowed = await canAccessResume(user, row);
    if (!allowed) return res.status(403).json({ error: 'Access denied.' });

    await db.delete(resumes).where(eq(resumes.id, resumeId));
    res.json({ deleted: true });
  } catch (error) {
    console.error('Delete resume error:', error);
    res.status(500).json({ error: 'Failed to delete resume.' });
  }
});

// ======================= APPLICATIONS & AI SCREENING =======================

app.post(
  '/api/jobs/:id/apply',
  requireAuth,
  requireRole('candidate'),
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const jobId = Number(req.params.id);
      const { resumeId, coverLetter } = req.body as {
        resumeId?: number;
        coverLetter?: string;
      };

      await ensureRoleProvisioned(user, 'candidate');
      const [cand] = await db
        .select()
        .from(candidates)
        .where(eq(candidates.userId, user.id))
        .limit(1);

      const [jobRow] = await db
        .select()
        .from(jobs)
        .where(eq(jobs.id, jobId))
        .limit(1);
      if (!jobRow) {
        return res.status(404).json({ error: 'Job posting not found.' });
      }

      const existingApp = await db
        .select()
        .from(applications)
        .where(
          and(eq(applications.jobId, jobId), eq(applications.candidateId, cand.id))
        )
        .limit(1);

      if (existingApp.length > 0) {
        return res
          .status(409)
          .json({ error: 'You have already applied to this position.' });
      }

      let chosenResumeId = resumeId ? Number(resumeId) : null;
      if (!chosenResumeId) {
        const candResumes = await db
          .select()
          .from(resumes)
          .where(eq(resumes.candidateId, cand.id))
          .orderBy(desc(resumes.isPrimary), desc(resumes.createdAt))
          .limit(1);
        if (candResumes.length === 0) {
          return res.status(400).json({
            error: 'Please upload a PDF or DOCX resume before applying.',
          });
        }
        chosenResumeId = candResumes[0].id;
      }

      const [resumeRow] = await db
        .select()
        .from(resumes)
        .where(and(eq(resumes.id, chosenResumeId), eq(resumes.candidateId, cand.id)))
        .limit(1);
      if (!resumeRow) {
        return res.status(403).json({ error: 'Selected resume not found.' });
      }

      const [createdApp] = await db
        .insert(applications)
        .values({
          jobId,
          candidateId: cand.id,
          resumeId: resumeRow.id,
          source: 'candidate_applied',
          stage: 'new',
          coverLetter: (coverLetter || '').trim(),
        })
        .returning();

      let analysis: Awaited<ReturnType<typeof runAndStoreScreening>> | null = null;
      try {
        analysis = await runAndStoreScreening(
          createdApp.id,
          jobId,
          resumeRow.id
        );
      } catch (screeningError) {
        if (!isTransientAIScreenerError(screeningError)) {
          await db.delete(applications).where(eq(applications.id, createdApp.id));
          throw screeningError;
        }
        console.warn(
          `Transient AI unavailability during job apply for appId=${createdApp.id}; saving application as pending screening.`
        );
      }

      if (analysis) {
        await db.insert(notifications).values([
          {
            userId: jobRow.recruiterUserId,
            title: 'New Screened Applicant',
            message: `${cand.fullName} applied for ${jobRow.title} (${analysis.matchScore}% qualification match).`,
            type: 'application',
            linkView: 'recruiter-screening',
          },
          {
            userId: user.id,
            title: 'Application & Compatibility Report Ready',
            message: `Your application for ${jobRow.title} is submitted with a ${analysis.matchScore}% match analysis.`,
            type: 'analysis',
            linkView: 'candidate-applications',
          },
        ]);

        return res.status(201).json({
          application: createdApp,
          analysis,
        });
      }

      await db.insert(notifications).values([
        {
          userId: jobRow.recruiterUserId,
          title: 'New Applicant (Screening Pending)',
          message: `${cand.fullName} applied for ${jobRow.title}. AI screening is pending due to temporary service demand.`,
          type: 'application',
          linkView: 'recruiter-screening',
        },
        {
          userId: user.id,
          title: 'Application Submitted',
          message: `Your application for ${jobRow.title} was submitted. Open your application anytime to generate the AI match report.`,
          type: 'application',
          linkView: 'candidate-applications',
        },
      ]);

      res.status(201).json({
        application: createdApp,
        analysis: null,
        warning:
          'Application submitted! AI qualification screening is temporarily busy due to high demand — you can generate your match report shortly.',
      });
    } catch (error) {
      console.error('Apply job error:', error);
      const friendlyMessage = formatAIScreenerError(error);
      const isBusy = /high demand|temporarily|quota|rate limit|timed out/i.test(
        friendlyMessage
      );
      res.status(isBusy ? 503 : 500).json({ error: friendlyMessage });
    }
  }
);

app.post(
  '/api/candidate/applications/:id/analyze',
  requireAuth,
  requireRole('candidate'),
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const appId = Number(req.params.id);

      const rows = await db
        .select({ app: applications, cand: candidates })
        .from(applications)
        .innerJoin(candidates, eq(applications.candidateId, candidates.id))
        .where(eq(applications.id, appId))
        .limit(1);

      if (rows.length === 0 || rows[0].cand.userId !== user.id) {
        return res.status(404).json({ error: 'Application not found or access denied.' });
      }

      const analysis = await runAndStoreScreening(
        appId,
        rows[0].app.jobId,
        rows[0].app.resumeId
      );
      res.json({ analysis });
    } catch (error) {
      console.error('Candidate analyze application error:', error);
      const friendlyMessage = formatAIScreenerError(error);
      const isBusy = /high demand|temporarily|quota|rate limit|timed out/i.test(
        friendlyMessage
      );
      res.status(isBusy ? 503 : 500).json({ error: friendlyMessage });
    }
  }
);

app.get(
  '/api/candidate/applications',
  requireAuth,
  requireRole('candidate'),
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      await ensureRoleProvisioned(user, 'candidate');
      const [cand] = await db
        .select()
        .from(candidates)
        .where(eq(candidates.userId, user.id))
        .limit(1);

      const rows = await db
        .select({
          application: applications,
          job: jobs,
          company: companies,
          resume: {
            id: resumes.id,
            title: resumes.title,
            fileName: resumes.fileName,
          },
          analysis: resumeAnalysis,
        })
        .from(applications)
        .innerJoin(jobs, eq(applications.jobId, jobs.id))
        .innerJoin(companies, eq(jobs.companyId, companies.id))
        .innerJoin(resumes, eq(applications.resumeId, resumes.id))
        .leftJoin(resumeAnalysis, eq(resumeAnalysis.applicationId, applications.id))
        .where(eq(applications.candidateId, cand.id))
        .orderBy(desc(applications.createdAt));

      res.json({ applications: rows });
    } catch (error) {
      console.error('Candidate applications error:', error);
      res.status(500).json({ error: 'Failed to load your applications.' });
    }
  }
);

app.get(
  '/api/recruiter/applications',
  requireAuth,
  requireRole('recruiter'),
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const { jobId, stage, minScore, maxScore, search, sort } =
        req.query as Record<string, string | undefined>;

      const recruiterJobs = await db
        .select({ id: jobs.id })
        .from(jobs)
        .where(eq(jobs.recruiterUserId, user.id));
      const ownedJobIds = recruiterJobs.map((j) => j.id);
      if (ownedJobIds.length === 0) {
        return res.json({ applications: [] });
      }

      const rows = await db
        .select({
          application: applications,
          job: jobs,
          candidate: candidates,
          resume: {
            id: resumes.id,
            title: resumes.title,
            fileName: resumes.fileName,
            mimeType: resumes.mimeType,
            parsedProfile: resumes.parsedProfile,
          },
          analysis: resumeAnalysis,
        })
        .from(applications)
        .innerJoin(jobs, eq(applications.jobId, jobs.id))
        .innerJoin(candidates, eq(applications.candidateId, candidates.id))
        .innerJoin(resumes, eq(applications.resumeId, resumes.id))
        .leftJoin(resumeAnalysis, eq(resumeAnalysis.applicationId, applications.id))
        .where(inArray(applications.jobId, ownedJobIds));

      const jobFilter = jobId && jobId !== 'all' ? Number(jobId) : null;
      const minS = minScore ? Number(minScore) : 0;
      const maxS = maxScore ? Number(maxScore) : 100;
      const qLower = (search || '').trim().toLowerCase();

      const filtered = rows
        .filter((r) => {
          if (jobFilter && r.job.id !== jobFilter) return false;
          if (stage && stage !== 'all' && r.application.stage !== stage) return false;
          const score = r.analysis?.matchScore ?? 0;
          if (score < minS || score > maxS) return false;
          if (qLower) {
            const hay = [
              r.candidate.fullName,
              r.candidate.email,
              r.job.title,
              ...(r.candidate.skills || []),
              ...(r.analysis?.matchedSkills || []),
            ]
              .join(' ')
              .toLowerCase();
            if (!hay.includes(qLower)) return false;
          }
          return true;
        })
        .sort((a, b) => {
          if (sort === 'score_asc') {
            return (a.analysis?.matchScore ?? 0) - (b.analysis?.matchScore ?? 0);
          }
          if (sort === 'newest') {
            return (
              new Date(b.application.createdAt).getTime() -
              new Date(a.application.createdAt).getTime()
            );
          }
          return (b.analysis?.matchScore ?? 0) - (a.analysis?.matchScore ?? 0);
        });

      res.json({ applications: filtered });
    } catch (error) {
      console.error('Recruiter applications error:', error);
      res.status(500).json({ error: 'Failed to load screened applicants.' });
    }
  }
);

app.get('/api/applications/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const appId = Number(req.params.id);

    const rows = await db
      .select({
        application: applications,
        job: jobs,
        company: companies,
        candidate: candidates,
        resume: {
          id: resumes.id,
          title: resumes.title,
          fileName: resumes.fileName,
          mimeType: resumes.mimeType,
          fileSize: resumes.fileSize,
          extractedText: resumes.extractedText,
          parsedProfile: resumes.parsedProfile,
        },
        analysis: resumeAnalysis,
      })
      .from(applications)
      .innerJoin(jobs, eq(applications.jobId, jobs.id))
      .innerJoin(companies, eq(jobs.companyId, companies.id))
      .innerJoin(candidates, eq(applications.candidateId, candidates.id))
      .innerJoin(resumes, eq(applications.resumeId, resumes.id))
      .leftJoin(resumeAnalysis, eq(resumeAnalysis.applicationId, applications.id))
      .where(eq(applications.id, appId))
      .limit(1);

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Application not found.' });
    }

    const record = rows[0];

    if (user.role === 'recruiter') {
      if (record.job.recruiterUserId !== user.id) {
        return res.status(403).json({ error: 'Access denied.' });
      }
      const notes = await db
        .select({
          id: recruiterNotes.id,
          note: recruiterNotes.note,
          createdAt: recruiterNotes.createdAt,
          authorName: users.fullName,
        })
        .from(recruiterNotes)
        .innerJoin(users, eq(recruiterNotes.authorUserId, users.id))
        .where(eq(recruiterNotes.applicationId, appId))
        .orderBy(desc(recruiterNotes.createdAt));

      return res.json({ ...record, notes });
    }

    if (user.role === 'candidate') {
      if (record.candidate.userId !== user.id) {
        return res.status(403).json({ error: 'Access denied.' });
      }
      // Candidates never see private recruiter notes
      return res.json({ ...record, notes: [] });
    }

    return res.status(403).json({ error: 'Access denied.' });
  } catch (error) {
    console.error('Get application detail error:', error);
    res.status(500).json({ error: 'Failed to load application analysis.' });
  }
});

app.patch(
  '/api/recruiter/applications/:id',
  requireAuth,
  requireRole('recruiter'),
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const appId = Number(req.params.id);

      const rows = await db
        .select({
          app: applications,
          job: jobs,
          cand: candidates,
        })
        .from(applications)
        .innerJoin(jobs, eq(applications.jobId, jobs.id))
        .innerJoin(candidates, eq(applications.candidateId, candidates.id))
        .where(eq(applications.id, appId))
        .limit(1);

      if (rows.length === 0 || rows[0].job.recruiterUserId !== user.id) {
        return res.status(404).json({ error: 'Application not found or access denied.' });
      }

      const { stage, interviewAt, interviewType, interviewLocation } = req.body as {
        stage?: string;
        interviewAt?: string | null;
        interviewType?: string | null;
        interviewLocation?: string | null;
      };

      const [updated] = await db
        .update(applications)
        .set({
          stage: stage || rows[0].app.stage,
          interviewAt:
            interviewAt !== undefined
              ? interviewAt
                ? new Date(interviewAt)
                : null
              : rows[0].app.interviewAt,
          interviewType:
            interviewType !== undefined ? interviewType : rows[0].app.interviewType,
          interviewLocation:
            interviewLocation !== undefined
              ? interviewLocation
              : rows[0].app.interviewLocation,
          updatedAt: new Date(),
        })
        .where(eq(applications.id, appId))
        .returning();

      if (rows[0].cand.userId) {
        const message = interviewAt
          ? `Interview scheduled for ${rows[0].job.title} on ${new Date(
              interviewAt
            ).toLocaleString()}.`
          : `Your application status for ${rows[0].job.title} moved to "${updated.stage}".`;

        await db.insert(notifications).values({
          userId: rows[0].cand.userId,
          title: interviewAt ? 'Interview Scheduled' : 'Application Stage Updated',
          message,
          type: interviewAt ? 'interview' : 'status',
          linkView: 'candidate-applications',
        });
      }

      res.json({ application: updated });
    } catch (error) {
      console.error('Update application stage error:', error);
      res.status(500).json({ error: 'Failed to update application.' });
    }
  }
);

app.post(
  '/api/recruiter/applications/:id/reanalyze',
  requireAuth,
  requireRole('recruiter'),
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const appId = Number(req.params.id);

      const rows = await db
        .select({ app: applications, job: jobs })
        .from(applications)
        .innerJoin(jobs, eq(applications.jobId, jobs.id))
        .where(eq(applications.id, appId))
        .limit(1);

      if (rows.length === 0 || rows[0].job.recruiterUserId !== user.id) {
        return res.status(404).json({ error: 'Application not found or access denied.' });
      }

      const analysis = await runAndStoreScreening(
        appId,
        rows[0].app.jobId,
        rows[0].app.resumeId
      );

      if (analysis.extractedResumeData) {
        const extracted = analysis.extractedResumeData;
        await db
          .update(resumes)
          .set({ parsedProfile: extracted, updatedAt: new Date() })
          .where(eq(resumes.id, rows[0].app.resumeId));

        if (rows[0].app.source === 'recruiter_uploaded') {
          await db
            .update(candidates)
            .set({
              fullName: extracted.candidateName || undefined,
              email: extracted.email || undefined,
              headline: extracted.workHistory?.[0]?.title || undefined,
              location: extracted.location || undefined,
              yearsExperience: Math.max(
                0,
                Math.round(Number(extracted.totalExperienceYears) || 0)
              ),
              highestEducation: extracted.education?.[0]?.degree || undefined,
              skills: extracted.skills || undefined,
              summary: extracted.summary || undefined,
              updatedAt: new Date(),
            })
            .where(eq(candidates.id, rows[0].app.candidateId));
        }
      }

      if (rows[0].app.stage === 'new') {
        await db
          .update(applications)
          .set({ stage: 'screening', updatedAt: new Date() })
          .where(eq(applications.id, appId));
      }

      res.json({ analysis });
    } catch (error) {
      console.error('Reanalyze application error:', error);
      const friendlyMessage = formatAIScreenerError(error);
      const isBusy = /high demand|temporarily|quota|rate limit|timed out/i.test(
        friendlyMessage
      );
      res.status(isBusy ? 503 : 500).json({ error: friendlyMessage });
    }
  }
);

app.post(
  '/api/recruiter/applications/:id/notes',
  requireAuth,
  requireRole('recruiter'),
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const appId = Number(req.params.id);
      const { note } = req.body as { note?: string };
      if (!note || !note.trim()) {
        return res.status(400).json({ error: 'Note text is required.' });
      }

      const rows = await db
        .select({ job: jobs })
        .from(applications)
        .innerJoin(jobs, eq(applications.jobId, jobs.id))
        .where(eq(applications.id, appId))
        .limit(1);

      if (rows.length === 0 || rows[0].job.recruiterUserId !== user.id) {
        return res.status(404).json({ error: 'Application not found or access denied.' });
      }

      const [created] = await db
        .insert(recruiterNotes)
        .values({
          applicationId: appId,
          authorUserId: user.id,
          note: note.trim(),
        })
        .returning();

      res.status(201).json({
        note: {
          ...created,
          authorName: user.fullName || user.email,
        },
      });
    } catch (error) {
      console.error('Create recruiter note error:', error);
      res.status(500).json({ error: 'Failed to save recruiter note.' });
    }
  }
);

// ======================= ANALYTICS & NOTIFICATIONS =======================

app.get(
  '/api/recruiter/analytics',
  requireAuth,
  requireRole('recruiter'),
  async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const recruiterJobs = await db
        .select()
        .from(jobs)
        .where(eq(jobs.recruiterUserId, user.id));

      const jobIds = recruiterJobs.map((j) => j.id);
      if (jobIds.length === 0) {
        return res.json({
          summary: {
            totalJobs: 0,
            openJobs: 0,
            totalApplicants: 0,
            avgMatchScore: 0,
            shortlistedRate: 0,
            interviewsScheduled: 0,
          },
          stageCounts: [],
          scoreBuckets: [],
          topSkills: [],
          perJobStats: [],
        });
      }

      const rows = await db
        .select({
          app: applications,
          analysis: resumeAnalysis,
          job: jobs,
        })
        .from(applications)
        .innerJoin(jobs, eq(applications.jobId, jobs.id))
        .leftJoin(resumeAnalysis, eq(resumeAnalysis.applicationId, applications.id))
        .where(inArray(applications.jobId, jobIds));

      const scores = rows
        .map((r) => r.analysis?.matchScore)
        .filter((s): s is number => typeof s === 'number');
      const avgMatchScore =
        scores.length > 0
          ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
          : 0;

      const stageOrder = ['new', 'screening', 'shortlisted', 'interview', 'offer', 'rejected'];
      const stageCounts = stageOrder.map((stage) => ({
        stage,
        count: rows.filter((r) => r.app.stage === stage).length,
      }));

      const shortlistedCount = rows.filter((r) =>
        ['shortlisted', 'interview', 'offer'].includes(r.app.stage)
      ).length;
      const interviewsScheduled = rows.filter((r) => Boolean(r.app.interviewAt)).length;

      const scoreBuckets = [
        { label: '85–100%', count: scores.filter((s) => s >= 85).length },
        { label: '70–84%', count: scores.filter((s) => s >= 70 && s < 85).length },
        { label: '50–69%', count: scores.filter((s) => s >= 50 && s < 70).length },
        { label: '0–49%', count: scores.filter((s) => s < 50).length },
      ];

      const skillFrequency = new Map<string, number>();
      for (const r of rows) {
        for (const sk of r.analysis?.matchedSkills || []) {
          skillFrequency.set(sk, (skillFrequency.get(sk) || 0) + 1);
        }
      }
      const topSkills = Array.from(skillFrequency.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([skill, count]) => ({ skill, count }));

      const perJobStats = recruiterJobs.map((j) => {
        const jRows = rows.filter((r) => r.job.id === j.id);
        const jScores = jRows
          .map((r) => r.analysis?.matchScore)
          .filter((s): s is number => typeof s === 'number');
        return {
          jobId: j.id,
          jobCode: j.jobCode,
          title: j.title,
          status: j.status,
          applicants: jRows.length,
          avgScore:
            jScores.length > 0
              ? Math.round(jScores.reduce((a, b) => a + b, 0) / jScores.length)
              : 0,
          shortlisted: jRows.filter((r) =>
            ['shortlisted', 'interview', 'offer'].includes(r.app.stage)
          ).length,
        };
      });

      res.json({
        summary: {
          totalJobs: recruiterJobs.length,
          openJobs: recruiterJobs.filter((j) => j.status === 'open').length,
          totalApplicants: rows.length,
          avgMatchScore,
          shortlistedRate:
            rows.length > 0 ? Math.round((shortlistedCount / rows.length) * 100) : 0,
          interviewsScheduled,
        },
        stageCounts,
        scoreBuckets,
        topSkills,
        perJobStats,
      });
    } catch (error) {
      console.error('Analytics error:', error);
      res.status(500).json({ error: 'Failed to load recruitment analytics.' });
    }
  }
);

app.get('/api/notifications', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, user.id))
      .orderBy(desc(notifications.createdAt))
      .limit(40);
    res.json({ notifications: rows });
  } catch (error) {
    console.error('Notifications error:', error);
    res.status(500).json({ error: 'Failed to load notifications.' });
  }
});

app.patch('/api/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const id = Number(req.params.id);
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, id), eq(notifications.userId, user.id)));
    res.json({ ok: true });
  } catch (error) {
    console.error('Mark notification read error:', error);
    res.status(500).json({ error: 'Failed to update notification.' });
  }
});

app.post('/api/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.userId, user.id));
    res.json({ ok: true });
  } catch (error) {
    console.error('Mark all notifications read error:', error);
    res.status(500).json({ error: 'Failed to update notifications.' });
  }
});

// Error handler for Multer / JSON parsing
app.use(
  (
    err: Error & { code?: string },
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    console.error('Express error:', err);
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'Resume file exceeds the 6 MB maximum size.' });
    }
    if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
      return res.status(400).json({ error: 'You can upload up to 10 resume files at once.' });
    }
    res.status(400).json({ error: err.message || 'Invalid request.' });
  }
);

async function startServer() {
  await ensureDatabaseReady();

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SPARS server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
