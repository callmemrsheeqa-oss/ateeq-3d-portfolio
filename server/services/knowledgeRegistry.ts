import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { INTEREST_DOMAINS } from '../../src/data/interests.ts';
import {
  DEFAULT_JOURNEY_MILESTONES,
  DEFAULT_LEARNING_ITEMS,
  EXPERIENCE_TIMELINE,
  PROFILE,
  SKILL_GROUPS,
  SOCIAL_LINKS,
} from '../../src/data/profile.ts';
import { PORTFOLIO_PROJECTS } from '../../src/data/projects.ts';
import semesterProgressHtml from '../../src/data/semesterProgress.ts';
import {
  TEACHING_METHODOLOGY,
  TEACHING_PROFILE,
  TEACHING_SUBJECTS,
} from '../../src/data/teaching.ts';

export type KnowledgeSourceMode = 'database+source' | 'source-only' | 'remote' | 'unavailable';
export type KnowledgeStatus = 'ready' | 'unavailable';

export interface PublicPageEntry {
  path: string;
  label: string;
  description: string;
}

export interface KnowledgeSourceBundle {
  profile: {
    name?: string | null;
    initials?: string | null;
    tagline?: string | null;
    rotatingRoles?: string[] | null;
    location?: string | null;
    coordinates?: string | null;
    email?: string | null;
    degree?: string | null;
    semester?: string | null;
    educationPeriod?: string | null;
    department?: string | null;
    university?: string | null;
    educationFocus?: string | null;
    philosophyQuote?: string | null;
    aboutStory?: string[] | null;
    principles?: Array<{ index?: string; title?: string; body?: string }> | null;
  } | null;
  settings: {
    siteTitle?: string | null;
    siteTagline?: string | null;
    muavinEnabled?: boolean | null;
    muavinSystemTone?: string | null;
    teachingHeadline?: string | null;
    teachingSummary?: string | null;
    teachingAudience?: string | null;
    teachingExperienceLabel?: string | null;
    teachingMode?: string | null;
    teachingLocation?: string | null;
  } | null;
  projects: Array<{
    slug: string;
    indexLabel?: string | null;
    title: string;
    shortTitle?: string | null;
    category: string;
    status: string;
    tagline: string;
    summary: string;
    problem?: string | null;
    approach?: string | null;
    mathematicalConnection?: string | null;
    notes?: string | null;
    techStack?: string[] | null;
    features?: string[] | null;
    githubUrl?: string | null;
    liveUrl?: string | null;
    featured?: boolean | null;
    published?: boolean | null;
  }>;
  skills: Array<{
    slug?: string | null;
    indexLabel?: string | null;
    domain: string;
    title: string;
    description: string;
    topics?: string[] | null;
    contextLabel?: string | null;
    published?: boolean | null;
  }>;
  educations: Array<{
    degree: string;
    institution: string;
    department?: string | null;
    location?: string | null;
    period: string;
    semesterOrGrade?: string | null;
    description: string;
    isPlaceholder?: boolean | null;
    published?: boolean | null;
  }>;
  experiences: Array<{
    indexLabel?: string | null;
    category: string;
    title: string;
    organization: string;
    period: string;
    location?: string | null;
    summary: string;
    highlights?: string[] | null;
    takeaway?: string | null;
    published?: boolean | null;
  }>;
  teachings: Array<{
    indexLabel?: string | null;
    level: string;
    title: string;
    focus: string;
    topics?: string[] | null;
    published?: boolean | null;
  }>;
  learningItems: Array<{
    indexLabel?: string | null;
    category: string;
    title: string;
    focus: string;
    resources?: string[] | null;
    status?: string | null;
    published?: boolean | null;
  }>;
  journeyMilestones: Array<{
    indexLabel?: string | null;
    period: string;
    phase: string;
    title: string;
    organization: string;
    location?: string | null;
    summary: string;
    tags?: string[] | null;
    published?: boolean | null;
  }>;
  awards: Array<{
    title: string;
    issuer: string;
    awardDate: string;
    description: string;
    verificationUrl?: string | null;
    published?: boolean | null;
  }>;
  certificates: Array<{
    title: string;
    issuer: string;
    issueDate: string;
    description: string;
    verificationUrl?: string | null;
    published?: boolean | null;
  }>;
  gallery: Array<{
    title: string;
    caption?: string | null;
    category?: string | null;
    isProfilePhoto?: boolean | null;
    published?: boolean | null;
  }>;
  activeCv: {
    title: string;
    originalFilename: string;
    fileSize: number;
    updatedAt: string | Date;
  } | null;
  socialLinks: Array<{
    platformKey: string;
    label: string;
    handle: string;
    href: string;
    description?: string | null;
    published?: boolean | null;
  }>;
  customKnowledge?: Array<{
    title: string;
    category: string;
    content: string;
    keywords?: string[] | null;
    published?: boolean | null;
  }>;
  extraSections?: Record<string, unknown>;
}

