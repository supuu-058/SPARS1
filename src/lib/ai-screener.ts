import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  ExperienceComparison,
  ParsedResumeProfile,
  ScoreBreakdown,
} from '../types.ts';

export function resolveGeminiApiKey(): string | undefined {
  const viteKey =
    typeof import.meta !== 'undefined' && import.meta.env
      ? import.meta.env.VITE_GEMINI_API_KEY
      : undefined;
  const nodeKey =
    typeof process !== 'undefined' && process.env
      ? process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY
      : undefined;
  return viteKey || nodeKey || undefined;
}

export function getGeminiClient(): GoogleGenAI {
  const apiKey = resolveGeminiApiKey();
  if (!apiKey) {
    throw new Error(
      'Gemini API key is not configured. Please set VITE_GEMINI_API_KEY (or GEMINI_API_KEY on the server) in your environment variables.'
    );
  }
  const isServer = typeof window === 'undefined';
  return new GoogleGenAI({
    apiKey,
    ...(isServer
      ? {
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        }
      : {}),
  });
}

const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.1-flash-lite';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractErrorDetails(err: unknown): { status?: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err || '');
  const statusProp =
    (err as { status?: number; code?: number })?.status ??
    (err as { code?: number })?.code;
  try {
    const parsed = JSON.parse(raw) as {
      error?: { code?: number; message?: string; status?: string };
    };
    if (parsed?.error) {
      return {
        status: parsed.error.code ?? statusProp,
        message: parsed.error.message || raw,
      };
    }
  } catch {
    // Raw message is not JSON
  }
  return {
    status: typeof statusProp === 'number' ? statusProp : undefined,
    message: raw,
  };
}

function isTransientError(err: unknown): boolean {
  const errName = (err as { name?: string })?.name;
  if (errName === 'AbortError' || errName === 'TimeoutError') return true;
  const { status, message } = extractErrorDetails(err);
  if (status && [429, 500, 502, 503, 504].includes(status)) return true;
  return /503|429|500|502|504|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|overloaded|try again|timeout|aborted|ECONNRESET|ETIMEDOUT|fetch failed/i.test(
    message
  );
}

export function isTransientAIScreenerError(err: unknown): boolean {
  const cause = (err as { cause?: unknown })?.cause;
  if (cause && isTransientError(cause)) return true;
  if (isTransientError(err)) return true;
  const msg = err instanceof Error ? err.message : String(err || '');
  return /temporarily|high demand|quota|rate limit|timeout|try again/i.test(msg);
}

export function formatAIScreenerError(err: unknown): string {
  const errName = (err as { name?: string })?.name;
  if (errName === 'AbortError' || errName === 'TimeoutError') {
    return 'AI screening service timed out due to high demand. Please try again in a few moments.';
  }
  const { status, message } = extractErrorDetails(err);
  if (status === 403 || /PERMISSION_DENIED|API_KEY_INVALID|API key/i.test(message)) {
    return 'Gemini API key is missing or unauthorized. Please check VITE_GEMINI_API_KEY (or GEMINI_API_KEY) in your environment settings.';
  }
  if (status === 429 || /RESOURCE_EXHAUSTED|rate limit|quota/i.test(message)) {
    return 'AI screening quota temporarily reached. Please wait a moment and try again.';
  }
  if (status === 503 || /UNAVAILABLE|high demand|overloaded/i.test(message)) {
    return 'AI screening service is temporarily experiencing high demand. Please try again in a few moments.';
  }
  return message || 'AI resume screening failed.';
}

function safeParseJsonResponse<T>(rawText: string): T {
  const trimmed = rawText.trim();
  const unwrapped = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(unwrapped || '{}') as T;
}

