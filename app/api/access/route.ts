import { NextRequest, NextResponse } from "next/server";
import {
  ACCESS_COOKIE,
  ACCESS_MAX_AGE,
  clientIp,
  configuredPasscode,
  createLimiter,
  createToken,
  passcodeMatches,
  verifyToken,
} from "@/lib/access";

// public endpoint: ログインそのものなので、ログイン前に呼べる。総当たりは回数制限で防ぐ
const perIp = createLimiter(10, 15 * 60_000);
const overall = createLimiter(100, 15 * 60_000);
const noStore = { "Cache-Control": "no-store" };

/** いまログインしているか */
export async function GET(req: NextRequest) {
  const passcode = configuredPasscode();
  const open = !passcode && process.env.NODE_ENV === "development";
  const ok = open || (!!passcode && (await verifyToken(req.cookies.get(ACCESS_COOKIE)?.value, passcode)));
  return NextResponse.json({ ok, configured: open || !!passcode }, { headers: noStore });
}

/** 合言葉でログインする */
export async function POST(req: NextRequest) {
  const passcode = configuredPasscode();
  if (!passcode) {
    return NextResponse.json({ error: "合言葉（ACCESS_PASSCODE）が設定されていません" }, { status: 503, headers: noStore });
  }
  const wait = perIp.hit(clientIp(req.headers)) || overall.hit("all");
  if (wait) {
    return NextResponse.json(
      { error: "試した回数が多すぎます。15分ほど待ってからお試しください" },
      { status: 429, headers: { ...noStore, "Retry-After": String(wait) } }
    );
  }
  const body = await req.json().catch(() => null);
  if (!(await passcodeMatches(body?.passcode, passcode))) {
    return NextResponse.json({ error: "合言葉が違います" }, { status: 401, headers: noStore });
  }
  const res = NextResponse.json({ ok: true }, { headers: noStore });
  res.cookies.set(ACCESS_COOKIE, await createToken(passcode), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/api",
    maxAge: ACCESS_MAX_AGE,
  });
  return res;
}