export interface KnowledgeSectionExtractor {
  key: string;
  label: string;
  description: string;
  extract: (bundle: KnowledgeSourceBundle) => unknown;
}

export interface PublicKnowledgeCounts {
  projects: number;
  skills: number;
  educations: number;
  experiences: number;
  teachings: number;
  learningItems: number;
  journeyMilestones: number;
  interests: number;
  awards: number;
  certificates: number;
  galleryImages: number;
  socialLinks: number;
  customKnowledge: number;
  cvAvailable: boolean;
}

export interface PublicKnowledgeSnapshot {
  schemaVersion: '2026-11-sync-v1';
  version: string;
  retrievedAt: string;
  knowledgeStatus: KnowledgeStatus;
  sourceMode: KnowledgeSourceMode;
  counts: PublicKnowledgeCounts;
  sections: Record<string, unknown>;
}

export const PUBLIC_PORTFOLIO_PAGES: PublicPageEntry[] = [
  { path: '/', label: 'Home', description: 'Hero overview, 3D mathematical universe, and featured work' },
  { path: '/about', label: 'About', description: 'Biography, principles, story, and leadership philosophy' },
  { path: '/education', label: 'Education', description: 'BS Mathematics at CASPAM (BZU), semester progress, and academic focus' },
  { path: '/skills', label: 'Skills', description: 'Mathematics, AI/ML, Python scientific computing, and 3D web engineering' },
  { path: '/projects', label: 'Projects', description: 'Published portfolio projects with mathematical connections and links' },
  { path: '/learning', label: 'Learning', description: 'Active study tracks across mathematics, RAG, Python, and 3D systems' },
  { path: '/journey', label: 'Journey', description: 'Academic, teaching, society, banking internship, and ZGDC milestones' },
  { path: '/interests', label: 'Interests', description: 'Interactive 3D mathematical artwork and core intellectual domains' },
  { path: '/teaching', label: 'Teaching', description: 'Class 1-12 mathematics tutoring scope and stepwise teaching methodology' },
  { path: '/gallery', label: 'Gallery', description: 'Published portfolio photography, awards, and certificates showcase' },
  { path: '/cv', label: 'CV / Resume', description: 'Active downloadable PDF CV status and direct download' },
  { path: '/my-progress', label: 'Semester Progress', description: 'Semester VII machine learning and project progress tracker' },
  { path: '/contact', label: 'Contact', description: 'Direct contact form, email, and verified social profiles' },
];

export function sanitizeText(value: unknown, maxLength = 800): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/<\/?PORTFOLIO_KNOWLEDGE_DATA[^>]*>/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export function sanitizeStringArray(values: unknown, maxItems = 12, maxItemLength = 220): string[] {
  if (!Array.isArray(values)) return [];
  const result: string[] = [];
  for (const item of values) {
    const cleaned = sanitizeText(item, maxItemLength);
    if (cleaned) {
      result.push(cleaned);
    }
    if (result.length >= maxItems) break;
  }
  return result;
}

export function sanitizePublicUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/')) {
    return trimmed.startsWith('/admin') ? null : trimmed.slice(0, 300);
  }
  if (/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(trimmed)) {
    return trimmed.slice(0, 200);
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, 400);
    }
  } catch {
    return null;
  }
  return null;
}

function getPortfolioPublicUrl(): string | null {
  const candidate = process.env.APP_URL?.trim();
  if (!candidate || candidate === 'MY_APP_URL') return null;
  return sanitizePublicUrl(candidate);
}

function isPublishedFlag(value: boolean | null | undefined): boolean {
  return value !== false;
}

interface RawTrackerGroup {
  name?: unknown;
  category?: unknown;
  desc?: unknown;
  items?: Array<{ title?: unknown; done?: unknown }>;
}

