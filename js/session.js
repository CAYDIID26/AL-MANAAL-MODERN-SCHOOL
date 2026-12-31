/* =====================================================================
   Sessions: 5-minute inactivity sign-out, "keep me signed in", devices,
   sign-out everywhere, and the security audit events.

   The server enforces all of this through firestore.rules: every sign-in
   has a session document (<uid>_<auth_time>), and the rules refuse every
   request whose session has ended, been idle too long, grown too old, or
   started before the account's revokedBefore time. This file keeps that
   document up to date and shows the warning; it is not the enforcement.
   ===================================================================== */

const SEC_CFG = Object.assign({
  idleMinutes: 5,             // ordinary sessions
  rememberIdleMinutes: 30,    // "keep me signed in on this device"
  warnSeconds: 60,
  heartbeatSeconds: 30,       // the rules allow 60 s on top of the idle limit for this
  maxHours: 12, rememberMaxDays: 7,
  passwordMinLength: 12,
  freshSignInSeconds: 280     // the rules accept new sessions for 300 s after a sign-in
}, (window.SCHOOLHUB_CONFIG || {}).security || {});

const EXPIRED_MSG = "Your session has expired due to 5 minutes of inactivity. Please sign in again to continue.";

const SEC = {
  kind: null,        // "school" | "platform"
  ref: null, id: null, authTime: 0, remember: false,
  server: false,     // the session document exists (the rules are live)
  lastAct: Date.now(), lastBeat: 0, beating: false, warnOpen: false, ending: false,
  unsub: null, notice: ""
};
const secIdleMs = () => (SEC.remember ? SEC_CFG.rememberIdleMinutes : SEC_CFG.idleMinutes) * 60e3;
const secMaxMs = () => SEC.remember ? SEC_CFG.rememberMaxDays * 864e5 : SEC_CFG.maxHours * 36e5;
const secTsMs = t => t && t.toMillis ? t.toMillis() : (t ? new Date(t).getTime() : 0);
const secUA = () => String(navigator.userAgent || "").slice(0, 300);
function deviceName(ua) {
  ua = String(ua || "");
  const b = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const o = /Android/.test(ua) ? "Android" : /iPhone|iPad|iPod/.test(ua) ? "iPhone / iPad" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "device";
  return `${b} on ${o}`;
}
function sessBase(kind, sid) {
  return kind === "platform" ? FS.collection("platformSessions") : FS.collection("schools").doc(sid).collection("sessions");
}

/* ---------- Audit events for sign-in and sessions ---------- */
// Written to the school's append-only audit log. Never contains passwords or tokens.
function secAudit(action, summary, ok = true, sid) {
  sid = sid || (SCHOOL && SCHOOL.id);
  if (!sid || !AUTH_USER || (SESSION && SESSION.platform)) return Promise.resolve();
  const role = SESSION ? ((byId("roles", SESSION.role) || DEFAULT_ROLES[SESSION.role] || {}).name || SESSION.role || "") : "";
  return FS.collection("schools").doc(sid).collection("audit").add({
    uid: AUTH_USER.uid, username: (SESSION && SESSION.username) || "", action, col: "auth", docId: SEC.id || "",
    summary: String(summary || "").slice(0, 300), at: serverTime(), branchId: (SESSION && SESSION.branchId) || "all",
    role: String(role).slice(0, 60), ua: deviceName(secUA()), ok: !!ok
  }).catch(e => console.warn("audit", e.code || e));
}

/* ---------- Failed sign-ins on this device (progressive delay) ---------- */
// Firebase Authentication also throttles repeated failures on its servers.
const FAIL_KEY = "sh-signin-fails";
function failState() { try { return JSON.parse(localStorage.getItem(FAIL_KEY) || "null") || { n: 0, at: 0 }; } catch (e) { return { n: 0, at: 0 }; } }
function noteFail() { const s = failState(); s.n++; s.at = Date.now(); try { localStorage.setItem(FAIL_KEY, JSON.stringify(s)); } catch (e) {} return s; }
function clearFails() { const n = failState().n; try { localStorage.removeItem(FAIL_KEY); } catch (e) {} return n; }
// Seconds to wait before the next attempt: none for the first 3, then 2, 4, 8 … up to 60.
function failWait() {
  const s = failState(); if (s.n < 3) return 0;
  const need = Math.min(60, 2 ** (s.n - 2)) * 1000;
  return Math.max(0, Math.ceil((s.at + need - Date.now()) / 1000));
}

