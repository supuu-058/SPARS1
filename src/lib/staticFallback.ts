import { matchesIndiaLocationFilter } from './india.ts';
import {
  analyzeResumeAgainstJobWithAI,
  extractResumeProfileWithAI,
  isTransientAIScreenerError,
  type ScreeningAnalysisResult,
} from './ai-screener.ts';
import {
  getActiveUserMeta,
  loadCandidateProfile,
  loadCompanyProfile,
  numericIdFromUid,
  saveCandidateProfile,
  saveCompanyProfile,
} from './userStore.ts';
import type {
  AnalyticsData,
  ApplicationRecord,
  CandidateProfile,
  Company,
  Job,
  NotificationItem,
  ParsedResumeProfile,
  ResumeAnalysis,
  ResumeItem,
} from '../types.ts';

const JOBS_STORAGE_KEY = 'spars_static_jobs_v1';
const SAVED_JOBS_PREFIX = 'spars_static_saved_';
const RESUMES_PREFIX = 'spars_static_resumes_';
const APPS_STORAGE_KEY = 'spars_static_apps_v1';
const NOTIFS_PREFIX = 'spars_static_notifs_';

interface StoredResume extends ResumeItem {
  ownerUid: string;
  extractedText: string;
  base64Pdf: string | null;
}

interface StoredApp {
  application: ApplicationRecord['application'];
  jobId: number;
  ownerUid: string;
  recruiterUid: string;
  candidate: CandidateProfile;
  resumeId: number;
  analysis: ResumeAnalysis | null;
  notes: NonNullable<ApplicationRecord['notes']>;
}

const INDUSGRID_COMPANY: Company = {
  id: 9001,
  name: 'IndusGrid Systems',
  industry: 'Enterprise Cloud & FinTech Infrastructure',
  size: '250-500 employees',
  website: 'https://indusgridsystems.in',
  headquarters: 'Bengaluru, Karnataka',
  description:
    'IndusGrid Systems builds resilient distributed telemetry and developer infrastructure for regulated Indian financial and logistics enterprises.',
  logoInitials: 'IG',
};

const PRANA_COMPANY: Company = {
  id: 9002,
  name: 'Prana Health Tech',
  industry: 'Healthcare & Clinical Analytics',
  size: '100-250 employees',
  website: 'https://pranahealth.in',
  headquarters: 'Hyderabad, Telangana',
  description:
    'Prana Health Tech partners with leading Indian hospital networks to turn complex clinical records into real-time care coordination workflows.',
  logoInitials: 'PH',
};

const SHOWCASE_JOBS: Job[] = [
  {
    id: 9101,
    jobCode: 'MT-1041',
    companyId: 9001,
    recruiterUserId: 9001,
    title: 'Senior Full-Stack TypeScript Engineer',
    department: 'Core Platform',
    description:
      'Lead architecture and delivery of high-throughput enterprise workflow consoles using TypeScript, React, Node.js, and PostgreSQL. You will collaborate closely with product design and infrastructure teams in Bengaluru to build accessible, low-latency customer interfaces and reliable API services.',
    requiredSkills: ['TypeScript', 'React', 'Node.js', 'PostgreSQL', 'REST APIs'],
    preferredSkills: ['Drizzle ORM', 'Docker', 'AWS', 'GraphQL', 'CI/CD'],
    minExperienceYears: 5,
    educationRequirement: 'B.Tech / B.E. in Computer Science or equivalent',
    salaryMin: 2200000,
    salaryMax: 3200000,
    salaryCurrency: 'INR',
    location: 'Bengaluru, Karnataka',
    workMode: 'Hybrid',
    employmentType: 'Full-time',
    status: 'open',
    createdAt: '2026-12-01T10:00:00.000Z',
    company: INDUSGRID_COMPANY,
  },
  {
    id: 9102,
    jobCode: 'MT-1042',
    companyId: 9001,
    recruiterUserId: 9001,
    title: 'Cloud Infrastructure Architect',
    department: 'Platform Reliability',
    description:
      'Design multi-region Kubernetes clusters, automated failover pipelines, and zero-trust service meshes supporting 99.99% enterprise SLAs across Mumbai and Hyderabad availability zones.',
    requiredSkills: ['Kubernetes', 'Terraform', 'AWS', 'Go', 'Linux'],
    preferredSkills: ['GCP', 'Prometheus', 'OpenTelemetry', 'Istio'],
    minExperienceYears: 7,
    educationRequirement: 'B.Tech / M.Tech in Engineering',
    salaryMin: 2800000,
    salaryMax: 4000000,
    salaryCurrency: 'INR',
    location: 'Remote (India)',
    workMode: 'Remote',
    employmentType: 'Full-time',
    status: 'open',
    createdAt: '2026-12-02T10:00:00.000Z',
    company: INDUSGRID_COMPANY,
  },
  {
    id: 9103,
    jobCode: 'MT-1043',
    companyId: 9001,
    recruiterUserId: 9001,
    title: 'Staff Product Designer — Design Systems',
    department: 'Product Design',
    description:
      'Own our multi-product editorial SaaS design system, accessibility standards (WCAG AA), and interactive data visualization patterns across developer and enterprise FinTech dashboards.',
    requiredSkills: ['Figma', 'Design Systems', 'Accessibility (WCAG)', 'Prototyping'],
    preferredSkills: ['React', 'Tailwind CSS', 'Data Visualization', 'User Research'],
    minExperienceYears: 6,
    educationRequirement: "Bachelor's in Design (B.Des), HCI, or equivalent experience",
    salaryMin: 2000000,
    salaryMax: 2800000,
    salaryCurrency: 'INR',
    location: 'Mumbai, Maharashtra',
    workMode: 'Hybrid',
    employmentType: 'Full-time',
    status: 'open',
    createdAt: '2026-12-03T10:00:00.000Z',
    company: INDUSGRID_COMPANY,
  },
  {
    id: 9104,
    jobCode: 'MT-2018',
    companyId: 9002,
    recruiterUserId: 9002,
    title: 'Lead Machine Learning Engineer',
    department: 'Clinical Intelligence',
    description:
      'Build and deploy transparent clinical NLP and predictive risk models using Python, PyTorch, and structured medical ontologies for Indian hospital networks.',
    requiredSkills: ['Python', 'PyTorch', 'NLP', 'Machine Learning', 'SQL'],
    preferredSkills: ['FastAPI', 'MLOps', 'FHIR', 'Docker', 'Evaluation Frameworks'],
    minExperienceYears: 5,
    educationRequirement: 'M.Tech / M.S. or PhD in ML, Data Science, or Computer Science',
    salaryMin: 2500000,
    salaryMax: 3800000,
    salaryCurrency: 'INR',
    location: 'Hyderabad, Telangana',
    workMode: 'Hybrid',
    employmentType: 'Full-time',
    status: 'open',
    createdAt: '2026-12-04T10:00:00.000Z',
    company: PRANA_COMPANY,
  },
  {
    id: 9105,
    jobCode: 'MT-2019',
    companyId: 9002,
    recruiterUserId: 9002,
    title: 'Clinical Data Analyst',
    department: 'Health Outcomes',
    description:
      'Partner with hospital quality directors across India to model patient throughput, readmission metrics, and longitudinal cohort outcomes using SQL, Python, and executive reporting dashboards.',
    requiredSkills: ['SQL', 'PostgreSQL', 'Python', 'Data Modeling', 'Tableau'],
    preferredSkills: ['dbt', 'HL7/FHIR', 'Statistics', 'R'],
    minExperienceYears: 3,
    educationRequirement: "Bachelor's in Data Science, Statistics, or Mathematics",
    salaryMin: 1000000,
    salaryMax: 1600000,
    salaryCurrency: 'INR',
    location: 'Pune, Maharashtra',
    workMode: 'Remote',
    employmentType: 'Full-time',
    status: 'open',
    createdAt: '2026-12-05T10:00:00.000Z',
    company: PRANA_COMPANY,
  },
  {
    id: 9106,
    jobCode: 'MT-2020',
    companyId: 9002,
    recruiterUserId: 9002,
    title: 'Product Manager — Care Workflows',
    department: 'Product',
    description:
      'Drive roadmap strategy and discovery with clinical operations teams across Delhi NCR. Translate complex regulatory and hospital workflow needs into measurable product milestones.',
    requiredSkills: ['Product Strategy', 'SQL', 'User Discovery', 'Agile', 'Roadmapping'],
    preferredSkills: ['Healthcare SaaS', 'B2B Enterprise', 'A/B Testing'],
    minExperienceYears: 4,
    educationRequirement: "Bachelor's / MBA or equivalent",
    salaryMin: 1800000,
    salaryMax: 2600000,
    salaryCurrency: 'INR',
    location: 'Gurugram, Delhi NCR',
    workMode: 'On-site',
    employmentType: 'Full-time',
    status: 'open',
    createdAt: '2026-12-06T10:00:00.000Z',
    company: PRANA_COMPANY,
  },
];

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