function extractPublishedSemesterTracker() {
  const scopeNote =
    'Represents the published initial Semester VII baseline from src/data/semesterProgress.ts. Visitor checkbox changes on /my-progress are stored only in browser localStorage and are not synced to the backend.';

  try {
    const match = semesterProgressHtml.match(/const data=(\[[\s\S]*?\]);\s*const key=/);
    if (!match?.[1]) {
      return {
        available: false,
        scopeNote,
        groups: [],
      };
    }

    const parsed = JSON.parse(match[1]) as RawTrackerGroup[];
    if (!Array.isArray(parsed)) {
      return {
        available: false,
        scopeNote,
        groups: [],
      };
    }

    let totalTasks = 0;
    let completedTasks = 0;
    let mlTotalTasks = 0;
    let mlCompletedTasks = 0;

    const groups = parsed.slice(0, 20).map((group) => {
      const category = sanitizeText(group.category || 'General', 40);
      const items = Array.isArray(group.items)
        ? group.items.slice(0, 25).map((item) => {
            const done = Boolean(item?.done);
            totalTasks += 1;
            if (done) completedTasks += 1;
            if (category === 'ML') {
              mlTotalTasks += 1;
              if (done) mlCompletedTasks += 1;
            }
            return {
              title: sanitizeText(item?.title, 180),
              publishedStatus: done ? 'Completed' : 'In progress',
            };
          })
        : [];

      const groupCompleted = items.filter((i) => i.publishedStatus === 'Completed').length;
      return {
        name: sanitizeText(group.name, 140),
        category,
        description: sanitizeText(group.desc, 160),
        completedCount: groupCompleted,
        totalCount: items.length,
        items,
      };
    });

    const conceptMatch = semesterProgressHtml.match(
      /<section class="note" id="concept">[\s\S]*?<h3>(.*?)<\/h3><p>(.*?)<\/p><\/section>/i,
    );
    const footerMatch = semesterProgressHtml.match(/<footer>(.*?)<\/footer>/i);

    return {
      available: true,
      scopeNote,
      assessmentNote: sanitizeText(footerMatch?.[1] || '', 180),
      summary: {
        totalGroups: groups.length,
        totalTasks,
        publishedCompletedTasks: completedTasks,
        publishedRemainingTasks: Math.max(0, totalTasks - completedTasks),
        mlTotalTasks,
        mlPublishedCompletedTasks: mlCompletedTasks,
        mlPublishedCompletionPercent:
          mlTotalTasks > 0 ? Math.round((mlCompletedTasks / mlTotalTasks) * 100) : 0,
      },
      groups,
      excludedConceptIdea: conceptMatch
        ? `${sanitizeText(conceptMatch[1], 80)}: ${sanitizeText(conceptMatch[2], 220)}`
        : null,
    };
  } catch {
    return {
      available: false,
      scopeNote,
      groups: [],
    };
  }
}

