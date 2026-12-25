import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { adminUrl, api } from "../lib/api";

type P = { code: string; externalId: string | null; consent: boolean; ageGroup: string | null; gender: string | null; town: string | null; club: string | null; trigger: string | null; livingAlone: string | null; mobility: string | null; birthYear: number | null; createdAt: string; isTest: boolean };

export function Participants() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["participants"], queryFn: () => api<P[]>("/api/admin/participants") });
  const markTest = useMutation({
    mutationFn: ({ code, isTest }: { code: string; isTest: boolean }) => api(`/api/admin/participants/${code}`, { method: "PATCH", body: JSON.stringify({ isTest }) }),
    onSuccess: () => qc.invalidateQueries(),
  });
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold mr-4">参加者（{q.data?.length ?? 0}人）</h1>
        {["participants", "attendances", "events", "answers"].map((n) => (
          <a key={n} href={adminUrl(`/api/admin/export/${n}.csv`)} className="rounded-xl border-2 border-line bg-card px-3 py-2 font-bold">
            {({ participants: "参加者", attendances: "出席", events: "開催", answers: "アンケート回答" } as Record<string, string>)[n]}のCSV
          </a>
        ))}
      </div>
      <p className="text-ink-soft">名前は受付で本人を迎えるためだけに記録し、管理画面と CSV には表示しません。ID を忘れた人を名前から探すことはできません。住所は記録していません。</p>
      <div className="rounded-2xl bg-card border border-line p-4 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-sm text-ink-soft"><tr>{["ID", "仮会員ID", "同意", "年代", "性別", "市町村", "老人会", "きっかけ", "一人暮らし", "来た手段", "生まれ年", "登録日", "テスト"].map((h) => <th key={h} className="py-2 pr-2 whitespace-nowrap">{h}</th>)}</tr></thead>
          <tbody>
            {q.data?.map((p) => (
              <tr key={p.code} className="border-t border-line">
                <td className="py-2 pr-2 font-bold tabular-nums">{p.code}</td>
                <td className="pr-2 whitespace-nowrap">{p.externalId ?? "—"}</td>
                <td className="pr-2 whitespace-nowrap">{p.consent ? "あり" : "なし"}</td>
                {[p.ageGroup, p.gender, p.town, p.club, p.trigger, p.livingAlone, p.mobility].map((v, i) => <td key={i} className="pr-2 whitespace-nowrap">{v ?? "—"}</td>)}
                <td className="pr-2 whitespace-nowrap">{p.birthYear && p.birthYear >= 1926 && p.birthYear <= 1989 ? <>昭和{p.birthYear - 1925}年<br />（{p.birthYear}）</> : p.birthYear ?? "—"}</td>
                <td className="pr-2 whitespace-nowrap tabular-nums">{p.createdAt.slice(0, 10)}</td>
                <td className="pr-2">
                  <button onClick={() => markTest.mutate({ code: p.code, isTest: !p.isTest })} disabled={markTest.isPending} aria-pressed={p.isTest}
                    className={`rounded-lg border-2 px-2 py-1 text-sm font-bold whitespace-nowrap ${p.isTest ? "bg-alert-soft text-alert border-alert" : "border-line text-ink-soft"}`}>
                    {p.isTest ? "テスト" : "印を付ける"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