function getAllJobs(): Job[] {
  const custom = readJson<Job[]>(JOBS_STORAGE_KEY, []);
  return [...custom, ...SHOWCASE_JOBS];
}

function getCustomJobs(): Job[] {
  return readJson<Job[]>(JOBS_STORAGE_KEY, []);
}

function getAllApps(): StoredApp[] {
  return readJson<StoredApp[]>(APPS_STORAGE_KEY, []);
}

function saveAllApps(apps: StoredApp[]): void {
  writeJson(APPS_STORAGE_KEY, apps);
}

function getUserResumes(uid: string): StoredResume[] {
  return readJson<StoredResume[]>(`${RESUMES_PREFIX}${uid}`, []);
}

function saveUserResumes(uid: string, list: StoredResume[]): void {
  writeJson(`${RESUMES_PREFIX}${uid}`, list);
}

function getSavedJobIds(uid: string): number[] {
  return readJson<number[]>(`${SAVED_JOBS_PREFIX}${uid}`, []);
}

function getNotifications(uid: string): NotificationItem[] {
  return readJson<NotificationItem[]>(`${NOTIFS_PREFIX}${uid}`, []);
}

function pushNotification(
  uid: string,
  title: string,
  message: string,
  type = 'info',
  linkView: string | null = null
) {
  const list = getNotifications(uid);
  list.unshift({
    id: Date.now() + Math.floor(Math.random() * 1000),
    userId: numericIdFromUid(uid),
    title,
    message,
    type,
    linkView,
    isRead: false,
    createdAt: new Date().toISOString(),
  });
  writeJson(`${NOTIFS_PREFIX}${uid}`, list.slice(0, 50));
}

function toStoredAnalysis(
  appId: number,
  jobId: number,
  resumeId: number,
  result: ScreeningAnalysisResult
): ResumeAnalysis {
  return {
    id: appId,
    applicationId: appId,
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
    analyzedAt: new Date().toISOString(),
  };
}

async function runAIScreeningForResume(
  appId: number,
  job: Job,
  resume: StoredResume,
  existingProfile?: ParsedResumeProfile | null
): Promise<ResumeAnalysis> {
  const aiResult = await analyzeResumeAgainstJobWithAI(
    resume.extractedText,
    existingProfile ?? resume.parsedProfile ?? null,
    {
      id: job.id,
      jobCode: job.jobCode,
      title: job.title,
      description: job.description,
      requiredSkills: job.requiredSkills || [],
      preferredSkills: job.preferredSkills || [],
      minExperienceYears: job.minExperienceYears,
      educationRequirement: job.educationRequirement,
      location: job.location,
      employmentType: job.employmentType,
    },
    resume.base64Pdf || undefined
  );

  return toStoredAnalysis(appId, job.id, resume.id, aiResult);
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }
  return btoa(parts.join(''));
}

