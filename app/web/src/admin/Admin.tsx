// 管理画面。Google アカウント（許可リスト）でログインした運営だけが使う。
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { NavLink, Navigate, Route, Routes } from "react-router";
import { api, ApiError, getExcludeDemo, setExcludeDemo } from "../lib/api";
import { Dashboard } from "./Dashboard";
import { Events } from "./Events";
import { Import } from "./Import";
import { Participants } from "./Participants";
import { Report } from "./Report";
import { Settings } from "./Settings";
import { Survey } from "./Survey";
import { SurveyAnalysis } from "./SurveyAnalysis";

declare global {
  interface Window { google?: { accounts: { id: { initialize: (o: object) => void; renderButton: (el: HTMLElement, o: object) => void } } } }
}

export function Admin() {
  const me = useQuery({
    queryKey: ["me"],
    queryFn: () => api<{ email: string }>("/api/admin/me").catch((e) => { if (e instanceof ApiError && e.status === 401) return null; throw e; }),
  });
  if (me.isLoading) return <p className="p-10 text-xl">読み込み中…</p>;
  if (!me.data) return <Login />;
  return <Shell email={me.data.email} />;
}

function Login() {
  const qc = useQueryClient();
  const btn = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");
  const cfg = useQuery({ queryKey: ["auth-config"], queryFn: () => api<{ googleClientId: string; devBypass: boolean }>("/api/auth/config") });

  useEffect(() => {
    const id = cfg.data?.googleClientId;
    if (!id || !btn.current) return;
    const render = () => {
      window.google!.accounts.id.initialize({
        client_id: id,
        callback: async ({ credential }: { credential: string }) => {
          try {
            await api("/api/auth/google", { method: "POST", body: JSON.stringify({ credential }) });
            qc.invalidateQueries({ queryKey: ["me"] });
          } catch {
            setError("このアカウントには管理者の権限がありません。");
          }
        },
      });
      window.google!.accounts.id.renderButton(btn.current!, { theme: "outline", size: "large", text: "signin_with", locale: "ja" });
    };
    if (window.google) return render();
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = render;
    document.head.appendChild(s);
  }, [cfg.data, qc]);

  return (
    <main className="min-h-full grid place-items-center p-6">
      <div className="bg-card rounded-3xl shadow-md p-10 w-full max-w-md text-center screen-in">
        <h1 className="text-3xl font-bold mb-2">管理画面</h1>
        <p className="text-lg text-ink-soft mb-8">運営の Google アカウントでログインしてください</p>
        {cfg.data?.googleClientId ? <div ref={btn} className="flex justify-center min-h-11" /> : <p className="text-ink-soft">Google ログインが未設定です（GOOGLE_CLIENT_ID）。</p>}
        {error && <p role="alert" className="mt-6 font-bold text-alert">{error}</p>}
      </div>
    </main>
  );
}

const tabs = [["", "ダッシュボード"], ["report", "報告書"], ["events", "開催"], ["participants", "参加者"], ["import", "過去の記録"], ["survey", "アンケート"], ["survey-analysis", "アンケート分析"], ["settings", "設定"]] as const;

function Shell({ email }: { email: string }) {
  const qc = useQueryClient();
  const [noDemo, setNoDemo] = useState(getExcludeDemo);
  const toggleDemo = () => { setExcludeDemo(!noDemo); setNoDemo(!noDemo); qc.invalidateQueries(); };
  const logout = async () => { await api("/api/auth/logout", { method: "POST" }); qc.setQueryData(["me"], null); };
  return (
    <div className="min-h-full">
      <header className="no-print bg-card border-b border-line sticky top-0 z-20">
        {/* スマホ（768px 未満）はタブを2行目にして横にスクロールで選ぶ。md: 以上は1行 */}
        <div className="max-w-7xl mx-auto px-6 flex items-center gap-6 h-16 max-md:flex-wrap max-md:h-auto max-md:px-4 max-md:pt-2 max-md:gap-x-3 max-md:gap-y-1">
          <span className="font-bold text-lg whitespace-nowrap">朝ご飯会 管理</span>
          <nav className="flex gap-1 overflow-x-auto max-md:order-last max-md:w-full max-md:pb-2">
            {tabs.map(([to, label]) => (
              <NavLink key={to} to={`/admin/${to}`} end
                className={({ isActive }) => `px-4 py-2 rounded-xl text-base font-bold whitespace-nowrap ${isActive ? "bg-navy text-white" : "text-ink hover:bg-paper"}`}>{label}</NavLink>
            ))}
          </nav>
          <button onClick={toggleDemo} aria-pressed={noDemo}
            className={`ml-auto shrink-0 text-sm font-bold rounded-xl border-2 px-3 py-2 whitespace-nowrap ${noDemo ? "bg-navy text-white border-navy" : "border-line"}`}>
            {noDemo ? "デモデータを除外中" : "デモデータを除く"}
          </button>
          {email === "認証なし" ? null : <>
            <span className="text-sm text-ink-soft hidden md:inline">{email}</span>
            <button onClick={logout} className="text-sm font-bold rounded-xl border-2 border-line px-3 py-2">ログアウト</button>
          </>}
        </div>
        {email === "認証なし" && (
          <p role="note" className="bg-alert-soft text-alert font-bold text-sm px-6 py-2 text-center">
            この管理画面はログインなしで開けます。URL を知っている人は誰でも、参加者の年代・市町村などの属性や出席の記録を見られます（名前は表示しません）。URL は運営の中だけで共有してください。
          </p>
        )}
      </header>
      <div className="max-w-7xl mx-auto px-4 py-6 md:px-6 md:py-8">
        <Routes>
          <Route index element={<Dashboard />} />
          <Route path="report" element={<Report />} />
          <Route path="events" element={<Events />} />
          <Route path="participants" element={<Participants />} />
          <Route path="import" element={<Import />} />
          <Route path="survey" element={<Survey />} />
          <Route path="survey-analysis" element={<SurveyAnalysis />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Routes>
      </div>
    </div>
  );
}
