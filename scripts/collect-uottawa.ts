/**
 * Collects course sections from uOttawa's public class search into a dataset the app can load
 * (npm run data:collect). The output is a dated snapshot: the app shows when it was taken.
 *
 * How it behaves towards the university's server:
 * - one request at a time, with a pause between requests (--delay, default 1000 ms);
 * - one search per subject per term, split further only when the search's own 300-section cap
 *   requires it;
 * - no login and nothing beyond what any visitor of the public page can see.
 *
 * Nothing is written unless every search succeeded and the result passes the same validation the
 * app applies, so a partial or malformed run can never replace a good snapshot.
 *
 * Two extras are added when their sources answer: each professor's rating and number of reviews on
 * RateMyProfessors (the school's list, a handful of requests), and a link to each course's page of
 * past grades on uo.grades.zone (one request for the list of pages). Without them the course data
 * is written all the same.
 *
 *   npm run data:collect
 *   npm run data:collect -- --subjects CSI,SEG --delay 1500 --out public/data/uottawa
 *   npm run data:collect -- --fresh     ignore results kept from a run in the last few hours
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseManifest, parseTermDataset } from '../src/data/schemas/index.ts';
import type { ManifestJson } from '../src/data/schemas/index.ts';
import { assembleTerm, termIdentity } from '../src/data/uottawa/assemble.ts';
import { applyGradeLinks, GRADES_COURSE_LIST, parseGradeCourseList } from '../src/data/uottawa/grades.ts';
import {
  applyRatings,
  parseRatingsPage,
  RATINGS_ENDPOINT,
  ratingsRequestBody,
  type RatedProfile,
} from '../src/data/uottawa/ratings.ts';
import {
  countSections,
  parseSearchForm,
  parseSearchPage,
  parseSubjectList,
  type RawCourse,
  type SearchForm,
} from '../src/data/uottawa/classSearch.ts';

const SEARCH_URL =
  'https://uocampus.public.uottawa.ca/psc/csprpr9pub/EMPLOYEE/SA/c/UO_SR_AA_MODS.UO_PUB_CLSSRCH.GBL';
const USER_AGENT = 'Mozilla/5.0 (compatible; course-data-collector)';
const MAX_ATTEMPTS = 4;
/** How long a subject's results are reused when the collector is run again (see --fresh). */
const CACHE_HOURS = 12;

type Filters = Record<string, string>;

const checkbox = (field: string): Filters => ({ [`${field}$chk$0`]: 'Y', [`${field}$0`]: 'Y' });
const LANGUAGE_FILTERS = ['FR', 'EN', 'OT', 'BI'].map((code) => checkbox(`UO_PUB_SRCH_WRK_UO_LNG_${code}`));
const YEAR_FILTERS = [
  'UO_PUB_SRCH_WRK_SSR_RPTCK_OPT_01',
  'UO_PUB_SRCH_WRK_SSR_RPTCK_OPT_02',
  'UO_PUB_SRCH_WRK_SSR_RPTCK_OPT_03',
  'UO_PUB_SRCH_WRK_SSR_RPTCK_OPT_04',
  'UO_PUB_SRCH_WRK_GRADUATED_TBL_CD',
].map(checkbox);
const DAYS = ['MON', 'TUES', 'WED', 'THURS', 'FRI', 'SAT', 'SUN'];
/**
 * One search per day ("include any of these days", one day ticked), plus one for sections that
 * meet on no day at all ("exclude any of these days", every day ticked). Together they cover
 * every section, whether or not it has a meeting time.
 */
const DAY_FILTERS: Filters[] = [
  ...DAYS.map((day) => ({ SSR_CLSRCH_WRK_INCLUDE_CLASS_DAYS$0: 'J', ...checkbox(`SSR_CLSRCH_WRK_${day}`) })),
  DAYS.reduce<Filters>((all, day) => ({ ...all, ...checkbox(`SSR_CLSRCH_WRK_${day}`) }), {
    SSR_CLSRCH_WRK_INCLUDE_CLASS_DAYS$0: 'F',
  }),
];

function option(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, option('out') ?? 'public/data/uottawa');
const delayMs = Math.max(250, Number(option('delay') ?? 1000));
const onlySubjects = option('subjects')
  ?.split(',')
  .map((s) => s.trim().toUpperCase());
const fresh = process.argv.includes('--fresh');
const cacheDir = resolve(root, 'node_modules/.cache/uottawa-collect');

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
let requests = 0;