async function generateContentWithRetryAndFallback(
  ai: GoogleGenAI,
  params: {
    contents: Parameters<typeof ai.models.generateContent>[0]['contents'];
    config: Parameters<typeof ai.models.generateContent>[0]['config'];
  }
): Promise<{ text: string; modelUsed: string }> {
  const attempts: Array<{ model: string; delayMs: number }> = [
    { model: PRIMARY_MODEL, delayMs: 0 },
    { model: FALLBACK_MODEL, delayMs: 350 },
    { model: PRIMARY_MODEL, delayMs: 1200 },
    { model: FALLBACK_MODEL, delayMs: 2200 },
  ];

  let lastError: unknown;
  for (let i = 0; i < attempts.length; i++) {
    const { model, delayMs } = attempts[i];
    if (delayMs > 0) {
      const jitter = Math.floor(Math.random() * 250);
      await sleep(delayMs + jitter);
    }
    try {
      const baseConfig =
        model === PRIMARY_MODEL
          ? {
              ...params.config,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            }
          : params.config;

      const abortSignal =
        typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal
          ? AbortSignal.timeout(45000)
          : undefined;

      const response = await ai.models.generateContent({
        model,
        contents: params.contents,
        config: {
          ...baseConfig,
          ...(abortSignal ? { abortSignal } : {}),
        },
      });
      return {
        text: (response.text ?? '{}').trim(),
        modelUsed: model,
      };
    } catch (err) {
      lastError = err;
      const { status, message } = extractErrorDetails(err);
      const canRetry =
        isTransientError(err) || status === 404 || /NOT_FOUND/i.test(message);
      console.warn(
        `AI call failed on ${model} (attempt ${i + 1}/${attempts.length}):`,
        status || '',
        message.slice(0, 180)
      );
      if (!canRetry) {
        throw new Error(formatAIScreenerError(err), { cause: err });
      }
    }
  }

  throw new Error(formatAIScreenerError(lastError), { cause: lastError });
}

const PARSED_RESUME_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    candidateName: { type: Type.STRING },
    email: { type: Type.STRING },
    phone: { type: Type.STRING },
    location: { type: Type.STRING },
    summary: { type: Type.STRING },
    totalExperienceYears: { type: Type.NUMBER },
    skills: { type: Type.ARRAY, items: { type: Type.STRING } },
    education: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          degree: { type: Type.STRING },
          institution: { type: Type.STRING },
          year: { type: Type.STRING },
        },
        required: ['degree', 'institution', 'year'],
      },
    },
    certifications: { type: Type.ARRAY, items: { type: Type.STRING } },
    workHistory: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          company: { type: Type.STRING },
          duration: { type: Type.STRING },
          highlights: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['title', 'company', 'duration', 'highlights'],
      },
    },
  },
  required: [
    'candidateName',
    'email',
    'phone',
    'location',
    'summary',
    'totalExperienceYears',
    'skills',
    'education',
    'certifications',
    'workHistory',
  ],
};

export async function extractResumeProfileWithAI(
  resumeText: string,
  fileName: string,
  pdfBase64?: string
): Promise<ParsedResumeProfile> {
  const ai = getGeminiClient();

  const prompt = `Extract structured qualification and career details from the following resume (${fileName}).
Focus exclusively on job-related professional details: contact metadata, professional summary, technical and domain skills, total years of relevant professional experience, education, certifications, and work history.
If a field is missing from the resume, return an empty string, 0, or empty array as appropriate.`;

  const contents =
    (!resumeText || resumeText.trim().length < 50) && pdfBase64
      ? {
          parts: [
            {
              inlineData: {
                mimeType: 'application/pdf',
                data: pdfBase64,
              },
            },
            { text: prompt },
          ],
        }
      : `${prompt}\n\nRESUME TEXT:\n${resumeText.slice(0, 28000)}`;

  const { text: rawText } = await generateContentWithRetryAndFallback(ai, {
    contents,
    config: {
      systemInstruction:
        'You are a precise resume parser for an enterprise talent platform. Extract factual career information accurately without hallucinating details not present in the resume.',
      responseMimeType: 'application/json',
      responseSchema: PARSED_RESUME_SCHEMA,
    },
  });

  const parsed = safeParseJsonResponse<ParsedResumeProfile>(rawText);
  return {
    candidateName: parsed.candidateName || '',
    email: parsed.email || '',
    phone: parsed.phone || '',
    location: parsed.location || '',
    summary: parsed.summary || '',
    totalExperienceYears: Number(parsed.totalExperienceYears) || 0,
    skills: Array.isArray(parsed.skills) ? parsed.skills : [],
    education: Array.isArray(parsed.education) ? parsed.education : [],
    certifications: Array.isArray(parsed.certifications)
      ? parsed.certifications
      : [],
    workHistory: Array.isArray(parsed.workHistory) ? parsed.workHistory : [],
  };
}

export interface JobForScreening {
  id: number;
  jobCode: string;
  title: string;
  description: string;
  requiredSkills: string[];
  preferredSkills: string[];
  minExperienceYears: number;
  educationRequirement: string;
  location: string;
  employmentType: string;
}

