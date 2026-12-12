import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.47.10";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-sender-token",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

// Base64URL helpers
function base64UrlToUint8Array(base64Url: string): Uint8Array {
  const padding = "=".repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; ++i) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

function uint8ArrayToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function concatBuffers(...arrays: Uint8Array[]): Uint8Array {
  const totalLen = arrays.reduce((acc, a) => acc + a.length, 0);
  const out = new Uint8Array(totalLen);
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
}

async function hmacSha256(keyBytes: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes.length === 0 ? new Uint8Array(32) : keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, data);
  return new Uint8Array(sig);
}

async function hkdf(
  salt: Uint8Array,
  ikm: Uint8Array,
  info: Uint8Array,
  length: number
): Promise<Uint8Array> {
  const prk = await hmacSha256(salt, ikm);
  const infoWithCounter = concatBuffers(info, new Uint8Array([1]));
  const okm = await hmacSha256(prk, infoWithCounter);
  return okm.slice(0, length);
}

// RFC 8291 (aes128gcm) Web Push Payload Encryption
async function encryptWebPushPayload(
  payloadText: string,
  uaPublicB64: string,
  authSecretB64: string
): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const uaPublicBytes = base64UrlToUint8Array(uaPublicB64);
  const authSecretBytes = base64UrlToUint8Array(authSecretB64);

  const uaPublicKey = await crypto.subtle.importKey(
    "raw",
    uaPublicBytes,
    { name: "ECDH", namedCurve: "P-256" },
    true,
    []
  );

  // Generate ephemeral AS key pair
  const asKeyPair = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"]
  );

  const asPublicRaw = new Uint8Array(
    await crypto.subtle.exportKey("raw", asKeyPair.publicKey)
  );

  // ECDH shared secret
  const ecdhSecretBits = await crypto.subtle.deriveBits(
    { name: "ECDH", public: uaPublicKey },
    asKeyPair.privateKey,
    256
  );
  const ecdhSecret = new Uint8Array(ecdhSecretBits);

  // key_info = "WebPush: info" || 0x00 || ua_public || as_public
  const keyInfo = concatBuffers(
    encoder.encode("WebPush: info\0"),
    uaPublicBytes,
    asPublicRaw
  );
  const ikm = await hkdf(authSecretBytes, ecdhSecret, keyInfo, 32);

  // Random 16-byte salt
  const salt = crypto.getRandomValues(new Uint8Array(16));

  // Content-Encoding: aes128gcm CEK (16 bytes) and Nonce (12 bytes)
  const cekInfo = encoder.encode("Content-Encoding: aes128gcm\0");
  const nonceInfo = encoder.encode("Content-Encoding: nonce\0");
  const cek = await hkdf(salt, ikm, cekInfo, 16);
  const nonce = await hkdf(salt, ikm, nonceInfo, 12);

  // Plaintext + record delimiter 0x02
  const plaintext = concatBuffers(
    encoder.encode(payloadText),
    new Uint8Array([2])
  );

  const aesKey = await crypto.subtle.importKey(
    "raw",
    cek,
    { name: "AES-GCM" },
    false,
    ["encrypt"]
  );

  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: nonce, tagLength: 128 },
      aesKey,
      plaintext
    )
  );

  // aes128gcm header: salt (16) || rs (4, uint32 BE = 4096) || idlen (1 = 65) || keyid (65 = asPublicRaw)
  const rsBytes = new Uint8Array(4);
  new DataView(rsBytes.buffer).setUint32(0, 4096, false);
  const header = concatBuffers(
    salt,
    rsBytes,
    new Uint8Array([asPublicRaw.length]),
    asPublicRaw
  );

  return concatBuffers(header, ciphertext);
}

