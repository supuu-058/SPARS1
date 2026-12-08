import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  applications,
  candidates,
  companies,
  jobs,
  notifications,
  recruiterNotes,
  resumeAnalysis,
  resumes,
  users,
} from '../db/schema.ts';
import { createSimplePdfBuffer } from './resume-parser.ts';

let seedPromise: Promise<void> | null = null;

const SHOWCASE_JOBS_IN = [
  {
    jobCode: 'MT-1041',
    companyKey: 'indusgrid',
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
  },
  {
    jobCode: 'MT-1042',
    companyKey: 'indusgrid',
    title: 'Cloud Infrastructure Architect',
    department: 'Platform Reliability',
    description:
      'Design multi-region Kubernetes clusters, automated failover pipelines, and zero-trust service meshes supporting 99.99% enterprise SLAs across Mumbai and Hyderabad availability zones. Mentor senior SREs and partner with RBI-compliant security leads.',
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
  },
  {
    jobCode: 'MT-1043',
    companyKey: 'indusgrid',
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
  },
  {
    jobCode: 'MT-2018',
    companyKey: 'prana',
    title: 'Lead Machine Learning Engineer',
    department: 'Clinical Intelligence',
    description:
      'Build and deploy transparent clinical NLP and predictive risk models using Python, PyTorch, and structured medical ontologies for Indian hospital networks. Ensure rigorous model calibration, bias auditing, and ABDM-compliant inference pipelines.',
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
  },
  {
    jobCode: 'MT-2019',
    companyKey: 'prana',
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
  },
  {
    jobCode: 'MT-2020',
    companyKey: 'prana',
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
  },
] as const;

