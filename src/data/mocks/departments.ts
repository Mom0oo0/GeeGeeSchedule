/**
 * Faculty and department metadata for the demo catalog: where each department usually teaches
 * (so rooms look plausible) and which program reservations its sections typically carry.
 */

export type DepartmentKey =
  | 'eecs'
  | 'eng'
  | 'mech'
  | 'math'
  | 'phys'
  | 'chem'
  | 'bio'
  | 'eco'
  | 'psy'
  | 'pol'
  | 'crm'
  | 'phi'
  | 'his'
  | 'engl'
  | 'geo'
  | 'cmn'
  | 'telfer'
  | 'health';

export interface Department {
  readonly faculty: string;
  readonly department: string;
  readonly lectureBuildings: readonly string[];
  readonly labBuildings: readonly string[];
  readonly restrictions: readonly string[];
  /** Relative share of the instructor roster. */
  readonly instructorWeight: number;
}

const ENGINEERING = 'Faculty of Engineering';
const SCIENCE = 'Faculty of Science';
const SOCIAL = 'Faculty of Social Sciences';
const ARTS = 'Faculty of Arts';

export const DEPARTMENTS: Readonly<Record<DepartmentKey, Department>> = {
  eecs: {
    faculty: ENGINEERING,
    department: 'School of Electrical Engineering and Computer Science',
    lectureBuildings: ['STE', 'CBY', 'MRT', 'CRX', 'LMX'],
    labBuildings: ['STE', 'CBY'],
    restrictions: [
      'Reserved for students in the B.A.Sc. Software Engineering program',
      'Reserved for students in the B.Sc. Computer Science program',
      'Reserved for students in the B.A.Sc. Computer Engineering program',
    ],
    instructorWeight: 40,
  },
  eng: {
    faculty: ENGINEERING,
    department: 'Faculty of Engineering',
    lectureBuildings: ['STE', 'CBY', 'CRX'],
    labBuildings: ['STE', 'CBY'],
    restrictions: ['Reserved for students in the Faculty of Engineering', 'Reserved for first-year students'],
    instructorWeight: 8,
  },
  mech: {
    faculty: ENGINEERING,
    department: 'Department of Mechanical Engineering',
    lectureBuildings: ['CBY', 'STE', 'SMD'],
    labBuildings: ['CBY'],
    restrictions: ['Reserved for students in the B.A.Sc. Mechanical Engineering program'],
    instructorWeight: 6,
  },
  math: {
    faculty: SCIENCE,
    department: 'Department of Mathematics and Statistics',
    lectureBuildings: ['MRT', 'LMX', 'CRX', 'STE', 'FTX', 'VNR'],
    labBuildings: ['STE'],
    restrictions: [
      'Reserved for students in the Faculty of Engineering',
      'Reserved for students in the Faculty of Science',
    ],
    instructorWeight: 22,
  },
  phys: {
    faculty: SCIENCE,
    department: 'Department of Physics',
    lectureBuildings: ['MRT', 'CRX', 'LMX'],
    labBuildings: ['MRT', 'GSD'],
    restrictions: ['Reserved for students in the Faculty of Science'],
    instructorWeight: 6,
  },
  chem: {
    faculty: SCIENCE,
    department: 'Department of Chemistry and Biomolecular Sciences',
    lectureBuildings: ['MRT', 'CRX', 'VNR'],
    labBuildings: ['GSD', 'MRT'],
    restrictions: ['Reserved for students in the Faculty of Science'],
    instructorWeight: 6,
  },
  bio: {
    faculty: SCIENCE,
    department: 'Department of Biology',
    lectureBuildings: ['MRT', 'CRX', 'VNR'],
    labBuildings: ['GSD'],
    restrictions: ['Reserved for students in the B.Sc. Biology program'],
    instructorWeight: 5,
  },
  eco: {
    faculty: SOCIAL,
    department: 'Department of Economics',
    lectureBuildings: ['FTX', 'DMS', 'VNR', 'MRT'],
    labBuildings: ['FTX'],
    restrictions: ['Reserved for students in the B.Soc.Sc. Economics program'],
    instructorWeight: 10,
  },
  psy: {
    faculty: SOCIAL,
    department: 'School of Psychology',
    lectureBuildings: ['VNR', 'MRT', 'CRX', 'FTX'],
    labBuildings: ['VNR'],
    restrictions: ['Reserved for students in the B.A. or B.Sc. Psychology program'],
    instructorWeight: 8,
  },
  pol: {
    faculty: SOCIAL,
    department: 'School of Political Studies',
    lectureBuildings: ['FTX', 'DMS', 'TBT'],
    labBuildings: ['FTX'],
    restrictions: ['Reserved for students in the B.Soc.Sc. programs'],
    instructorWeight: 5,
  },
  crm: {
    faculty: SOCIAL,
    department: 'Department of Criminology',
    lectureBuildings: ['FTX', 'VNR'],
    labBuildings: ['FTX'],
    restrictions: [],
    instructorWeight: 3,
  },
  phi: {
    faculty: ARTS,
    department: 'Department of Philosophy',
    lectureBuildings: ['DMS', 'TBT', 'SMD', 'HGN'],
    labBuildings: ['SMD'],
    restrictions: [],
    instructorWeight: 6,
  },
  his: {
    faculty: ARTS,
    department: 'Department of History',
    lectureBuildings: ['DMS', 'SMD', 'TBT'],
    labBuildings: ['SMD'],
    restrictions: [],
    instructorWeight: 5,
  },
  engl: {
    faculty: ARTS,
    department: 'Department of English',
    lectureBuildings: ['SMD', 'HGN', 'DMS'],
    labBuildings: ['SMD'],
    restrictions: ['Reserved for students in the Faculty of Engineering'],
    instructorWeight: 6,
  },
  geo: {
    faculty: ARTS,
    department: 'Department of Geography, Environment and Geomatics',
    lectureBuildings: ['SMD', 'LMX'],
    labBuildings: ['SMD'],
    restrictions: [],
    instructorWeight: 2,
  },
  cmn: {
    faculty: ARTS,
    department: 'Department of Communication',
    lectureBuildings: ['DMS', 'LMX', 'TBT'],
    labBuildings: ['DMS'],
    restrictions: [],
    instructorWeight: 2,
  },
  telfer: {
    faculty: 'Telfer School of Management',
    department: 'Telfer School of Management',
    lectureBuildings: ['DMS'],
    labBuildings: ['DMS'],
    restrictions: ['Reserved for students in the B.Com. program'],
    instructorWeight: 8,
  },
  health: {
    faculty: 'Faculty of Health Sciences',
    department: 'Interdisciplinary School of Health Sciences',
    lectureBuildings: ['MNT', 'LMX', 'KED'],
    labBuildings: ['MNT'],
    restrictions: ['Reserved for students in the B.Sc. Health Sciences program'],
    instructorWeight: 5,
  },
};

export const DEPARTMENT_KEYS = Object.keys(DEPARTMENTS) as DepartmentKey[];