// RFC 8292 VAPID ES256 JWT Authorization Header
async function createVapidAuthHeader(
  endpoint: string,
  subject: string,
  vapidPublicKeyB64: string,
  vapidPrivateJwk: JsonWebKey
): Promise<string> {
  const url = new URL(endpoint);
  const aud = `${url.protocol}//${url.host}`;
  const exp = Math.floor(Date.now() / 1000) + 12 * 60 * 60;

  const encoder = new TextEncoder();
  const headerB64 = uint8ArrayToBase64Url(
    encoder.encode(JSON.stringify({ typ: "JWT", alg: "ES256" }))
  );
  const payloadB64 = uint8ArrayToBase64Url(
    encoder.encode(JSON.stringify({ aud, exp, sub: subject }))
  );
  const signingInput = `${headerB64}.${payloadB64}`;

  const privateKey = await crypto.subtle.importKey(
    "jwk",
    vapidPrivateJwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"]
  );

  // WebCrypto ECDSA sign outputs raw 64-byte IEEE P1363 (r || s), which is exactly what JWS ES256 expects!
  const signature = new Uint8Array(
    await crypto.subtle.sign(
      { name: "ECDSA", hash: { name: "SHA-256" } },
      privateKey,
      encoder.encode(signingInput)
    )
  );

  const jwt = `${signingInput}.${uint8ArrayToBase64Url(signature)}`;
  return `vapid t=${jwt}, k=${vapidPublicKeyB64}`;
}

