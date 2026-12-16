// 過去の記録（Excel・CSV）の取り込み（/api/admin の import・imports）。
// 表は画面で読んで送られてくる。確認（dryRun）は数と直すところを返すだけで、何も保存しない。直すところが1件でもあれば取り込まない。
// 返す値に参加者の名前は含めない（#4）。
import { tokyoDate } from "../domain/dates.js";
import { cleanRows, importedAt, planImport, rowsFromTable, type RowError } from "../domain/importer.js";
import { nextCode } from "../domain/metrics.js";
import type { EventRepository, ImportRecord, ImportRepository, NewImport, ParticipantRepository } from "./ports.js";

// 返す直すところの上限（件数は errorCount で全部返す）
export const MAX_ERRORS = 200;

export type AdminImportDeps = {
  events: EventRepository;
  participants: ParticipantRepository;
  imports: ImportRepository;
  // 会の受付トークンを作る（実装は infra/crypto.ts の randomToken）
  newToken: () => string;
  now: () => Date;
};
export type AdminImportUsecases = ReturnType<typeof createAdminImportUsecases>;

export type ImportInput = { fileName: string; table: string[][]; dryRun: boolean; admin: string };
export type ImportSummary = {
  rows: number;
  errorCount: number;
  errors: RowError[];
  // 読まなかった列の見出し
  unknownColumns: string[];
  // 日付の順。existing は既にある会に足すとき true
  events: { date: string; kind: string; host: string; place: string; existing: boolean; attendances: number }[];
  newPeople: number;
  linkedById: number;
  // 仮会員IDで既にいる人にまとめた人数
  linkedByExternalId: number;
  linkedByName: number;
  attendances: number;
  // 同じ人・同じ会の重なりの行数（1回として数える）
  duplicates: number;
};
export type ImportResult = Pick<ImportRecord, "id" | "events" | "participants" | "attendances"> & { alreadyThere: number };
export type ImportOutcome =
  | { status: "missing-date"; unknownColumns: string[] }
  | { status: "no-rows" }
  | { status: "checked"; summary: ImportSummary }
  | { status: "has-errors"; summary: ImportSummary }
  | { status: "imported"; summary: ImportSummary; imported: ImportResult };

export function createAdminImportUsecases({ events, participants, imports, newToken, now }: AdminImportDeps) {
  async function importTable({ fileName, table, dryRun, admin }: ImportInput): Promise<ImportOutcome> {
    const { rows: raw, unknownColumns, missingDate } = rowsFromTable(table);
    if (missingDate) return { status: "missing-date", unknownColumns };
    if (!raw.length) return { status: "no-rows" };

    const cleaned = cleanRows(raw, tokyoDate(now()));
    // まとめる先はデモ・テストでない会と人だけ
    const [evs, ps, all] = await Promise.all([events.list({ excludeDemo: true }), participants.list({ excludeDemo: true }), participants.list({ excludeDemo: false })]);
    // デモ・テストの人の仮会員ID（一意なので新しい人には使えない）
    const realIds = new Set(ps.map((p) => p.id));
    const plan = planImport(cleaned.rows, {
      events: evs.map(({ id, date, kind, host }) => ({ id, date, kind, host })),
      participants: ps.map(({ id, code, name, externalId }) => ({ id, code, name, externalId })),
      reservedExternalIds: all.filter((p) => !realIds.has(p.id) && p.externalId).map((p) => p.externalId!),
    });
    const errors = [...cleaned.errors, ...plan.errors].sort((a, b) => a.line - b.line);
    const perEvent = new Map<string, number>();
    for (const a of plan.attendances) perEvent.set(a.eventKey, (perEvent.get(a.eventKey) ?? 0) + 1);
    const summary: ImportSummary = {
      rows: raw.length,
      errorCount: errors.length,
      errors: errors.slice(0, MAX_ERRORS),
      unknownColumns,
      events: plan.events.map((e) => ({ date: e.date, kind: e.kind, host: e.host, place: e.place, existing: e.existingId !== null, attendances: perEvent.get(e.key) ?? 0 })),
      newPeople: plan.newPeople.length,
      linkedById: plan.linked.byId,
      linkedByExternalId: plan.linked.byExternalId,
      linkedByName: plan.linked.byName,
      attendances: plan.attendances.length,
      duplicates: plan.duplicates,
    };
    if (errors.length) return { status: "has-errors", summary };
    if (dryRun) return { status: "checked", summary };

    // 作る会の添字（既にある会は ID で指す）
    const newEvents = plan.events.filter((e) => e.existingId === null);
    const eventRef = new Map(plan.events.map((e) => [e.key, e.existingId !== null ? { id: e.existingId } : { newIndex: newEvents.indexOf(e) }]));
    const input: NewImport = {
      fileName,
      admin,
      events: newEvents.map((e) => ({ date: e.date, kind: e.kind, host: e.host, place: e.place, nextDate: null, kioskToken: newToken(), createdAt: importedAt(e.date) })),
      // 同意しない人は名前や属性を保存しない（受付と同じ）。仮会員IDは個人情報ではないので残す
      people: plan.newPeople.map((p) => ({ externalId: p.externalId, consent: p.consent, attributes: p.consent ? { name: p.name, ...p.attrs } : {}, createdAt: importedAt(p.firstDate) })),
      attendances: plan.attendances.map((a) => ({
        event: eventRef.get(a.eventKey)!, person: a.person, role: a.role, moodBefore: a.moodBefore, moodAfter: a.moodAfter, checkedInAt: importedAt(a.date),
      })),
    };
    const saved = await imports.save(input, nextCode);
    return {
      status: "imported",
      summary,
      imported: { id: saved.id, events: saved.events, participants: saved.participants, attendances: saved.attendances, alreadyThere: saved.alreadyThere },
    };
  }

  function listImports() {
    return imports.list();
  }

  // ない取り込みは false
  function undoImport(id: number) {
    return imports.undo(id);
  }

  return { importTable, listImports, undoImport };
}
