"use client";

import { useEffect, useState } from "react";
import { apiUrl } from "@/lib/api-config";

/** 合言葉の入力画面。ログインしていないときだけ出す。「あとで」を押せば、単語帳など AI を使わない画面は使える */
export default function AccessGate() {
  const [show, setShow] = useState(false);
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch(apiUrl("/api/access"), { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d || d.ok) return;
        if (!d.configured) setError("サーバーに合言葉がまだ設定されていません");
        setShow(true);
      })
      .catch(() => {}); // オフラインのときは何も出さない
  }, []);

  if (!show) return null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!passcode.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(apiUrl("/api/access"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode }),
      });
      if (res.ok) {
        setShow(false);
        setPasscode("");
      } else {
        const d = await res.json().catch(() => null);
        setError(d?.error || "ログインできませんでした");
      }
    } catch {
      setError("つながりませんでした。もう一度お試しください");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="access-title">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-6 shadow-xl">
        <h2 id="access-title" className="text-lg font-bold text-gray-900">合言葉を入力</h2>
        <p className="text-sm text-gray-600">会話・発音・音声などの AI 機能を使うのに必要です。この端末では一度入れれば約半年そのまま使えます。</p>
        <input
          type="password"
          autoComplete="current-password"
          aria-label="合言葉"
          autoFocus
          value={passcode}
          onChange={(e) => setPasscode(e.target.value)}
          className="w-full rounded-xl border border-gray-300 px-4 py-3 text-base text-gray-900"
        />
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <button type="submit" disabled={busy || !passcode.trim()} className="w-full rounded-xl bg-emerald-600 py-3 font-bold text-white disabled:opacity-50">
          {busy ? "確認中…" : "ログイン"}
        </button>
        <button type="button" onClick={() => setShow(false)} className="w-full py-2 text-sm text-gray-500">
          あとで（AI 機能なしで使う）
        </button>
      </form>
    </div>
  );
}