/* ---------- Start or resume the server session after sign-in ---------- */
// Returns true when the person may continue, false when they were signed out.
async function startServerSession(kind, sid, opts = {}) {
  SEC.kind = kind; SEC.server = false;
  if (SEC.unsub) { SEC.unsub(); SEC.unsub = null; }
  const ctx = getCtx() || {};
  SEC.remember = kind === "school" && !!ctx.remember;
  const tok = await AUTH.currentUser.getIdTokenResult(!!opts.forceRefresh);
  SEC.authTime = Number(tok.claims.auth_time) || 0;
  SEC.id = `${AUTH_USER.uid}_${SEC.authTime}`;
  SEC.ref = sessBase(kind, sid).doc(SEC.id);
  const ageMs = Date.now() - SEC.authTime * 1000;
  let snap = null;
  try { snap = await SEC.ref.get(); }
  catch (e) { console.warn("session read", e.code || e); return legacyMode(e); }
  if (!snap.exists) {
    if (ageMs > SEC_CFG.freshSignInSeconds * 1000) { await expire("expired", true); return false; }
    try {
      await SEC.ref.set({ uid: AUTH_USER.uid, username: (SESSION && SESSION.username) || (AUTH_USER.email || ""),
        authTime: SEC.authTime, createdAt: serverTime(), lastActive: serverTime(), remember: SEC.remember,
        ua: secUA(), branchId: (SESSION && SESSION.branchId) || "all", ended: false });
    } catch (e) { console.warn("session create", e.code || e); return legacyMode(e); }
    SEC.lastBeat = Date.now();
    if (kind === "school") {
      const fails = clearFails();
      if (fails) secAudit("signin_failed", `${fails} failed sign-in attempt${fails > 1 ? "s" : ""} on this device before this sign-in`, false, sid);
      secAudit("signin", `Signed in${SEC.remember ? " (keep me signed in on this device)" : ""}`, true, sid);
    }
  } else {
    const s = snap.data();
    SEC.remember = !!s.remember;
    const idle = Date.now() - secTsMs(s.lastActive);
    if (s.ended) { await signOut(s.endReason === "expired" ? EXPIRED_MSG : "This device was signed out. Please sign in again.", "none"); return false; }
    if (idle > secIdleMs() || ageMs > secMaxMs()) { await expire("expired", true); return false; }
    try { await SEC.ref.update({ lastActive: serverTime() }); SEC.lastBeat = Date.now(); }
    catch (e) { if (isDenied(e)) { await expire("expired", true); return false; } }
  }
  SEC.server = true; SEC.lastAct = Date.now(); secShare();
  // Another device or an administrator may end this session.
  SEC.unsub = SEC.ref.onSnapshot(d => {
    const s = d.exists ? d.data() : null;
    if (s && s.ended && !SEC.ending) signOut(s.endReason === "admin" ? "An administrator signed this device out." : s.endReason === "expired" ? EXPIRED_MSG : "This device was signed out from another device.", "none");
  }, () => {});
  return true;
}
const isDenied = e => e && (e.code === "permission-denied" || e.code === "firestore/permission-denied");
// The rules on the server are the older version (no sessions yet): keep working,
// with the inactivity sign-out enforced in this page only.
function legacyMode(e) {
  if (!isDenied(e)) throw e;
  SEC.server = false; SEC.lastAct = Date.now();
  console.warn("Server-side sessions are not active yet: publish firestore.rules.");
  return true;
}

/* ---------- Activity, heartbeat, warning ---------- */
function secActivity(e) {
  if (!SEC.kind || MODE === "auth" || MODE === "loading") return;
  // While the warning is open, only its buttons count.
  if (SEC.warnOpen && !(e && e.target && e.target.closest && e.target.closest("#idleWarn"))) return;
  SEC.lastAct = Date.now(); secShare();
  if (!SEC.warnOpen) beat();
}
["pointerdown", "keydown", "wheel", "touchstart"].forEach(ev => document.addEventListener(ev, secActivity, { passive: true, capture: true }));

async function beat(force) {
  if (!SEC.server || !SEC.ref || SEC.beating) return true;
  if (!force && Date.now() - SEC.lastBeat < SEC_CFG.heartbeatSeconds * 1000) return true;
  SEC.beating = true;
  try { await SEC.ref.update({ lastActive: serverTime() }); SEC.lastBeat = Date.now(); return true; }
  catch (e) { if (isDenied(e)) { await expire("expired"); return false; } return true; }
  finally { SEC.beating = false; }
}

