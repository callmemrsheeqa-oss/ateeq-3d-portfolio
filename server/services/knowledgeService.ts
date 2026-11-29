import { createHash, timingSafeEqual } from 'node:crypto';
import { FALLBACK_BUNDLE } from '../../src/data/publicPortfolioFallback.ts';
import { INTEREST_DOMAINS } from '../../src/data/interests.ts';
import { TEACHING_METHODOLOGY } from '../../src/data/teaching.ts';
import semesterProgressHtml from '../../src/data/semesterProgress.ts';

type RecordValue = Record<string, unknown>;
function pick(value: unknown, keys: string): RecordValue {
  if (!value || typeof value !== 'object') return {};
  const row = value as RecordValue;
  return Object.fromEntries(keys.split(' ').filter(key => Object.hasOwn(row, key)).map(key => [key, row[key]]));
}
function published(value: unknown, keys: string): RecordValue[] {
  if (!Array.isArray(value)) return [];
  return value.filter(row => row && row.published === true && row.isPlaceholder !== true).map(row => pick(row, keys));
}
function semesterProgress() {
  // The public iframe stores its initial assessment as JSON, not executable data here.
  const match = semesterProgressHtml.match(/const data\s*=\s*(\[[\s\S]*?\]);/);
  if (!match) return { status: 'unavailable', page: '/my-progress' };
  try {
    const parsed: unknown = JSON.parse(match[1]);
    if (!Array.isArray(parsed)) throw new Error('Invalid tracker data');
    return {
      page: '/my-progress',
      note: 'Published initial personal assessment only; browser-local checkbox changes are not visible to the server. Not official grades or verified mastery.',
      sections: parsed.map(row => ({
        ...pick(row, 'name category desc'),
        items: Array.isArray(row.items) ? row.items.map((item: unknown) => pick(item, 'title done')) : [],
      })),
    };
  } catch {
    return { status: 'unavailable', page: '/my-progress' };
  }
}
export function authorizedKnowledgeRequest(header: unknown): boolean {
  const secret = process.env.MUAVIN_KNOWLEDGE_SECRET?.trim();
  if (!secret || typeof header !== 'string') return false;
  const a = createHash('sha256').update(secret).digest();
  const b = createHash('sha256').update(header).digest();
  return timingSafeEqual(a, b);
}

export async function getAuthoritativePortfolioKnowledge() {
  // Never fetch PORTFOLIO_KNOWLEDGE_URL from this service: it is a Worker-only setting.
  // The endpoint is the authoritative producer, never its own consumer.
  const database = Boolean(process.env.SQL_HOST?.trim());
  const bundle = database
    ? await (await import('./portfolioService.ts')).getPublishedAiContext()
    : FALLBACK_BUNDLE;
  if (!bundle.profile) throw new Error('Portfolio profile unavailable');
  const sections = {
    identity: pick(bundle.profile, 'name tagline rotatingRoles location email degree semester educationPeriod department university educationFocus philosophyQuote aboutStory'),
    projects: published(bundle.projects, 'slug title shortTitle category status tagline summary problem approach mathematicalConnection notes techStack features githubUrl liveUrl featured'),
    skills: published(bundle.skills, 'domain title description topics contextLabel'),
    education: published(bundle.educations, 'degree institution department location period semesterOrGrade description'),
    experiences: published(bundle.experiences, 'category title organization period location summary highlights takeaway'),
    teaching: published(bundle.teachings, 'level title focus topics'),
    teachingProfile: pick(bundle.settings, 'teachingHeadline teachingSummary teachingAudience teachingExperienceLabel teachingMode teachingLocation'),
    teachingMethodology: TEACHING_METHODOLOGY.map(row => pick(row, 'title description')),
    learning: published(bundle.learningItems, 'category title focus resources status'),
    journey: published(bundle.journeyMilestones, 'period phase title organization location summary tags'),
    interests: INTEREST_DOMAINS.map(row => pick(row, 'title subtitle description tags')),
    awards: published(bundle.awards, 'title issuer awardDate description verificationUrl'),
    certificates: published(bundle.certificates, 'title issuer issueDate description verificationUrl'),
    gallery: published(bundle.gallery, 'title caption category'),
    cv: bundle.activeCv ? { available: true, title: bundle.activeCv.title } : { available: false },
    socialLinks: published(bundle.socialLinks, 'label handle href description'),
    semesterProgress: semesterProgress(),
    publicPages: ['/', '/about', '/education', '/skills', '/projects', '/learning', '/journey', '/teaching', '/gallery', '/interests', '/contact', '/cv', '/my-progress'],
  };
  const version = createHash('sha256').update(JSON.stringify(sections)).digest('hex');
  return { knowledgeStatus: 'ready', version, retrievedAt: new Date().toISOString(), sourceMode: database ? 'database+source' : 'source-only', sections };
}