/** A browser-like session: cookies plus the form's tokens. PeopleSoft needs both. */
class Session {
  private readonly cookies = new Map<string, string>();
  form: SearchForm | null = null;

  private remember(response: Response): void {
    for (const cookie of response.headers.getSetCookie()) {
      const pair = cookie.split(';')[0] ?? '';
      const eq = pair.indexOf('=');
      if (eq > 0) this.cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
    }
  }

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    const cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    return { 'User-Agent': USER_AGENT, ...(cookie ? { Cookie: cookie } : {}), ...extra };
  }

  /**
   * Loads the search page. The server sometimes answers a brand-new visitor with its "cookies are
   * required" page; a short wait and a fresh start gets the real form.
   */
  async open(): Promise<SearchForm> {
    let problem = '';
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        return await this.openOnce();
      } catch (error) {
        problem = error instanceof Error ? error.message : String(error);
        await sleep(attempt * 2000);
      }
    }
    throw new Error(problem);
  }

  /** Redirects are followed by hand so the cookies they set are kept. */
  private async openOnce(): Promise<SearchForm> {
    this.cookies.clear();
    let url = SEARCH_URL;
    for (let hop = 0; hop < 6; hop++) {
      await sleep(delayMs);
      requests++;
      const response = await fetch(url, { headers: this.headers(), redirect: 'manual' });
      this.remember(response);
      const location = response.headers.get('location');
      if (response.status >= 300 && response.status < 400 && location) {
        url = new URL(location, url).toString();
        continue;
      }
      if (!response.ok) throw new Error(`The search page answered ${response.status}`);
      const form = parseSearchForm(await response.text());
      if (!form) throw new Error('The search page did not contain its form tokens');
      this.form = form;
      return form;
    }
    throw new Error('Too many redirects while opening the search page');
  }

  async post(action: string, stateNum: string, fields: Record<string, string>): Promise<string> {
    if (!this.form) throw new Error('Session is not open');
    await sleep(delayMs);
    requests++;
    const response = await fetch(SEARCH_URL, {
      method: 'POST',
      headers: this.headers({ 'Content-Type': 'application/x-www-form-urlencoded' }),
      body: new URLSearchParams({
        ICAJAX: '0',
        ICType: 'Panel',
        ICElementNum: '0',
        ICStateNum: stateNum,
        ICAction: action,
        ICSID: this.form.icsid,
        ...fields,
      }),
      redirect: 'manual',
    });
    this.remember(response);
    if (!response.ok) throw new Error(`The search answered ${response.status}`);
    return response.text();
  }
}

/** Every subject code with its name, read from the search page's own subject list (A to Z). */
async function listSubjects(): Promise<Map<string, string>> {
  const session = new Session();
  const form = await session.open();
  const subjects = new Map<string, string>();
  let html = await session.post('CLASS_SRCH_WRK2_SSR_PB_SUBJ_SRCH$0', form.stateNum, {});
  for (const letter of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    const stateNum = parseSearchForm(html)?.stateNum;
    if (!stateNum) throw new Error('The subject list lost its form tokens');
    html = await session.post(`SSR_CLSRCH_WRK2_SSR_ALPHANUM_${letter}`, stateNum, {});
    for (const subject of parseSubjectList(html)) subjects.set(subject.code, subject.name);
  }
  return subjects;
}

async function searchOnce(session: Session, termCode: string, subject: string, filters: Filters) {
  if (!session.form) await session.open();
  // The search page's own state number is reused: each search starts from the blank form.
  const html = await session.post('CLASS_SRCH_WRK2_SSR_PB_CLASS_SRCH', session.form!.stateNum, {
    CLASS_SRCH_WRK2_STRM$35$: termCode,
    SSR_CLSRCH_WRK_SUBJECT$0: subject,
    SSR_CLSRCH_WRK_SSR_EXACT_MATCH1$0: 'G',
    SSR_CLSRCH_WRK_CATALOG_NBR$0: '0',
    SSR_CLSRCH_WRK_SSR_OPEN_ONLY$chk$0: 'N',
    ...filters,
  });
  return parseSearchPage(html);
}

/** One search with retries. A fresh session is opened when the old one stops answering properly. */
async function search(session: Session, termCode: string, subject: string, filters: Filters) {
  let lastProblem = '';
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const page = await searchOnce(session, termCode, subject, filters);
      if (page.kind === 'results' && countSections(page.courses) !== page.reportedSections) {
        lastProblem = `read ${countSections(page.courses)} sections but the page reports ${page.reportedSections}`;
      } else if (page.kind === 'unexpected') {
        lastProblem = page.message;
      } else {
        return page;
      }
    } catch (error) {
      lastProblem = error instanceof Error ? error.message : String(error);
    }
    await sleep(attempt * 3000);
    session.form = null;
  }
  throw new Error(`${subject} (term ${termCode}): ${lastProblem}`);
}