// Activity in one tab of the same session counts in the others (only a time is shared).
const SEC_CH = "BroadcastChannel" in window ? new BroadcastChannel("sh-session") : null;
function secShare() { if (SEC_CH && SEC.id) SEC_CH.postMessage({ id: SEC.id, at: SEC.lastAct }); }
if (SEC_CH) SEC_CH.onmessage = m => {
  const d = m.data || {};
  if (d.id && d.id === SEC.id) {
    if (d.signout && MODE !== "auth") { signOut(d.msg || "You have signed out.", "none"); return; }
    if (d.at > SEC.lastAct) { SEC.lastAct = d.at; if (SEC.warnOpen) closeWarn(); }
  }
};

function idleTick() {
  if (!SEC.kind || !(MODE === "school" || MODE === "platform" || (MODE === "auth" && gateMode === "mustchange"))) { if (SEC.warnOpen) closeWarn(); return; }
  const left = secIdleMs() - (Date.now() - SEC.lastAct);
  if (left <= 0) { expire("expired"); return; }
  if (left <= SEC_CFG.warnSeconds * 1000) showWarn(Math.ceil(left / 1000)); else if (SEC.warnOpen) closeWarn();
}
setInterval(idleTick, 1000);
// A page restored from the back/forward cache re-checks at once.
window.addEventListener("pageshow", e => { if (e.persisted) idleTick(); });
document.addEventListener("visibilitychange", () => { if (!document.hidden) idleTick(); });

function showWarn(secs) {
  let el = document.getElementById("idleWarn");
  if (!el) {
    el = document.createElement("div"); el.id = "idleWarn"; el.className = "idle-warn";
    el.innerHTML = `<div class="idle-card" role="alertdialog" aria-modal="true" aria-labelledby="iwT" aria-describedby="iwB">
      <div class="idle-ring" aria-hidden="true"><span id="iwN"></span></div>
      <h3 id="iwT">Are you still there?</h3>
      <p id="iwB">For your security you will be signed out in <b id="iwS"></b> because there has been no activity.</p>
      <div class="row" style="justify-content:center;gap:10px"><button type="button" class="btn" id="iwOut">Sign out now</button><button type="button" class="btn primary" id="iwGo">Continue session</button></div></div>`;
    document.body.appendChild(el);
    el.querySelector("#iwGo").onclick = continueSession;
    el.querySelector("#iwOut").onclick = () => signOut("You have signed out.");
    SEC.warnOpen = true; el.querySelector("#iwGo").focus();
  }
  el.querySelector("#iwN").textContent = secs;
  el.querySelector("#iwS").textContent = secs === 1 ? "1 second" : secs + " seconds";
}
function closeWarn() { const el = document.getElementById("idleWarn"); if (el) el.remove(); SEC.warnOpen = false; }
// Checks with the server that the session is still valid before extending it.
async function continueSession() {
  const b = document.getElementById("iwGo"); if (b) { b.disabled = true; b.textContent = "Checking…"; }
  SEC.lastAct = Date.now();
  const ok = await beat(true);
  if (!ok) return;
  closeWarn(); secShare(); toast("Session continued");
}

/* ---------- Ending sessions ---------- */
async function endServerSession(reason) {
  if (!SEC.server || !SEC.ref) return;
  SEC.ending = true;
  try { await SEC.ref.update({ ended: true, endedAt: serverTime(), endReason: reason }); } catch (e) {}
}
async function expire(reason, silentWrite) {
  if (SEC.expiring) return; SEC.expiring = true;
  try {
    closeWarn();
    if (MODE === "school") await secAudit("session_expired", `Signed out automatically after ${SEC.remember ? SEC_CFG.rememberIdleMinutes : SEC_CFG.idleMinutes} minutes without activity`, true);
    await signOut(EXPIRED_MSG, reason);
  } finally { SEC.expiring = false; }
}
// Called by signOut() before Firebase signs out.
async function secBeforeSignOut(reason) {
  closeWarn();
  if (reason === "signout" && MODE === "school") await secAudit("signout", "Signed out", true);
  const docReason = { signout: "signout", "signout-silent": "signout", expired: "expired", admin: "admin", revoked: "revoked" }[reason];
  if (docReason) await endServerSession(docReason);
  if (reason === "signout" && SEC_CH && SEC.id) SEC_CH.postMessage({ id: SEC.id, signout: true });
  if (SEC.unsub) { SEC.unsub(); SEC.unsub = null; }
  SEC.kind = null; SEC.ref = null; SEC.id = null; SEC.server = false; SEC.ending = false;
}

