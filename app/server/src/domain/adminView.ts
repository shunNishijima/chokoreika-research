// 管理画面・管理 API（/api/admin/*）に出してよい参加者の項目（許可リスト）。
// 名前（name）は受付で本人を迎えるために DB に残すが、管理画面はログインなしで開けることがあるため出さない（#4）。
// 列が増えても、ここに足さない限り管理 API には出ない。仮会員ID（externalId）は名簿の番号で名前ではないので出す。
export const ADMIN_PARTICIPANT_FIELDS = [
  "id", "code", "externalId", "consent", "ageGroup", "gender", "town", "club", "trigger", "livingAlone", "mobility", "birthYear", "isTest", "createdAt",
] as const;

export type AdminParticipantField = (typeof ADMIN_PARTICIPANT_FIELDS)[number];

export function toAdminParticipant<T extends Record<AdminParticipantField, unknown>>(p: T): Pick<T, AdminParticipantField> {
  return Object.fromEntries(ADMIN_PARTICIPANT_FIELDS.map((k) => [k, p[k]])) as Pick<T, AdminParticipantField>;
}
