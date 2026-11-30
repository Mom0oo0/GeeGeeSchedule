import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseTermDataset } from '@/data/schemas';
import {
  assembleTerm,
  daysOf,
  groupOf,
  languageOf,
  shareFloatingComponents,
  termIdentity,
} from '@/data/uottawa/assemble';
import {
  countSections,
  decodeText,
  parseSearchForm,
  parseSearchPage,
  parseSubjectList,
  type RawCourse,
} from '@/data/uottawa/classSearch';
import { messagePage, resultsPage, searchFormPage, subjectListPage } from './classSearchFixture';

/** A real results page (CSI 2110, Fall 2026) with scripts removed and instructor names replaced. */
const realPage = readFileSync(
  fileURLToPath(new URL('./fixtures/class-search-results.html', import.meta.url)),
  'utf8',
);

const FULL = '2026-09-09 - 2026-12-09';

describe('parseSearchPage on a real page', () => {
  const page = parseSearchPage(realPage);

  it('reads every section the page says it lists', () => {
    expect(page.kind).toBe('results');
    if (page.kind !== 'results') return;
    expect(page.reportedSections).toBe(14);
    expect(countSections(page.courses)).toBe(14);
    expect(page.courses.map((c) => [c.subject, c.number, c.title])).toEqual([
      ['CSI', '2110', 'Data Structures and Algorithms'],
    ]);
  });

  it('reads labels, times, instructors, dates and status', () => {
    if (page.kind !== 'results') return;
    const sections = page.courses[0]!.sections;
    expect(sections.map((s) => `${s.code}-${s.component}`)).toEqual([
      'A00-LEC',
      'A01-LAB',
      'A02-LAB',
      'A03-TUT',
      'B00-LEC',
      'B01-LAB',
      'B02-LAB',
      'B03-TUT',
      'B04-TUT',
      'C00-LEC',
      'C01-LAB',
      'C02-LAB',
      'C03-TUT',
      'C04-LAB',
    ]);
    expect(sections[0]).toEqual({
      code: 'A00',
      component: 'LEC',
      session: 'FullSess.',
      status: 'open',
      meetings: [
        {
          days: 'We',
          start: '19:00',
          end: '21:50',
          instructor: 'Instructor A',
          startDate: '2026-09-09',
          endDate: '2026-12-09',
        },
      ],
    });
    // A lecture that meets twice a week has one line per meeting, each with its own instructor and dates.
    expect(sections[4]!.meetings.map((m) => [m.days, m.start, m.end, m.instructor])).toEqual([
      ['Tu', '10:00', '11:20', 'Instructor B'],
      ['Th', '08:30', '09:50', 'Instructor B'],
    ]);
  });
});

describe('parseSearchPage', () => {
  it('assigns sections to the course header before them', () => {
    const page = parseSearchPage(
      resultsPage([
        {
          title: 'ABC 1101 - First &amp; Second',
          sections: [
            { label: 'A00-LEC', dayTimes: ['Mo 08:30 - 09:50'], instructors: ['Staff'], dates: [FULL] },
          ],
        },
        {
          title: 'ABC 1502 - L&#039;autre cours',
          sections: [
            { label: 'A00-LEC', dayTimes: ['Tu 13:00 - 14:20'], instructors: ['Ann Example'], dates: [FULL] },
            {
              label: 'A01-DGD',
              dayTimes: ['N/A 00:00 - 00:00'],
              instructors: ['Ann Example'],
              dates: [FULL],
              status: 'Closed',
            },
          ],
        },
      ]),
    );
    expect(page.kind).toBe('results');
    if (page.kind !== 'results') return;
    expect(page.courses.map((c) => [c.number, c.title, c.sections.length])).toEqual([
      ['1101', 'First & Second', 1],
      ['1502', "L'autre cours", 2],
    ]);
    expect(page.courses[1]!.sections[1]!.status).toBe('closed');
  });

  it('keeps the count the page reports, so a short read can be detected', () => {
    const page = parseSearchPage(
      resultsPage(
        [
          {
            title: 'ABC 1101 - Course',
            sections: [
              { label: 'A00-LEC', dayTimes: ['Mo 08:30 - 09:50'], instructors: ['Staff'], dates: [FULL] },
            ],
          },
        ],
        3,
      ),
    );
    expect(page.kind === 'results' && [page.reportedSections, countSections(page.courses)]).toEqual([3, 1]);
  });

  it('recognises the empty and the over-the-cap answers', () => {
    expect(parseSearchPage(messagePage('No classes found'))).toEqual({ kind: 'none' });
    expect(
      parseSearchPage(
        messagePage(
          'Your search will exceed the maximum limit of 300 sections.&nbsp; Specify additional criteria to continue.',
        ),
      ),
    ).toEqual({ kind: 'too-many' });
    expect(parseSearchPage(messagePage('Something else'))).toEqual({
      kind: 'unexpected',
      message: 'Something else',
    });
    expect(parseSearchPage('<html></html>').kind).toBe('unexpected');
  });
});

