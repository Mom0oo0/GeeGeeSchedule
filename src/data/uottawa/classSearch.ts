/**
 * Reads pages of uOttawa's public class search (a PeopleSoft application) into plain records.
 *
 * The pages are machine-generated and every value sits in an element with a stable id
 * (`MTG_DAYTIME$7`, `MTG_INSTR$7`, ...), so targeted patterns are enough and no HTML parser is
 * needed. Every results page also states how many sections it lists; the collector compares that
 * with what was parsed, so a markup change is caught instead of silently losing sections.
 *
 * Pure functions only: no network and no file access. The collector that calls them lives in
 * scripts/collect-uottawa.ts.
 */

/** One line of a section's "Days & Times" cell, with the instructor and dates on the same line. */
export interface RawMeeting {
  /** As published, e.g. "Tu", "MoWe" or "N/A". */
  readonly days: string;
  /** "HH:MM", 24-hour. */
  readonly start: string;
  readonly end: string;
  /** As published; "Staff" when nobody is assigned yet. */
  readonly instructor: string;
  /** ISO dates, or null when the cell does not hold a date range. */
  readonly startDate: string | null;
  readonly endDate: string | null;
}

export interface RawSection {
  /** e.g. "A00". */
  readonly code: string;
  /** Component suffix as published, e.g. "LEC", "LAB", "TUT". */
  readonly component: string;
  /** e.g. "FullSess.". */
  readonly session: string;
  readonly meetings: readonly RawMeeting[];
  readonly status: 'open' | 'closed' | 'unknown';
}

export interface RawCourse {
  /** e.g. "CSI". */
  readonly subject: string;
  /** e.g. "2110". */
  readonly number: string;
  readonly title: string;
  readonly sections: readonly RawSection[];
}

export type SearchPage =
  | { readonly kind: 'results'; readonly reportedSections: number; readonly courses: readonly RawCourse[] }
  | { readonly kind: 'none' }
  | { readonly kind: 'too-many' }
  | { readonly kind: 'unexpected'; readonly message: string };

export interface SearchForm {
  /** Session token the form must send back. */
  readonly icsid: string;
  readonly stateNum: string;
  readonly terms: readonly FormOption[];
  /** Dropdowns whose value every section has exactly one of; used to split oversized searches. */
  readonly components: readonly FormOption[];
  readonly modes: readonly FormOption[];
  readonly sessions: readonly FormOption[];
  readonly locations: readonly FormOption[];
}

export interface FormOption {
  readonly code: string;
  readonly label: string;
}

const ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

/** Decodes the few entities PeopleSoft emits and collapses whitespace. */
export function decodeText(html: string): string {
  return html
    .replace(/<[^>]*>/g, '')
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, body: string) => {
      if (body.startsWith('#')) {
        const code =
          body[1]?.toLowerCase() === 'x' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
        return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : match;
      }
      return ENTITIES[body.toLowerCase()] ?? match;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function lines(cellHtml: string): string[] {
  return cellHtml.split(/<br\s*\/?>/i).map(decodeText);
}

function attribute(tag: string, name: string): string | null {
  const match = new RegExp(`\\b${name}=(?:'([^']*)'|"([^"]*)")`).exec(tag);
  return match ? (match[1] ?? match[2] ?? '') : null;
}

/** Inner HTML of the element with this exact id, searching from `from`. */
function innerOf(html: string, id: string, closeTag: string, from: number): string | null {
  const open = html.indexOf(`id='${id}'`, from);
  if (open === -1) return null;
  const start = html.indexOf('>', open);
  const end = html.indexOf(closeTag, start);
  return start === -1 || end === -1 ? null : html.slice(start + 1, end);
}

function selectOptions(html: string, selectId: string): { code: string; label: string }[] {
  const block = innerOf(html, selectId, '</select>', 0);
  if (block === null) return [];
  const options: { code: string; label: string }[] = [];
  for (const match of block.matchAll(/<option\b[^>]*\bvalue="([^"]*)"[^>]*>([^<]*)<\/option>/g)) {
    const code = match[1] ?? '';
    if (code !== '') options.push({ code, label: decodeText(match[2] ?? '') });
  }
  return options;
}

/** The search page itself: session tokens, and the terms and components it offers. */
export function parseSearchForm(html: string): SearchForm | null {
  const hidden = (name: string) => {
    const tag = new RegExp(`<input\\b[^>]*\\bid='${name}'[^>]*>`).exec(html)?.[0];
    return tag ? attribute(tag, 'value') : null;
  };
  const icsid = hidden('ICSID');
  const stateNum = hidden('ICStateNum');
  if (!icsid || !stateNum) return null;
  return {
    icsid,
    stateNum,
    terms: selectOptions(html, 'CLASS_SRCH_WRK2_STRM$35$'),
    components: selectOptions(html, 'SSR_CLSRCH_WRK_SSR_COMPONENT$0'),
    modes: selectOptions(html, 'SSR_CLSRCH_WRK_INSTRUCTION_MODE$0'),
    sessions: selectOptions(html, 'SSR_CLSRCH_WRK_SESSION_CODE$0'),
    locations: selectOptions(html, 'SSR_CLSRCH_WRK_LOCATION$0'),
  };
}

