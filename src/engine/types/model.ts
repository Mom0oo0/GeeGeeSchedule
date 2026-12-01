/**
 * Domain model for courses, sections and meetings.
 * Normative definitions: docs/scheduling-semantics.md §1–§2, §5.
 */

/** Minutes after local midnight (America/Toronto), 0–1440. */
export type Minutes = number;

/** 0 = Monday … 6 = Sunday. */
export type DayOfWeek = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export const WEEKDAYS: readonly DayOfWeek[] = [0, 1, 2, 3, 4];
export const ALL_DAYS: readonly DayOfWeek[] = [0, 1, 2, 3, 4, 5, 6];

/** ISO calendar date, YYYY-MM-DD. Lexicographic order is chronological order. */
export type IsoDate = string;

/** ISO 8601 timestamp with offset, e.g. 2026-11-29T14:00:00Z. */
export type IsoTimestamp = string;

export type WeekPattern = 'every' | 'odd' | 'even';

export type Language = 'en' | 'fr' | 'bilingual';

/** `unknown` when the data source does not publish how a section is taught. */
export type DeliveryMode = 'in-person' | 'online' | 'hybrid' | 'unknown';

/**
 * uOttawa component code as published: LEC (lecture), LAB, TUT, DGD (discussion group), SEM, and
 * others such as REC (research) or TLB (theory and laboratory). The engine treats it as an opaque
 * label: one section is chosen per component, whatever its kind.
 */
export type ComponentKind = string;

export interface Location {
  readonly campus: string;
  readonly building: string;
  readonly room: string;
}

export interface TimedMeeting {
  readonly type: 'timed';
  readonly day: DayOfWeek;
  readonly start: Minutes;
  readonly end: Minutes;
  readonly weekPattern: WeekPattern;
  /** Inclusive. Missing means the term's start date. */
  readonly startDate?: IsoDate;
  /** Inclusive. Missing means the term's end date. */
  readonly endDate?: IsoDate;
  readonly location?: Location;
}

/** The meeting exists but its time has not been published. */
export interface TbaMeeting {
  readonly type: 'tba';
}

/** No scheduled time (asynchronous online work). */
export interface AsyncMeeting {
  readonly type: 'async';
}

export type Meeting = TimedMeeting | TbaMeeting | AsyncMeeting;

export type AvailabilityStatus = 'open' | 'closed' | 'waitlist' | 'cancelled' | 'unknown';

export interface Availability {
  /** Source of truth for admissibility; never derived from the counts. */
  readonly status: AvailabilityStatus;
  readonly capacity: number | null;
  readonly enrolled: number | null;
  readonly waitlistCapacity: number | null;
  readonly waitlistSize: number | null;
  /** Seats held for specific programs; publicly open seats may not be open to everyone. */
  readonly reservedSeats: number | null;
  /** Human-readable restrictions as published (display only). */
  readonly restrictions: readonly string[];
  readonly updatedAt: IsoTimestamp;
}

export interface Section {
  /** Globally unique within a term, e.g. "CSI2110-A01". */
  readonly id: string;
  /** Display code within the course, e.g. "A01". */
  readonly code: string;
  readonly kind: ComponentKind;
  readonly instructorIds: readonly string[];
  readonly language: Language;
  readonly delivery: DeliveryMode;
  readonly meetings: readonly Meeting[];
  readonly availability: Availability;
}

export interface Component {
  readonly kind: ComponentKind;
  /** Alternatives: exactly one is chosen. */
  readonly sections: readonly Section[];
}

export interface SectionGroup {
  /** uOttawa group letter, e.g. "A". */
  readonly id: string;
  /** Every component must be satisfied by one section. */
  readonly components: readonly Component[];
}

export interface Course {
  /** Normalized code without spaces, e.g. "CSI2110". */
  readonly code: string;
  readonly title: string;
  /** Units, or null when the data source does not publish them. */
  readonly credits: number | null;
  readonly faculty?: string;
  readonly department?: string;
  readonly description?: string;
  /** A page with the course's past grade distributions, when one exists (display only). */
  readonly gradesUrl?: string;
  readonly sectionGroups: readonly SectionGroup[];
}

export interface Term {
  /** e.g. "2026-fall". */
  readonly id: string;
  readonly name: string;
  readonly startDate: IsoDate;
  readonly endDate: IsoDate;
}

export interface InstructorRating {
  /** Mean rating on a 1–5 scale. */
  readonly overall: number;
  readonly reviewCount: number;
  /** 1–5, when the source provides it. */
  readonly difficulty: number | null;
  readonly sourceUrl: string | null;
  readonly updatedAt: IsoTimestamp;
}

export interface Instructor {
  readonly id: string;
  readonly name: string;
  /** null when no rating is available (distinct from a low rating). */
  readonly rating: InstructorRating | null;
}