describe('search form and subject list', () => {
  it('reads the session tokens, terms and components', () => {
    expect(parseSearchForm(searchFormPage())).toEqual({
      icsid: 'abcDEF123+/=',
      stateNum: '1',
      terms: [
        { code: '2269', label: '2026 Fall Term' },
        { code: '2271', label: '2027 Winter Term' },
      ],
      components: [
        { code: 'DGD', label: 'Discussion Group' },
        { code: 'LAB', label: 'Laboratory' },
        { code: 'LEC', label: 'Lecture' },
      ],
      modes: [],
      sessions: [],
      locations: [],
    });
    expect(parseSearchForm('<html>cookies required</html>')).toBeNull();
  });

  it('reads subject codes with their names', () => {
    expect(
      parseSubjectList(
        subjectListPage([
          ['CSI', 'Computer Science'],
          ['GNG', 'General Engineering &amp; Design'],
        ]),
      ),
    ).toEqual([
      { code: 'CSI', name: 'Computer Science' },
      { code: 'GNG', name: 'General Engineering & Design' },
    ]);
  });

  it('decodes entities and collapses whitespace', () => {
    expect(decodeText(' A&amp;B&nbsp;&#233;t&#xE9; <b>x</b>\n y ')).toBe('A&B été x y');
  });
});

describe('small conversions', () => {
  it('maps day codes, including several in one cell', () => {
    expect(daysOf('Tu')).toEqual([1]);
    expect(daysOf('MoWeFr')).toEqual([0, 2, 4]);
    expect(daysOf('Sa')).toEqual([5]);
    expect(daysOf('N/A')).toEqual([]);
  });

  it('takes the group from a section code by dropping its two-digit number', () => {
    expect(['A00', 'A02', 'AA00', 'F100', 'FG00', 'A', 'II0'].map(groupOf)).toEqual([
      'A',
      'A',
      'AA',
      'F1',
      'FG',
      'A',
      'I',
    ]);
  });

  it('derives the language from the second digit of the course number', () => {
    expect(['2110', '1320', '3430', '4141'].map(languageOf)).toEqual(['en', 'en', 'en', 'en']);
    expect(['2510', '1620', '3705', '4806'].map(languageOf)).toEqual(['fr', 'fr', 'fr', 'fr']);
    expect(['4900', '2010'].map(languageOf)).toEqual(['bilingual', 'bilingual']);
  });

  it('names terms from the labels the search offers', () => {
    expect(termIdentity('2026 Fall Term')).toEqual({ id: '2026-fall', name: 'Fall 2026' });
    expect(termIdentity('2027 Winter Term')).toEqual({ id: '2027-winter', name: 'Winter 2027' });
    expect(termIdentity('2027 Spring/Summer Term')).toEqual({
      id: '2027-summer',
      name: 'Spring-Summer 2027',
    });
    expect(termIdentity('Something else')).toBeNull();
  });
});

