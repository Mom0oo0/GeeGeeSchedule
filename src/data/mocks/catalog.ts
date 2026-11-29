import type { DepartmentKey } from './departments';
import { FEATURED_INSTRUCTORS as FI } from './instructors';
import type { CourseSpec, EdgeShape, RegularShape } from './sections';

/**
 * Curated demo catalog. Codes and titles are modelled on University of Ottawa conventions so
 * the demo feels familiar, but this is NOT the official offering: which term a course runs in,
 * its structure and every section are synthetic. Descriptions are written for this demo.
 *
 * French-language twins use 5–8 as the second digit of the number (ITI 1121 ↔ ITI 1521),
 * as uOttawa does. Some courses exist in one language only.
 */

export type Season = 'fall' | 'winter';

export interface CatalogEntry extends CourseSpec {
  readonly seasons: readonly Season[];
}

type Extra = Partial<Omit<CourseSpec, 'code' | 'title' | 'dept' | 'language' | 'shape'>>;

const F: readonly Season[] = ['fall'];
const W: readonly Season[] = ['winter'];
const FW: readonly Season[] = ['fall', 'winter'];

function course(
  language: 'en' | 'fr',
  code: string,
  title: string,
  dept: DepartmentKey,
  seasons: readonly Season[],
  shape: RegularShape | EdgeShape,
  extra: Extra = {},
): CatalogEntry {
  return { code, title, dept, language, seasons, shape, credits: 3, ...extra };
}

const en = course.bind(null, 'en');
const fr = course.bind(null, 'fr');

const SEG_ONLY = 'Reserved for students in the B.A.Sc. Software Engineering program';