export async function ensurePublicSampleData(): Promise<void> {
  if (seedPromise) return seedPromise;
  seedPromise = (async () => {
    try {
      const existingJobs = await db
        .select({
          id: jobs.id,
          jobCode: jobs.jobCode,
          salaryCurrency: jobs.salaryCurrency,
        })
        .from(jobs)
        .limit(10);

      // Migrate previously seeded USD showcase data to India/INR if present
      if (existingJobs.length > 0) {
        const hasLegacyShowcaseUsd = existingJobs.some(
          (j) => j.salaryCurrency === 'USD' && j.jobCode.startsWith('MT-')
        );
        if (hasLegacyShowcaseUsd) {
          await db
            .update(users)
            .set({ fullName: 'Ananya Deshmukh', location: 'Bengaluru, Karnataka' })
            .where(eq(users.uid, 'showcase_recruiter_northbridge'));
          await db
            .update(users)
            .set({ fullName: 'Rohan Kulkarni', location: 'Hyderabad, Telangana' })
            .where(eq(users.uid, 'showcase_recruiter_kestrel'));

          const [nbOwner] = await db
            .select()
            .from(users)
            .where(eq(users.uid, 'showcase_recruiter_northbridge'))
            .limit(1);
          if (nbOwner) {
            await db
              .update(companies)
              .set({
                name: 'IndusGrid Systems',
                website: 'https://indusgridsystems.in',
                headquarters: 'Bengaluru, Karnataka',
                description:
                  'IndusGrid Systems builds resilient distributed telemetry and developer infrastructure for regulated Indian financial and logistics enterprises.',
                logoInitials: 'IG',
              })
              .where(eq(companies.ownerUserId, nbOwner.id));
          }

          const [khOwner] = await db
            .select()
            .from(users)
            .where(eq(users.uid, 'showcase_recruiter_kestrel'))
            .limit(1);
          if (khOwner) {
            await db
              .update(companies)
              .set({
                name: 'Prana Health Tech',
                website: 'https://pranahealth.in',
                headquarters: 'Hyderabad, Telangana',
                description:
                  'Prana Health Tech partners with leading Indian hospital networks to turn complex clinical records into real-time care coordination workflows.',
                logoInitials: 'PH',
              })
              .where(eq(companies.ownerUserId, khOwner.id));
          }

          for (const item of SHOWCASE_JOBS_IN) {
            await db
              .update(jobs)
              .set({
                description: item.description,
                educationRequirement: item.educationRequirement,
                salaryMin: item.salaryMin,
                salaryMax: item.salaryMax,
                salaryCurrency: 'INR',
                location: item.location,
              })
              .where(eq(jobs.jobCode, item.jobCode));
          }

          // Convert any remaining USD jobs to INR
          await db
            .update(jobs)
            .set({ salaryCurrency: 'INR' })
            .where(eq(jobs.salaryCurrency, 'USD'));
        }
        return;
      }

      // Create realistic showcase company owners (non-login showcase accounts)
      const [indusGridOwner] = await db
        .insert(users)
        .values({
          uid: 'showcase_recruiter_northbridge',
          email: 'talent@indusgridsystems.in',
          role: 'recruiter',
          fullName: 'Ananya Deshmukh',
          location: 'Bengaluru, Karnataka',
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: { fullName: 'Ananya Deshmukh', location: 'Bengaluru, Karnataka' },
        })
        .returning();

      const [pranaOwner] = await db
        .insert(users)
        .values({
          uid: 'showcase_recruiter_kestrel',
          email: 'hiring@pranahealth.in',
          role: 'recruiter',
          fullName: 'Rohan Kulkarni',
          location: 'Hyderabad, Telangana',
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: { fullName: 'Rohan Kulkarni', location: 'Hyderabad, Telangana' },
        })
        .returning();

      const [indusGrid] = await db
        .insert(companies)
        .values({
          ownerUserId: indusGridOwner.id,
          name: 'IndusGrid Systems',
          industry: 'Enterprise Cloud & FinTech Infrastructure',
          size: '250-500 employees',
          website: 'https://indusgridsystems.in',
          headquarters: 'Bengaluru, Karnataka',
          description:
            'IndusGrid Systems builds resilient distributed telemetry and developer infrastructure for regulated Indian financial and logistics enterprises.',
          logoInitials: 'IG',
        })
        .returning();

      const [prana] = await db
        .insert(companies)
        .values({
          ownerUserId: pranaOwner.id,
          name: 'Prana Health Tech',
          industry: 'Healthcare & Clinical Analytics',
          size: '100-250 employees',
          website: 'https://pranahealth.in',
          headquarters: 'Hyderabad, Telangana',
          description:
            'Prana Health Tech partners with leading Indian hospital networks to turn complex clinical records into real-time care coordination workflows.',
          logoInitials: 'PH',
        })
        .returning();

      await db
        .insert(jobs)
        .values(
          SHOWCASE_JOBS_IN.map((j) => ({
            jobCode: j.jobCode,
            companyId: j.companyKey === 'indusgrid' ? indusGrid.id : prana.id,
            recruiterUserId:
              j.companyKey === 'indusgrid' ? indusGridOwner.id : pranaOwner.id,
            title: j.title,
            department: j.department,
            description: j.description,
            requiredSkills: [...j.requiredSkills],
            preferredSkills: [...j.preferredSkills],
            minExperienceYears: j.minExperienceYears,
            educationRequirement: j.educationRequirement,
            salaryMin: j.salaryMin,
            salaryMax: j.salaryMax,
            salaryCurrency: j.salaryCurrency,
            location: j.location,
            workMode: j.workMode,
            employmentType: j.employmentType,
            status: j.status,
          }))
        )
        .onConflictDoNothing();
    } catch (error) {
      console.error('Sample data seeding error:', error);
      seedPromise = null;
    }
  })();
  return seedPromise;
}