describe('shareFloatingComponents', () => {
  const groups = (spec: Record<string, Record<string, string[]>>) =>
    new Map(Object.entries(spec).map(([id, components]) => [id, new Map(Object.entries(components))]));
  const shape = (g: Map<string, Map<string, string[]>>) =>
    Object.fromEntries([...g].map(([id, components]) => [id, Object.fromEntries(components)]));

  it('gives labs listed under their own letter to every lecture group', () => {
    const g = groups({
      A: { LEC: ['A00'], DGD: ['A01'] },
      B: { LEC: ['B00'], DGD: ['B01'] },
      Z: { LAB: ['Z01', 'Z02'] },
    });
    shareFloatingComponents(g);
    expect(shape(g)).toEqual({
      A: { LEC: ['A00'], DGD: ['A01'], LAB: ['Z01', 'Z02'] },
      B: { LEC: ['B00'], DGD: ['B01'], LAB: ['Z01', 'Z02'] },
    });
  });

  it('pools several floating groups of the same kind', () => {
    const g = groups({ A: { LEC: ['A00'] }, Y: { DGD: ['Y01'] }, Z: { DGD: ['Z01'], LAB: ['Z02'] } });
    shareFloatingComponents(g);
    expect(shape(g)).toEqual({ A: { LEC: ['A00'], DGD: ['Y01', 'Z01'], LAB: ['Z02'] } });
  });

  it('only fills a kind a group lacks, and leaves an unneeded floating group alone', () => {
    const g = groups({ A: { LAB: ['A00'], TUT: ['A01'] }, B: { LAB: ['B00'] }, C: { TUT: ['C01'] } });
    shareFloatingComponents(g);
    // B had no tutorial, so it takes C's. A keeps only its own.
    expect(shape(g)).toEqual({ A: { LAB: ['A00'], TUT: ['A01'] }, B: { LAB: ['B00'], TUT: ['C01'] } });

    const all = groups({ A: { LAB: ['A00'], TUT: ['A01'] }, C: { TUT: ['C01'] } });
    shareFloatingComponents(all);
    expect(shape(all)).toEqual({ A: { LAB: ['A00'], TUT: ['A01'] }, C: { TUT: ['C01'] } });
  });

  it('does nothing when every group has the leading component', () => {
    const g = groups({ A: { LEC: ['A00'], LAB: ['A01'] }, B: { LEC: ['B00'] } });
    shareFloatingComponents(g);
    expect(shape(g)).toEqual({ A: { LEC: ['A00'], LAB: ['A01'] }, B: { LEC: ['B00'] } });
  });
});

