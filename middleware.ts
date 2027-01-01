import { NextRequest, NextResponse } from "next/server";

// API は AI の利用料がかかる。ログインが無いアプリなので、ここで外からの使い込みを抑える(2027-01-01)。
// - ほかのサイトの画面からは呼ばせない(アプリは server.url でこのサイトを開くので、同じ住所になる)
// - 1 つの IP につき 1 分 30 回・1 日 600 回まで。数は実行中のサーバーごとなので、おおよその上限
// - 送れる大きさは 12 MB まで(録音の送信に足りる大きさ)
const PER_MINUTE = 30;
const PER_DAY = 600;
const MAX_BYTES = 12 * 1024 * 1024;
const APP_ORIGINS = new Set(["capacitor://localhost", "https://localhost", "http://localhost"]);

const hits = new Map<string, { minute: number; minuteCount: number; day: number; dayCount: number }>();

function overLimit(ip: string): boolean {
  const minute = Math.floor(Date.now() / 60_000);
  const day = Math.floor(minute / 1440);
  if (hits.size > 5000) for (const [k, v] of hits) if (v.day !== day || v.minute < minute - 60) hits.delete(k);
  const h = hits.get(ip) ?? { minute, minuteCount: 0, day, dayCount: 0 };
  if (h.minute !== minute) { h.minute = minute; h.minuteCount = 0; }
  if (h.day !== day) { h.day = day; h.dayCount = 0; }
  h.minuteCount += 1;
  h.dayCount += 1;
  hits.set(ip, h);
  return h.minuteCount > PER_MINUTE || h.dayCount > PER_DAY;
}

function allowedOrigin(request: NextRequest): string | null | undefined {
  const origin = request.headers.get("origin");
  if (!origin) return undefined; // 同じサイトの GET など
  if (APP_ORIGINS.has(origin)) return origin;
  try {
    return new URL(origin).host === request.headers.get("host") ? origin : null;
  } catch {
    return null;
  }
}

export function middleware(request: NextRequest) {
  const origin = allowedOrigin(request);
  if (origin === null) return NextResponse.json({ error: "このサイトからは使えません" }, { status: 403 });
  const cors: Record<string, string> = origin
    ? {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization",
        Vary: "Origin",
      }
    : {};
  if (request.method === "OPTIONS") {
    return new NextResponse(null, { status: 200, headers: { ...cors, "Access-Control-Max-Age": "86400" } });
  }
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES) {
    return NextResponse.json({ error: "送る内容が大きすぎます" }, { status: 413, headers: cors });
  }
  const ip = request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (overLimit(ip)) {
    return NextResponse.json(
      { error: "使う回数が多すぎます。少し待ってからもう一度お試しください" },
      { status: 429, headers: { ...cors, "Retry-After": "60" } },
    );
  }
  const response = NextResponse.next();
  for (const [k, v] of Object.entries(cors)) response.headers.set(k, v);
  return response;
}

export const config = {
  matcher: "/api/:path*",
};
