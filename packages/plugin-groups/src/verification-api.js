import { readFile } from "node:fs/promises";
import { manifest } from "./index.js";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
const CLAW_TOYS = ["duck", "bear", "panda", "bunny", "dino", "penguin", "fox", "frog", "whale", "cat", "puppy", "unicorn"];
const joinClawTarget = (tokenHash) => CLAW_TOYS[Number.parseInt(tokenHash.slice(0, 8), 16) % CLAW_TOYS.length];
function isSignedTelegramUser(initData, botToken, userId, now = Math.floor(Date.now() / 1e3)) {
  if (typeof initData !== "string" || !initData || initData.length > 7680) return false;
  try {
    const params = new URLSearchParams(initData);
    const entries = Array.from(params);
    if (new Set(entries.map(([k]) => k)).size !== entries.length) return false;
    const hash = params.get("hash");
    if (!hash || !/^[a-f0-9]{64}$/.test(hash)) return false;
    const auth = params.get("auth_date");
    if (!auth || !/^\d{9,12}$/.test(auth) || Number(auth) < now - 900 || Number(auth) > now + 30) return false;
    const user = JSON.parse(params.get("user") || "null");
    if (!Number.isSafeInteger(user?.id) || user.id <= 0 || String(user.id) !== userId) return false;
    const signed = entries.filter(([k]) => k !== "hash").sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([k, v]) => k + "=" + v).join("\n");
    const key = createHmac("sha256", "WebAppData").update(botToken).digest();
    const expected = createHmac("sha256", key).update(signed).digest();
    return timingSafeEqual(expected, Buffer.from(hash, "hex"));
  } catch {
    return false;
  }
}
const isJoin = (type) => type === "join_member" || type === "join_request";
async function readJoinProof(request) {
  if (!request.body) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let body = "", bytes = 0;
  try {
    for (; ; ) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 8192) {
        void reader.cancel().catch(() => void 0);
        return null;
      }
      body += decoder.decode(value, { stream: true });
    }
    const proof = JSON.parse(body + decoder.decode());
    return proof && typeof proof === "object" ? proof : null;
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}
async function verificationAsset(request, name) {
  if (!["GET", "HEAD"].includes(request.method)) return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
  if (name !== "playcaptcha.js" && name !== "playcaptcha.css" && !CLAW_TOYS.some((toy) => name === `toys/${toy}.png`)) return new Response(null, { status: 404 });
  try {
    const bytes = await readFile(new URL("../assets/verification/" + name, import.meta.url));
    const type = name.endsWith(".css") ? "text/css; charset=utf-8" : name.endsWith(".js") ? "text/javascript; charset=utf-8" : "image/png";
    return new Response(request.method === "HEAD" ? null : new Uint8Array(bytes), { headers: { "content-type": type, "cache-control": "no-cache", "x-content-type-options": "nosniff" } });
  } catch {
    return new Response(null, { status: 404 });
  }
}
function createVerificationApi(host, publicVerification) {
  const { db, cookie, cookies, digest, equalTokens, isToken, sendVerifiedJoinNotification } = host;
  const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" };
  const cookieName = "tg_telegram_verification";
  const escapeHtml = (value) => value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  function speechMessage(state) {
    switch (state) {
      case "allowed":
        return "\u9A8C\u8BC1\u901A\u8FC7\uFF0C\u5DF2\u786E\u8BA4\u53EF\u4EE5\u5728\u7FA4\u91CC\u53D1\u8A00\u3002";
      case "group_read_only":
        return "\u9A8C\u8BC1\u5DF2\u5B8C\u6210\uFF0C\u4F46\u8BE5\u7FA4\u4E0D\u5141\u8BB8\u666E\u901A\u6210\u5458\u53D1\u8A00\u3002\u8BF7\u8054\u7CFB\u7FA4\u7BA1\u7406\u5458\u3002";
      case "member_restricted":
        return "\u9A8C\u8BC1\u5DF2\u5B8C\u6210\uFF0C\u4F46\u8BE5\u8D26\u53F7\u8FD8\u6709\u5176\u4ED6\u53D1\u8A00\u9650\u5236\u3002\u8BF7\u8054\u7CFB\u7FA4\u7BA1\u7406\u5458\u3002";
      case "not_member":
        return "\u9A8C\u8BC1\u5DF2\u5B8C\u6210\uFF0C\u4F46\u6682\u672A\u786E\u8BA4\u4F60\u5728\u7FA4\u5185\u3002\u8BF7\u8054\u7CFB\u7FA4\u7BA1\u7406\u5458\u3002";
      default:
        return "\u9A8C\u8BC1\u5DF2\u5B8C\u6210\uFF0C\u4F46 Telegram \u6682\u672A\u786E\u8BA4\u53D1\u8A00\u6743\u9650\u3002\u8BF7\u56DE\u7FA4\u67E5\u770B\u3002";
    }
  }
  function result(message, status = 200, speech) {
    return Response.json({ message, ...speech ? { speech } : {} }, { status, headers });
  }
  function tokenFrom(request) {
    const token = new URL(request.url).searchParams.get("verify");
    return isToken(token) ? token : null;
  }
  function tokenPage(status, type, completeUrl, challenge) {
    const nonce = challenge ? ` nonce="${escapeHtml(challenge.nonce)}"` : "";
    const assetBase = challenge?.joinTarget ? "/api/telegram/verify?asset=" : "/captcha/";
    const ready = status === "pending";
    const content = ready ? `<div id="playcaptcha-root" data-complete-url="${escapeHtml(completeUrl)}" data-asset-base="${assetBase}toys/"${challenge?.joinTarget ? ` data-join-target="${escapeHtml(challenge.joinTarget)}"` : ""}></div><div id="verification-feedback" role="status" aria-live="polite"></div>` : status === "verified" ? `<section class="verification-state"><h1>\u9A8C\u8BC1\u5DF2\u5B8C\u6210</h1><p>${escapeHtml(challenge?.joinTarget ? speechMessage(challenge.joinSpeech) : "\u53EF\u4EE5\u5173\u95ED\u6B64\u9875\u9762\u5E76\u8FD4\u56DE Telegram\u3002")}</p></section>` : `<section class="verification-state"><h1>\u9A8C\u8BC1\u94FE\u63A5\u5DF2\u5931\u6548</h1><p>${type === "ad_challenge" ? "\u8FDD\u89C4\u9A8C\u8BC1\u5DF2\u8D85\u65F6\uFF0C\u7CFB\u7EDF\u5C06\u6309\u7167\u7FA4\u7EC4\u7B56\u7565\u6267\u884C\u6C38\u4E45\u5C01\u7981\u5E76\u79FB\u51FA\u7FA4\u7EC4\u3002" : "\u8BF7\u8FD4\u56DE Telegram \u91CD\u65B0\u53D1\u8D77\u9A8C\u8BC1\u3002"}</p></section>`;
    const appScript = `<script${nonce}>(()=>{const app=window.Telegram&&window.Telegram.WebApp;if(!app)return;app.ready();app.expand();app.setHeaderColor('#edf1f3');app.setBackgroundColor('#edf1f3');const feedback=document.getElementById('verification-feedback');if(feedback)new MutationObserver(()=>{if(feedback.textContent.includes('\u9A8C\u8BC1\u901A\u8FC7'))setTimeout(()=>app.close(),650)}).observe(feedback,{childList:true,characterData:true,subtree:true})})()</script>`;
    const captchaScript = ready ? `<script${nonce} src="${assetBase}playcaptcha.js${challenge?.joinTarget ? "&amp;v=" + manifest.version : ""}" defer></script>` : "";
    const provider = ready && challenge?.siteKey ? `<script${nonce} defer src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"></script>
    <script${nonce} src="/captcha/telegram-proof.js" defer></script>` : "";
    const providerData = ready && challenge?.siteKey ? `<div id="telegram-proof" data-site-key="${escapeHtml(challenge.siteKey)}" data-cdata="${escapeHtml(challenge.tokenHash)}"></div>` : "";
    return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover"><meta name="csrf-token" content="native-verification"><title>Telegram \u4EBA\u673A\u9A8C\u8BC1</title><link rel="stylesheet" href="${assetBase}playcaptcha.css"><script src="https://telegram.org/js/telegram-web-app.js"${nonce}></script><style${nonce}>:root{color-scheme:light;--clawcap-bg:#fff;--clawcap-ink:#17191c;--clawcap-muted:#69707a;--clawcap-accent:#176b87;--clawcap-action:#e34b55}*{box-sizing:border-box}html,body{min-height:100%;margin:0;background:#edf1f3;color:#17191c;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}body{min-height:100vh;min-height:var(--tg-viewport-stable-height,100svh);display:flex;align-items:flex-start;justify-content:center;padding:max(12px,env(safe-area-inset-top)) max(10px,env(safe-area-inset-right)) max(14px,env(safe-area-inset-bottom)) max(10px,env(safe-area-inset-left));overflow-x:hidden}.verification-shell{display:flex;width:min(100%,430px);margin:auto;flex-direction:column;align-items:center}.verification-brand{width:100%;margin:0 0 12px;color:#4d5963;font-size:13px;text-align:center}#playcaptcha-root{display:flex;width:100%;align-items:flex-start;justify-content:center}.verification-state{padding:28px 24px;border:1px solid #d8dee2;border-radius:12px;background:#fff;text-align:center;box-shadow:0 12px 35px #18242d14}.verification-state h1{margin:0 0 8px;font-size:20px}.verification-state p{margin:0;color:#69707a;font-size:14px;line-height:1.6}#verification-feedback{width:100%;min-height:24px;margin-top:10px;color:#176b87;font-size:13px;text-align:center}@media(max-height:760px){:root{--captcha-mini-scale:.88}.verification-brand{margin-bottom:8px}}@media(max-width:380px){:root{--captcha-mini-scale:.82}}@media(max-height:660px){:root{--captcha-mini-scale:.78}.verification-brand{font-size:12px}}</style>${provider}${captchaScript}</head><body><main class="verification-shell"><p class="verification-brand">Telegram \u5B89\u5168\u9A8C\u8BC1</p>${content}${providerData}</main>${appScript}</body></html>`;
  }
  async function telegram(botToken, method, payload) {
    if (process.env.PLATFORM_TELEGRAM_ACTIONS !== "true") return { ok: false, description: "\u5F53\u524D\u5F00\u53D1\u73AF\u5883 Telegram \u64CD\u4F5C\u5DF2\u5173\u95ED" };
    try {
      const response = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), redirect: "error", signal: AbortSignal.timeout(12e3) });
      return await response.json();
    } catch {
      return { ok: false, description: "Telegram \u63A5\u53E3\u6682\u65F6\u65E0\u6CD5\u8FDE\u63A5" };
    }
  }
  const ALL_CHAT_PERMISSIONS = { can_send_messages: true, can_send_audios: true, can_send_documents: true, can_send_photos: true, can_send_videos: true, can_send_video_notes: true, can_send_voice_notes: true, can_send_polls: true, can_send_other_messages: true, can_add_web_page_previews: true, can_react_to_messages: true, can_edit_tag: true, can_change_info: true, can_invite_users: true, can_pin_messages: true, can_manage_topics: true };
  const statusOf = (m) => String(m?.status ?? "");
  const present = (m) => ["creator", "administrator", "member"].includes(statusOf(m)) || statusOf(m) === "restricted" && m?.is_member === true;
  async function getMember(token, payload) {
    const reply = await telegram(token, "getChatMember", payload);
    return reply.ok ? reply.result : void 0;
  }
  async function memberSpeech(token, chatId, member) {
    const status = statusOf(member);
    if (!status) return "unconfirmed";
    if (!present(member)) return "not_member";
    if (status === "creator" || status === "administrator") return "allowed";
    if (status === "restricted") return member?.can_send_messages === true ? "allowed" : "member_restricted";
    const chat = await telegram(token, "getChat", { chat_id: chatId });
    const permissions = chat.ok ? chat.result?.permissions : void 0;
    if (!permissions || typeof permissions.can_send_messages !== "boolean") return "unconfirmed";
    return permissions.can_send_messages ? "allowed" : "group_read_only";
  }
  async function stillOwnsJoinMute(row, token, member) {
    if (statusOf(member) !== "restricted" || member?.is_member !== true || member.can_send_messages !== false) return false;
    if (!row.join_mute_applied_at) {
      if (row.join_speech_state != null || row.join_event_source === "request" || row.verification_type !== "join_member" || !row.verification_message_id) return false;
      const record = await db.query("SELECT 1 FROM t_telegram_moderated_member WHERE bot_rid=$1 AND chat_id=$2 AND user_id=$3 AND status='active' AND (restricted_until IS NULL OR restricted_until>now()) LIMIT 1", [row.bot_rid, row.chat_id, row.user_id]);
      return record.rows.length === 0 && Number(member.until_date) === 0 && member.can_send_photos === false && member.can_send_other_messages === false;
    }
    const external = await db.query(`SELECT 1 FROM t_telegram_moderated_member
     WHERE bot_rid=$1 AND chat_id=$2 AND user_id=$3 AND status='active' AND (restricted_until IS NULL OR restricted_until>now())
    UNION ALL SELECT 1 FROM t_platform_telegram_update
     WHERE bot_rid=$1 AND received_at>=$4::timestamptz AND update_id>=COALESCE($6::bigint,0)
       AND update_body #>> '{chat_member,chat,id}'=$2::text
       AND update_body #>> '{chat_member,new_chat_member,user,id}'=$3::text
       AND update_body #>> '{chat_member,from,id}'<>$5
       AND update_body #>> '{chat_member,new_chat_member,status}' IN ('restricted','kicked')
    LIMIT 1`, [row.bot_rid, row.chat_id, row.user_id, row.join_mute_applied_at, token.split(":", 1)[0], row.join_update_id ?? null]);
    return external.rows.length === 0 && Number(member.until_date) === 0 && member.can_send_photos === false && member.can_send_other_messages === false;
  }
  async function audit(row, status, promptMessageId, speech) {
    const prefix = row.verification_type === "ad_challenge" ? "ad" : row.verification_type;
    await db.query(`INSERT INTO t_telegram_moderation_log(bot_rid,chat_id,user_id,message_id,event_type,action,score,reasons,content_preview,create_time)
    VALUES($1,$2,$3,$4,$5,$6,0,$7,$8,now())`, [row.bot_rid, row.chat_id, row.user_id, promptMessageId, `${prefix}_verification_${status}`.slice(0, 40), status, status === "passed" ? speech ? speechMessage(speech) : "\u7528\u6237\u5DF2\u5B8C\u6210\u4EBA\u673A\u9A8C\u8BC1" : "Telegram \u653E\u884C\u5931\u8D25", `\u9A8C\u8BC1\u8BB0\u5F55 #${row.rid}`]);
  }
  async function telegramVerificationApi(request) {
    const token = tokenFrom(request);
    if (!token) return result("\u9A8C\u8BC1\u94FE\u63A5\u4E0D\u5B58\u5728\u3002", 404);
    const tokenHash = digest(token);
    const publicOrigin = publicVerification?.origin();
    if (publicVerification && !publicOrigin) return result("\u9A8C\u8BC1\u670D\u52A1\u6682\u672A\u914D\u7F6E\uFF0C\u8BF7\u8054\u7CFB\u7FA4\u7BA1\u7406\u5458\u3002", 503);
    const sessionCookie = (value, seconds) => publicVerification ? `${cookieName}=${value}; Path=${publicVerification.path}; HttpOnly; SameSite=Lax; Max-Age=${seconds}${publicOrigin?.startsWith("https:") ? "; Secure" : ""}` : cookie(cookieName, value, seconds);
    const found = await db.query("SELECT rid,bot_rid,chat_id::text,user_id::text,verification_type,status,expires_at,verification_message_id,mini_app_message_id,user_chat_id::text,join_update_id,join_mute_applied_at,join_event_source,join_speech_state FROM t_telegram_verification WHERE token_hash=$1 LIMIT 1", [tokenHash]);
    const row = found.rows[0];
    if (!row) return result("\u9A8C\u8BC1\u94FE\u63A5\u4E0D\u5B58\u5728\u3002", 404);
    const join = isJoin(row.verification_type);
    const siteKey = join ? void 0 : publicVerification?.siteKey();
    if (publicVerification && !join && !siteKey) return result("\u9A8C\u8BC1\u670D\u52A1\u6682\u672A\u914D\u7F6E\uFF0C\u8BF7\u8054\u7CFB\u7FA4\u7BA1\u7406\u5458\u3002", 503);
    if (request.method === "GET") {
      const expired = row.status === "pending" && new Date(row.expires_at).getTime() <= Date.now();
      const displayStatus = expired ? "expired" : row.status;
      const origin2 = publicOrigin || process.env.PLATFORM_ORIGIN;
      if (!origin2) return result("\u9A8C\u8BC1\u670D\u52A1\u5730\u5740\u5C1A\u672A\u914D\u7F6E\u3002", 503);
      const completeUrl = new URL((publicVerification?.path ?? "/api/moderation") + "?verify=" + encodeURIComponent(token), new URL(origin2).origin).toString();
      const nonce = randomBytes(16).toString("base64");
      const page = tokenPage(displayStatus, row.verification_type, completeUrl, { siteKey, tokenHash, nonce, joinTarget: join ? joinClawTarget(tokenHash) : void 0, joinSpeech: row.join_speech_state });
      const response2 = new Response(page, { status: ["expired", "expiring"].includes(displayStatus) ? 410 : 200, headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } });
      const provider = siteKey ? " https://challenges.cloudflare.com" : "";
      response2.headers.set("Content-Security-Policy", `default-src 'none'; script-src 'nonce-${nonce}' https://telegram.org${provider}; style-src 'self' 'nonce-${nonce}'; style-src-attr 'unsafe-inline'; img-src 'self' data:; frame-src ${provider.trim() || "'none'"}; connect-src 'self'${provider}; base-uri 'none'; form-action 'none'`);
      if (displayStatus === "pending") {
        const remaining = Math.max(1, Math.min(86400, Math.floor((new Date(row.expires_at).getTime() - Date.now()) / 1e3)));
        response2.headers.append("Set-Cookie", sessionCookie(tokenHash, remaining));
      }
      return response2;
    }
    if (request.method !== "POST") return result("\u8BF7\u6C42\u65B9\u6CD5\u4E0D\u652F\u6301\u3002", 405);
    const origin = publicOrigin || (process.env.PLATFORM_ORIGIN ? new URL(process.env.PLATFORM_ORIGIN).origin : "");
    if (!origin || request.headers.get("origin") !== origin || !request.headers.get("content-type")?.startsWith("application/json")) return result("\u8BF7\u6C42\u6765\u6E90\u65E0\u6548\u3002", 403);
    const gate = cookies(request)[cookieName];
    if (!gate || !equalTokens(gate, tokenHash) || request.headers.get("x-csrf-token") !== "native-verification") return result("\u9A8C\u8BC1\u4F1A\u8BDD\u5DF2\u5931\u6548\uFF0C\u8BF7\u91CD\u65B0\u6253\u5F00\u9A8C\u8BC1\u94FE\u63A5\u3002", 419);
    if (join) {
      if (!publicVerification) return result("\u8BF7\u4ECE\u673A\u5668\u4EBA\u79C1\u804A\u6253\u5F00\u6700\u65B0\u7684\u5165\u7FA4\u9A8C\u8BC1\u3002", 403);
      const proof = await readJoinProof(request);
      const botToken2 = (await db.query("SELECT bot_token FROM t_telegram_bot WHERE rid=$1", [row.bot_rid])).rows[0]?.bot_token;
      if (!botToken2 || !proof || !isSignedTelegramUser(proof.initData, botToken2, row.user_id)) return result("\u8BF7\u4F7F\u7528\u6307\u5B9A Telegram \u8D26\u53F7\uFF0C\u4ECE\u673A\u5668\u4EBA\u79C1\u804A\u6253\u5F00\u9A8C\u8BC1\u3002", 403);
      if (proof.toy !== joinClawTarget(tokenHash)) return result("\u8BF7\u6293\u53D6\u6307\u5B9A\u73A9\u5177\u3002", 422);
    }
    if (publicVerification && !join && !await publicVerification.verify(request, tokenHash)) return result("\u4EBA\u673A\u9A8C\u8BC1\u5931\u8D25\u6216\u5DF2\u8FC7\u671F\uFF0C\u8BF7\u91CD\u8BD5\u3002", 422);
    const client = await db.connect();
    let verification;
    try {
      await client.query("BEGIN");
      const found2 = await client.query("SELECT rid,bot_rid,chat_id::text,user_id::text,verification_type,status,expires_at,verification_message_id,mini_app_message_id,user_chat_id::text,join_update_id,join_mute_applied_at,join_event_source,join_speech_state FROM t_telegram_verification WHERE token_hash=$1 FOR UPDATE", [tokenHash]);
      verification = found2.rows[0];
      if (!verification) {
        await client.query("ROLLBACK");
        return result("\u9A8C\u8BC1\u94FE\u63A5\u4E0D\u5B58\u5728\u3002", 404);
      }
      if (verification.status === "verified") {
        await client.query("COMMIT");
        return result(isJoin(verification.verification_type) ? speechMessage(verification.join_speech_state) : "\u9A8C\u8BC1\u5DF2\u7ECF\u5B8C\u6210\u3002");
      }
      if (verification.status !== "pending" || new Date(verification.expires_at).getTime() <= Date.now()) {
        await client.query("ROLLBACK");
        return result("\u9A8C\u8BC1\u94FE\u63A5\u5DF2\u5931\u6548\u3002", 410);
      }
      if (!["join_request", "join_member", "ad_challenge", "support"].includes(verification.verification_type)) {
        await client.query("ROLLBACK");
        return result("\u6B64\u9A8C\u8BC1\u7C7B\u578B\u5C1A\u672A\u8FC1\u79FB\u3002", 409);
      }
      await client.query("UPDATE t_telegram_verification SET status='processing',update_time=now() WHERE rid=$1", [verification.rid]);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    if (!verification) return result("\u9A8C\u8BC1\u94FE\u63A5\u4E0D\u5B58\u5728\u3002", 404);
    const bot = await db.query("SELECT bot_token,bot_username,bot_admin_username FROM t_telegram_bot WHERE rid=$1", [verification.bot_rid]);
    const botToken = bot.rows[0]?.bot_token;
    if (!botToken) {
      await db.query("UPDATE t_telegram_verification SET status='pending',update_time=now() WHERE rid=$1 AND status='processing'", [verification.rid]);
      return result("\u673A\u5668\u4EBA\u914D\u7F6E\u4E0D\u5B58\u5728\u3002", 404);
    }
    if (verification.verification_type === "support") {
      const settings = await db.query("SELECT support_verified_minutes FROM t_telegram_bot_moderation_config WHERE bot_rid=$1 AND support_enabled=true", [verification.bot_rid]);
      if (!verification.user_chat_id || !settings.rows[0]) {
        await db.query("UPDATE t_telegram_verification SET status='pending',update_time=now() WHERE rid=$1 AND status='processing'", [verification.rid]);
        return result("\u5BA2\u670D\u4F1A\u8BDD\u5DF2\u5173\u95ED\u6216\u673A\u5668\u4EBA\u914D\u7F6E\u5DF2\u505C\u7528\u3002", 409);
      }
      await db.query("UPDATE t_telegram_verification SET status='verified',verified_at=now(),expires_at=now()+($2::text||' minutes')::interval,update_time=now() WHERE rid=$1 AND status='processing'", [verification.rid, Math.max(5, Number(settings.rows[0].support_verified_minutes) || 1440)]);
      await audit(verification, "passed", verification.verification_message_id);
      if (verification.verification_message_id) void telegram(botToken, "deleteMessage", { chat_id: verification.user_chat_id, message_id: verification.verification_message_id });
      void telegram(botToken, "sendMessage", { chat_id: verification.user_chat_id, text: "\u9A8C\u8BC1\u901A\u8FC7\uFF0C\u5BA2\u670D\u4F1A\u8BDD\u5DF2\u5F00\u542F\u3002\u8BF7\u76F4\u63A5\u53D1\u9001\u6587\u5B57\u3001\u56FE\u7247\u6216\u6587\u4EF6\uFF1B\u53D1\u9001 /endsupport \u53EF\u7ED3\u675F\u4F1A\u8BDD\u3002" });
      const response2 = result("\u9A8C\u8BC1\u901A\u8FC7\uFF0C\u5BA2\u670D\u4F1A\u8BDD\u5DF2\u5F00\u542F\u3002");
      response2.headers.append("Set-Cookie", sessionCookie("", 0));
      return response2;
    }
    const payload = { chat_id: verification.chat_id, user_id: verification.user_id };
    let speech;
    let telegramResult;
    if (verification.verification_type === "ad_challenge") {
      telegramResult = await telegram(botToken, "restrictChatMember", { ...payload, permissions: ALL_CHAT_PERMISSIONS, use_independent_chat_permissions: true });
    } else {
      if (verification.verification_type === "join_request") {
        telegramResult = await telegram(botToken, "approveChatJoinRequest", payload);
      } else {
        telegramResult = { ok: true };
      }
      let member = await getMember(botToken, payload);
      if (verification.verification_type === "join_request" && present(member)) telegramResult = { ok: true };
      if (telegramResult.ok && await stillOwnsJoinMute(verification, botToken, member)) {
        telegramResult = await telegram(botToken, "restrictChatMember", { ...payload, permissions: ALL_CHAT_PERMISSIONS, use_independent_chat_permissions: true });
        if (telegramResult.ok) {
          member = await getMember(botToken, payload);
          if (await stillOwnsJoinMute(verification, botToken, member)) {
            const retry = await telegram(botToken, "restrictChatMember", { ...payload, permissions: ALL_CHAT_PERMISSIONS, use_independent_chat_permissions: true });
            if (retry.ok) member = await getMember(botToken, payload);
          }
        }
      }
      if (telegramResult.ok) {
        speech = await memberSpeech(botToken, verification.chat_id, member);
        if (speech === "unconfirmed" || speech === "not_member" || speech === "member_restricted" && verification.join_mute_applied_at) {
          const refreshed = await getMember(botToken, payload);
          if (refreshed) speech = await memberSpeech(botToken, verification.chat_id, refreshed);
        }
      }
    }
    if (!telegramResult.ok) {
      await db.query("UPDATE t_telegram_verification SET status='pending',update_time=now() WHERE rid=$1 AND status='processing'", [verification.rid]);
      await audit(verification, "failed", verification.verification_message_id);
      return result(`Telegram \u653E\u884C\u5931\u8D25\uFF1A${telegramResult.description || "\u8BF7\u6C42\u5931\u8D25\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5\u3002"}`, 502);
    }
    await db.query("UPDATE t_telegram_verification SET status='verified',verified_at=now(),update_time=now(),join_speech_state=$2 WHERE rid=$1 AND status='processing'", [verification.rid, speech ?? null]);
    if (verification.verification_type === "ad_challenge") await db.query("UPDATE t_telegram_moderated_member SET status='released',update_time=now() WHERE bot_rid=$1 AND chat_id=$2 AND user_id=$3 AND status='active'", [verification.bot_rid, verification.chat_id, verification.user_id]);
    await audit(verification, "passed", verification.verification_message_id, speech);
    const promptChatId = ["join_request", "support"].includes(verification.verification_type) ? verification.user_chat_id : verification.chat_id;
    const cleanup = [];
    if (verification.verification_message_id && promptChatId) {
      const prompt = { chat_id: promptChatId, message_id: verification.verification_message_id };
      cleanup.push(telegram(botToken, "deleteMessage", prompt).then((deleted) => !deleted.ok && verification.verification_type === "join_member" ? telegram(botToken, "editMessageReplyMarkup", { ...prompt, reply_markup: { inline_keyboard: [] } }).then(() => void 0) : void 0));
    }
    if (verification.mini_app_message_id && verification.user_chat_id) {
      cleanup.push(telegram(botToken, "deleteMessage", { chat_id: verification.user_chat_id, message_id: verification.mini_app_message_id }));
    }
    await Promise.all(cleanup);
    if (isJoin(verification.verification_type) && verification.chat_id && speech !== "not_member") {
      try {
        await sendVerifiedJoinNotification({ pool: db, fetcher: fetch, botRid: verification.bot_rid, token: botToken, bot: bot.rows[0], chatId: verification.chat_id, userId: verification.user_id });
      } catch {
      }
    }
    const response = result(speech ? speechMessage(speech) : "\u9A8C\u8BC1\u901A\u8FC7\uFF0C\u53EF\u4EE5\u8FD4\u56DE Telegram\u3002", 200, speech);
    response.headers.append("Set-Cookie", sessionCookie("", 0));
    return response;
  }
  return telegramVerificationApi;
}
export {
  createVerificationApi,
  isSignedTelegramUser,
  joinClawTarget,
  verificationAsset
};
