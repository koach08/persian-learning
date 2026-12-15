/**
 * 合言葉でのログイン（AI の API を、合言葉を知っている人だけが使えるようにする）。
 * - 合言葉は環境変数 ACCESS_PASSCODE だけに置く。ブラウザには期限と署名だけの Cookie を渡す。
 * - 合言葉を変えると、それまでのログインはすべて無効になる。
 */
export const ACCESS_COOKIE = "pl_access";
export const ACCESS_MAX_AGE = 60 * 60 * 24 * 180; // 180日（秒）
export const MIN_PASSCODE_LENGTH = 12;

const enc = new TextEncoder();

async function hmac(secret: string, message: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(message)));
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

/** 使える合言葉。未設定・短すぎるときは null（API は止める） */
export function configuredPasscode(): string | null {
  const p = (process.env.ACCESS_PASSCODE || "").trim();
  return p.length >= MIN_PASSCODE_LENGTH ? p : null;
}

/** 入力された合言葉が正しいか（長さや一致の度合いが時間から漏れないよう、ハッシュどうしで比べる） */
export async function passcodeMatches(input: unknown, passcode: string): Promise<boolean> {
  if (typeof input !== "string" || input.length > 200) return false;
  return sameBytes(await hmac(passcode, "check:" + input.trim()), await hmac(passcode, "check:" + passcode));
}

export async function createToken(passcode: string, now = Date.now()): Promise<string> {
  const exp = Math.floor(now / 1000) + ACCESS_MAX_AGE;
  return `${exp}.${toHex(await hmac(passcode, "access:" + exp))}`;
}

export async function verifyToken(token: string | undefined, passcode: string, now = Date.now()): Promise<boolean> {
  const m = /^(\d{1,12})\.([0-9a-f]{64})$/.exec(token || "");
  if (!m || Number(m[1]) * 1000 <= now) return false;
  return sameBytes(enc.encode(m[2]), enc.encode(toHex(await hmac(passcode, "access:" + m[1]))));
}

/**
 * 決まった時間内の回数制限。数はサーバーのインスタンスごとに数える（厳密な上限ではなく、使いすぎの歯止め）。
 */
export function createLimiter(max: number, windowMs: number) {
  const hits = new Map<string, { n: number; reset: number }>();
  return {
    /** 1回数えて、上限を超えたら次に使えるまでの秒数、超えていなければ 0 を返す */
    hit(key: string, now = Date.now()): number {
      if (hits.size > 5000) for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
      let h = hits.get(key);
      if (!h || h.reset <= now) {
        h = { n: 0, reset: now + windowMs };
        hits.set(key, h);
      }
      h.n += 1;
      return h.n > max ? Math.ceil((h.reset - now) / 1000) : 0;
    },
  };
}

/** 別のサイトのページから呼ばれたリクエストか */
export function isCrossSite(headers: Headers): boolean {
  const site = headers.get("sec-fetch-site");
  if (site === "cross-site" || site === "same-site") return true;
  const origin = headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host !== headers.get("host");
  } catch {
    return true;
  }
}

export function clientIp(headers: Headers): string {
  return headers.get("x-real-ip") || headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
}