const DEFAULT_KNOWLEDGE_SECTIONS: KnowledgeSectionExtractor[] = [
  {
    key: 'identity',
    label: 'Identity & Profile',
    description: 'Public personal identity, biography, philosophy, and verified languages',
    extract: (bundle) => {
      const p = bundle.profile;
      return {
        name: sanitizeText(p?.name || PROFILE.name, 120),
        tagline: sanitizeText(p?.tagline || PROFILE.tagline, 280),
        rotatingRoles: sanitizeStringArray(p?.rotatingRoles ?? PROFILE.rotatingRoles, 8, 80),
        location: sanitizeText(p?.location || PROFILE.location, 120),
        coordinates: sanitizeText(p?.coordinates || PROFILE.coordinates, 80),
        email: sanitizeText(p?.email || PROFILE.email, 160),
        languages: ['Urdu', 'English'],
        portfolioUrl: getPortfolioPublicUrl(),
        philosophyQuote: sanitizeText(p?.philosophyQuote || PROFILE.philosophyQuote, 400),
        aboutStory: sanitizeStringArray(p?.aboutStory ?? PROFILE.aboutStory, 6, 500),
        principles: Array.isArray(p?.principles)
          ? p.principles
              .slice(0, 6)
              .map((item) => ({
                index: sanitizeText(item.index, 12),
                title: sanitizeText(item.title, 120),
                body: sanitizeText(item.body, 320),
              }))
              .filter((item) => item.title && item.body)
          : [],
      };
    },
  },
  {
    key: 'education',
    label: 'Education',
    description: 'Published academic qualifications',
    extract: (bundle) =>
      bundle.educations
        .filter((e) => isPublishedFlag(e.published) && !e.isPlaceholder)
        .map((e) => ({
          degree: sanitizeText(e.degree, 180),
          institution: sanitizeText(e.institution, 200),
          department: sanitizeText(e.department, 200),
          location: sanitizeText(e.location, 120),
          period: sanitizeText(e.period, 80),
          semesterOrGrade: sanitizeText(e.semesterOrGrade, 80),
          description: sanitizeText(e.description, 450),
        })),
  },
  {
    key: 'semesterProgress',
    label: 'Semester Progress',
    description: 'Current undergraduate academic standing and published Semester VII progress tracker',
    extract: (bundle) => {
      const p = bundle.profile;
      const primaryEdu = bundle.educations.find(
        (e) => isPublishedFlag(e.published) && !e.isPlaceholder,
      );
      const publishedTracker = extractPublishedSemesterTracker();
      return {
        currentSemester: sanitizeText(p?.semester || primaryEdu?.semesterOrGrade || PROFILE.education.semester, 80),
        degree: sanitizeText(p?.degree || primaryEdu?.degree || PROFILE.education.degree, 180),
        department: sanitizeText(p?.department || primaryEdu?.department || PROFILE.education.department, 200),
        institution: sanitizeText(p?.university || primaryEdu?.institution || PROFILE.education.university, 200),
        period: sanitizeText(p?.educationPeriod || primaryEdu?.period || PROFILE.education.period, 80),
        focus: sanitizeText(p?.educationFocus || primaryEdu?.description || PROFILE.education.focus, 400),
        trackerRoute: '/my-progress',
        publishedTracker,
      };
    },
  },
  {
    key: 'skills',
    label: 'Skills & Technical Domains',
    description: 'Published skill groups and topics',
    extract: (bundle) =>
      bundle.skills
        .filter((s) => isPublishedFlag(s.published))
        .map((s) => ({
          index: sanitizeText(s.indexLabel, 12),
          domain: sanitizeText(s.domain, 100),
          title: sanitizeText(s.title, 140),
          description: sanitizeText(s.description, 380),
          topics: sanitizeStringArray(s.topics, 12, 80),
          contextLabel: sanitizeText(s.contextLabel, 100),
        })),
  },
  {
    key: 'projects',
    label: 'Published Projects',
    description: 'Live published portfolio projects with links and mathematical connections',
    extract: (bundle) =>
      bundle.projects
        .filter((proj) => isPublishedFlag(proj.published))
        .map((proj) => ({
          index: sanitizeText(proj.indexLabel, 12),
          slug: sanitizeText(proj.slug, 120),
          portfolioPath: `/projects/${sanitizeText(proj.slug, 120)}`,
          title: sanitizeText(proj.title, 180),
          shortTitle: sanitizeText(proj.shortTitle, 100),
          category: sanitizeText(proj.category, 80),
          status: sanitizeText(proj.status, 60),
          featured: Boolean(proj.featured),
          tagline: sanitizeText(proj.tagline, 240),
          summary: sanitizeText(proj.summary, 480),
          problem: sanitizeText(proj.problem, 400),
          approach: sanitizeText(proj.approach, 500),
          mathematicalConnection: sanitizeText(proj.mathematicalConnection, 400),
          notes: sanitizeText(proj.notes, 420),
          techStack: sanitizeStringArray(proj.techStack, 12, 60),
          features: sanitizeStringArray(proj.features, 8, 160),
          githubUrl: sanitizePublicUrl(proj.githubUrl),
          liveUrl: sanitizePublicUrl(proj.liveUrl),
        })),
  },
  {
    key: 'teaching',
    label: 'Teaching & Methodology',
    description: 'Published mathematics tutoring levels and pedagogical steps',
    extract: (bundle) => ({
      headline: sanitizeText(bundle.settings?.teachingHeadline || TEACHING_PROFILE.headline, 180),
      summary: sanitizeText(bundle.settings?.teachingSummary || TEACHING_PROFILE.summary, 450),
      audience: sanitizeText(bundle.settings?.teachingAudience || TEACHING_PROFILE.audienceRange, 100),
      experienceDuration: sanitizeText(
        bundle.settings?.teachingExperienceLabel || TEACHING_PROFILE.experienceDuration,
        100,
      ),
      mode: sanitizeText(bundle.settings?.teachingMode || TEACHING_PROFILE.mode, 180),
      location: sanitizeText(bundle.settings?.teachingLocation || TEACHING_PROFILE.location, 160),
      subjects: bundle.teachings
        .filter((t) => isPublishedFlag(t.published))
        .map((t) => ({
          index: sanitizeText(t.indexLabel, 12),
          level: sanitizeText(t.level, 80),
          title: sanitizeText(t.title, 160),
          focus: sanitizeText(t.focus, 320),
          topics: sanitizeStringArray(t.topics, 10, 80),
        })),
      methodology: TEACHING_METHODOLOGY.map((step) => ({
        index: sanitizeText(step.index, 12),
        title: sanitizeText(step.title, 140),
        description: sanitizeText(step.description, 320),
      })),
    }),
  },
  {
    key: 'experiences',
    label: 'Experience & Leadership',
    description: 'Published student leadership, teaching, society, and internship entries',
    extract: (bundle) =>
      bundle.experiences
        .filter((e) => isPublishedFlag(e.published))
        .map((e) => ({
          index: sanitizeText(e.indexLabel, 12),
          category: sanitizeText(e.category, 80),
          title: sanitizeText(e.title, 140),
          organization: sanitizeText(e.organization, 180),
          period: sanitizeText(e.period, 80),
          location: sanitizeText(e.location, 120),
          summary: sanitizeText(e.summary, 420),
          highlights: sanitizeStringArray(e.highlights, 8, 80),
          takeaway: sanitizeText(e.takeaway, 260),
        })),
  },
  {
    key: 'learning',
    label: 'Active Learning Tracks',
    description: 'Published learning items and study focus areas',
    extract: (bundle) =>
      bundle.learningItems
        .filter((item) => isPublishedFlag(item.published))
        .map((item) => ({
          index: sanitizeText(item.indexLabel, 12),
          category: sanitizeText(item.category, 80),
          title: sanitizeText(item.title, 180),
          focus: sanitizeText(item.focus, 400),
          resources: sanitizeStringArray(item.resources, 10, 80),
          status: sanitizeText(item.status, 80),
        })),
  },
  {
    key: 'journey',
    label: 'Journey Milestones',
    description: 'Published chronological portfolio journey milestones',
    extract: (bundle) =>
      bundle.journeyMilestones
        .filter((m) => isPublishedFlag(m.published))
        .map((m) => ({
          index: sanitizeText(m.indexLabel, 12),
          period: sanitizeText(m.period, 80),
          phase: sanitizeText(m.phase, 80),
          title: sanitizeText(m.title, 160),
          organization: sanitizeText(m.organization, 180),
          location: sanitizeText(m.location, 120),
          summary: sanitizeText(m.summary, 400),
          tags: sanitizeStringArray(m.tags, 10, 60),
        })),
  },
  {
    key: 'interests',
    label: 'Intellectual Interests & 3D Artwork Domains',
    description: 'Source-code-driven domain cards featured on /interests',
    extract: () =>
      INTEREST_DOMAINS.map((domain) => ({
        index: sanitizeText(domain.index, 12),
        title: sanitizeText(domain.title, 140),
        subtitle: sanitizeText(domain.subtitle, 160),
        description: sanitizeText(domain.description, 400),
        formulaLabel: sanitizeText(domain.formulaLabel, 160),
        tags: sanitizeStringArray(domain.tags, 10, 60),
      })),
  },
  {
    key: 'awards',
    label: 'Published Awards',
    description: 'Strictly published awards only',
    extract: (bundle) =>
      bundle.awards
        .filter((a) => a.published === true)
        .map((a) => ({
          title: sanitizeText(a.title, 180),
          issuer: sanitizeText(a.issuer, 180),
          awardDate: sanitizeText(a.awardDate, 80),
          description: sanitizeText(a.description, 360),
          verificationUrl: sanitizePublicUrl(a.verificationUrl),
        })),
  },
  {
    key: 'certificates',
    label: 'Published Certificates',
    description: 'Strictly published certificates only',
    extract: (bundle) =>
      bundle.certificates
        .filter((c) => c.published === true)
        .map((c) => ({
          title: sanitizeText(c.title, 180),
          issuer: sanitizeText(c.issuer, 180),
          issueDate: sanitizeText(c.issueDate, 80),
          description: sanitizeText(c.description, 360),
          verificationUrl: sanitizePublicUrl(c.verificationUrl),
        })),
  },
  {
    key: 'cv',
    label: 'Active CV Status',
    description: 'Public metadata and download path for active CV PDF',
    extract: (bundle) => {
      if (!bundle.activeCv) {
        return {
          available: false,
          pageUrl: '/cv',
          downloadUrl: null,
          note: 'No CV PDF is currently published.',
        };
      }
      const updatedAtIso =
        bundle.activeCv.updatedAt instanceof Date
          ? bundle.activeCv.updatedAt.toISOString()
          : sanitizeText(String(bundle.activeCv.updatedAt || ''), 64);
      return {
        available: true,
        title: sanitizeText(bundle.activeCv.title, 180),
        filename: sanitizeText(bundle.activeCv.originalFilename, 180),
        fileSizeBytes: Number(bundle.activeCv.fileSize) || 0,
        updatedAt: updatedAtIso,
        pageUrl: '/cv',
        downloadUrl: '/api/cv/download',
      };
    },
  },
  {
    key: 'gallerySummary',
    label: 'Gallery Summary',
    description: 'Published non-profile gallery image counts and captions',
    extract: (bundle) => {
      const publicImages = bundle.gallery.filter(
        (img) => isPublishedFlag(img.published) && !img.isProfilePhoto,
      );
      const categories = Array.from(
        new Set(publicImages.map((img) => sanitizeText(img.category || 'General', 80)).filter(Boolean)),
      );
      return {
        totalPublishedImages: publicImages.length,
        categories,
        pageUrl: '/gallery',
        highlights: publicImages.slice(0, 15).map((img) => ({
          title: sanitizeText(img.title, 140),
          caption: sanitizeText(img.caption, 240),
          category: sanitizeText(img.category || 'General', 80),
        })),
      };
    },
  },
  {
    key: 'socialLinks',
    label: 'Public Contact & Social Links',
    description: 'Published contact handles and URLs',
    extract: (bundle) =>
      bundle.socialLinks
        .filter((s) => isPublishedFlag(s.published))
        .map((s) => ({
          platform: sanitizeText(s.platformKey, 40),
          label: sanitizeText(s.label, 60),
          handle: sanitizeText(s.handle, 140),
          url: sanitizePublicUrl(s.href),
          description: sanitizeText(s.description, 160),
        })),
  },
  {
    key: 'customKnowledge',
    label: 'Additional Published Portfolio Notes',
    description: 'Published custom portfolio knowledge notes managed via Admin Dashboard',
    extract: (bundle) =>
      (bundle.customKnowledge || [])
        .filter((entry) => entry.published !== false)
        .map((entry) => ({
          title: sanitizeText(entry.title, 160),
          category: sanitizeText(entry.category, 80),
          content: sanitizeText(entry.content, 700),
          keywords: sanitizeStringArray(entry.keywords, 10, 60),
        })),
  },
  {
    key: 'assistantMeta',
    label: 'Site & Assistant Metadata',
    description: 'Published portfolio title, tagline, and assistant language policy',
    extract: (bundle) => ({
      siteTitle: sanitizeText(
        bundle.settings?.siteTitle || 'Ateeq Ur Rehman — Mathematics, AI & Creative Technology',
        180,
      ),
      siteTagline: sanitizeText(
        bundle.settings?.siteTagline || 'A Mathematical Mind in a Futuristic Digital Universe',
        240,
      ),
      muavinEnabled: bundle.settings?.muavinEnabled !== false,
      preferredLanguage: 'English',
    }),
  },
  {
    key: 'publicPages',
    label: 'Public Portfolio Navigation',
    description: 'Allowlisted public routes available to visitors',
    extract: () => PUBLIC_PORTFOLIO_PAGES,
  },
];