/**
 * Ways to cut an oversized search into smaller ones, tried in this order and only as deep as the
 * cap requires. (The cap is stated as 300 sections but counts meeting rows, so a group of labs
 * with many dated meetings reaches it with far fewer sections.)
 *
 * The first five cannot lose a section: every section has exactly one component, teaching mode,
 * session and location, and the day searches include one for sections that meet on no day.
 * Language and year come last, for a group still too large after all of those.
 */
function splitSteps(form: SearchForm): Filters[][] {
  const select = (field: string, options: SearchForm['components']) =>
    options.map((o): Filters => ({ [field]: o.code }));
  return [
    select('SSR_CLSRCH_WRK_SSR_COMPONENT$0', form.components),
    DAY_FILTERS,
    select('SSR_CLSRCH_WRK_INSTRUCTION_MODE$0', form.modes),
    select('SSR_CLSRCH_WRK_SESSION_CODE$0', form.sessions),
    select('SSR_CLSRCH_WRK_LOCATION$0', form.locations),
    LANGUAGE_FILTERS,
    YEAR_FILTERS,
  ].filter((step) => step.length > 0);
}

/** Runs one search and, if it is over the cap, the same search cut along the next split step. */
async function collectSplit(
  session: Session,
  termCode: string,
  subject: string,
  filters: Filters,
  depth: number,
): Promise<RawCourse[]> {
  const page = await search(session, termCode, subject, filters);
  if (page.kind === 'none') return [];
  if (page.kind === 'results') return [...page.courses];
  const step = session.form ? splitSteps(session.form)[depth] : undefined;
  if (!step) throw new Error(`${subject} (term ${termCode}) is over the cap even after every split`);
  const courses: RawCourse[] = [];
  for (const extra of step) {
    courses.push(...(await collectSplit(session, termCode, subject, { ...filters, ...extra }, depth + 1)));
  }
  return courses;
}

/**
 * All courses of one subject in one term. Results are kept on disk for a few hours so that running
 * the collector again (after a failure, or while developing) does not repeat requests already made.
 */
async function collectSubject(session: Session, termCode: string, subject: string): Promise<RawCourse[]> {
  const cacheFile = join(cacheDir, termCode, `${subject}.json`);
  if (!fresh && existsSync(cacheFile)) {
    const ageHours = (Date.now() - statSync(cacheFile).mtimeMs) / 3_600_000;
    if (ageHours < CACHE_HOURS) return JSON.parse(readFileSync(cacheFile, 'utf8')) as RawCourse[];
  }
  const courses = await collectSplit(session, termCode, subject, {}, 0);
  mkdirSync(dirname(cacheFile), { recursive: true });
  writeFileSync(cacheFile, JSON.stringify(courses), 'utf8');
  return courses;
}

/**
 * Professor ratings and grade pages are extras: when either source cannot be read, the course data
 * is still written, without them, and the run says so.
 */
async function collectRatings(): Promise<RatedProfile[] | null> {
  try {
    const profiles: RatedProfile[] = [];
    let cursor: string | null = null;
    let listed = 0;
    for (let page = 0; page < 50; page++) {
      if (page > 0) await sleep(delayMs);
      requests++;
      const response = await fetch(RATINGS_ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'user-agent': USER_AGENT },
        body: ratingsRequestBody(cursor),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const parsed = parseRatingsPage(await response.json());
      if (!parsed.ok) throw new Error(parsed.error);
      profiles.push(...parsed.profiles);
      listed += parsed.listed;
      if (parsed.next === null) {
        if (listed < parsed.total)
          throw new Error(`only ${listed} of ${parsed.total} professors were listed`);
        console.log(`Professor ratings: ${listed} professors listed, ${profiles.length} with reviews.`);
        return profiles;
      }
      cursor = parsed.next;
    }
    throw new Error('the list did not end');
  } catch (error) {
    console.warn(`Professor ratings were not read (${describe(error)}); continuing without them.`);
    return null;
  }
}