describe('assembleTerm', () => {
  const term = { id: '2026-fall', name: 'Fall 2026' };
  const at = '2026-11-30T09:00:00.000Z';
  const subjects = new Map([['CSI', 'Computer Science']]);
  const meeting = (days: string, start: string, end: string, instructor = 'Ann Example', dates = FULL) => {
    const [startDate = null, endDate = null] = dates.split(' - ');
    return { days, start, end, instructor, startDate, endDate };
  };
  const raw: RawCourse[] = [
    {
      subject: 'CSI',
      number: '2110',
      title: 'Data Structures',
      sections: [
        {
          code: 'A02',
          component: 'LAB',
          session: 'FullSess.',
          status: 'closed',
          meetings: [meeting('Mo', '11:30', '12:50')],
        },
        {
          code: 'A00',
          component: 'LEC',
          session: 'FullSess.',
          status: 'open',
          meetings: [meeting('Tu', '10:00', '11:20'), meeting('Th', '08:30', '09:50', 'Bob Sample')],
        },
        {
          code: 'A01',
          component: 'LAB',
          session: 'FullSess.',
          status: 'open',
          meetings: [meeting('Tu', '13:00', '14:20', 'Staff')],
        },
        {
          code: 'B00',
          component: 'LEC',
          session: 'FullSess.',
          status: 'open',
          meetings: [meeting('N/A', '00:00', '00:00')],
        },
      ],
    },
    {
      subject: 'CSI',
      number: '2510',
      title: 'Structures de données',
      sections: [
        {
          code: 'A00',
          component: 'LEC',
          session: 'FullSess.',
          status: 'open',
          meetings: [meeting('We', '13:00', '14:20', 'Ann Example', '2026-09-09 - 2026-10-21')],
        },
      ],
    },
    { subject: 'CSI', number: '21', title: 'Odd code', sections: [] },
  ];
  const { dataset, skipped } = assembleTerm(term, raw, subjects, at);
  const course = (code: string) => dataset.courses.find((c) => c.code === code)!;

  it('produces a dataset the app accepts', () => {
    const parsed = parseTermDataset(JSON.parse(JSON.stringify(dataset)));
    expect(parsed.ok ? null : parsed.error).toBeNull();
    expect(dataset.synthetic).toBe(false);
    expect(dataset.term).toEqual({ ...term, startDate: '2026-09-09', endDate: '2026-12-09' });
  });

  it('groups sections by letter, lecture first, in section order', () => {
    expect(
      course('CSI2110').sectionGroups.map((g) => [
        g.id,
        g.components.map((c) => `${c.kind}:${c.sections.map((s) => s.code).join(',')}`),
      ]),
    ).toEqual([
      ['A', ['LEC:A00', 'LAB:A01,A02']],
      ['B', ['LEC:B00']],
    ]);
  });

  it('carries only what the source states', () => {
    const lecture = course('CSI2110').sectionGroups[0]!.components[0]!.sections[0]!;
    expect(lecture).toMatchObject({ id: 'CSI2110-A00', language: 'en', delivery: 'unknown' });
    expect(lecture.availability).toMatchObject({
      status: 'open',
      capacity: null,
      enrolled: null,
      waitlistSize: null,
    });
    expect(course('CSI2110').credits).toBeNull();
    expect(course('CSI2110').department).toBe('Computer Science');
    expect(course('CSI2110').sectionGroups[0]!.components[1]!.sections[1]!.availability.status).toBe(
      'closed',
    );
    expect(course('CSI2510').sectionGroups[0]!.components[0]!.sections[0]!.language).toBe('fr');
  });

  it('leaves out dates equal to the term and keeps shorter ranges', () => {
    const fullTerm = course('CSI2110').sectionGroups[0]!.components[0]!.sections[0]!.meetings[0]!;
    expect(fullTerm).toEqual({ type: 'timed', day: 1, start: 600, end: 680, weekPattern: 'every' });
    const halfTerm = course('CSI2510').sectionGroups[0]!.components[0]!.sections[0]!.meetings[0]!;
    expect(halfTerm).toMatchObject({ startDate: '2026-09-09', endDate: '2026-10-21' });
  });

  it('treats a section with no published time as unscheduled', () => {
    expect(course('CSI2110').sectionGroups[1]!.components[0]!.sections[0]!.meetings).toEqual([
      { type: 'async' },
    ]);
  });

  it('lists each instructor once, ignores "Staff" and gives no rating', () => {
    expect(dataset.instructors).toEqual([
      { id: 'i-ann-example', name: 'Ann Example', rating: null },
      { id: 'i-bob-sample', name: 'Bob Sample', rating: null },
    ]);
    const lecture = course('CSI2110').sectionGroups[0]!.components[0]!.sections[0]!;
    expect(lecture.instructorIds).toEqual(['i-ann-example', 'i-bob-sample']);
    expect(course('CSI2110').sectionGroups[0]!.components[1]!.sections[0]!.instructorIds).toEqual([]);
  });

  it('reports what it leaves out', () => {
    expect(dataset.courses.map((c) => c.code)).toEqual(['CSI2110', 'CSI2510']);
    expect(skipped).toEqual(['CSI21: course code is not in the usual format']);
  });

  it('accepts five-digit course numbers and drops the cross-listing note from titles', () => {
    const part: RawCourse = {
      subject: 'CSI',
      number: '40061',
      title: 'Research Project (Part 1 of 2) (+1 combined)',
      sections: [{ code: 'A00', component: 'REC', session: 'FullSess.', status: 'open', meetings: [] }],
    };
    const result = assembleTerm(term, [part], subjects, at);
    expect(result.skipped).toEqual([]);
    expect(result.dataset.courses.map((c) => [c.code, c.title])).toEqual([
      ['CSI40061', 'Research Project (Part 1 of 2)'],
    ]);
    expect(parseTermDataset(JSON.parse(JSON.stringify(result.dataset))).ok).toBe(true);
  });

  it('keeps two-letter lecture groups apart', () => {
    const many: RawCourse = {
      subject: 'CSI',
      number: '1100',
      title: 'Many groups',
      sections: ['AA00', 'AB00', 'AA01'].map((code) => ({
        code,
        component: code.endsWith('00') ? 'LEC' : 'DGD',
        session: 'FullSess.',
        status: 'open' as const,
        meetings: [meeting('Mo', '10:00', '11:20')],
      })),
    };
    const groups = assembleTerm(term, [many], subjects, at).dataset.courses[0]!.sectionGroups;
    expect(groups.map((g) => [g.id, g.components.map((c) => c.kind)])).toEqual([
      ['AA', ['LEC', 'DGD']],
      ['AB', ['LEC']],
    ]);
  });

  it('shares a lab listed under its own letter, and the result is a dataset the app accepts', () => {
    const shared: RawCourse = {
      subject: 'CSI',
      number: '1311',
      title: 'Shared labs',
      sections: [
        {
          code: 'A00',
          component: 'LEC',
          session: 'FullSess.',
          status: 'open',
          meetings: [meeting('Mo', '08:30', '09:50')],
        },
        {
          code: 'B00',
          component: 'LEC',
          session: 'FullSess.',
          status: 'open',
          meetings: [meeting('Tu', '08:30', '09:50')],
        },
        {
          code: 'Z01',
          component: 'LAB',
          session: 'FullSess.',
          status: 'open',
          meetings: [meeting('We', '13:00', '15:50')],
        },
      ],
    };
    const result = assembleTerm(term, [shared], subjects, at).dataset;
    expect(
      result.courses[0]!.sectionGroups.map((g) => [
        g.id,
        g.components.map((c) => c.sections.map((x) => x.id)),
      ]),
    ).toEqual([
      ['A', [['CSI1311-A00'], ['CSI1311-Z01']]],
      ['B', [['CSI1311-B00'], ['CSI1311-Z01']]],
    ]);
    const parsed = parseTermDataset(JSON.parse(JSON.stringify(result)));
    expect(parsed.ok ? null : parsed.error).toBeNull();
  });

  it('takes the term dates from the regular session, not from the widest range', () => {
    const regular = (code: string) => ({
      code,
      component: 'LEC',
      session: 'FullSess.',
      status: 'open' as const,
      meetings: [meeting('Mo', '10:00', '11:20')],
    });
    const fullYear = {
      code: 'C00',
      component: 'LEC',
      session: 'FullYear',
      status: 'open' as const,
      meetings: [meeting('Tu', '10:00', '11:20', 'Ann Example', '2026-05-11 - 2027-04-27')],
    };
    const result = assembleTerm(
      term,
      [
        {
          subject: 'CSI',
          number: '3000',
          title: 'Mixed',
          sections: [regular('A00'), regular('B00'), fullYear],
        },
      ],
      subjects,
      at,
    ).dataset;
    expect(result.term).toMatchObject({ startDate: '2026-09-09', endDate: '2026-12-09' });
    const meetings = result.courses[0]!.sectionGroups.map((g) => g.components[0]!.sections[0]!.meetings[0]);
    expect(meetings[0]).not.toHaveProperty('startDate');
    expect(meetings[2]).toMatchObject({ startDate: '2026-05-11', endDate: '2027-04-27' });
    expect(parseTermDataset(JSON.parse(JSON.stringify(result))).ok).toBe(true);
  });

  it('merges a course that arrives on several pages', () => {
    const [first, second] = [raw[0]!.sections.slice(0, 2), raw[0]!.sections.slice(1)];
    const split: RawCourse[] = [
      { ...raw[0]!, sections: first },
      { ...raw[0]!, sections: second },
    ];
    const merged = assembleTerm(term, split, subjects, at).dataset.courses[0]!;
    expect(
      merged.sectionGroups.flatMap((g) => g.components.flatMap((c) => c.sections.map((s) => s.id))),
    ).toEqual(['CSI2110-A00', 'CSI2110-A01', 'CSI2110-A02', 'CSI2110-B00']);
  });
});