const CUSTOM_REGISTERED_SECTIONS: KnowledgeSectionExtractor[] = [];

export function registerPortfolioKnowledgeSection(section: KnowledgeSectionExtractor): void {
  const existingIndex = CUSTOM_REGISTERED_SECTIONS.findIndex((s) => s.key === section.key);
  if (existingIndex >= 0) {
    CUSTOM_REGISTERED_SECTIONS[existingIndex] = section;
  } else {
    CUSTOM_REGISTERED_SECTIONS.push(section);
  }
}

export function getRegisteredKnowledgeSections(): KnowledgeSectionExtractor[] {
  return [...DEFAULT_KNOWLEDGE_SECTIONS, ...CUSTOM_REGISTERED_SECTIONS];
}

export function checkStaticResumeFallback(): {
  title: string;
  originalFilename: string;
  fileSize: number;
  updatedAt: Date;
} | null {
  try {
    const staticResume = path.resolve(process.cwd(), 'public', 'resume.pdf');
    if (fs.existsSync(staticResume)) {
      const stat = fs.statSync(staticResume);
      return {
        title: 'Ateeq Ur Rehman CV',
        originalFilename: 'Ateeq_Ur_Rehman_CV.pdf',
        fileSize: stat.size,
        updatedAt: stat.mtime,
      };
    }
  } catch {
    return null;
  }
  return null;
}

