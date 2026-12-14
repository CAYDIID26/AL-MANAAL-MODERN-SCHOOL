/* =====================================================================
   SchoolHub SaaS — data layer
   ---------------------------------------------------------------------
   One Firebase project serves many schools (tenants). Each school's data
   lives under /schools/{schoolId}/... and the security rules in
   firestore.rules decide who may read or write it. This file:
     • connects to Firebase (Auth + Firestore),
     • keeps one live listener per collection the signed-in person may read,
     • writes every change together with an audit entry in one batch.
   ===================================================================== */

const CFG = window.SCHOOLHUB_CONFIG || {};

// Collections the app keeps in memory. "users" is stored as "members".
const COLS = ["settings","branches","lookups","subjects","classes","students","staff","staffPay","attendance","staffAtt",
  "exams","payments","feeMaster","txns","payroll","leaves","frontoffice","notices","users","roles"];
const BRANCHED = new Set(["classes","students","staff","staffPay","attendance","staffAtt","exams","payments","feeMaster",
  "txns","payroll","leaves","frontoffice","notices"]);
const READ_BY_ALL = new Set(["settings","branches","lookups","subjects","classes","notices","staff","roles"]);
const COL_MODULE = { students:"stu", classes:"aca", subjects:"aca", staff:"hr", staffPay:"hr", attendance:"att", staffAtt:"att",
  exams:"exam", payments:"fee", feeMaster:"fee", payroll:"hr", leaves:"hr", frontoffice:"fo", notices:"com",
  branches:"sys", settings:"sys", lookups:"sys", users:"usr", roles:"usr" };
const fsName = col => col === "users" ? "members" : col;

const D = {}; COLS.forEach(c => D[c] = []);
let MODE = "loading";            // loading | auth | school | platform
let FBAPP = null, AUTH = null, FS = null, SECONDARY = null;
let AUTH_USER = null;            // Firebase Auth user
let SCHOOL = null;               // {id, name, code, plan, modules, status}
let SESSION = null;              // the member record of the signed-in person (id = auth uid)
let IS_PLATFORM = false;         // signed-in person is a platform owner
let UNSUBS = [], SEEDING = false;
const loaded = new Set();
let CUR = "main";
const CAN_WRITE = true;
const ME = () => AUTH_USER ? AUTH_USER.uid : null;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/* ---------- Firebase connection ---------- */
function connectFirebase() {
  if (!CFG.firebase) throw new Error("Firebase is not configured. Add your project's config to js/config.js.");
  FBAPP = firebase.apps.length ? firebase.app() : firebase.initializeApp(CFG.firebase);
  AUTH = firebase.auth();
  FS = firebase.firestore();
  try { FS.settings({ ignoreUndefinedProperties: true, merge: true }); } catch (e) {}
  if (CFG.useEmulators) {
    AUTH.useEmulator("http://127.0.0.1:9099");
    FS.useEmulator("127.0.0.1", 8080);
  }
}
// A second Firebase app lets an administrator create another person's login
// without signing themselves out.
function secondaryAuth() {
  if (!SECONDARY) {
    const app = firebase.apps.find(a => a.name === "secondary") || firebase.initializeApp(CFG.firebase, "secondary");
    SECONDARY = app.auth();
    if (CFG.useEmulators) SECONDARY.useEmulator("http://127.0.0.1:9099");
    SECONDARY.setPersistence(firebase.auth.Auth.Persistence.NONE).catch(() => {});
  }
  return SECONDARY;
}
const schoolRef = () => FS.collection("schools").doc(SCHOOL.id);
const SC = col => schoolRef().collection(fsName(col));
const serverTime = () => firebase.firestore.FieldValue.serverTimestamp();

/* ---------- Live listeners ---------- */
function canReadCol(col) {
  if (IS_PLATFORM && SESSION && SESSION.platform) return true;
  if (READ_BY_ALL.has(col)) return true;
  if (col === "txns") return perm("inc", "view") || perm("exp", "view");
  return perm(COL_MODULE[col], "view");
}
function myBranch() { return SESSION && SESSION.branchId && SESSION.branchId !== "all" ? SESSION.branchId : null; }

function stopListeners() { UNSUBS.forEach(u => { try { u(); } catch (e) {} }); UNSUBS = []; loaded.clear(); COLS.forEach(c => D[c] = []); }

let pendingRender = false;
function soon() {
  if (pendingRender) return; pendingRender = true;
  setTimeout(() => { pendingRender = false; if (isEditing()) { deferredRender = true; return; } render(); }, 30);
}

