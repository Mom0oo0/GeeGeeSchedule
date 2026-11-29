import type { Location } from '@/engine/types';
import type { Rng } from './prng';

export const MAIN_CAMPUS = 'Main';
export const ALTA_VISTA_CAMPUS = 'Roger Guindon (Alta Vista)';

/**
 * Room-number styles differ by building on the real campus (e.g. "STE B0138" vs "MRT 218"),
 * so each building gets its own pattern. Numbers are invented.
 */
const ROOM_STYLE: Readonly<Record<string, (rng: Rng) => string>> = {
  STE: (rng) => `${rng.pick(['A', 'B', 'C', 'F', 'G', 'H'])}0${rng.int(1, 9)}${rng.int(10, 59)}`,
  CBY: (rng) => `${rng.pick(['A', 'B', 'C', 'D'])}${rng.int(1, 7)}${rng.int(0, 2)}${rng.int(0, 9)}`,
  CRX: (rng) => `C${rng.int(1, 3)}${rng.int(0, 4)}${rng.int(0, 9)}`,
  DMS: (rng) => `${rng.int(1, 12)}${rng.pick(['1', '2', '5'])}${rng.int(0, 6)}${rng.int(0, 9)}`,
  VNR: (rng) => `${rng.int(1, 3)}0${rng.int(1, 9)}${rng.int(0, 9)}`,
  KED: (rng) => `B${rng.int(0, 1)}${rng.int(0, 2)}${rng.int(1, 9)}`,
  RGN: (rng) => `${rng.int(1, 4)}${rng.int(0, 2)}${rng.int(0, 9)}${rng.int(0, 9)}`,
};

function defaultRoom(rng: Rng): string {
  return `${rng.int(0, 3)}${rng.int(0, 5)}${rng.int(1, 9)}`;
}

export function room(rng: Rng, building: string, campus: string = MAIN_CAMPUS): Location {
  const style = ROOM_STYLE[building] ?? defaultRoom;
  return { campus, building, room: style(rng) };
}