export function buildSourceOnlyBundle(): KnowledgeSourceBundle {
  return {
    profile: {
      name: PROFILE.name,
      initials: PROFILE.initials,
      tagline: PROFILE.tagline,
      rotatingRoles: PROFILE.rotatingRoles,
      location: PROFILE.location,
      coordinates: PROFILE.coordinates,
      email: PROFILE.email,
      degree: PROFILE.education.degree,
      semester: PROFILE.education.semester,
      educationPeriod: PROFILE.education.period,
      department: PROFILE.education.department,
      university: PROFILE.education.university,
      educationFocus: PROFILE.education.focus,
      philosophyQuote: PROFILE.philosophyQuote,
      aboutStory: PROFILE.aboutStory,
      principles: PROFILE.principles,
    },
    settings: {
      siteTitle: 'Ateeq Ur Rehman — Mathematics, AI & Creative Technology',
      siteTagline: 'A Mathematical Mind in a Futuristic Digital Universe',
      muavinEnabled: true,
      teachingHeadline: TEACHING_PROFILE.headline,
      teachingSummary: TEACHING_PROFILE.summary,
      teachingAudience: TEACHING_PROFILE.audienceRange,
      teachingExperienceLabel: TEACHING_PROFILE.experienceDuration,
      teachingMode: TEACHING_PROFILE.mode,
      teachingLocation: TEACHING_PROFILE.location,
    },
    projects: PORTFOLIO_PROJECTS.map((p) => ({
      slug: p.slug,
      indexLabel: p.index,
      title: p.title,
      shortTitle: p.shortTitle,
      category: p.category,
      status: p.status,
      tagline: p.tagline,
      summary: p.summary,
      problem: p.problem,
      approach: p.approach,
      mathematicalConnection: p.mathematicalConnection,
      notes: p.notes,
      techStack: p.techStack,
      features: p.features,
      githubUrl: p.githubUrl,
      liveUrl: p.liveUrl,
      featured: p.featured,
      published: true,
    })),
    skills: SKILL_GROUPS.map((s) => ({
      slug: s.id,
      indexLabel: s.index,
      domain: s.domain,
      title: s.title,
      description: s.description,
      topics: s.topics,
      contextLabel: s.contextLabel,
      published: true,
    })),
    educations: [
      {
        degree: PROFILE.education.degree,
        institution: PROFILE.education.university,
        department: PROFILE.education.department,
        location: PROFILE.location,
        period: PROFILE.education.period,
        semesterOrGrade: PROFILE.education.semester,
        description: PROFILE.education.focus,
        isPlaceholder: false,
        published: true,
      },
    ],
    experiences: EXPERIENCE_TIMELINE.map((e) => ({
      indexLabel: e.index,
      category: e.category,
      title: e.title,
      organization: e.organization,
      period: e.period,
      location: e.location,
      summary: e.summary,
      highlights: e.highlights,
      takeaway: e.takeaway,
      published: true,
    })),
    teachings: TEACHING_SUBJECTS.map((t) => ({
      indexLabel: t.index,
      level: t.level,
      title: t.title,
      focus: t.focus,
      topics: t.topics,
      published: true,
    })),
    learningItems: DEFAULT_LEARNING_ITEMS.map((item) => ({
      indexLabel: item.index,
      category: item.category,
      title: item.title,
      focus: item.focus,
      resources: item.resources,
      status: item.status,
      published: true,
    })),
    journeyMilestones: DEFAULT_JOURNEY_MILESTONES.map((m) => ({
      indexLabel: m.index,
      period: m.period,
      phase: m.phase,
      title: m.title,
      organization: m.organization,
      location: m.location,
      summary: m.summary,
      tags: m.tags,
      published: true,
    })),
    awards: [],
    certificates: [],
    gallery: [],
    activeCv: checkStaticResumeFallback(),
    socialLinks: SOCIAL_LINKS.map((s) => ({
      platformKey: s.id,
      label: s.label,
      handle: s.handle,
      href: s.href,
      description: s.description,
      published: true,
    })),
    customKnowledge: [],
  };
}