async function readFileAsBase64AndText(
  file: File
): Promise<{ text: string; base64Pdf: string | null; mimeType: string }> {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const lower = file.name.toLowerCase();
  const isPdf = file.type === 'application/pdf' || lower.endsWith('.pdf');
  const isDocx =
    file.type ===
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    lower.endsWith('.docx');

  if (isPdf) {
    return {
      text: '',
      base64Pdf: bytesToBase64(bytes),
      mimeType: 'application/pdf',
    };
  }

  if (isDocx) {
    try {
      const mammoth = await import('mammoth');
      const result = await mammoth.extractRawText({ arrayBuffer: buf });
      const text = (result.value || '').replace(/\u0000/g, '').trim();
      return {
        text,
        base64Pdf: null,
        mimeType:
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      };
    } catch {
      const rawDecoded = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
      const printable = rawDecoded
        .replace(/[^\x20-\x7E\n\r]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      return {
        text: printable.slice(0, 12000),
        base64Pdf: null,
        mimeType:
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      };
    }
  }

  return {
    text: new TextDecoder().decode(bytes).replace(/\u0000/g, '').trim(),
    base64Pdf: null,
    mimeType: 'text/plain',
  };
}

function hydrateAppRecord(a: StoredApp, allJobs: Job[]): ApplicationRecord {
  const job = allJobs.find((j) => j.id === a.jobId) || SHOWCASE_JOBS[0];
  const allStoredResumes = readJson<StoredResume[]>(
    `${RESUMES_PREFIX}${a.ownerUid}`,
    []
  );
  const recruiterResumes = a.recruiterUid
    ? readJson<StoredResume[]>(`${RESUMES_PREFIX}${a.recruiterUid}`, [])
    : [];
  const res = [...allStoredResumes, ...recruiterResumes].find(
    (r) => r.id === a.resumeId
  );

  return {
    application: a.application,
    job,
    company: job.company,
    candidate: a.candidate,
    resume: {
      id: a.resumeId,
      title: res?.title || 'Resume',
      fileName: res?.fileName || 'resume.pdf',
      mimeType: res?.mimeType,
      fileSize: res?.fileSize,
      extractedText: res?.extractedText,
      parsedProfile: res?.parsedProfile,
    },
    analysis: a.analysis,
    notes: a.notes,
  };
}

export async function handleStaticFallbackRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const url = new URL(path, 'https://spars.local');
  const pathname = url.pathname;
  const method = (options.method || 'GET').toUpperCase();
  const activeMeta = getActiveUserMeta();
  const uid = activeMeta?.uid || 'guest';
  const userNumericId = numericIdFromUid(uid);

  const parseJsonBody = () => {
    if (typeof options.body === 'string' && options.body) {
      return JSON.parse(options.body) as Record<string, unknown>;
    }
    return {} as Record<string, unknown>;
  };

  // --- Public & Candidate Jobs ---
  if (pathname === '/api/jobs' && method === 'GET') {
    const q = (url.searchParams.get('q') || '').trim().toLowerCase();
    const loc = (url.searchParams.get('location') || '').trim().toLowerCase();
    const skill = (url.searchParams.get('skill') || '').trim().toLowerCase();
    const workMode = url.searchParams.get('workMode') || '';
    const employmentType = url.searchParams.get('employmentType') || '';
    const minSalary = Number(url.searchParams.get('minSalary') || 0);
    const maxExpParam = url.searchParams.get('maxExp');
    const maxExp =
      maxExpParam !== null && maxExpParam !== '' ? Number(maxExpParam) : null;

    const savedSet = new Set(getSavedJobIds(uid));
    const appliedSet = new Set(
      getAllApps()
        .filter((a) => a.ownerUid === uid)
        .map((a) => a.jobId)
    );

    const filtered = getAllJobs()
      .filter((job) => job.status === 'open')
      .filter((job) => {
        if (q) {
          const hay = [
            job.title,
            job.description,
            job.department,
            job.company?.name || '',
            ...job.requiredSkills,
            ...job.preferredSkills,
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        if (loc && !matchesIndiaLocationFilter(job.location, loc)) return false;
        if (workMode && workMode !== 'All' && job.workMode !== workMode)
          return false;
        if (
          employmentType &&
          employmentType !== 'All' &&
          job.employmentType !== employmentType
        )
          return false;
        if (minSalary > 0 && (job.salaryMax || job.salaryMin || 0) < minSalary)
          return false;
        if (maxExp !== null && job.minExperienceYears > maxExp) return false;
        if (skill) {
          const allSkills = [...job.requiredSkills, ...job.preferredSkills].map(
            (s) => s.toLowerCase()
          );
          if (!allSkills.some((s) => s.includes(skill))) return false;
        }
        return true;
      })
      .map((job) => ({
        ...job,
        isSaved: savedSet.has(job.id),
        hasApplied: appliedSet.has(job.id),
      }));

    return { jobs: filtered } as T;
  }

  const jobDetailMatch = pathname.match(/^\/api\/jobs\/(\d+)$/);
  if (jobDetailMatch && method === 'GET') {
    const jobId = Number(jobDetailMatch[1]);
    const job = getAllJobs().find((j) => j.id === jobId);
    if (!job) throw new Error('Job posting not found.');
    const savedSet = new Set(getSavedJobIds(uid));
    const myApp = getAllApps().find(
      (a) => a.jobId === jobId && a.ownerUid === uid
    );
    return {
      job: {
        ...job,
        isSaved: savedSet.has(jobId),
        hasApplied: Boolean(myApp),
        myApplicationId: myApp?.application.id ?? null,
      },
    } as T;
  }

  const applyMatch = pathname.match(/^\/api\/jobs\/(\d+)\/apply$/);
  if (applyMatch && method === 'POST') {
    const jobId = Number(applyMatch[1]);
    const job = getAllJobs().find((j) => j.id === jobId);
    if (!job) throw new Error('Job posting not found.');
    const body = parseJsonBody();
    const myResumes = getUserResumes(uid);
    const chosenResume =
      myResumes.find((r) => r.id === Number(body.resumeId)) ||
      myResumes.find((r) => r.isPrimary) ||
      myResumes[0];
    if (!chosenResume)
      throw new Error('Please upload a resume before applying.');

    const candProfile = (await loadCandidateProfile(uid)) || {
      id: userNumericId,
      userId: userNumericId,
      fullName: activeMeta?.fullName || 'Candidate',
      email: activeMeta?.email || '',
      headline: '',
      location: '',
      yearsExperience: chosenResume.parsedProfile?.totalExperienceYears || 0,
      highestEducation: '',
      skills: chosenResume.parsedProfile?.skills || [],
      summary: '',
      linkedinUrl: '',
      portfolioUrl: '',
    };

    const appId = Date.now();
    let analysis: ResumeAnalysis | null = null;
    let warning: string | undefined;
    try {
      analysis = await runAIScreeningForResume(
        appId,
        job,
        chosenResume,
        chosenResume.parsedProfile
      );
    } catch (aiErr) {
      if (!isTransientAIScreenerError(aiErr)) {
        throw aiErr;
      }
      warning =
        'Application submitted! AI screening is temporarily busy due to high demand — open your application report to run screening shortly.';
    }

    const newApp: StoredApp = {
      application: {
        id: appId,
        jobId,
        candidateId: candProfile.id,
        resumeId: chosenResume.id,
        source: 'candidate_applied',
        stage: analysis ? 'screening' : 'new',
        coverLetter: String(body.coverLetter || ''),
        interviewAt: null,
        interviewType: null,
        interviewLocation: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      jobId,
      ownerUid: uid,
      recruiterUid: '',
      candidate: candProfile,
      resumeId: chosenResume.id,
      analysis,
      notes: [],
    };
    const apps = getAllApps();
    apps.unshift(newApp);
    saveAllApps(apps);
    pushNotification(
      uid,
      `Applied to ${job.title}`,
      analysis
        ? `Your resume was screened by Gemini AI with a ${analysis.matchScore}% match.`
        : 'Your application was submitted and is awaiting AI screening.',
      'application',
      'candidate-applications'
    );
    return { application: newApp.application, analysis, warning } as T;
  }

  // --- Company Profile ---
  if (pathname === '/api/company') {
    if (method === 'GET') {
      const company = await loadCompanyProfile(uid);
      return { company } as T;
    }
    if (method === 'PUT') {
      const body = parseJsonBody();
      const existing = (await loadCompanyProfile(uid)) || {
        id: userNumericId,
        ownerUserId: userNumericId,
        name: 'SPARS Recruiting',
        industry: '',
        size: '50-200 employees',
        website: '',
        headquarters: 'Bengaluru, Karnataka',
        description: '',
        logoInitials: 'SP',
      };
      const name = String(body.name || existing.name).trim();
      const initials =
        name
          .split(/\s+/)
          .slice(0, 2)
          .map((w) => w[0]?.toUpperCase() || '')
          .join('') || 'SP';
      const updated = await saveCompanyProfile(uid, {
        ...existing,
        name,
        industry: String(body.industry ?? existing.industry).trim(),
        size: String(body.size ?? existing.size).trim(),
        website: String(body.website ?? existing.website).trim(),
        headquarters: String(body.headquarters ?? existing.headquarters).trim(),
        description: String(body.description ?? existing.description).trim(),
        logoInitials: initials,
      });
      return { company: updated } as T;
    }
  }

  // --- Candidate Profile ---
  if (pathname === '/api/candidate/profile') {
    if (method === 'GET') {
      const profile = await loadCandidateProfile(uid);
      return { profile } as T;
    }
    if (method === 'PUT') {
      const body = parseJsonBody();
      const existing = (await loadCandidateProfile(uid)) || {
        id: userNumericId,
        userId: userNumericId,
        fullName: activeMeta?.fullName || '',
        email: activeMeta?.email || '',
        headline: '',
        location: '',
        yearsExperience: 0,
        highestEducation: '',
        skills: [],
        summary: '',
        linkedinUrl: '',
        portfolioUrl: '',
      };
      const updated = await saveCandidateProfile(uid, {
        ...existing,
        fullName: String(body.fullName || existing.fullName).trim(),
        headline: String(body.headline ?? existing.headline).trim(),
        location: String(body.location ?? existing.location).trim(),
        yearsExperience: Math.max(
          0,
          Math.round(Number(body.yearsExperience) || 0)
        ),
        highestEducation: String(
          body.highestEducation ?? existing.highestEducation
        ).trim(),
        skills: Array.isArray(body.skills)
          ? body.skills.map((s) => String(s).trim()).filter(Boolean)
          : existing.skills,
        summary: String(body.summary ?? existing.summary).trim(),
        linkedinUrl: String(body.linkedinUrl ?? existing.linkedinUrl).trim(),
        portfolioUrl: String(body.portfolioUrl ?? existing.portfolioUrl).trim(),
      });
      return { profile: updated } as T;
    }
  }

  // --- Candidate Saved Jobs & Recommendations & Applications ---
  if (pathname === '/api/candidate/saved-jobs' && method === 'GET') {
    const savedSet = new Set(getSavedJobIds(uid));
    return {
      jobs: getAllJobs()
        .filter((j) => savedSet.has(j.id))
        .map((j) => ({ ...j, isSaved: true })),
    } as T;
  }

  const toggleSaveMatch = pathname.match(/^\/api\/candidate\/saved-jobs\/(\d+)$/);
  if (toggleSaveMatch && method === 'POST') {
    const jobId = Number(toggleSaveMatch[1]);
    const list = getSavedJobIds(uid);
    const idx = list.indexOf(jobId);
    if (idx >= 0) {
      list.splice(idx, 1);
      writeJson(`${SAVED_JOBS_PREFIX}${uid}`, list);
      return { saved: false } as T;
    }
    list.push(jobId);
    writeJson(`${SAVED_JOBS_PREFIX}${uid}`, list);
    return { saved: true } as T;
  }

  if (pathname === '/api/candidate/recommendations' && method === 'GET') {
    const profile = await loadCandidateProfile(uid);
    const resumes = getUserResumes(uid);
    const primary = resumes.find((r) => r.isPrimary) || resumes[0];
    const skills = Array.from(
      new Set([
        ...(profile?.skills || []),
        ...(primary?.parsedProfile?.skills || []),
      ])
    ).map((s) => s.toLowerCase());
    const exp =
      primary?.parsedProfile?.totalExperienceYears ||
      profile?.yearsExperience ||
      0;
    const appliedSet = new Set(
      getAllApps()
        .filter((a) => a.ownerUid === uid)
        .map((a) => a.jobId)
    );

    const recommendations = getAllJobs()
      .filter((j) => j.status === 'open')
      .map((job) => {
        const matchedReq = job.requiredSkills.filter((s) =>
          skills.some(
            (cs) => cs.includes(s.toLowerCase()) || s.toLowerCase().includes(cs)
          )
        );
        const matchedPref = job.preferredSkills.filter((s) =>
          skills.some(
            (cs) => cs.includes(s.toLowerCase()) || s.toLowerCase().includes(cs)
          )
        );
        const reqRatio =
          job.requiredSkills.length > 0
            ? matchedReq.length / job.requiredSkills.length
            : 0.5;
        const prefRatio =
          job.preferredSkills.length > 0
            ? matchedPref.length / job.preferredSkills.length
            : 0.5;
        const expRatio =
          job.minExperienceYears > 0
            ? Math.min(1, exp / job.minExperienceYears)
            : 1;
        const estimatedFit =
          skills.length === 0
            ? null
            : Math.round(reqRatio * 55 + prefRatio * 20 + expRatio * 25);

        return {
          ...job,
          hasApplied: appliedSet.has(job.id),
          estimatedFit,
          matchedSkills: [...matchedReq, ...matchedPref],
          missingSkills: job.requiredSkills.filter(
            (s) => !matchedReq.includes(s)
          ),
        };
      })
      .sort((a, b) => (b.estimatedFit ?? 0) - (a.estimatedFit ?? 0))
      .slice(0, 6);

    return { recommendations, hasResumeOrSkills: skills.length > 0 } as T;
  }

  if (pathname === '/api/candidate/applications' && method === 'GET') {
    const allJobs = getAllJobs();
    const apps = getAllApps()
      .filter((a) => a.ownerUid === uid)
      .map((a) => hydrateAppRecord(a, allJobs));
    return { applications: apps } as T;
  }

  const candAnalyzeMatch = pathname.match(
    /^\/api\/candidate\/applications\/(\d+)\/analyze$/
  );
  if (candAnalyzeMatch && method === 'POST') {
    const appId = Number(candAnalyzeMatch[1]);
    const apps = getAllApps();
    const target = apps.find((a) => a.application.id === appId);
    if (!target) throw new Error('Application not found.');
    const job =
      getAllJobs().find((j) => j.id === target.jobId) || SHOWCASE_JOBS[0];
    const res = getUserResumes(uid).find((r) => r.id === target.resumeId);
    if (!res) throw new Error('Resume not found for analysis.');
    target.analysis = await runAIScreeningForResume(
      appId,
      job,
      res,
      res.parsedProfile
    );
    target.application.stage =
      target.application.stage === 'new'
        ? 'screening'
        : target.application.stage;
    target.application.updatedAt = new Date().toISOString();
    saveAllApps(apps);
    return { analysis: target.analysis } as T;
  }

  // --- Recruiter Jobs & Pipeline ---
  if (pathname === '/api/recruiter/jobs' && method === 'GET') {
    const custom = getCustomJobs().filter(
      (j) => j.recruiterUserId === userNumericId
    );
    const apps = getAllApps();
    const enriched = custom.map((job) => {
      const jobApps = apps.filter((a) => a.jobId === job.id);
      const scores = jobApps
        .map((a) => a.analysis?.matchScore)
        .filter((s): s is number => typeof s === 'number');
      const avgMatchScore =
        scores.length > 0
          ? Math.round(scores.reduce((s, x) => s + x, 0) / scores.length)
          : null;
      const shortlistedCount = jobApps.filter((a) =>
        ['shortlisted', 'interview', 'offer'].includes(a.application.stage)
      ).length;
      return {
        ...job,
        applicantCount: jobApps.length,
        shortlistedCount,
        avgMatchScore,
      };
    });
    return { jobs: enriched } as T;
  }

  if (pathname === '/api/recruiter/jobs' && method === 'POST') {
    const body = parseJsonBody();
    const company = (await loadCompanyProfile(uid)) || INDUSGRID_COMPANY;
    const newJob: Job = {
      id: Date.now(),
      jobCode: `MT-${Math.floor(1000 + Math.random() * 8999)}`,
      companyId: company.id,
      recruiterUserId: userNumericId,
      title: String(body.title || '').trim(),
      department: String(body.department || 'Engineering').trim(),
      description: String(body.description || '').trim(),
      requiredSkills: Array.isArray(body.requiredSkills)
        ? body.requiredSkills.map(String)
        : [],
      preferredSkills: Array.isArray(body.preferredSkills)
        ? body.preferredSkills.map(String)
        : [],
      minExperienceYears: Math.max(0, Number(body.minExperienceYears) || 0),
      educationRequirement: String(
        body.educationRequirement || "Bachelor's Degree"
      ),
      salaryMin: body.salaryMin ? Number(body.salaryMin) : null,
      salaryMax: body.salaryMax ? Number(body.salaryMax) : null,
      salaryCurrency: 'INR',
      location: String(body.location || 'Remote (India)'),
      workMode: String(body.workMode || 'Hybrid'),
      employmentType: String(body.employmentType || 'Full-time'),
      status: 'open',
      createdAt: new Date().toISOString(),
      company,
    };
    const custom = getCustomJobs();
    custom.unshift(newJob);
    writeJson(JOBS_STORAGE_KEY, custom);
    return { job: newJob } as T;
  }

  const recJobMatch = pathname.match(/^\/api\/recruiter\/jobs\/(\d+)$/);
  if (recJobMatch && method === 'PUT') {
    const jobId = Number(recJobMatch[1]);
    const body = parseJsonBody();
    const custom = getCustomJobs();
    const idx = custom.findIndex((j) => j.id === jobId);
    if (idx === -1) throw new Error('Job not found.');
    custom[idx] = {
      ...custom[idx],
      title: body.title ? String(body.title).trim() : custom[idx].title,
      description: body.description
        ? String(body.description).trim()
        : custom[idx].description,
      requiredSkills: Array.isArray(body.requiredSkills)
        ? body.requiredSkills.map(String)
        : custom[idx].requiredSkills,
      preferredSkills: Array.isArray(body.preferredSkills)
        ? body.preferredSkills.map(String)
        : custom[idx].preferredSkills,
      minExperienceYears:
        body.minExperienceYears !== undefined
          ? Number(body.minExperienceYears)
          : custom[idx].minExperienceYears,
      location: body.location ? String(body.location) : custom[idx].location,
      salaryMin:
        body.salaryMin !== undefined
          ? body.salaryMin
            ? Number(body.salaryMin)
            : null
          : custom[idx].salaryMin,
      salaryMax:
        body.salaryMax !== undefined
          ? body.salaryMax
            ? Number(body.salaryMax)
            : null
          : custom[idx].salaryMax,
      status: body.status ? String(body.status) : custom[idx].status,
    };
    writeJson(JOBS_STORAGE_KEY, custom);

    let reanalyzedCount = 0;
    if (body.reanalyze) {
      const apps = getAllApps();
      const resumes = getUserResumes(uid);
      for (const a of apps) {
        if (a.jobId === jobId) {
          const r =
            resumes.find((x) => x.id === a.resumeId) ||
            getUserResumes(a.ownerUid).find((x) => x.id === a.resumeId);
          if (r) {
            a.analysis = await runAIScreeningForResume(
              a.application.id,
              custom[idx],
              r,
              r.parsedProfile
            );
            reanalyzedCount++;
          }
        }
      }
      saveAllApps(apps);
    }

    return { job: custom[idx], reanalyzedCount } as T;
  }

  if (recJobMatch && method === 'DELETE') {
    const jobId = Number(recJobMatch[1]);
    const custom = getCustomJobs().filter((j) => j.id !== jobId);
    writeJson(JOBS_STORAGE_KEY, custom);
    return { deleted: true } as T;
  }

  const recJobReanalyzeMatch = pathname.match(
    /^\/api\/recruiter\/jobs\/(\d+)\/reanalyze$/
  );
  if (recJobReanalyzeMatch && method === 'POST') {
    const jobId = Number(recJobReanalyzeMatch[1]);
    const job = getAllJobs().find((j) => j.id === jobId);
    const apps = getAllApps();
    let count = 0;
    if (job) {
      const resumes = getUserResumes(uid);
      for (const a of apps) {
        if (a.jobId === jobId) {
          const r =
            resumes.find((x) => x.id === a.resumeId) ||
            getUserResumes(a.ownerUid).find((x) => x.id === a.resumeId);
          if (r) {
            a.analysis = await runAIScreeningForResume(
              a.application.id,
              job,
              r,
              r.parsedProfile
            );
            count++;
          }
        }
      }
      saveAllApps(apps);
    }
    return { reanalyzedCount: count } as T;
  }

  if (pathname === '/api/recruiter/seed-demo' && method === 'POST') {
    const company = (await loadCompanyProfile(uid)) || INDUSGRID_COMPANY;
    const jobId = Date.now();
    const createdJob: Job = {
      id: jobId,
      jobCode: `MT-${Math.floor(3000 + Math.random() * 6000)}`,
      companyId: company.id,
      recruiterUserId: userNumericId,
      title: 'Senior Full-Stack Engineer (Sample Pipeline)',
      department: 'Product Engineering',
      description:
        'Build scalable web applications and AI-assisted enterprise workflows using TypeScript, React, Node.js, and PostgreSQL across our Bengaluru engineering hub.',
      requiredSkills: [
        'TypeScript',
        'React',
        'Node.js',
        'PostgreSQL',
        'REST APIs',
      ],
      preferredSkills: ['Docker', 'AWS', 'GraphQL', 'System Design'],
      minExperienceYears: 5,
      educationRequirement: 'B.Tech / B.E. in Computer Science',
      salaryMin: 2000000,
      salaryMax: 3000000,
      salaryCurrency: 'INR',
      location: 'Bengaluru, Karnataka',
      workMode: 'Hybrid',
      employmentType: 'Full-time',
      status: 'open',
      createdAt: new Date().toISOString(),
      company,
    };
    const custom = getCustomJobs();
    custom.unshift(createdJob);
    writeJson(JOBS_STORAGE_KEY, custom);

    const sampleCandidates = [
      {
        name: 'Vikramaditya Rao',
        email: 'vikramaditya.rao.sample@example.in',
        location: 'Bengaluru, Karnataka',
        years: 7,
        edu: 'M.Tech Computer Science, IIT Bombay',
        skills: [
          'TypeScript',
          'React',
          'Node.js',
          'PostgreSQL',
          'Docker',
          'AWS',
          'GraphQL',
          'REST APIs',
        ],
        stage: 'shortlisted',
        reqScore: 96,
        prefScore: 90,
        expScore: 95,
        eduScore: 98,
        matched: [
          'TypeScript',
          'React',
          'Node.js',
          'PostgreSQL',
          'REST APIs',
          'Docker',
          'AWS',
          'GraphQL',
        ],
        missing: ['System Design'],
        additional: ['Redis', 'Terraform', 'Playwright'],
        explanation:
          'Strong alignment across all five required full-stack skills and seven years of production SaaS architecture leadership.',
        strengths: [
          '7 years of hands-on TypeScript, React, and Node.js leadership',
          'Deep PostgreSQL query tuning and schema design expertise',
        ],
        weaknesses: ['System design documentation standards not explicitly detailed'],
        improvements: [
          'Include concrete architecture decision records (ADRs) or throughput benchmarks',
        ],
      },
      {
        name: 'Sneha Iyer',
        email: 'sneha.iyer.sample@example.in',
        location: 'Pune, Maharashtra',
        years: 4,
        edu: 'B.Tech Software Engineering, NIT Trichy',
        skills: ['TypeScript', 'React', 'Node.js', 'MongoDB', 'Docker'],
        stage: 'screening',
        reqScore: 78,
        prefScore: 55,
        expScore: 76,
        eduScore: 88,
        matched: ['TypeScript', 'React', 'Node.js', 'REST APIs', 'Docker'],
        missing: ['PostgreSQL', 'AWS', 'GraphQL'],
        additional: ['MongoDB', 'Next.js', 'Tailwind CSS'],
        explanation:
          'Solid frontend and Node.js foundation with 4 years of production experience, slightly below the 5-year target.',
        strengths: ['Strong React and TypeScript component engineering background'],
        weaknesses: ['Primary database experience is MongoDB rather than PostgreSQL'],
        improvements: [
          'Add relational database modeling and SQL performance tuning projects',
        ],
      },
      {
        name: 'Priya Nair',
        email: 'priya.nair.sample@example.in',
        location: 'Kochi, Kerala',
        years: 3,
        edu: 'B.Tech Information Technology, CUSAT',
        skills: ['Python', 'SQL', 'React', 'FastAPI'],
        stage: 'new',
        reqScore: 52,
        prefScore: 30,
        expScore: 60,
        eduScore: 85,
        matched: ['React', 'REST APIs'],
        missing: ['TypeScript', 'Node.js', 'PostgreSQL', 'Docker', 'AWS'],
        additional: ['Python', 'FastAPI', 'Pandas'],
        explanation:
          'Capable Python and SQL engineer, but lacks primary TypeScript/Node.js stack depth and falls two years short of the senior experience bar.',
        strengths: ['Strong API fundamentals with FastAPI and relational SQL'],
        weaknesses: ['Limited production TypeScript and Node.js backend ownership'],
        improvements: [
          'Demonstrate end-to-end TypeScript + Node.js service delivery',
        ],
      },
    ];

    const resumes = getUserResumes(uid);
    const apps = getAllApps();
    sampleCandidates.forEach((sc, idx) => {
      const resId = jobId + idx + 1;
      const appId = jobId + idx + 100;
      const text = `${sc.name} - ${sc.location}\nEducation: ${sc.edu}\nExperience: ${sc.years} years\nSkills: ${sc.skills.join(', ')}`;
      const parsedProfile: ParsedResumeProfile = {
        candidateName: sc.name,
        email: sc.email,
        phone: '',
        location: sc.location,
        summary: text,
        totalExperienceYears: sc.years,
        skills: sc.skills,
        education: [{ degree: sc.edu, institution: '', year: '' }],
        certifications: [],
        workHistory: [
          {
            title: 'Software Engineer',
            company: 'Bharat Enterprise Tech Pvt. Ltd.',
            duration: `${sc.years} years`,
            highlights: [text],
          },
        ],
      };
      const storedRes: StoredResume = {
        id: resId,
        candidateId: resId,
        jobId,
        title: `${sc.name} Resume.pdf`,
        fileName: `${sc.name.toLowerCase().replace(/\s+/g, '_')}_resume.pdf`,
        mimeType: 'text/plain',
        fileSize: text.length,
        parsedProfile,
        isPrimary: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        ownerUid: uid,
        extractedText: text,
        base64Pdf: null,
      };
      resumes.unshift(storedRes);
      const cand: CandidateProfile = {
        id: resId,
        fullName: sc.name,
        email: sc.email,
        headline: `${sc.years}+ Years Software Engineer`,
        location: sc.location,
        yearsExperience: sc.years,
        highestEducation: sc.edu,
        skills: sc.skills,
        summary: text,
        linkedinUrl: '',
        portfolioUrl: '',
      };
      const matchScore = Math.round(
        sc.reqScore * 0.45 +
          sc.prefScore * 0.2 +
          sc.expScore * 0.25 +
          sc.eduScore * 0.1
      );
      const analysis: ResumeAnalysis = {
        id: appId,
        applicationId: appId,
        jobId,
        resumeId: resId,
        matchScore,
        scoreBreakdown: {
          requiredSkillsScore: sc.reqScore,
          preferredSkillsScore: sc.prefScore,
          experienceScore: sc.expScore,
          educationScore: sc.eduScore,
          weights: {
            requiredSkills: 0.45,
            preferredSkills: 0.2,
            experience: 0.25,
            education: 0.1,
          },
          formulaSummary: `(${sc.reqScore}% × 45%) + (${sc.prefScore}% × 20%) + (${sc.expScore}% × 25%) + (${sc.eduScore}% × 10%) = ${matchScore}%`,
        },
        matchedSkills: sc.matched,
        missingSkills: sc.missing,
        additionalSkills: sc.additional,
        experienceComparison: {
          requiredYears: createdJob.minExperienceYears,
          actualYears: sc.years,
          assessment:
            sc.years >= createdJob.minExperienceYears
              ? `Meets/exceeds the ${createdJob.minExperienceYears}-year minimum with ${sc.years} years of experience.`
              : `${sc.years} years experience vs ${createdJob.minExperienceYears} years target.`,
        },
        suitabilityExplanation: sc.explanation,
        strengths: sc.strengths,
        weaknesses: sc.weaknesses,
        candidateImprovements: sc.improvements,
        extractedResumeData: parsedProfile,
        modelUsed: 'gemini-4-hydrogen',
        analyzedAt: new Date().toISOString(),
      };
      apps.unshift({
        application: {
          id: appId,
          jobId,
          candidateId: resId,
          resumeId: resId,
          source: 'recruiter_uploaded',
          stage: sc.stage,
          coverLetter: '',
          interviewAt: null,
          interviewType: null,
          interviewLocation: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        jobId,
        ownerUid: uid,
        recruiterUid: uid,
        candidate: cand,
        resumeId: resId,
        analysis,
        notes: [],
      });
    });

    saveUserResumes(uid, resumes);
    saveAllApps(apps);
    pushNotification(
      uid,
      'Sample Pipeline Loaded',
      `Created "${createdJob.title}" (${createdJob.jobCode}) with 3 screened candidates.`,
      'analysis',
      'recruiter-screening'
    );
    return { job: createdJob } as T;
  }

  if (pathname === '/api/recruiter/applications' && method === 'GET') {
    const jobIdParam = url.searchParams.get('jobId') || 'all';
    const stageParam = url.searchParams.get('stage') || 'all';
    const minScore = Number(url.searchParams.get('minScore') || 0);
    const search = (url.searchParams.get('search') || '').trim().toLowerCase();
    const sort = url.searchParams.get('sort') || 'score_desc';

    const allJobs = getAllJobs();
    const myJobIds = new Set(
      getCustomJobs()
        .filter((j) => j.recruiterUserId === userNumericId)
        .map((j) => j.id)
    );

    let list = getAllApps()
      .filter((a) => myJobIds.has(a.jobId) || a.recruiterUid === uid)
      .map((a) => hydrateAppRecord(a, allJobs));

    if (jobIdParam !== 'all')
      list = list.filter((a) => String(a.application.jobId) === jobIdParam);
    if (stageParam !== 'all')
      list = list.filter((a) => a.application.stage === stageParam);
    if (minScore > 0)
      list = list.filter((a) => (a.analysis?.matchScore ?? 0) >= minScore);
    if (search) {
      list = list.filter((a) =>
        `${a.candidate?.fullName || ''} ${a.candidate?.email || ''} ${a.job.title}`
          .toLowerCase()
          .includes(search)
      );
    }
    if (sort === 'score_asc') {
      list.sort(
        (a, b) => (a.analysis?.matchScore ?? 0) - (b.analysis?.matchScore ?? 0)
      );
    } else if (sort === 'newest') {
      list.sort((a, b) =>
        b.application.createdAt.localeCompare(a.application.createdAt)
      );
    } else {
      list.sort(
        (a, b) => (b.analysis?.matchScore ?? 0) - (a.analysis?.matchScore ?? 0)
      );
    }
    return { applications: list } as T;
  }

  const recAppPatch = pathname.match(/^\/api\/recruiter\/applications\/(\d+)$/);
  if (recAppPatch && method === 'PATCH') {
    const appId = Number(recAppPatch[1]);
    const body = parseJsonBody();
    const apps = getAllApps();
    const target = apps.find((a) => a.application.id === appId);
    if (!target) throw new Error('Application not found.');
    if (body.stage) target.application.stage = String(body.stage);
    if (body.interviewAt !== undefined)
      target.application.interviewAt = body.interviewAt
        ? String(body.interviewAt)
        : null;
    if (body.interviewType !== undefined)
      target.application.interviewType = body.interviewType
        ? String(body.interviewType)
        : null;
    if (body.interviewLocation !== undefined)
      target.application.interviewLocation = body.interviewLocation
        ? String(body.interviewLocation)
        : null;
    target.application.updatedAt = new Date().toISOString();
    saveAllApps(apps);
    return { application: target.application } as T;
  }

  const recAppReanalyze = pathname.match(
    /^\/api\/recruiter\/applications\/(\d+)\/reanalyze$/
  );
  if (recAppReanalyze && method === 'POST') {
    const appId = Number(recAppReanalyze[1]);
    const apps = getAllApps();
    const target = apps.find((a) => a.application.id === appId);
    if (!target) throw new Error('Application not found.');
    const job =
      getAllJobs().find((j) => j.id === target.jobId) || SHOWCASE_JOBS[0];
    const res =
      getUserResumes(uid).find((r) => r.id === target.resumeId) ||
      getUserResumes(target.ownerUid).find((r) => r.id === target.resumeId);
    if (!res) throw new Error('Resume not found for re-analysis.');
    target.analysis = await runAIScreeningForResume(
      appId,
      job,
      res,
      res.parsedProfile
    );
    target.application.stage =
      target.application.stage === 'new'
        ? 'screening'
        : target.application.stage;
    target.application.updatedAt = new Date().toISOString();
    saveAllApps(apps);
    return { analysis: target.analysis } as T;
  }

  const recAppNote = pathname.match(
    /^\/api\/recruiter\/applications\/(\d+)\/notes$/
  );
  if (recAppNote && method === 'POST') {
    const appId = Number(recAppNote[1]);
    const body = parseJsonBody();
    const apps = getAllApps();
    const target = apps.find((a) => a.application.id === appId);
    if (!target) throw new Error('Application not found.');
    target.notes.unshift({
      id: Date.now(),
      note: String(body.note || '').trim(),
      createdAt: new Date().toISOString(),
      authorName: activeMeta?.fullName || 'Recruiter',
    });
    saveAllApps(apps);
    return { notes: target.notes } as T;
  }

  if (pathname === '/api/recruiter/analytics' && method === 'GET') {
    const myJobs = getCustomJobs().filter(
      (j) => j.recruiterUserId === userNumericId
    );
    const myJobIds = new Set(myJobs.map((j) => j.id));
    const apps = getAllApps().filter(
      (a) => myJobIds.has(a.jobId) || a.recruiterUid === uid
    );
    const scores = apps
      .map((a) => a.analysis?.matchScore)
      .filter((s): s is number => typeof s === 'number');
    const avgMatchScore =
      scores.length > 0
        ? Math.round(scores.reduce((s, x) => s + x, 0) / scores.length)
        : 0;
    const shortlisted = apps.filter((a) =>
      ['shortlisted', 'interview', 'offer'].includes(a.application.stage)
    ).length;
    const interviewsScheduled = apps.filter((a) =>
      Boolean(a.application.interviewAt)
    ).length;

    const stageNames = [
      'new',
      'screening',
      'shortlisted',
      'interview',
      'offer',
      'rejected',
    ];
    const stageCounts = stageNames.map((stage) => ({
      stage,
      count: apps.filter((a) => a.application.stage === stage).length,
    }));

    const scoreBuckets = [
      { label: '80-100%', count: scores.filter((s) => s >= 80).length },
      { label: '60-79%', count: scores.filter((s) => s >= 60 && s < 80).length },
      { label: '40-59%', count: scores.filter((s) => s >= 40 && s < 60).length },
      { label: '0-39%', count: scores.filter((s) => s < 40).length },
    ];

    const skillCounts = new Map<string, number>();
    apps.forEach((a) => {
      (a.analysis?.matchedSkills || []).forEach((sk) => {
        skillCounts.set(sk, (skillCounts.get(sk) || 0) + 1);
      });
    });
    const topSkills = Array.from(skillCounts.entries())
      .map(([skill, count]) => ({ skill, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    const perJobStats = myJobs.map((j) => {
      const jApps = apps.filter((a) => a.jobId === j.id);
      const jScores = jApps
        .map((a) => a.analysis?.matchScore)
        .filter((s): s is number => typeof s === 'number');
      return {
        jobId: j.id,
        jobCode: j.jobCode,
        title: j.title,
        status: j.status,
        applicants: jApps.length,
        avgScore:
          jScores.length > 0
            ? Math.round(jScores.reduce((s, x) => s + x, 0) / jScores.length)
            : 0,
        shortlisted: jApps.filter((a) =>
          ['shortlisted', 'interview', 'offer'].includes(a.application.stage)
        ).length,
      };
    });

    const analytics: AnalyticsData = {
      summary: {
        totalJobs: myJobs.length,
        openJobs: myJobs.filter((j) => j.status === 'open').length,
        totalApplicants: apps.length,
        avgMatchScore,
        shortlistedRate:
          apps.length > 0 ? Math.round((shortlisted / apps.length) * 100) : 0,
        interviewsScheduled,
      },
      stageCounts,
      scoreBuckets,
      topSkills,
      perJobStats,
    };
    return analytics as T;
  }

  const appDetailMatch = pathname.match(/^\/api\/applications\/(\d+)$/);
  if (appDetailMatch && method === 'GET') {
    const appId = Number(appDetailMatch[1]);
    const target = getAllApps().find((a) => a.application.id === appId);
    if (!target) throw new Error('Application not found.');
    return hydrateAppRecord(target, getAllJobs()) as T;
  }

  // --- Resumes ---
  if (pathname === '/api/resumes' && method === 'GET') {
    const resumes = getUserResumes(uid);
    return { resumes } as T;
  }

  if (pathname === '/api/resumes/upload' && method === 'POST') {
    const fd = options.body instanceof FormData ? options.body : null;
    const files = fd
      ? fd.getAll('files').filter((f): f is File => f instanceof File)
      : [];
    const jobIdVal = fd?.get('jobId') ? Number(fd.get('jobId')) : null;
    const existing = getUserResumes(uid);
    const uploaded: Array<Record<string, unknown>> = [];
    let pendingCount = 0;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (i > 0) {
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      const { text, base64Pdf, mimeType } = await readFileAsBase64AndText(file);
      const id = Date.now() + i;
      const fallbackName = file.name
        .replace(/\.(pdf|docx|txt)$/i, '')
        .replace(/[_-]+/g, ' ')
        .trim();

      if (jobIdVal && activeMeta?.role === 'recruiter') {
        const job = getAllJobs().find((j) => j.id === jobIdVal);
        if (!job) throw new Error('Target job posting not found.');

        let aiResult: ScreeningAnalysisResult | null = null;
        try {
          aiResult = await analyzeResumeAgainstJobWithAI(
            text,
            null,
            {
              id: job.id,
              jobCode: job.jobCode,
              title: job.title,
              description: job.description,
              requiredSkills: job.requiredSkills || [],
              preferredSkills: job.preferredSkills || [],
              minExperienceYears: job.minExperienceYears,
              educationRequirement: job.educationRequirement,
              location: job.location,
              employmentType: job.employmentType,
            },
            base64Pdf || undefined
          );
        } catch (aiErr) {
          if (!isTransientAIScreenerError(aiErr)) {
            throw aiErr;
          }
          pendingCount++;
        }

        const parsedProfile = aiResult?.extractedResumeData || null;
        const candName =
          parsedProfile?.candidateName || fallbackName || 'Candidate';
        const candEmail =
          parsedProfile?.email ||
          `${candName.toLowerCase().replace(/[^a-z0-9]/g, '.')}@candidate.local`;

        const item: StoredResume = {
          id,
          candidateId: id,
          jobId: jobIdVal,
          title: file.name,
          fileName: file.name,
          mimeType,
          fileSize: file.size,
          parsedProfile,
          isPrimary: true,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          ownerUid: uid,
          extractedText: text || parsedProfile?.summary || candName,
          base64Pdf,
          candidateName: candName,
          candidateEmail: candEmail,
          jobTitle: job.title,
          jobCode: job.jobCode,
        };
        existing.unshift(item);

        const appId = Date.now() + i + 500;
        const cand: CandidateProfile = {
          id,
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
          linkedinUrl: '',
          portfolioUrl: '',
        };
        const analysis = aiResult
          ? toStoredAnalysis(appId, jobIdVal, id, aiResult)
          : null;
        item.applicationId = appId;
        item.matchScore = analysis?.matchScore ?? null;
        item.stage = aiResult ? 'screening' : 'new';

        const apps = getAllApps();
        apps.unshift({
          application: {
            id: appId,
            jobId: jobIdVal,
            candidateId: id,
            resumeId: id,
            source: 'recruiter_uploaded',
            stage: aiResult ? 'screening' : 'new',
            coverLetter: '',
            interviewAt: null,
            interviewType: null,
            interviewLocation: null,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
          jobId: jobIdVal,
          ownerUid: uid,
          recruiterUid: uid,
          candidate: cand,
          resumeId: id,
          analysis,
          notes: [],
        });
        saveAllApps(apps);
        uploaded.push({
          resumeId: id,
          applicationId: appId,
          candidateName: candName,
          matchScore: analysis?.matchScore ?? null,
          aiScreened: Boolean(aiResult),
        });
      } else {
        let parsedProfile: ParsedResumeProfile | null = null;
        try {
          parsedProfile = await extractResumeProfileWithAI(
            text,
            file.name,
            base64Pdf || undefined
          );
        } catch (aiErr) {
          if (!isTransientAIScreenerError(aiErr)) {
            throw aiErr;
          }
          pendingCount++;
        }

        const item: StoredResume = {
          id,
          candidateId: userNumericId,
          jobId: jobIdVal,
          title: file.name.replace(/\.[^/.]+$/, ''),
          fileName: file.name,
          mimeType,
          fileSize: file.size,
          parsedProfile,
          isPrimary: existing.length === 0 && i === 0,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          ownerUid: uid,
          extractedText: text || parsedProfile?.summary || file.name,
          base64Pdf,
        };
        existing.unshift(item);
        uploaded.push(item as unknown as Record<string, unknown>);
      }
    }

    saveUserResumes(uid, existing);
    return {
      uploaded,
      warning:
        pendingCount > 0
          ? `${pendingCount} resume(s) were saved, but AI screening is temporarily busy due to high demand. You can run AI analysis manually from the row.`
          : undefined,
    } as T;
  }

  const resumePreviewMatch = pathname.match(
    /^\/api\/resumes\/(\d+)\/preview$/
  );
  if (resumePreviewMatch && method === 'GET') {
    const resumeId = Number(resumePreviewMatch[1]);
    const res = getUserResumes(uid).find((r) => r.id === resumeId);
    if (!res) throw new Error('Resume not found.');
    return {
      id: res.id,
      title: res.title,
      fileName: res.fileName,
      mimeType: res.mimeType,
      fileSize: res.fileSize,
      extractedText: res.extractedText,
      parsedProfile: res.parsedProfile,
      base64Pdf: res.base64Pdf,
    } as T;
  }

  const resumeUpdateMatch = pathname.match(/^\/api\/resumes\/(\d+)$/);
  if (resumeUpdateMatch && method === 'PUT') {
    const resumeId = Number(resumeUpdateMatch[1]);
    const resumes = getUserResumes(uid);
    const target = resumes.find((r) => r.id === resumeId);
    if (!target) throw new Error('Resume not found.');
    let reanalyzedCount = 0;

    if (options.body instanceof FormData) {
      const file = options.body.get('file');
      if (file instanceof File) {
        const { text, base64Pdf, mimeType } = await readFileAsBase64AndText(file);
        target.fileName = file.name;
        target.fileSize = file.size;
        target.mimeType = mimeType;
        target.extractedText = text;
        target.base64Pdf = base64Pdf;
        target.parsedProfile = await extractResumeProfileWithAI(
          text,
          file.name,
          base64Pdf || undefined
        );
        target.updatedAt = new Date().toISOString();

        const apps = getAllApps();
        const allJobs = getAllJobs();
        for (const a of apps) {
          if (a.resumeId === resumeId) {
            const job = allJobs.find((j) => j.id === a.jobId);
            if (job) {
              a.analysis = await runAIScreeningForResume(
                a.application.id,
                job,
                target,
                target.parsedProfile
              );
              reanalyzedCount++;
            }
          }
        }
        saveAllApps(apps);
      }
    } else {
      const body = parseJsonBody();
      if (body.isPrimary) {
        resumes.forEach((r) => {
          r.isPrimary = r.id === resumeId;
        });
      }
    }
    saveUserResumes(uid, resumes);
    return { resume: target, reanalyzedCount } as T;
  }

  if (resumeUpdateMatch && method === 'DELETE') {
    const resumeId = Number(resumeUpdateMatch[1]);
    saveUserResumes(
      uid,
      getUserResumes(uid).filter((r) => r.id !== resumeId)
    );
    return { deleted: true } as T;
  }

  // --- Notifications ---
  if (pathname === '/api/notifications' && method === 'GET') {
    return { notifications: getNotifications(uid) } as T;
  }

  if (pathname === '/api/notifications/read-all' && method === 'POST') {
    const list = getNotifications(uid).map((n) => ({ ...n, isRead: true }));
    writeJson(`${NOTIFS_PREFIX}${uid}`, list);
    return { ok: true } as T;
  }

  const notifReadMatch = pathname.match(/^\/api\/notifications\/(\d+)\/read$/);
  if (notifReadMatch && method === 'PATCH') {
    const id = Number(notifReadMatch[1]);
    const list = getNotifications(uid).map((n) =>
      n.id === id ? { ...n, isRead: true } : n
    );
    writeJson(`${NOTIFS_PREFIX}${uid}`, list);
    return { ok: true } as T;
  }

  throw new Error(`Endpoint ${pathname} is unavailable offline.`);
}

export function getLocalResumeDownloadBlob(resumeId: number): Blob | null {
  const uid = getActiveUserMeta()?.uid || 'guest';
  const res = getUserResumes(uid).find((r) => r.id === resumeId);
  if (!res) return null;
  if (res.base64Pdf) {
    const byteChars = atob(res.base64Pdf);
    const byteNumbers = new Array(byteChars.length);
    for (let i = 0; i < byteChars.length; i++) {
      byteNumbers[i] = byteChars.charCodeAt(i);
    }
    return new Blob([new Uint8Array(byteNumbers)], { type: 'application/pdf' });
  }
  return new Blob([res.extractedText || res.fileName], {
    type: 'text/plain;charset=utf-8',
  });
}
