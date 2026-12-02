/** Library columns and records, filled from the health API after login. */

export type HealthKind =
  | "dose"
  | "task"
  | "alert"
  | "record"
  | "medication"
  | "visit"
  | "doctor"
  | "vital"
  | "device"
  | "empty";

export interface ArchiveRecord {
  id: string;
  code: number;
  title: string;
  en: string;
  department: string;
  category: string;
  date: string;
  lead: string;
  clearance: string;
  abstract: string;
  findings: string[];
  source: string;
  kind: HealthKind;
  ref: Record<string, unknown>;
}

export const COLUMNS = ["今日用药", "健康事项", "病历夹", "药箱", "就诊"] as const;
export const categories = ["全部档案", ...COLUMNS];
export const archiveColumns: string[] = [...COLUMNS];

export let records: ArchiveRecord[] = [];

export function setRecords(next: ArchiveRecord[]) {
  records.splice(0, records.length, ...next);
}

export function columnFiles(lane: number) {
  const name = archiveColumns[lane];
  return records
    .map((record, index) => ({ record, index }))
    .filter(({ record }) => record.category === name)
    .map(({ index }) => index);
}

export function fileLocation(index: number) {
  const rec = records[index];
  const lane = Math.max(0, archiveColumns.indexOf(rec?.category));
  const row = 12 + Math.max(0, columnFiles(lane).indexOf(index));
  return { lane, row, slot: lane * 32 + row };
}

export function fileAtSlot(slot: number) {
  const files = columnFiles(Math.floor(slot / 32));
  if (!files.length) return 0;
  return files[Math.max(0, Math.min(files.length - 1, (slot % 32) - 12))];
}

export function recordCode(rec: ArchiveRecord) {
  return rec.code || Number(String(rec.id).replace(/\D/g, "").slice(-3)) || 1;
}