/* ---------- After re-entering the password (password change, sign out everywhere) ---------- */
// Re-authentication gives the token a new sign-in time, so the device gets a new
// session document; the old one is closed.
async function secRebind(reasonForOld = "reauth") {
  if (!SEC.kind) return;
  const oldRef = SEC.ref, oldId = SEC.id, kind = SEC.kind, sid = SCHOOL && SCHOOL.id;
  const remember = SEC.remember;
  const tok = await AUTH.currentUser.getIdTokenResult(true);
  if (`${AUTH_USER.uid}_${Number(tok.claims.auth_time)}` === oldId) return;
  if (SEC.unsub) { SEC.unsub(); SEC.unsub = null; }
  const ctx = getCtx() || {}; setCtx({ ...ctx, remember });
  await startServerSession(kind, sid);
  if (oldRef && SEC.server) { try { await oldRef.update({ ended: true, endedAt: serverTime(), endReason: reasonForOld }); } catch (e) {} }
}
// Ends every other session of this account on the server (needs the password).
async function signOutOtherDevices(password) {
  const u = AUTH.currentUser;
  await u.reauthenticateWithCredential(firebase.auth.EmailAuthProvider.credential(u.email, password));
  await secRebind("reauth");
  const acct = SEC.kind === "platform" ? FS.collection("platformAdmins").doc(u.uid) : FS.collection("schools").doc(SCHOOL.id).collection("members").doc(u.uid);
  await acct.update({ revokedBefore: SEC.authTime });
  // Mark the other session documents as ended so the device list is accurate.
  try {
    const q = await sessBase(SEC.kind, SCHOOL && SCHOOL.id).where("uid", "==", u.uid).get();
    await Promise.all(q.docs.filter(d => d.id !== SEC.id && !d.data().ended).map(d => d.ref.update({ ended: true, endedAt: serverTime(), endReason: "revoked" }).catch(() => {})));
  } catch (e) {}
  if (SEC.kind === "school") secAudit("sessions_revoked", "Signed out of all other devices", true);
}

/* ---------- My devices ---------- */
function sessionStatus(s, now = Date.now()) {
  if (s.ended) return { t: { signout: "Signed out", expired: "Expired", revoked: "Signed out remotely", reauth: "Replaced", admin: "Signed out by admin" }[s.endReason] || "Ended", c: "neutral", live: false };
  const idleLim = (s.remember ? SEC_CFG.rememberIdleMinutes : SEC_CFG.idleMinutes) * 60e3 + 60e3;
  const maxLim = s.remember ? SEC_CFG.rememberMaxDays * 864e5 : SEC_CFG.maxHours * 36e5;
  if (now - secTsMs(s.lastActive) > idleLim || now - (s.authTime || 0) * 1000 > maxLim) return { t: "Expired", c: "neutral", live: false };
  return { t: "Active", c: "ok", live: true };
}
const fmtWhen = ms => ms ? new Date(ms).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
async function devicesModal() {
  if (!SEC.kind) { toast("Sign in first."); return; }
  modal({ title: "My devices and sessions", wide: true, branched: false, free: true, saveLabel: "Sign out all other devices",
    body: `<p class="muted" style="margin-top:0">Every sign-in on a phone or computer appears here. A session ends after ${SEC_CFG.idleMinutes} minutes without activity (${SEC_CFG.rememberIdleMinutes} with “keep me signed in”), when you sign out, or when you end it below.</p>
      <div id="devList"><div class="note">Loading…</div></div>
      <div class="field" style="margin-top:12px;max-width:340px"><label for="f_dpw">Your password, to sign out all other devices</label><div class="pw-wrap"><input id="f_dpw" name="dpw" type="password" autocomplete="current-password"><button type="button" class="pw-toggle" data-pwt="f_dpw" aria-label="Show password">Show</button></div></div>`,
    onSave: async fd => {
      if (!fd.dpw) { toast("Enter your password to confirm."); return false; }
      try { await signOutOtherDevices(fd.dpw); toast("All your other devices are signed out."); return true; }
      catch (e) { toast(e.code === "auth/invalid-credential" || e.code === "auth/wrong-password" ? "The password is wrong." : authMessage(e)); return false; }
    } });
  bindPwToggles();
  try {
    const q = await sessBase(SEC.kind, SCHOOL && SCHOOL.id).where("uid", "==", AUTH_USER.uid).get();
    const rows = q.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.authTime || 0) - (a.authTime || 0)).slice(0, 20);
    const el = $("#devList"); if (!el) return;
    el.innerHTML = !rows.length ? `<div class="note">No sessions recorded yet.</div>` : `<div class="tbl-wrap"><table><thead><tr><th>Device</th><th>Signed in</th><th>Last activity</th><th>Status</th><th></th></tr></thead><tbody>${rows.map(s => {
      const st = sessionStatus(s), me = s.id === SEC.id;
      return `<tr><td>${esc(deviceName(s.ua))}${me ? ' <span class="chip info">This device</span>' : ""}${s.remember ? ' <span class="chip neutral">Kept signed in</span>' : ""}</td><td class="mono muted">${fmtWhen((s.authTime || 0) * 1000)}</td><td class="mono muted">${fmtWhen(secTsMs(s.lastActive))}</td><td><span class="chip ${st.c}">${st.t}</span></td><td style="text-align:right">${st.live && !me ? `<button type="button" class="btn sm" data-endsess="${esc(s.id)}">Sign out</button>` : ""}</td></tr>`; }).join("")}</tbody></table></div>`;
    el.querySelectorAll("[data-endsess]").forEach(b => b.onclick = async () => {
      b.disabled = true;
      try { await sessBase(SEC.kind, SCHOOL && SCHOOL.id).doc(b.dataset.endsess).update({ ended: true, endedAt: serverTime(), endReason: "revoked" });
        if (SEC.kind === "school") secAudit("device_revoked", "Signed out one of their other devices", true);
        b.closest("tr").querySelector(".chip.ok").outerHTML = '<span class="chip neutral">Signed out remotely</span>'; b.remove(); toast("That device is signed out."); }
      catch (e) { b.disabled = false; toast(friendlyError(e)); }
    });
  } catch (e) { const el = $("#devList"); if (el) el.innerHTML = `<div class="note">${esc(isDenied(e) ? "The device list needs the updated server rules." : friendlyError(e))}</div>`; }
}

