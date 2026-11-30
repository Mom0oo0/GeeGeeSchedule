/**
 * Builds pages shaped like uOttawa's public class search, using the same element ids and markup the
 * real pages use (single-quoted attributes, `<br />` between meeting lines, a status image whose
 * `alt` is Open or Closed). Names and courses here are invented.
 */
export interface FixtureSection {
  readonly label: string; // "A00-LEC"
  readonly session?: string;
  readonly dayTimes: readonly string[];
  readonly instructors: readonly string[];
  readonly dates: readonly string[];
  readonly status?: 'Open' | 'Closed';
}

export interface FixtureCourse {
  readonly title: string; // "CSI 2110 - Data Structures &amp; Algorithms"
  readonly sections: readonly FixtureSection[];
}

const cell = (id: string, lines: readonly string[]) =>
  `<td class='PSLEVEL3GRIDODDROW'  align='left'>\n<DIV    id='win0div${id}'><span  class='PSLONGEDITBOX' id='${id}' >${lines.join('<br />')}</span>\n</DIV></td>`;

function section(index: number, s: FixtureSection): string {
  const status = s.status ?? 'Open';
  return [
    `<tr><td class='PSLEVEL3GRIDODDROW'  align='left'>`,
    `<DIV    id='win0divMTG_CLASS_NBR$${index}'><span id='MTG_CLASS_NBR$span$${index}'  class='PSHYPERLINK' ><a name='MTG_CLASS_NBR$${index}' id='MTG_CLASS_NBR$${index}'  href="javascript:submitAction_win0(document.win0,'MTG_CLASS_NBR$${index}');"  class='PSHYPERLINK' >Details</a></span></DIV></td>`,
    `<td class='PSLEVEL3GRIDODDROW'  align='left'>`,
    `<DIV    id='win0divMTG_CLASSNAME$${index}'><span id='MTG_CLASSNAME$span$${index}'  class='PSHYPERLINK'  title=' ' ><a name='MTG_CLASSNAME$${index}' id='MTG_CLASSNAME$${index}'  ptlinktgt='pt_peoplecode' tabindex='79' onclick='javascript:cancelBubble(event);' href="javascript:submitAction_win0(document.win0,'MTG_CLASSNAME$${index}');"  class='PSHYPERLINK' >${s.label}<br />${s.session ?? 'FullSess.'}</a></span></DIV></td>`,
    cell(`MTG_DAYTIME$${index}`, s.dayTimes),
    cell(`MTG_INSTR$${index}`, s.instructors),
    cell(`MTG_TOPIC$${index}`, s.dates),
    `<td class='PSLEVEL3GRIDODDROW'  align='left'>`,
    `<DIV    id='win0divDERIVED_CLSRCH_SSR_STATUS_LONG$${index}'><div  style="min-width:41px; " >`,
    `<!-- Begin HTML Area Name Undisclosed -->`,
    `<img src="/cs/csprpr9pub/cache/PS_CS_STATUS_${status.toUpperCase()}_ICN_1.gif" width="16" height="16" alt="${status}" STYLE="vertical-align:middle">`,
    `<!-- End HTML Area -->`,
    `</div>`,
    `</DIV></td>`,
    `</tr>`,
  ].join('\n');
}

/** A results page. `reported` defaults to the number of sections actually on the page. */
export function resultsPage(courses: readonly FixtureCourse[], reported?: number): string {
  let index = 0;
  const total = courses.reduce((n, c) => n + c.sections.length, 0);
  const body = courses
    .map((course, c) => {
      const header = `<tr><td class='PSGROUPBOXLABEL'  align='left'><DIV    id='win0divSSR_CLSRSLT_WRK_GROUPBOX2GP$${c}'><a class='PSHYPERLINK PTCOLLAPSE_ARROW' title='Collapse section ${course.title}' name='SSR_CLSRSLT_WRK_GROUPBOX2$${c}' id='SSR_CLSRSLT_WRK_GROUPBOX2$${c}' tabindex='36' href="javascript:submitAction_win0(document.win0,'SSR_CLSRSLT_WRK_GROUPBOX2$${c}');" aria-expanded='true' role='button'><img src='/cs/x.png' alt='' /></a>&nbsp;${course.title}&nbsp;</DIV></td></tr>`;
      return header + '\n' + course.sections.map((s) => section(index++, s)).join('\n');
    })
    .join('\n');
  return `<html><body><form name='win0'><table><tr><td class='PSGROUPBOXLABEL'  align='left'>${reported ?? total} class section(s) found</td></tr>\n${body}\n</table></form></body></html>`;
}

export function messagePage(message: string): string {
  return `<html><body><form name='win0'><span class='SSSMSGALERTTEXT' style='display:block; width:480px;' id='DERIVED_CLSMSG_ERROR_TEXT' >${message}</span></form></body></html>`;
}

export function searchFormPage(): string {
  return [
    `<html><body><form name='win0'>`,
    `<input type='hidden' name='ICStateNum' id='ICStateNum' value='1' />`,
    `<input type='hidden' name='ICSID' id='ICSID' value='abcDEF123+/=' />`,
    `<select name='CLASS_SRCH_WRK2_STRM$35$' id='CLASS_SRCH_WRK2_STRM$35$' tabindex='22' size='1' class='PSDROPDOWNLIST'>`,
    `<option value=""></option>`,
    `<option value="2269" selected='selected'>2026 Fall Term</option>`,
    `<option value="2271">2027 Winter Term</option>`,
    `</select>`,
    `<select name='SSR_CLSRCH_WRK_SSR_COMPONENT$0' id='SSR_CLSRCH_WRK_SSR_COMPONENT$0' class='PSDROPDOWNLIST'>`,
    `<option value="" selected='selected'></option>`,
    `<option value="DGD">Discussion Group</option>`,
    `<option value="LAB">Laboratory</option>`,
    `<option value="LEC">Lecture</option>`,
    `</select>`,
    `</form></body></html>`,
  ].join('\n');
}

export function subjectListPage(subjects: readonly (readonly [string, string])[]): string {
  return subjects
    .map(
      ([code, name], i) =>
        `<span  class='PSEDITBOX_DISPONLY' id='SSR_CLSRCH_SUBJ_SUBJECT$${i}' >${code}</span><span  class='PSEDITBOX_DISPONLY' id='SUBJECT_TBL_DESCRFORMAL$${i}' >${name}</span>`,
    )
    .join('\n');
}