export function buildPublicKnowledgeSnapshot(
  bundle: KnowledgeSourceBundle,
  sourceMode: KnowledgeSourceMode,
  retrievedAt = new Date().toISOString(),
): PublicKnowledgeSnapshot {
  const sections: Record<string, unknown> = {};
  for (const extractor of getRegisteredKnowledgeSections()) {
    sections[extractor.key] = extractor.extract(bundle);
  }

  if (bundle.extraSections && typeof bundle.extraSections === 'object') {
    for (const [key, value] of Object.entries(bundle.extraSections)) {
      if (!(key in sections)) {
        sections[sanitizeText(key, 60)] = value;
      }
    }
  }

  const version = crypto
    .createHash('sha256')
    .update(JSON.stringify(sections))
    .digest('hex')
    .slice(0, 16);

  const projectsList = Array.isArray(sections.projects) ? sections.projects : [];
  const skillsList = Array.isArray(sections.skills) ? sections.skills : [];
  const educationsList = Array.isArray(sections.education) ? sections.education : [];
  const experiencesList = Array.isArray(sections.experiences) ? sections.experiences : [];
  const teachingObj = (sections.teaching as { subjects?: unknown[] } | undefined) || {};
  const learningList = Array.isArray(sections.learning) ? sections.learning : [];
  const journeyList = Array.isArray(sections.journey) ? sections.journey : [];
  const interestsList = Array.isArray(sections.interests) ? sections.interests : [];
  const awardsList = Array.isArray(sections.awards) ? sections.awards : [];
  const certificatesList = Array.isArray(sections.certificates) ? sections.certificates : [];
  const galleryObj = (sections.gallerySummary as { totalPublishedImages?: number } | undefined) || {};
  const socialList = Array.isArray(sections.socialLinks) ? sections.socialLinks : [];
  const customList = Array.isArray(sections.customKnowledge) ? sections.customKnowledge : [];
  const cvObj = (sections.cv as { available?: boolean } | undefined) || {};

  return {
    schemaVersion: '2026-11-sync-v1',
    version,
    retrievedAt,
    knowledgeStatus: 'ready',
    sourceMode,
    counts: {
      projects: projectsList.length,
      skills: skillsList.length,
      educations: educationsList.length,
      experiences: experiencesList.length,
      teachings: Array.isArray(teachingObj.subjects) ? teachingObj.subjects.length : 0,
      learningItems: learningList.length,
      journeyMilestones: journeyList.length,
      interests: interestsList.length,
      awards: awardsList.length,
      certificates: certificatesList.length,
      galleryImages: Number(galleryObj.totalPublishedImages) || 0,
      socialLinks: socialList.length,
      customKnowledge: customList.length,
      cvAvailable: Boolean(cvObj.available),
    },
    sections,
  };
}

export function serializeKnowledgeForWorker(snapshot: PublicKnowledgeSnapshot): PublicKnowledgeSnapshot {
  const serialized = JSON.stringify(snapshot);
  if (serialized.length <= 64000) {
    return snapshot;
  }

  // Compact verbose long fields safely if portfolio grows very large while preserving all titles, URLs & core facts
  const compactProjects = Array.isArray(snapshot.sections.projects)
    ? snapshot.sections.projects.map((p) => {
        const proj = p as Record<string, unknown>;
        return {
          ...proj,
          problem: sanitizeText(proj.problem, 160),
          approach: sanitizeText(proj.approach, 180),
          mathematicalConnection: sanitizeText(proj.mathematicalConnection, 180),
          features: sanitizeStringArray(proj.features, 4, 100),
        };
      })
    : snapshot.sections.projects;

  return {
    ...snapshot,
    sections: {
      ...snapshot.sections,
      projects: compactProjects,
    },
  };
}