export interface ScreeningAnalysisResult {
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
}

const SCREENING_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    requiredSkillsScore: {
      type: Type.NUMBER,
      description: 'Score 0-100 based on coverage and depth of required skills.',
    },
    preferredSkillsScore: {
      type: Type.NUMBER,
      description: 'Score 0-100 based on coverage of preferred/nice-to-have skills.',
    },
    experienceScore: {
      type: Type.NUMBER,
      description:
        'Score 0-100 comparing required years and relevance of work experience.',
    },
    educationScore: {
      type: Type.NUMBER,
      description:
        'Score 0-100 comparing education & certifications against role requirements.',
    },
    matchedSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
    missingSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
    additionalSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
    experienceComparison: {
      type: Type.OBJECT,
      properties: {
        requiredYears: { type: Type.NUMBER },
        actualYears: { type: Type.NUMBER },
        assessment: { type: Type.STRING },
      },
      required: ['requiredYears', 'actualYears', 'assessment'],
    },
    suitabilityExplanation: { type: Type.STRING },
    strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
    weaknesses: { type: Type.ARRAY, items: { type: Type.STRING } },
    candidateImprovements: { type: Type.ARRAY, items: { type: Type.STRING } },
    extractedResumeData: PARSED_RESUME_SCHEMA,
  },
  required: [
    'requiredSkillsScore',
    'preferredSkillsScore',
    'experienceScore',
    'educationScore',
    'matchedSkills',
    'missingSkills',
    'additionalSkills',
    'experienceComparison',
    'suitabilityExplanation',
    'strengths',
    'weaknesses',
    'candidateImprovements',
    'extractedResumeData',
  ],
};

function clampScore(value: number): number {
  const num = Number.isFinite(value) ? value : 0;
  return Math.max(0, Math.min(100, Math.round(num)));
}