export async function seedSamplePipelineForRecruiter(
  recruiterUserId: number,
  companyId: number
) {
  const randomCode = `MT-${Math.floor(3000 + Math.random() * 6000)}`;
  const [createdJob] = await db
    .insert(jobs)
    .values({
      jobCode: randomCode,
      companyId,
      recruiterUserId,
      title: 'Senior Full-Stack Engineer (Sample Pipeline)',
      department: 'Product Engineering',
      description:
        'Build scalable web applications and AI-assisted enterprise workflows using TypeScript, React, Node.js, and PostgreSQL. Own end-to-end architecture, API design, automated testing, and mentoring across our Bengaluru engineering hub.',
      requiredSkills: ['TypeScript', 'React', 'Node.js', 'PostgreSQL', 'REST APIs'],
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
    })
    .returning();

  const sampleApplicants = [
    {
      name: 'Vikramaditya Rao',
      email: 'vikramaditya.rao.sample@example.in',
      location: 'Bengaluru, Karnataka',
      years: 7,
      education: 'M.Tech Computer Science, IIT Bombay',
      skills: ['TypeScript', 'React', 'Node.js', 'PostgreSQL', 'Docker', 'AWS', 'GraphQL'],
      summary:
        'Staff-track Full-Stack Engineer with 7 years building high-throughput TypeScript and PostgreSQL SaaS platforms in Bengaluru.',
      stage: 'shortlisted',
      reqScore: 96,
      prefScore: 90,
      expScore: 95,
      eduScore: 98,
      matched: ['TypeScript', 'React', 'Node.js', 'PostgreSQL', 'REST APIs', 'Docker', 'AWS', 'GraphQL'],
      missing: ['System Design'],
      additional: ['Redis', 'Terraform', 'Playwright'],
      explanation:
        'Strong alignment across all five required full-stack skills and seven years of production SaaS architecture leadership. Exceeds the 5-year minimum experience threshold with proven PostgreSQL optimization.',
      strengths: [
        '7 years of hands-on TypeScript, React, and Node.js leadership',
        'Deep PostgreSQL query tuning and schema design expertise',
        'Production experience with Docker, AWS, and GraphQL APIs',
      ],
      weaknesses: [
        'System design documentation standards not explicitly detailed in resume',
      ],
      improvements: [
        'Include concrete architecture decision records (ADRs) or throughput benchmarks',
        'Highlight cross-team mentoring outcomes',
      ],
    },
    {
      name: 'Sneha Iyer',
      email: 'sneha.iyer.sample@example.in',
      location: 'Pune, Maharashtra',
      years: 4,
      education: 'B.Tech Software Engineering, NIT Trichy',
      skills: ['TypeScript', 'React', 'Node.js', 'MongoDB', 'Docker'],
      summary:
        'Full-stack developer focused on React design systems and Node.js microservices.',
      stage: 'screening',
      reqScore: 78,
      prefScore: 55,
      expScore: 76,
      eduScore: 88,
      matched: ['TypeScript', 'React', 'Node.js', 'REST APIs', 'Docker'],
      missing: ['PostgreSQL', 'AWS', 'GraphQL'],
      additional: ['MongoDB', 'Next.js', 'Tailwind CSS'],
      explanation:
        'Solid frontend and Node.js foundation with 4 years of production experience, slightly below the 5-year target and lacking explicit PostgreSQL depth.',
      strengths: [
        'Strong React and TypeScript component engineering background',
        'Experience shipping REST APIs and containerized services with Docker',
      ],
      weaknesses: [
        '4 years experience vs. 5 years minimum requirement',
        'Primary database experience is MongoDB rather than PostgreSQL',
      ],
      improvements: [
        'Add relational database modeling and SQL performance tuning projects',
        'Highlight cloud deployment experience on AWS or GCP',
      ],
    },
    {
      name: 'Priya Nair',
      email: 'priya.nair.sample@example.in',
      location: 'Kochi, Kerala',
      years: 3,
      education: 'B.Tech Information Technology, CUSAT',
      skills: ['Python', 'SQL', 'React', 'FastAPI'],
      summary:
        'Backend-leaning engineer experienced in Python APIs, SQL analytics, and internal React tools.',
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
      strengths: [
        'Strong API fundamentals with FastAPI and relational SQL',
        'Experience building internal React operational tools',
      ],
      weaknesses: [
        'Limited production TypeScript and Node.js backend ownership',
        '3 years total experience compared to 5+ years required',
      ],
      improvements: [
        'Demonstrate end-to-end TypeScript + Node.js service delivery',
        'Gain exposure to cloud infrastructure and container orchestration',
      ],
    },
  ];

  for (const appData of sampleApplicants) {
    const [cand] = await db
      .insert(candidates)
      .values({
        userId: null,
        fullName: appData.name,
        email: appData.email,
        headline: `${appData.years}+ Years Software Engineer`,
        location: appData.location,
        yearsExperience: appData.years,
        highestEducation: appData.education,
        skills: appData.skills,
        summary: appData.summary,
      })
      .returning();

    const resumeLines = [
      `${appData.name} - ${appData.location}`,
      `Email: ${appData.email}`,
      `Education: ${appData.education}`,
      `Experience: ${appData.years} years`,
      `Summary: ${appData.summary}`,
      `Technical Skills: ${appData.skills.join(', ')}`,
    ];
    const pdfBuf = createSimplePdfBuffer(`${appData.name} — Resume`, resumeLines);
    const extractedText = resumeLines.join('\n');
    const parsedProfile = {
      candidateName: appData.name,
      email: appData.email,
      phone: '',
      location: appData.location,
      summary: appData.summary,
      totalExperienceYears: appData.years,
      skills: appData.skills,
      education: [{ degree: appData.education, institution: '', year: '' }],
      certifications: [],
      workHistory: [
        {
          title: 'Software Engineer',
          company: 'Bharat Enterprise Tech Pvt. Ltd.',
          duration: `${appData.years} years`,
          highlights: [appData.summary],
        },
      ],
    };

    const [resRow] = await db
      .insert(resumes)
      .values({
        candidateId: cand.id,
        uploadedByUserId: recruiterUserId,
        jobId: createdJob.id,
        title: `${appData.name} Resume.pdf`,
        fileName: `${appData.name.toLowerCase().replace(/\s+/g, '_')}_resume.pdf`,
        mimeType: 'application/pdf',
        fileSize: pdfBuf.length,
        fileContentBase64: pdfBuf.toString('base64'),
        extractedText,
        parsedProfile,
        isPrimary: true,
      })
      .returning();

    const [application] = await db
      .insert(applications)
      .values({
        jobId: createdJob.id,
        candidateId: cand.id,
        resumeId: resRow.id,
        source: 'recruiter_uploaded',
        stage: appData.stage,
      })
      .returning();

    const matchScore = Math.round(
      appData.reqScore * 0.45 +
        appData.prefScore * 0.2 +
        appData.expScore * 0.25 +
        appData.eduScore * 0.1
    );

    await db.insert(resumeAnalysis).values({
      applicationId: application.id,
      jobId: createdJob.id,
      resumeId: resRow.id,
      matchScore,
      scoreBreakdown: {
        requiredSkillsScore: appData.reqScore,
        preferredSkillsScore: appData.prefScore,
        experienceScore: appData.expScore,
        educationScore: appData.eduScore,
        weights: {
          requiredSkills: 0.45,
          preferredSkills: 0.2,
          experience: 0.25,
          education: 0.1,
        },
        formulaSummary: `(${appData.reqScore}% × 45%) + (${appData.prefScore}% × 20%) + (${appData.expScore}% × 25%) + (${appData.eduScore}% × 10%) = ${matchScore}%`,
      },
      matchedSkills: appData.matched,
      missingSkills: appData.missing,
      additionalSkills: appData.additional,
      experienceComparison: {
        requiredYears: createdJob.minExperienceYears,
        actualYears: appData.years,
        assessment:
          appData.years >= createdJob.minExperienceYears
            ? `Meets/exceeds the ${createdJob.minExperienceYears}-year minimum with ${appData.years} years of experience.`
            : `${appData.years} years experience vs ${createdJob.minExperienceYears} years target.`,
      },
      suitabilityExplanation: appData.explanation,
      strengths: appData.strengths,
      weaknesses: appData.weaknesses,
      candidateImprovements: appData.improvements,
      extractedResumeData: parsedProfile,
      modelUsed: 'gemini-4-hydrogen',
    });

    if (appData.stage === 'shortlisted') {
      await db.insert(recruiterNotes).values({
        applicationId: application.id,
        authorUserId: recruiterUserId,
        note: 'Strong PostgreSQL and TypeScript depth. Recommended for technical panel.',
      });
    }
  }

  await db.insert(notifications).values({
    userId: recruiterUserId,
    title: 'Sample Pipeline Loaded',
    message: `Created "${createdJob.title}" (${createdJob.jobCode}) with 3 screened candidate resumes.`,
    type: 'analysis',
    linkView: 'recruiter-screening',
  });

  return createdJob;
}