/* ---------- Password policy ---------- */
// Length over complexity (NIST SP 800-63B): at least 12 characters, long
// passphrases welcome, and no well-known or guessable passwords.
const COMMON_PW = new Set(("123456 1234567 12345678 123456789 1234567890 12345678910 123123123 111111111111 000000000000 " +
  "password password1 password12 password123 password1234 passw0rd p@ssw0rd p@ssword qwerty qwerty123 qwertyuiop " +
  "abc123 abcd1234 abcdef123456 iloveyou welcome welcome1 welcome123 admin admin123 admin1234 administrator letmein " +
  "monkey dragon football baseball sunshine princess master superman batman trustno1 starwars computer internet " +
  "school school123 school2026 school2027 student student123 teacher teacher123 principal accountant reception " +
  "somalia somalia123 galkacyo galkayo mogadishu hargeisa garowe puntland allahuakbar bismillah alhamdulillah " +
  "manaal manaal2026 manaal2027 almanaal almanaal2026 almanaal2027 changeme changeme123 default secret secret123").split(/\s+/));
function passwordProblem(pw, username) {
  pw = String(pw || "");
  const min = SEC_CFG.passwordMinLength;
  if (pw.length < min) return `Use at least ${min} characters. A short phrase of 3–4 words is easy to remember and strong.`;
  if (pw.length > 128) return "Use at most 128 characters.";
  const low = pw.toLowerCase(), squash = low.replace(/[^a-z0-9]/g, "");
  if (/^(.)\1+$/.test(pw)) return "Do not repeat one character.";
  if (COMMON_PW.has(low) || COMMON_PW.has(squash) || COMMON_PW.has(squash.replace(/\d+$/, "")) && squash.replace(/\d+$/, "").length >= 5 && squash.length - squash.replace(/\d+$/, "").length <= 6)
    return "That password is too common and easy to guess. Choose something less predictable.";
  if ("0123456789012345678901234567890".includes(low) || "abcdefghijklmnopqrstuvwxyz".includes(low) || "qwertyuiopasdfghjklzxcvbnm".includes(low)) return "Avoid simple sequences such as 123456 or abcdef.";
  const u = String(username || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  if (u.length >= 3 && squash.includes(u)) return "The password must not contain the username.";
  if (new Set(pw).size < 5) return "Use more different characters.";
  return null;
}
const PW_HINT = `At least ${SEC_CFG.passwordMinLength} characters. A phrase like “blue-camel-reads-at-night” is strong and easy to remember.`;
