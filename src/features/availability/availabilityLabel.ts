import type { Availability } from '@/engine';
import type { I18n } from '@/i18n';

export type AvailabilityTone = 'ok' | 'warn' | 'bad' | 'neutral';

export interface AvailabilityLabel {
  readonly text: string;
  readonly tone: AvailabilityTone;
  /** Shown alongside open sections whose seats may not be open to everyone. */
  readonly reservedNote: string | null;
}

/** Text first, colour second: every status reads correctly without its colour (WCAG 1.4.1). */
export function availabilityLabel(a: Availability, i18n: I18n): AvailabilityLabel {
  const reservedNote =
    a.reservedSeats !== null && a.reservedSeats > 0
      ? i18n.tn('availability.reserved', a.reservedSeats)
      : null;
  switch (a.status) {
    case 'open': {
      const seats = a.capacity !== null && a.enrolled !== null ? Math.max(0, a.capacity - a.enrolled) : null;
      return {
        text: seats === null ? i18n.t('availability.open') : i18n.tn('availability.openSeats', seats),
        tone: 'ok',
        reservedNote,
      };
    }
    case 'waitlist': {
      let text = i18n.t('availability.waitlist');
      if (a.waitlistSize !== null && a.waitlistCapacity !== null) {
        text = i18n.t('availability.waitlistSize', { size: a.waitlistSize, capacity: a.waitlistCapacity });
      } else if (a.waitlistSize !== null) {
        text = i18n.t('availability.waitlistSizeOnly', { size: a.waitlistSize });
      }
      return { text, tone: 'warn', reservedNote };
    }
    case 'closed':
      return { text: i18n.t('availability.closed'), tone: 'bad', reservedNote };
    case 'cancelled':
      return { text: i18n.t('availability.cancelled'), tone: 'bad', reservedNote: null };
    case 'unknown':
      return { text: i18n.t('availability.unknown'), tone: 'neutral', reservedNote: null };
  }
}