export const CATALOG: readonly CatalogEntry[] = [
  // Engineering: computing (EECS)
  en('ITI1120', 'Introduction to Computing I', 'eecs', F, 'lec+lab', {
    groups: 3,
    description:
      'Problem solving with a programming language: variables, control flow, functions, lists and testing.',
  }),
  fr('ITI1520', 'Introduction à l’informatique I', 'eecs', F, 'lec+lab', { groups: 1 }),
  en('ITI1121', 'Introduction to Computing II', 'eecs', FW, 'lec+lab', {
    groups: 2,
    description: 'Object-oriented programming, recursion, linked structures, stacks and queues.',
  }),
  fr('ITI1521', 'Introduction à l’informatique II', 'eecs', FW, 'lec+lab', { groups: 1 }),
  en('ITI1100', 'Digital Systems I', 'eecs', W, 'lec+lab'),
  en('CSI2101', 'Discrete Structures', 'eecs', FW, 'lec+tut', {
    groups: 2,
    lecturers: [FI.manyReviewsLow, FI.unrated],
    description: 'Logic, proofs, induction, sets, relations and counting, with applications to computing.',
  }),
  fr('CSI2501', 'Structures discrètes', 'eecs', FW, 'lec+tut', { groups: 1 }),
  en('CSI2110', 'Data Structures and Algorithms', 'eecs', FW, 'lec+lab+dgd', {
    groups: 2,
    lecturers: [FI.singlePerfectReview, FI.manyReviewsHigh],
    description: 'Lists, trees, heaps, hash tables and graphs; asymptotic analysis of algorithms.',
  }),
  fr('CSI2510', 'Structures de données et algorithmes', 'eecs', FW, 'lec+lab+dgd', { groups: 1 }),
  en('CSI2120', 'Programming Paradigms', 'eecs', W, 'lec+lab'),
  fr('CSI2520', 'Paradigmes de programmation', 'eecs', W, 'lec+lab', { groups: 1 }),
  en('CSI2132', 'Databases I', 'eecs', FW, 'lec+lab', { groups: 1 }),
  fr('CSI2532', 'Bases de données I', 'eecs', W, 'lec+lab', { groups: 1 }),
  en('CSI2372', 'Advanced Programming Concepts with C++', 'eecs', F, 'lec+lab'),
  en('CSI2911', 'Professional Practice in Computing', 'eecs', W, 'lec'),
  en('CSI3105', 'Design and Analysis of Algorithms I', 'eecs', F, 'lec+dgd'),
  en('CSI3120', 'Programming Language Concepts', 'eecs', F, 'lec+dgd'),
  en('CSI3131', 'Operating Systems', 'eecs', W, 'lec+lab'),
  en('CSI3140', 'WWW Structures, Techniques and Standards', 'eecs', W, 'lec+lab'),
  en('CSI4106', 'Introduction to Artificial Intelligence', 'eecs', F, 'lec'),
  en('CSI4900', 'Honours Project', 'eecs', FW, 'edge:tba', {
    credits: 6,
    description: 'Supervised project; meeting times are arranged with the supervisor and not yet published.',
  }),
  en('SEG2105', 'Introduction to Software Engineering', 'eecs', FW, 'lec+lab+tut', {
    groups: 2,
    coTaught: true,
    lecturers: [FI.coTeacher],
    reservedFor: SEG_ONLY,
    description: 'Software process, requirements, UML modelling, design patterns and team projects.',
  }),
  fr('SEG2505', 'Introduction au génie logiciel', 'eecs', F, 'lec+lab', { groups: 1 }),
  en('SEG2106', 'Software Construction', 'eecs', W, 'lec+lab'),
  en('SEG3101', 'Software Requirements Analysis', 'eecs', F, 'lec+tut'),
  en('SEG3102', 'Software Design and Architecture', 'eecs', W, 'lec+lab'),
  en('SEG3103', 'Software Quality Assurance', 'eecs', F, 'lec+lab'),
  en('SEG4105', 'Software Project Management', 'eecs', F, 'sem'),
  en('CEG2136', 'Computer Architecture I', 'eecs', F, 'lec+lab', { groups: 2 }),
  fr('CEG2536', 'Architecture des ordinateurs I', 'eecs', F, 'lec+lab', { groups: 1 }),
  en('CEG3136', 'Computer Architecture II', 'eecs', W, 'lec+lab'),
  en('CEG3155', 'Digital Systems II', 'eecs', F, 'lec+lab'),
  en('CEG3185', 'Introduction to Data Communications and Networking', 'eecs', W, 'lec+lab'),
  en('CEG4166', 'Real-Time Systems Design', 'eecs', W, 'lec+lab'),
  en('ELG2138', 'Circuit Theory I', 'eecs', FW, 'lec+lab+tut'),
  en('ELG2136', 'Electronics I', 'eecs', W, 'lec+lab'),
  en('ELG3125', 'Signal and System Analysis', 'eecs', F, 'lec+tut'),

  // Engineering: common and mechanical
  en('GNG1103', 'Engineering Design', 'eng', FW, 'lec+lab', {
    groups: 2,
    bilingualSections: true,
    description: 'Team-based design projects: needs identification, prototyping and communication.',
  }),
  fr('GNG1503', 'Conception en ingénierie', 'eng', F, 'lec+lab', { groups: 1 }),
  en('GNG1105', 'Engineering Mechanics', 'eng', F, 'lec+tut'),
  en('GNG1106', 'Fundamentals of Engineering Computation', 'eng', W, 'lec+lab'),
  en(
    'GNG2101',
    'Introduction to Product Development and Management for Engineers and Computer Scientists',
    'eng',
    FW,
    'lec+lab',
  ),
  en('MCG2101', 'Engineering Graphics and Computer-Aided Design', 'mech', F, 'lec+lab'),
  en('MCG2130', 'Thermodynamics I', 'mech', F, 'lec+tut'),
  en('MCG2131', 'Thermodynamics II', 'mech', W, 'lec+tut'),
  en('MCG2360', 'Strength of Materials I', 'mech', W, 'lec+lab'),

  // Science
  en('MAT1320', 'Calculus I', 'math', F, 'lec+dgd', { groups: 3 }),
  fr('MAT1720', 'Calcul différentiel et intégral I', 'math', F, 'lec+dgd', { groups: 1 }),
  en('MAT1322', 'Calculus II', 'math', W, 'lec+dgd', { groups: 2 }),
  fr('MAT1722', 'Calcul différentiel et intégral II', 'math', W, 'lec+dgd', { groups: 1 }),
  en('MAT1341', 'Introduction to Linear Algebra', 'math', FW, 'lec+dgd', {
    groups: 3,
    lecturers: [FI.highNoDifficulty],
    description: 'Vectors, matrices, systems of linear equations, determinants and eigenvalues.',
  }),
  fr('MAT1741', 'Introduction à l’algèbre linéaire', 'math', FW, 'lec+dgd', { groups: 1 }),
  en('MAT1348', 'Discrete Mathematics for Computing', 'math', FW, 'lec+dgd'),
  en('MAT2377', 'Probability and Statistics for Engineers', 'math', FW, 'lec+tut', {
    groups: 2,
    lecturers: [FI.manyReviewsHigh, FI.lowestManyReviews],
  }),
  fr('MAT2777', 'Probabilités et statistiques pour ingénieurs', 'math', F, 'lec+tut', { groups: 1 }),
  en('MAT2384', 'Ordinary Differential Equations and Numerical Methods', 'math', W, 'lec+tut'),
  en('PHY1121', 'Fundamentals of Physics I', 'phys', F, 'edge:alternating-labs', {
    description: 'Mechanics and waves. Laboratories run every second week.',
  }),
  en('PHY1122', 'Fundamentals of Physics II', 'phys', W, 'edge:alternating-labs', {
    description: 'Electricity, magnetism and optics. Laboratories run every second week.',
  }),
  en('CHM1311', 'Principles of Chemistry', 'chem', FW, 'lec+lab+tut'),
  en('CHM1321', 'Organic Chemistry I', 'chem', W, 'lec+lab'),
  en('BIO1130', 'Introduction to Organismal Biology', 'bio', FW, 'edge:infeasible', {
    description:
      'Diversity, structure and function of organisms. (Demo: every lab conflicts with the lecture.)',
  }),
  en('BIO1140', 'Introduction to Cell Biology', 'bio', W, 'lec+lab'),

  // Social sciences
  en('ECO1102', 'Introduction to Macroeconomics', 'eco', FW, 'lec+dgd', { groups: 2 }),
  fr('ECO1502', 'Introduction à la macroéconomie', 'eco', FW, 'lec', { groups: 1 }),
  en('ECO1104', 'Introduction to Microeconomics', 'eco', FW, 'lec'),
  en('PSY1101', 'Introduction to Psychology: Foundations', 'psy', F, 'edge:evening-weekend', {
    description: 'Research methods, biological bases of behaviour, perception, learning and memory.',
  }),
  fr('PSY1501', 'Introduction à la psychologie : fondements', 'psy', F, 'lec', { groups: 2 }),
  en('PSY1102', 'Introduction to Psychology: Applications', 'psy', W, 'edge:evening-weekend'),
  en('POL1101', 'Introduction to Political Science', 'pol', F, 'lec+dgd'),
  en('POL2101', 'Introduction to Canadian Politics', 'pol', W, 'lec+dgd'),
  en('CRM1300', 'Introduction to Criminology', 'crm', FW, 'lec'),

  // Arts
  en('PHI1101', 'Reasoning and Critical Thinking', 'phi', FW, 'edge:half-term', {
    description: 'Recognising, analysing and evaluating arguments. Group B is a six-week intensive.',
  }),
  fr('PHI1501', 'Raisonnement et pensée critique', 'phi', FW, 'lec', { groups: 1 }),
  en('PHI2394', 'Scientific Thought and Social Values', 'phi', W, 'lec'),
  en('HIS1101', 'Europe and the World to 1800', 'his', F, 'lec+dgd'),
  en('HIS2101', 'Canada since Confederation', 'his', W, 'lec+dgd'),
  en('ENG1112', 'Technical Report Writing', 'engl', FW, 'edge:friday-only'),
  en('ENG1100', 'Workshop in Essay Writing', 'engl', FW, 'sem'),
  en('GEG1301', 'Introduction to Physical Geography', 'geo', F, 'lec+lab'),
  en('CMN1160', 'Introduction to Communication Studies', 'cmn', F, 'lec'),

  // Management and health sciences
  en('ADM1300', 'Introduction to Management', 'telfer', FW, 'edge:delivery-modes', {
    description: 'Functions of management and organisations. Offered in person, online and hybrid.',
  }),
  en('ADM1340', 'Introduction to Financial Accounting', 'telfer', FW, 'lec+tut'),
  en('ADM2320', 'Marketing', 'telfer', W, 'lec'),
  en('HSS1100', 'Microbes and Society', 'health', FW, 'edge:async-only', {
    description: 'Fully online and asynchronous: no scheduled class times.',
  }),
  en('HSS1101', 'Determinants of Health', 'health', FW, 'lec+dgd', { groups: 2, altaVista: true }),
];