async function sendWebPush(
  sub: { endpoint: string; p256dh: string; auth: string },
  payloadObj: Record<string, unknown>,
  vapidConfig: {
    publicKey: string;
    privateJwk: JsonWebKey;
    subject: string;
  }
): Promise<{ ok: boolean; expired: boolean; status: number; errorText?: string }> {
  try {
    const payloadStr = JSON.stringify(payloadObj);
    const bodyBytes = await encryptWebPushPayload(payloadStr, sub.p256dh, sub.auth);
    const authorization = await createVapidAuthHeader(
      sub.endpoint,
      vapidConfig.subject,
      vapidConfig.publicKey,
      vapidConfig.privateJwk
    );

    const res = await fetch(sub.endpoint, {
      method: "POST",
      headers: {
        Authorization: authorization,
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: "86400",
        Urgency: "high",
      },
      body: bodyBytes,
    });

    if (res.status >= 200 && res.status < 300) {
      return { ok: true, expired: false, status: res.status };
    }
    if (res.status === 404 || res.status === 410) {
      return { ok: false, expired: true, status: res.status };
    }
    const errText = await res.text().catch(() => "");
    return { ok: false, expired: false, status: res.status, errorText: errText.slice(0, 200) };
  } catch (err) {
    return {
      ok: false,
      expired: false,
      status: 0,
      errorText: err instanceof Error ? err.message : String(err),
    };
  }
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const aBytes = enc.encode(a);
  const bBytes = enc.encode(b);
  if (aBytes.length !== bBytes.length) return false;
  let diff = 0;
  for (let i = 0; i < aBytes.length; i++) {
    diff |= aBytes[i] ^ bBytes[i];
  }
  return diff === 0;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false },
    });

    // Load server secrets (prefer env vars if ever set via dashboard, fall back to RLS-protected app_secrets table)
    const { data: secretRows, error: secretErr } = await supabase
      .from("app_secrets")
      .select("key, value");

    if (secretErr) {
      return jsonResponse({ error: "Server configuration unavailable" }, 500);
    }

    const secretMap = new Map<string, string>();
    for (const row of secretRows || []) {
      secretMap.set(row.key, row.value);
    }

    const vapidPublicKey =
      Deno.env.get("VAPID_PUBLIC_KEY") || secretMap.get("vapid_public_key") || "";
    const vapidPrivateRaw =
      Deno.env.get("VAPID_PRIVATE_JWK") || secretMap.get("vapid_private_jwk") || "";
    const vapidSubject =
      Deno.env.get("VAPID_SUBJECT") ||
      secretMap.get("vapid_subject") ||
      "mailto:sophie-alert-rcb@egemenapps.dev";
    const expectedSenderToken =
      Deno.env.get("SENDER_TOKEN") || secretMap.get("sender_token") || "";

    if (!vapidPublicKey || !vapidPrivateRaw || !expectedSenderToken) {
      return jsonResponse({ error: "Missing server push credentials" }, 500);
    }

    const vapidPrivateJwk = JSON.parse(vapidPrivateRaw) as JsonWebKey;
    const vapidConfig = {
      publicKey: vapidPublicKey,
      privateJwk: vapidPrivateJwk,
      subject: vapidSubject,
    };

    const url = new URL(req.url);
    let bodyData: Record<string, unknown> = {};
    if (req.method === "POST" || req.method === "DELETE") {
      bodyData = await req.json().catch(() => ({}));
    }

    const action = (bodyData.action as string) || url.searchParams.get("action") || "config";

    // 1. Public VAPID Key endpoint for subscribers
    if (action === "config") {
      return jsonResponse({
        vapidPublicKey,
      });
    }

    // 2. Subscribe / Upsert Push Subscription
    if (action === "subscribe") {
      const sub = bodyData.subscription as {
        endpoint?: string;
        keys?: { p256dh?: string; auth?: string };
      };
      if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) {
        return jsonResponse({ error: "Invalid push subscription object" }, 400);
      }

      // Basic endpoint URL validation
      try {
        const parsedEp = new URL(sub.endpoint);
        if (parsedEp.protocol !== "https:") {
          return jsonResponse({ error: "Push endpoint must use HTTPS" }, 400);
        }
      } catch {
        return jsonResponse({ error: "Malformed push endpoint URL" }, 400);
      }

      const userAgent = ((bodyData.userAgent as string) || req.headers.get("user-agent") || "").slice(0, 300);

      const { error: upsertErr } = await supabase.from("push_subscriptions").upsert(
        {
          endpoint: sub.endpoint,
          p256dh: sub.keys.p256dh,
          auth: sub.keys.auth,
          user_agent: userAgent,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "endpoint" }
      );

      if (upsertErr) {
        return jsonResponse({ error: "Failed to save subscription" }, 500);
      }

      return jsonResponse({ ok: true, subscribed: true });
    }

    // 3. Check subscription status for a specific endpoint (only checks boolean existence, never returns rows)
    if (action === "check-subscription") {
      const endpoint = (bodyData.endpoint as string) || "";
      if (!endpoint) {
        return jsonResponse({ subscribed: false });
      }
      const { count } = await supabase
        .from("push_subscriptions")
        .select("id", { count: "exact", head: true })
        .eq("endpoint", endpoint);

      return jsonResponse({ subscribed: (count ?? 0) > 0 });
    }

    // 4. Unsubscribe own device
    if (action === "unsubscribe") {
      const endpoint = (bodyData.endpoint as string) || "";
      if (!endpoint) {
        return jsonResponse({ error: "Missing endpoint" }, 400);
      }

      await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
      return jsonResponse({ ok: true, subscribed: false });
    }

    // 5. Test notification to OWN device only (requires the caller's own push subscription keys)
    if (action === "test-self") {
      const sub = bodyData.subscription as {
        endpoint?: string;
        keys?: { p256dh?: string; auth?: string };
      };
      if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) {
        return jsonResponse({ error: "Active push subscription required for test" }, 400);
      }

      const result = await sendWebPush(
        {
          endpoint: sub.endpoint,
          p256dh: sub.keys.p256dh,
          auth: sub.keys.auth,
        },
        {
          title: "☢️ TEST — ALERT RCB",
          body: "Receiver calibrated! You will get Sophie's emergency dispatches on this device.",
          url: "/join",
          tag: "alert-rcb-self-test-" + Date.now(),
          sentAt: new Date().toISOString(),
        },
        vapidConfig
      );

      if (result.expired) {
        await supabase.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
        return jsonResponse(
          { error: "Your push subscription expired. Please tap Enable Alerts again.", expired: true },
          410
        );
      }

      if (!result.ok) {
        return jsonResponse(
          { error: `Push service returned HTTP ${result.status}`, details: result.errorText },
          502
        );
      }

      return jsonResponse({ ok: true });
    }

    // 6. Sender status check (validates Sophie's secret token, returns subscriber count & cooldown remaining)
    if (action === "sender-status") {
      const providedToken =
        (bodyData.token as string) || req.headers.get("x-sender-token") || "";

      if (!providedToken || !timingSafeEqualStr(providedToken, expectedSenderToken)) {
        return jsonResponse({ authorized: false, error: "Invalid or missing secret token" }, 401);
      }

      const [{ count: subscriberCount }, { data: latestSends }] = await Promise.all([
        supabase.from("push_subscriptions").select("id", { count: "exact", head: true }),
        supabase
          .from("send_history")
          .select("created_at, kind, title, body, delivered_count")
          .order("created_at", { ascending: false })
          .limit(1),
      ]);

      let cooldownRemainingSeconds = 0;
      let lastSend = null;
      if (latestSends && latestSends.length > 0) {
        lastSend = latestSends[0];
        const elapsedMs = Date.now() - new Date(lastSend.created_at).getTime();
        if (elapsedMs < 30_000) {
          cooldownRemainingSeconds = Math.ceil((30_000 - elapsedMs) / 1000);
        }
      }

      return jsonResponse({
        authorized: true,
        subscriberCount: subscriberCount ?? 0,
        cooldownRemainingSeconds,
        lastSend,
      });
    }

    // 7. Send Broadcast Alert (Sophie's sender action — checks token on every send + enforces 30s rate limit)
    if (action === "send") {
      const providedToken =
        (bodyData.token as string) || req.headers.get("x-sender-token") || "";

      if (!providedToken || !timingSafeEqualStr(providedToken, expectedSenderToken)) {
        return jsonResponse({ error: "Unauthorized: invalid sender token" }, 401);
      }

      // Enforce 1 send per 30 seconds server-side
      const { data: latestSends } = await supabase
        .from("send_history")
        .select("created_at")
        .order("created_at", { ascending: false })
        .limit(1);

      if (latestSends && latestSends.length > 0) {
        const lastSentAt = new Date(latestSends[0].created_at).getTime();
        const elapsedMs = Date.now() - lastSentAt;
        if (elapsedMs < 30_000) {
          const retryAfterSeconds = Math.ceil((30_000 - elapsedMs) / 1000);
          return jsonResponse(
            {
              error: `Cooldown active. Please wait ${retryAfterSeconds}s before sending another alert.`,
              retryAfterSeconds,
            },
            429
          );
        }
      }

      const kind = (bodyData.kind as string) === "custom" ? "custom" : "preset";
      let title = "☢️ ALERT RCB";
      let body = "Sophie is bored! Be cautious and dont leave your house! ☢️";

      if (kind === "custom") {
        const rawMsg = typeof bodyData.message === "string" ? bodyData.message.trim() : "";
        if (!rawMsg) {
          return jsonResponse({ error: "Custom message cannot be empty" }, 400);
        }
        if (rawMsg.length > 200) {
          return jsonResponse({ error: "Custom message cannot exceed 200 characters" }, 400);
        }
        title = "SOPHIE RCB";
        body = rawMsg;
      }

      // Record send immediately to lock the 30-second cooldown window
      const { data: insertedLog, error: logErr } = await supabase
        .from("send_history")
        .insert({
          kind,
          title,
          body,
          total_targeted: 0,
          delivered_count: 0,
          removed_expired_count: 0,
        })
        .select("id, created_at")
        .single();

      if (logErr) {
        return jsonResponse({ error: "Failed to record dispatch" }, 500);
      }

      const { data: subscriptions, error: subsErr } = await supabase
        .from("push_subscriptions")
        .select("id, endpoint, p256dh, auth");

      if (subsErr) {
        return jsonResponse({ error: "Failed to load subscribers" }, 500);
      }

      const subs = subscriptions || [];
      const sentAt = new Date().toISOString();
      const expiredIds: string[] = [];
      let deliveredCount = 0;
      let failedCount = 0;

      // Fan out Web Push concurrently
      const results = await Promise.all(
        subs.map(async (sub) => {
          const res = await sendWebPush(
            sub,
            {
              title,
              body,
              url: "/join",
              tag: `alert-rcb-${insertedLog.id}`,
              sentAt,
            },
            vapidConfig
          );
          return { id: sub.id, ...res };
        })
      );

      for (const r of results) {
        if (r.ok) {
          deliveredCount++;
        } else if (r.expired) {
          expiredIds.push(r.id);
        } else {
          failedCount++;
        }
      }

      // Clean up expired subscriptions automatically
      if (expiredIds.length > 0) {
        await supabase.from("push_subscriptions").delete().in("id", expiredIds);
      }

      // Update send history stats
      await supabase
        .from("send_history")
        .update({
          total_targeted: subs.length,
          delivered_count: deliveredCount,
          removed_expired_count: expiredIds.length,
        })
        .eq("id", insertedLog.id);

      return jsonResponse({
        ok: true,
        kind,
        title,
        body,
        targetedCount: subs.length,
        deliveredCount,
        removedExpiredCount: expiredIds.length,
        failedCount,
        cooldownSeconds: 30,
        sentAt,
      });
    }

    return jsonResponse({ error: `Unknown action: ${action}` }, 400);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : "Unexpected server error" },
      500
    );
  }
});