async function collectGradePages(): Promise<Set<string> | null> {
  try {
    requests++;
    const response = await fetch(GRADES_COURSE_LIST, { headers: { 'user-agent': USER_AGENT } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const codes = parseGradeCourseList(await response.json());
    if (!codes) throw new Error('the course list is not in the expected format');
    console.log(`Grade pages: ${codes.size} courses listed.`);
    return codes;
  } catch (error) {
    console.warn(`Grade pages were not read (${describe(error)}); continuing without the links.`);
    return null;
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function main(): Promise<void> {
  const startedAt = Date.now();
  const collectedAt = new Date(startedAt).toISOString();

  console.log('Reading the subject list...');
  const subjectNames = await listSubjects();
  const subjects = [...subjectNames.keys()].sort().filter((s) => !onlySubjects || onlySubjects.includes(s));
  console.log(`${subjectNames.size} subjects listed; collecting ${subjects.length}.`);

  const session = new Session();
  const form = await session.open();
  const terms = form.terms
    .map((t) => ({ code: t.code, identity: termIdentity(t.label) }))
    .filter((t): t is { code: string; identity: { id: string; name: string } } => t.identity !== null);
  if (terms.length === 0) throw new Error('The search page offers no term');

  const profiles = await collectRatings();
  const gradePages = await collectGradePages();

  const manifestTerms: ManifestJson['terms'] = [];
  const files: { path: string; json: unknown }[] = [];
  for (const term of terms) {
    const raw: RawCourse[] = [];
    for (const [i, subject] of subjects.entries()) {
      const courses = await collectSubject(session, term.code, subject);
      raw.push(...courses);
      if ((i + 1) % 25 === 0 || i === subjects.length - 1) {
        console.log(
          `  ${term.identity.name}: ${i + 1}/${subjects.length} subjects, ${countSections(raw)} sections`,
        );
      }
    }
    const assembled = assembleTerm(term.identity, raw, subjectNames, collectedAt);
    const { skipped } = assembled;
    let dataset = assembled.dataset;
    if (profiles) {
      const rated = applyRatings(dataset, profiles, collectedAt);
      dataset = rated.dataset;
      const { matched, matchedByMiddleNames, ambiguous, notFound } = rated.report;
      console.log(
        `  ratings: ${matched} instructors matched (${matchedByMiddleNames} by ignoring middle names), ${ambiguous} ambiguous, ${notFound} not found`,
      );
    }
    if (gradePages) {
      const linked = applyGradeLinks(dataset, gradePages);
      dataset = linked.dataset;
      console.log(`  grade pages: ${linked.linked} of ${dataset.courses.length} courses linked`);
    }
    const checked = parseTermDataset(dataset);
    if (!checked.ok) throw new Error(`${term.identity.name} failed validation: ${checked.error}`);
    for (const note of skipped.slice(0, 20)) console.log(`  left out: ${note}`);
    if (skipped.length > 20) console.log(`  ...and ${skipped.length - 20} more left out`);
    console.log(
      `${term.identity.name}: ${dataset.courses.length} courses, ${dataset.instructors.length} instructors, ${skipped.length} left out`,
    );
    if (dataset.courses.length === 0) continue;
    const file = `terms/${term.identity.id}.json`;
    files.push({ path: file, json: dataset });
    manifestTerms.push({ ...dataset.term, file });
  }
  if (manifestTerms.length === 0) throw new Error('No term had any course');

  const manifest: ManifestJson = {
    schemaVersion: 1,
    generatedAt: collectedAt,
    synthetic: false,
    provenance: {
      source: 'University of Ottawa public class search',
      notes:
        'Sections, times, instructors and open or closed status as published on the public class search when this snapshot was taken. Seat counts, waitlists and rooms are not published there. Professor ratings, where shown, are from RateMyProfessors. Not official: confirm in uoZone before enrolling.',
    },
    terms: manifestTerms,
  };
  const checkedManifest = parseManifest(manifest);
  if (!checkedManifest.ok) throw new Error(`The manifest failed validation: ${checkedManifest.error}`);
  files.push({ path: 'manifest.json', json: manifest });

  for (const file of files) {
    const target = join(outDir, file.path);
    mkdirSync(dirname(target), { recursive: true });
    const contents = `${JSON.stringify(file.json)}\n`;
    writeFileSync(target, contents, 'utf8');
    console.log(`wrote ${file.path} (${(Buffer.byteLength(contents) / 1024).toFixed(0)} KB)`);
  }
  const minutes = ((Date.now() - startedAt) / 60000).toFixed(1);
  console.log(`Done: ${requests} requests in ${minutes} minutes.`);
}

main().catch((error: unknown) => {
  console.error(
    `Collection failed, nothing was written: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exit(1);
});