export async function analyzeResumeAgainstJobWithAI(
  resumeText: string,
  existingProfile: ParsedResumeProfile | null,
  job: JobForScreening,
  pdfBase64?: string
): Promise<ScreeningAnalysisResult> {
  const ai = getGeminiClient();

  const jobContext = `
JOB POSTING (${job.jobCode}):
Title: ${job.title}
Location & Type: ${job.location} (${job.employmentType})
Minimum Experience Required: ${job.minExperienceYears} years
Education Requirement: ${job.educationRequirement}
Required Skills: ${job.requiredSkills.join(', ') || 'None specified'}
Preferred Skills: ${job.preferredSkills.join(', ') || 'None specified'}
Description:
${job.description}
`;

  const resumeContext = existingProfile
    ? `RESUME TEXT:\n${resumeText.slice(0, 22000)}\n\nPRE-EXTRACTED STRUCTURED SUMMARY:\n${JSON.stringify(existingProfile)}`
    : `RESUME TEXT:\n${resumeText.slice(0, 26000)}`;

  const prompt = `Evaluate how well this candidate's resume matches the job posting below.
Provide an objective, transparent, qualification-based screening assessment.

Scoring Rubric (0-100 for each dimension):
1. requiredSkillsScore (Weight 45%): How completely the candidate demonstrates the required skills in real work/projects.
2. preferredSkillsScore (Weight 20%): How many preferred skills are demonstrated (if no preferred skills listed, score based on complementary technical/domain depth).
3. experienceScore (Weight 25%): Alignment of total years and role seniority/scope against the ${job.minExperienceYears}+ years requirement.
4. educationScore (Weight 10%): Alignment with "${job.educationRequirement}" (recognizing Indian degrees such as B.Tech, B.E., M.Tech, MCA, BCA, B.Sc, M.Sc, and MBA as equivalent where applicable) and relevant certifications.

Also provide:
- matchedSkills: skills from required/preferred lists clearly evidenced in the resume
- missingSkills: required or preferred skills missing or insufficiently evidenced
- additionalSkills: valuable extra skills the candidate brings
- suitabilityExplanation: 2-4 crisp, evidence-based sentences explaining suitability to support human hiring review
- strengths: 3-5 specific strengths grounded in resume evidence
- weaknesses: 2-4 specific gaps or risks relative to the job requirements
- candidateImprovements: 3-4 actionable recommendations for the candidate to improve compatibility with this role

${jobContext}
${resumeContext}`;

  const contents =
    (!resumeText || resumeText.trim().length < 50) && pdfBase64
      ? {
          parts: [
            {
              inlineData: {
                mimeType: 'application/pdf',
                data: pdfBase64,
              },
            },
            { text: prompt },
          ],
        }
      : prompt;

  const { text: rawText, modelUsed } = await generateContentWithRetryAndFallback(ai, {
    contents,
    config: {
      systemInstruction:
        'You are an objective, fair recruitment screening analyst. Evaluate ONLY job-related qualifications: skills, experience depth, education, and certifications. NEVER infer, reference, or weigh protected personal characteristics such as age, gender, race, ethnicity, religion, nationality, marital status, or disability. Output is decision-support for human recruiters.',
      responseMimeType: 'application/json',
      responseSchema: SCREENING_SCHEMA,
    },
  });

  const parsed = safeParseJsonResponse<{
    requiredSkillsScore: number;
    preferredSkillsScore: number;
    experienceScore: number;
    educationScore: number;
    matchedSkills: string[];
    missingSkills: string[];
    additionalSkills: string[];
    experienceComparison: ExperienceComparison;
    suitabilityExplanation: string;
    strengths: string[];
    weaknesses: string[];
    candidateImprovements: string[];
    extractedResumeData: ParsedResumeProfile;
  }>(rawText);

  const reqScore = clampScore(parsed.requiredSkillsScore);
  const prefScore = clampScore(parsed.preferredSkillsScore);
  const expScore = clampScore(parsed.experienceScore);
  const eduScore = clampScore(parsed.educationScore);

  const weights = {
    requiredSkills: 0.45,
    preferredSkills: 0.2,
    experience: 0.25,
    education: 0.1,
  };

  const matchScore = clampScore(
    reqScore * weights.requiredSkills +
      prefScore * weights.preferredSkills +
      expScore * weights.experience +
      eduScore * weights.education
  );

  const scoreBreakdown: ScoreBreakdown = {
    requiredSkillsScore: reqScore,
    preferredSkillsScore: prefScore,
    experienceScore: expScore,
    educationScore: eduScore,
    weights,
    formulaSummary: `(${reqScore}% × 45%) + (${prefScore}% × 20%) + (${expScore}% × 25%) + (${eduScore}% × 10%) = ${matchScore}%`,
  };

  const rawExtracted = parsed.extractedResumeData;
  const extractedResumeData: ParsedResumeProfile = {
    candidateName: rawExtracted?.candidateName || '',
    email: rawExtracted?.email || '',
    phone: rawExtracted?.phone || '',
    location: rawExtracted?.location || '',
    summary: rawExtracted?.summary || '',
    totalExperienceYears: Number(rawExtracted?.totalExperienceYears) || 0,
    skills: Array.isArray(rawExtracted?.skills) ? rawExtracted.skills : [],
    education: Array.isArray(rawExtracted?.education) ? rawExtracted.education : [],
    certifications: Array.isArray(rawExtracted?.certifications)
      ? rawExtracted.certifications
      : [],
    workHistory: Array.isArray(rawExtracted?.workHistory)
      ? rawExtracted.workHistory
      : [],
  };

  return {
    matchScore,
    scoreBreakdown,
    matchedSkills: Array.isArray(parsed.matchedSkills) ? parsed.matchedSkills : [],
    missingSkills: Array.isArray(parsed.missingSkills) ? parsed.missingSkills : [],
    additionalSkills: Array.isArray(parsed.additionalSkills)
      ? parsed.additionalSkills
      : [],
    experienceComparison: {
      requiredYears: job.minExperienceYears,
      actualYears:
        Number(parsed.experienceComparison?.actualYears) ||
        extractedResumeData.totalExperienceYears ||
        0,
      assessment:
        parsed.experienceComparison?.assessment ||
        'Experience assessed against role seniority.',
    },
    suitabilityExplanation:
      parsed.suitabilityExplanation || 'Qualification screening completed.',
    strengths: Array.isArray(parsed.strengths) ? parsed.strengths : [],
    weaknesses: Array.isArray(parsed.weaknesses) ? parsed.weaknesses : [],
    candidateImprovements: Array.isArray(parsed.candidateImprovements)
      ? parsed.candidateImprovements
      : [],
    extractedResumeData,
    modelUsed,
  };
}