/** One page of the subject lookup: code and formal name. */
export function parseSubjectList(html: string): { code: string; name: string }[] {
  const subjects: { code: string; name: string }[] = [];
  for (const match of html.matchAll(/id='SSR_CLSRCH_SUBJ_SUBJECT\$(\d+)'[^>]*>([^<]*)</g)) {
    const index = match[1] ?? '';
    const code = decodeText(match[2] ?? '');
    const name = decodeText(innerOf(html, `SUBJECT_TBL_DESCRFORMAL$${index}`, '</span>', 0) ?? '');
    if (/^[A-Z]{3}$/.test(code)) subjects.push({ code, name: name || code });
  }
  return subjects;
}

const DATE_RANGE = /^(\d{4}-\d{2}-\d{2}) - (\d{4}-\d{2}-\d{2})$/;
const DAY_TIME = /^(\S+) (\d{1,2}:\d{2}) - (\d{1,2}:\d{2})$/;

function parseSection(html: string, index: string, from: number): RawSection | null {
  const name = innerOf(html, `MTG_CLASSNAME$${index}`, '</a>', from);
  if (name === null) return null;
  const [label = '', session = ''] = lines(name);
  const [code = '', component = ''] = label.split('-');

  const dayTimes = lines(innerOf(html, `MTG_DAYTIME$${index}`, '</span>', from) ?? '');
  const instructors = lines(innerOf(html, `MTG_INSTR$${index}`, '</span>', from) ?? '');
  const dates = lines(innerOf(html, `MTG_TOPIC$${index}`, '</span>', from) ?? '');

  const meetings: RawMeeting[] = [];
  dayTimes.forEach((line, i) => {
    const time = DAY_TIME.exec(line);
    if (!time) return;
    // A cell with one value for several meeting lines applies it to all of them.
    const pick = (cells: string[]) => cells[i] ?? cells[cells.length - 1] ?? '';
    const range = DATE_RANGE.exec(pick(dates));
    meetings.push({
      days: time[1] ?? '',
      start: (time[2] ?? '').padStart(5, '0'),
      end: (time[3] ?? '').padStart(5, '0'),
      instructor: pick(instructors),
      startDate: range ? (range[1] ?? null) : null,
      endDate: range ? (range[2] ?? null) : null,
    });
  });

  const statusBlock = innerOf(html, `win0divDERIVED_CLSRCH_SSR_STATUS_LONG$${index}`, '</DIV>', from) ?? '';
  const alt = /\balt="([^"]*)"/.exec(statusBlock)?.[1]?.toLowerCase();
  return {
    code,
    component,
    session,
    meetings,
    status: alt === 'open' ? 'open' : alt === 'closed' ? 'closed' : 'unknown',
  };
}

/**
 * A results page. Courses and their sections appear in document order: each course header is
 * followed by its own sections, so a section belongs to the last header before it.
 */
export function parseSearchPage(html: string): SearchPage {
  const message = innerOf(html, 'DERIVED_CLSMSG_ERROR_TEXT', '</span>', 0);
  if (message !== null) {
    const text = decodeText(message);
    if (/no classes found/i.test(text)) return { kind: 'none' };
    if (/exceed the maximum limit/i.test(text)) return { kind: 'too-many' };
    return { kind: 'unexpected', message: text };
  }

  const reported = /(\d+) class section\(s\) found/.exec(html);
  if (!reported) return { kind: 'unexpected', message: 'The page has neither results nor a known message.' };

  interface Mark {
    readonly at: number;
    readonly course?: { subject: string; number: string; title: string };
    readonly sectionIndex?: string;
  }
  const marks: Mark[] = [];
  for (const match of html.matchAll(/<a\b[^>]*\bid='SSR_CLSRSLT_WRK_GROUPBOX2\$\d+'[^>]*>/g)) {
    const title = decodeText(attribute(match[0], 'title') ?? '').replace(/^Collapse section /, '');
    const parts = /^([A-Z]{3}) (\S+) - (.*)$/.exec(title);
    if (parts) {
      marks.push({
        at: match.index,
        course: { subject: parts[1] ?? '', number: parts[2] ?? '', title: parts[3] ?? '' },
      });
    }
  }
  for (const match of html.matchAll(/\bid='MTG_CLASSNAME\$(\d+)'/g)) {
    marks.push({ at: match.index, sectionIndex: match[1] ?? '' });
  }
  marks.sort((a, b) => a.at - b.at);

  const courses: { subject: string; number: string; title: string; sections: RawSection[] }[] = [];
  for (const mark of marks) {
    if (mark.course) {
      courses.push({ ...mark.course, sections: [] });
    } else if (mark.sectionIndex !== undefined) {
      const section = parseSection(html, mark.sectionIndex, mark.at);
      const current = courses[courses.length - 1];
      if (section && current) current.sections.push(section);
    }
  }
  return { kind: 'results', reportedSections: Number(reported[1]), courses };
}

/** Sections actually read from a results page, to compare with what the page reports. */
export function countSections(courses: readonly RawCourse[]): number {
  return courses.reduce((sum, course) => sum + course.sections.length, 0);
}
