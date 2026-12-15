import { NextRequest, NextResponse } from "next/server";
import { ACCESS_COOKIE, clientIp, configuredPasscode, createLimiter, isCrossSite, verifyToken } from "@/lib/access";

// すべての /api/* の入口。合言葉でログインした人だけを通す（/api/access はログイン用なので通す）。
// iOS アプリも https://persian-learning.vercel.app をそのまま開くので、別サイトからの呼び出し（CORS）は許可しない。
const perMinute = createLimiter(40, 60_000);
const perDay = createLimiter(600, 24 * 60 * 60_000);
const MAX_JSON = 200 * 1024;
const MAX_AUDIO = 10 * 1024 * 1024;

const deny = (status: number, error: string, code: string, headers?: HeadersInit) =>
  NextResponse.json({ error, code }, { status, headers });

export async function middleware(request: NextRequest) {
  if (isCrossSite(request.headers)) return deny(403, "このサイトからは使えません", "cross_site");

  const size = Number(request.headers.get("content-length") || 0);
  const isForm = (request.headers.get("content-type") || "").startsWith("multipart/form-data");
  if (size > (isForm ? MAX_AUDIO : MAX_JSON)) return deny(413, "送る内容が大きすぎます", "too_large");

  if (request.nextUrl.pathname === "/api/access") return NextResponse.next();

  const passcode = configuredPasscode();
  if (!passcode) {
    // 手元の開発では合言葉なしで使える。本番・プレビューでは、設定し忘れても開いたままにしない
    if (process.env.NODE_ENV === "development") return NextResponse.next();
    return deny(503, "合言葉（ACCESS_PASSCODE）が設定されていません", "not_configured");
  }
  if (!(await verifyToken(request.cookies.get(ACCESS_COOKIE)?.value, passcode))) {
    return deny(401, "合言葉を入力してください", "login_required");
  }

  const ip = clientIp(request.headers);
  const wait = perMinute.hit(ip) || perDay.hit("all");
  if (wait) return deny(429, "使いすぎです。少し待ってからもう一度お試しください", "rate_limited", { "Retry-After": String(wait) });
  return NextResponse.next();
}

export const config = {
  matcher: "/api/:path*",
};
