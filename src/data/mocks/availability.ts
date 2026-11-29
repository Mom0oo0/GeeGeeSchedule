import type { Availability, AvailabilityStatus, ComponentKind } from '@/engine/types';
import { SNAPSHOT_AT } from './constants';
import type { Rng } from './prng';

export interface AvailabilityOptions {
  /** Force a status (edge cases); otherwise one is drawn. */
  readonly status?: AvailabilityStatus;
  /** Allow a random cancellation. Callers only allow it where an alternative section remains. */
  readonly canCancel?: boolean;
  /** Program reservation to attach; reservedSeats is derived from capacity. */
  readonly restriction?: string;
}

function capacityFor(rng: Rng, kind: ComponentKind): number {
  switch (kind) {
    case 'LEC':
      return 5 * rng.int(12, 64);
    case 'LAB':
      return rng.int(20, 36);
    case 'SEM':
    case 'WRK':
      return rng.int(20, 40);
    default:
      return 5 * rng.int(6, 12);
  }
}

function drawStatus(rng: Rng, canCancel: boolean): AvailabilityStatus {
  if (canCancel && rng.chance(0.03)) return 'cancelled';
  return rng.weighted<AvailabilityStatus>([
    ['open', 70],
    ['closed', 12],
    ['waitlist', 12],
    ['unknown', 6],
  ]);
}

/**
 * Counts are generated to agree with the status, as a real registrar snapshot would, but the
 * engine never derives status from them (docs/scheduling-semantics.md §5).
 */
export function makeAvailability(
  rng: Rng,
  kind: ComponentKind,
  options: AvailabilityOptions = {},
): Availability {
  const status = options.status ?? drawStatus(rng, options.canCancel ?? false);
  const capacity = capacityFor(rng, kind);
  const restrictions = options.restriction === undefined ? [] : [options.restriction];
  const reservedSeats =
    options.restriction === undefined ? null : Math.round(capacity * (0.2 + rng.next() * 0.3));
  const base = { status, reservedSeats, restrictions, updatedAt: SNAPSHOT_AT };

  switch (status) {
    case 'open': {
      const hasWaitlist = rng.chance(0.6);
      return {
        ...base,
        capacity,
        // Some feeds publish a status without counts.
        enrolled: rng.chance(0.06) ? null : rng.int(Math.floor(capacity * 0.35), capacity - 1),
        waitlistCapacity: hasWaitlist ? Math.max(5, Math.round(capacity * 0.1)) : null,
        waitlistSize: hasWaitlist ? 0 : null,
      };
    }
    case 'closed': {
      const hasWaitlist = rng.chance(0.4);
      return {
        ...base,
        capacity,
        enrolled: capacity,
        // A closed section with a waitlist is one whose waitlist is full.
        waitlistCapacity: hasWaitlist ? Math.max(5, Math.round(capacity * 0.1)) : 0,
        waitlistSize: hasWaitlist ? Math.max(5, Math.round(capacity * 0.1)) : 0,
      };
    }
    case 'waitlist': {
      const waitlistCapacity = Math.max(5, Math.round(capacity * 0.15));
      return {
        ...base,
        capacity,
        enrolled: capacity,
        waitlistCapacity,
        waitlistSize: rng.int(1, waitlistCapacity - 1),
      };
    }
    case 'cancelled':
      return { ...base, capacity, enrolled: 0, waitlistCapacity: null, waitlistSize: null };
    case 'unknown':
      return { ...base, capacity: null, enrolled: null, waitlistCapacity: null, waitlistSize: null };
  }
}
