import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export interface ParsedResumeProfile {
  candidateName: string;
  email: string;
  phone: string;
  location: string;
  summary: string;
  totalExperienceYears: number;
  skills: string[];
  education: Array<{
    degree: string;
    institution: string;
    year: string;
  }>;
  certifications: string[];
  workHistory: Array<{
    title: string;
    company: string;
    duration: string;
    highlights: string[];
  }>;
}

export interface ScoreBreakdown {
  requiredSkillsScore: number;
  preferredSkillsScore: number;
  experienceScore: number;
  educationScore: number;
  weights: {
    requiredSkills: number;
    preferredSkills: number;
    experience: number;
    education: number;
  };
  formulaSummary: string;
}

export interface ExperienceComparison {
  requiredYears: number;
  actualYears: number;
  assessment: string;
}

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash'),
  role: text('role').notNull().default('pending'), // 'recruiter' | 'candidate' | 'pending'
  fullName: text('full_name').notNull().default(''),
  avatarUrl: text('avatar_url'),
  phone: text('phone'),
  location: text('location'),
  resetTokenHash: text('reset_token_hash'),
  resetTokenExpiresAt: timestamp('reset_token_expires_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const companies = pgTable('companies', {
  id: serial('id').primaryKey(),
  ownerUserId: integer('owner_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  industry: text('industry').default('Technology'),
  size: text('size').default('50-200 employees'),
  website: text('website').default(''),
  headquarters: text('headquarters').default(''),
  description: text('description').default(''),
  logoInitials: text('logo_initials').default('MT'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const candidates = pgTable('candidates', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .unique(),
  fullName: text('full_name').notNull(),
  email: text('email').notNull(),
  headline: text('headline').default(''),
  location: text('location').default(''),
  yearsExperience: integer('years_experience').notNull().default(0),
  highestEducation: text('highest_education').default(''),
  skills: jsonb('skills').$type<string[]>().notNull().default([]),
  summary: text('summary').default(''),
  linkedinUrl: text('linkedin_url').default(''),
  portfolioUrl: text('portfolio_url').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const jobs = pgTable('jobs', {
  id: serial('id').primaryKey(),
  jobCode: text('job_code').notNull().unique(),
  companyId: integer('company_id')
    .references(() => companies.id, { onDelete: 'cascade' })
    .notNull(),
  recruiterUserId: integer('recruiter_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  department: text('department').default('Engineering'),
  description: text('description').notNull(),
  requiredSkills: jsonb('required_skills').$type<string[]>().notNull().default([]),
  preferredSkills: jsonb('preferred_skills').$type<string[]>().notNull().default([]),
  minExperienceYears: integer('min_experience_years').notNull().default(0),
  educationRequirement: text('education_requirement').notNull().default("Bachelor's Degree"),
  salaryMin: integer('salary_min'),
  salaryMax: integer('salary_max'),
  salaryCurrency: text('salary_currency').notNull().default('INR'),
  location: text('location').notNull(),
  workMode: text('work_mode').notNull().default('Hybrid'), // 'Remote' | 'Hybrid' | 'On-site'
  employmentType: text('employment_type').notNull().default('Full-time'), // 'Full-time' | 'Part-time' | 'Contract' | 'Internship'
  status: text('status').notNull().default('open'), // 'open' | 'paused' | 'closed'
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const resumes = pgTable('resumes', {
  id: serial('id').primaryKey(),
  candidateId: integer('candidate_id').references(() => candidates.id, {
    onDelete: 'cascade',
  }),
  uploadedByUserId: integer('uploaded_by_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  jobId: integer('job_id').references(() => jobs.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull(),
  fileSize: integer('file_size').notNull(),
  fileContentBase64: text('file_content_base64').notNull(),
  extractedText: text('extracted_text').notNull(),
  parsedProfile: jsonb('parsed_profile').$type<ParsedResumeProfile | null>(),
  isPrimary: boolean('is_primary').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const applications = pgTable('applications', {
  id: serial('id').primaryKey(),
  jobId: integer('job_id')
    .references(() => jobs.id, { onDelete: 'cascade' })
    .notNull(),
  candidateId: integer('candidate_id')
    .references(() => candidates.id, { onDelete: 'cascade' })
    .notNull(),
  resumeId: integer('resume_id')
    .references(() => resumes.id, { onDelete: 'cascade' })
    .notNull(),
  source: text('source').notNull().default('candidate_applied'), // 'candidate_applied' | 'recruiter_uploaded'
  stage: text('stage').notNull().default('new'), // 'new' | 'screening' | 'shortlisted' | 'interview' | 'offer' | 'rejected'
  coverLetter: text('cover_letter').default(''),
  interviewAt: timestamp('interview_at'),
  interviewType: text('interview_type'),
  interviewLocation: text('interview_location'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const resumeAnalysis = pgTable('resume_analysis', {
  id: serial('id').primaryKey(),
  applicationId: integer('application_id')
    .references(() => applications.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  jobId: integer('job_id')
    .references(() => jobs.id, { onDelete: 'cascade' })
    .notNull(),
  resumeId: integer('resume_id')
    .references(() => resumes.id, { onDelete: 'cascade' })
    .notNull(),
  matchScore: integer('match_score').notNull(),
  scoreBreakdown: jsonb('score_breakdown').$type<ScoreBreakdown>().notNull(),
  matchedSkills: jsonb('matched_skills').$type<string[]>().notNull().default([]),
  missingSkills: jsonb('missing_skills').$type<string[]>().notNull().default([]),
  additionalSkills: jsonb('additional_skills').$type<string[]>().notNull().default([]),
  experienceComparison: jsonb('experience_comparison')
    .$type<ExperienceComparison>()
    .notNull(),
  suitabilityExplanation: text('suitability_explanation').notNull(),
  strengths: jsonb('strengths').$type<string[]>().notNull().default([]),
  weaknesses: jsonb('weaknesses').$type<string[]>().notNull().default([]),
  candidateImprovements: jsonb('candidate_improvements')
    .$type<string[]>()
    .notNull()
    .default([]),
  extractedResumeData: jsonb('extracted_resume_data')
    .$type<ParsedResumeProfile>()
    .notNull(),
  modelUsed: text('model_used').notNull().default('gemini-4-hydrogen'),
  analyzedAt: timestamp('analyzed_at').defaultNow().notNull(),
});

export const savedJobs = pgTable('saved_jobs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  jobId: integer('job_id')
    .references(() => jobs.id, { onDelete: 'cascade' })
    .notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const recruiterNotes = pgTable('recruiter_notes', {
  id: serial('id').primaryKey(),
  applicationId: integer('application_id')
    .references(() => applications.id, { onDelete: 'cascade' })
    .notNull(),
  authorUserId: integer('author_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  note: text('note').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  message: text('message').notNull(),
  type: text('type').notNull().default('info'),
  linkView: text('link_view'),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Drizzle Relations
export const usersRelations = relations(users, ({ many, one }) => ({
  companies: many(companies),
  candidateProfile: one(candidates, {
    fields: [users.id],
    references: [candidates.userId],
  }),
  jobs: many(jobs),
  resumes: many(resumes),
  notifications: many(notifications),
  savedJobs: many(savedJobs),
}));

export const companiesRelations = relations(companies, ({ one, many }) => ({
  owner: one(users, {
    fields: [companies.ownerUserId],
    references: [users.id],
  }),
  jobs: many(jobs),
}));

export const candidatesRelations = relations(candidates, ({ one, many }) => ({
  user: one(users, {
    fields: [candidates.userId],
    references: [users.id],
  }),
  resumes: many(resumes),
  applications: many(applications),
}));

export const jobsRelations = relations(jobs, ({ one, many }) => ({
  company: one(companies, {
    fields: [jobs.companyId],
    references: [companies.id],
  }),
  recruiter: one(users, {
    fields: [jobs.recruiterUserId],
    references: [users.id],
  }),
  applications: many(applications),
  resumes: many(resumes),
}));

export const resumesRelations = relations(resumes, ({ one, many }) => ({
  candidate: one(candidates, {
    fields: [resumes.candidateId],
    references: [candidates.id],
  }),
  uploadedBy: one(users, {
    fields: [resumes.uploadedByUserId],
    references: [users.id],
  }),
  job: one(jobs, {
    fields: [resumes.jobId],
    references: [jobs.id],
  }),
  applications: many(applications),
}));

export const applicationsRelations = relations(applications, ({ one, many }) => ({
  job: one(jobs, {
    fields: [applications.jobId],
    references: [jobs.id],
  }),
  candidate: one(candidates, {
    fields: [applications.candidateId],
    references: [candidates.id],
  }),
  resume: one(resumes, {
    fields: [applications.resumeId],
    references: [resumes.id],
  }),
  analysis: one(resumeAnalysis, {
    fields: [applications.id],
    references: [resumeAnalysis.applicationId],
  }),
  notes: many(recruiterNotes),
}));

export const resumeAnalysisRelations = relations(resumeAnalysis, ({ one }) => ({
  application: one(applications, {
    fields: [resumeAnalysis.applicationId],
    references: [applications.id],
  }),
  job: one(jobs, {
    fields: [resumeAnalysis.jobId],
    references: [jobs.id],
  }),
  resume: one(resumes, {
    fields: [resumeAnalysis.resumeId],
    references: [resumes.id],
  }),
}));

export const recruiterNotesRelations = relations(recruiterNotes, ({ one }) => ({
  application: one(applications, {
    fields: [recruiterNotes.applicationId],
    references: [applications.id],
  }),
  author: one(users, {
    fields: [recruiterNotes.authorUserId],
    references: [users.id],
  }),
}));

export const savedJobsRelations = relations(savedJobs, ({ one }) => ({
  user: one(users, {
    fields: [savedJobs.userId],
    references: [users.id],
  }),
  job: one(jobs, {
    fields: [savedJobs.jobId],
    references: [jobs.id],
  }),
}));

export const notificationsRelations = relations(notifications, ({ one }) => ({
  user: one(users, {
    fields: [notifications.userId],
    references: [users.id],
  }),
}));