// Roles and the person's own member record come first; the rest follow once
// permissions are known, because what a person may read depends on them.
function startListeners() {
  stopListeners();
  const listen = (col, q) => {
    UNSUBS.push(q.onSnapshot(snap => {
      D[col] = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      loaded.add(col);
      if (col === "roles" || col === "users") refreshSession();
      soon();
    }, err => {
      console.warn("listener", col, err.code);
      loaded.add(col); D[col] = []; soon();
    }));
  };
  listen("roles", SC("roles"));
  // Own member record (always readable), and the whole list if allowed.
  UNSUBS.push(SC("users").doc(ME()).onSnapshot(d => {
    if (!d.exists && !(SESSION && SESSION.platform)) { signOut("Your account was removed from this school."); return; }
    if (d.exists) { SESSION = { id: d.id, ...d.data() }; if (SESSION.status === "Disabled") { signOut("Your account has been disabled."); return; } }
    soon();
  }));
  UNSUBS.push(schoolRef().onSnapshot(d => {
    if (!d.exists) return;
    SCHOOL = { id: d.id, ...d.data() };
    if (SCHOOL.status !== "active" && !IS_PLATFORM) { signOut("This school's account is suspended. Contact the SchoolHub provider."); return; }
    soon();
  }));
  // Wait for roles, then open the rest.
  const wait = setInterval(() => {
    if (!loaded.has("roles")) return;
    clearInterval(wait);
    for (const col of COLS) {
      if (col === "roles") continue;
      if (!canReadCol(col)) { loaded.add(col); continue; }
      let q = SC(col);
      const b = myBranch();
      if (b && BRANCHED.has(col) && !READ_BY_ALL.has(col)) q = q.where("branchId", "==", b);
      listen(col, q);
    }
  }, 50);
  UNSUBS.push(() => clearInterval(wait));
}
function refreshSession() {
  if (!SESSION || SESSION.platform) return;
  const fresh = D.users.find(u => u.id === SESSION.id);
  if (fresh) SESSION = fresh;
}

/* ---------- Writes ---------- */
function stamp(col, data, id) {
  const { id: _i, at: _a, by: _b, byUser: _u, _audit: _x, ...clean } = data;
  const body = { ...clean, at: new Date().toISOString(), by: ME(), byUser: SESSION ? SESSION.username : null };
  if (BRANCHED.has(col) && !body.branchId) {
    const ex = id && D[col].find(r => r.id === id);
    body.branchId = (ex && ex.branchId) || (CUR === "all" ? "main" : CUR);
  }
  return body;
}
function summarize(col, d) {
  if (!d) return "";
  const pick = d.name || d.title || (d.first ? `${d.first} ${d.last || ""}` : "") || d.username || d.receipt || d.admNo || d.staffId || d.date || "";
  const money = d.amount != null ? ` ${d.amount}` : d.net != null ? ` ${d.net}` : "";
  return String(pick + money).trim().slice(0, 120);
}
function auditPair(action, col, docId, data) {
  const ref = schoolRef().collection("audit").doc();
  return [ref, { uid: ME(), username: SESSION ? SESSION.username : "", action, col: fsName(col), docId,
    summary: summarize(col, data), at: serverTime(), branchId: (data && data.branchId) || "all" }];
}
function need(act, col) {
  if (SEEDING) return;
  const m = col ? (col === "txns" ? null : COL_MODULE[col]) : curMod();
  const mod = m || curMod();
  if (!perm(mod, act)) {
    const e = new Error(`Your role (${roleName()}) is not allowed to ${act} records in ${modName(mod)}.`);
    e.code = "perm"; throw e;
  }
}
const S = {
  async add(col, data) {
    need("add");
    const ref = SC(col).doc(); const body = stamp(col, data);
    const [aref, entry] = auditPair("create", col, ref.id, body); body._audit = aref.id;
    const b = FS.batch(); b.set(aref, entry); b.set(ref, body); await b.commit();
    return ref.id;
  },
  async set(col, id, data) {
    const exists = D[col].some(r => r.id === id);
    need(exists ? "edit" : "add");
    const ref = SC(col).doc(id); const body = stamp(col, data, id);
    const [aref, entry] = auditPair(exists ? "update" : "create", col, id, body); body._audit = aref.id;
    const b = FS.batch(); b.set(aref, entry); b.set(ref, body); await b.commit();
    return id;
  },
  async del(col, id) {
    need("delete");
    const old = D[col].find(r => r.id === id);
    const [aref, entry] = auditPair("delete", col, id, old);
    const b = FS.batch(); b.set(aref, entry); b.delete(SC(col).doc(id)); await b.commit();
  },
  // Many records at once (sample data, default lists). Small batches keep each
  // request inside the rules engine's document-lookup limit.
  async setMany(items, size = 8) {
    for (let i = 0; i < items.length; i += size) {
      const b = FS.batch();
      for (const [col, id, data] of items.slice(i, i + size)) {
        const ref = SC(col).doc(id); const body = stamp(col, data, id);
        const [aref, entry] = auditPair("create", col, id, body); body._audit = aref.id;
        b.set(aref, entry); b.set(ref, body);
      }
      await b.commit();
    }
  }
};
// rawSet is kept for older call sites; it behaves like S.set.
const rawSet = (col, id, data) => S.set(col, id, data);

function friendlyError(e) {
  const c = (e && e.code) || "";
  if (c === "perm") return e.message;
  if (c === "permission-denied" || c === "firestore/permission-denied") return "The server refused this change: your role, branch or school plan does not allow it.";
  if (c === "unavailable") return "No connection to the server. Check the internet and try again.";
  if (c === "resource-exhausted") return "The school has reached its usage limit for today. Try again later.";
  return "Could not save: " + ((e && e.message) || "unknown error");
}
async function safe(fn, okMsg) {
  try { await fn(); if (okMsg) toast(okMsg); return true; }
  catch (e) { console.error(e); toast(friendlyError(e)); return false; }
}
