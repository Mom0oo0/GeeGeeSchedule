import { useI18n, type MessageKey } from '@/i18n';

const KNOWN: Readonly<Record<string, MessageKey>> = {
  LEC: 'sections.kind.LEC',
  LAB: 'sections.kind.LAB',
  TUT: 'sections.kind.TUT',
  DGD: 'sections.kind.DGD',
  SEM: 'sections.kind.SEM',
  STG: 'sections.kind.STG',
  REC: 'sections.kind.REC',
  TLB: 'sections.kind.TLB',
  PRA: 'sections.kind.PRA',
  ADM: 'sections.kind.ADM',
  TST: 'sections.kind.TST',
  MTR: 'sections.kind.MTR',
};

/** Full name of a component code ("LEC" -> "Lecture"). An unfamiliar code is shown as published. */
export function useKindLabel(): (kind: string) => string {
  const { t } = useI18n();
  return (kind) => {
    const key = KNOWN[kind];
    return key ? t(key) : kind;
  };
}
