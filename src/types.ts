export type UserRole = 'recruiter' | 'candidate' | 'pending';

export type AppView =
  | 'landing'
  | 'auth'
  | 'recruiter-dashboard'
  | 'candidate-dashboard'
  | 'company-profile'
  | 'candidate-profile'
  | 'post-job'
  | 'manage-jobs'
  | 'job-details'
  | 'find-jobs'
  | 'resume-manager'
  | 'recruiter-screening'
  | 'match-analysis'
  | 'candidate-applications'
  | 'recruiter-analytics'
  | 'notifications'
  | 'settings';

export interface AuthUser {
  id: number;
  uid: string;
  email: string;
  role: UserRole;
  fullName: string;
  avatarUrl?: string | null;
  phone?: string | null;
  location?: string | null;
  createdAt?: string;
}

export interface Company {
  id: number;
  ownerUserId?: number;
  name: string;
  industry: string;
  size: string;
  website: string;
  headquarters: string;
  description: string;
  logoInitials: string;
}

export interface CandidateProfile {
  id: number;
  userId?: number | null;
  fullName: string;
  email: string;
  headline: string;
  location: string;
  yearsExperience: number;
  highestEducation: string;
  skills: string[];
  summary: string;
  linkedinUrl: string;
  portfolioUrl: string;
}

export interface Job {
  id: number;
  jobCode: string;
  companyId: number;
  recruiterUserId: number;
  title: string;
  department: string;
  description: string;
  requiredSkills: string[];
  preferredSkills: string[];
  minExperienceYears: number;
  educationRequirement: string;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string;
  location: string;
  workMode: string;
  employmentType: string;
  status: string;
  createdAt: string;
  company?: Company;
  isSaved?: boolean;
  hasApplied?: boolean;
  myApplicationId?: number | null;
  applicantCount?: number;
  shortlistedCount?: number;
  avgMatchScore?: number | null;
  estimatedFit?: number | null;
  matchedSkills?: string[];
  missingSkills?: string[];
}

export interface ParsedResumeProfile {
  candidateName: string;
  email: string;
  phone: string;
  location: string;
  summary: string;
  totalExperienceYears: number;
  skills: string[];
  education: Array<{ degree: string; institution: string; year: string }>;
  certifications: string[];
  workHistory: Array<{
    title: string;
    company: string;
    duration: string;
    highlights: string[];
  }>;
}

export interface ResumeItem {
  id: number;
  candidateId: number | null;
  jobId: number | null;
  title: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  parsedProfile: ParsedResumeProfile | null;
  isPrimary: boolean;
  createdAt: string;
  updatedAt: string;
  candidateName?: string;
  candidateEmail?: string;
  jobTitle?: string;
  jobCode?: string;
  applicationId?: number;
  matchScore?: number | null;
  stage?: string;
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

export interface ResumeAnalysis {
  id: number;
  applicationId: number;
  jobId: number;
  resumeId: number;
  matchScore: number;
  scoreBreakdown: ScoreBreakdown;
  matchedSkills: string[];
  missingSkills: string[];
  additionalSkills: string[];
  experienceComparison: ExperienceComparison;
  suitabilityExplanation: string;
  strengths: string[];
  weaknesses: string[];
  candidateImprovements: string[];
  extractedResumeData: ParsedResumeProfile;
  modelUsed: string;
  analyzedAt: string;
}

export interface ApplicationRecord {
  application: {
    id: number;
    jobId: number;
    candidateId: number;
    resumeId: number;
    source: string;
    stage: string;
    coverLetter: string;
    interviewAt: string | null;
    interviewType: string | null;
    interviewLocation: string | null;
    createdAt: string;
    updatedAt: string;
  };
  job: Job;
  company?: Company;
  candidate?: CandidateProfile;
  resume: {
    id: number;
    title: string;
    fileName: string;
    mimeType?: string;
    fileSize?: number;
    extractedText?: string;
    parsedProfile?: ParsedResumeProfile | null;
  };
  analysis: ResumeAnalysis | null;
  notes?: Array<{
    id: number;
    note: string;
    createdAt: string;
    authorName: string;
  }>;
}

export interface NotificationItem {
  id: number;
  userId: number;
  title: string;
  message: string;
  type: string;
  linkView: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface AnalyticsData {
  summary: {
    totalJobs: number;
    openJobs: number;
    totalApplicants: number;
    avgMatchScore: number;
    shortlistedRate: number;
    interviewsScheduled: number;
  };
  stageCounts: Array<{ stage: string; count: number }>;
  scoreBuckets: Array<{ label: string; count: number }>;
  topSkills: Array<{ skill: string; count: number }>;
  perJobStats: Array<{
    jobId: number;
    jobCode: string;
    title: string;
    status: string;
    applicants: number;
    avgScore: number;
    shortlisted: number;
  }>;
}
