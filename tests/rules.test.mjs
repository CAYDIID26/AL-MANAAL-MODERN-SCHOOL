// Security-rules tests. Run with:  npm run test:rules
// (starts the Firestore emulator, then runs this file with node --test)
import { test, before, after, beforeEach } from "node:test";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, query, where, writeBatch, serverTimestamp, Timestamp } from "firebase/firestore";

const OWNER = "owner@example.com";
let env;
const SID = "s1", OTHER = "s2";
const FULL = ["view", "add", "edit", "delete"];

before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-schoolhub",
    firestore: { rules: readFileSync("firestore.rules", "utf8").replace(/token\.email == '[^']+'/, `token.email == '${OWNER}'`) }
  });
});
after(async () => { await env.cleanup(); });

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    for (const [sid, status, modules] of [[SID, "active", ["stu", "aca", "att", "exam", "fee", "com", "rep", "hr", "inc", "exp", "fo"]], [OTHER, "active", ["stu"]]]) {
      await setDoc(doc(db, `schools/${sid}`), { name: sid, code: sid.toUpperCase(), plan: "premium", status, modules });
      await setDoc(doc(db, `schools/${sid}/roles/role-superadmin`), { name: "Super Admin", system: true, perms: {} });
      await setDoc(doc(db, `schools/${sid}/roles/role-teacher`), { name: "Teacher", perms: { stu: ["view"], att: ["view", "add", "edit"], exam: ["view", "add", "edit"] } });
      await setDoc(doc(db, `schools/${sid}/roles/role-accountant`), { name: "Accountant", perms: { stu: ["view"], fee: FULL, inc: FULL, exp: FULL } });
      await setDoc(doc(db, `schools/${sid}/roles/role-admin`), { name: "Admin", perms: { stu: FULL, fee: FULL, usr: ["view", "add", "edit"] } });
    }
    await setDoc(doc(db, `schools/${SID}/members/super`), { role: "role-superadmin", branchId: "all", status: "Active", username: "super" });
    await setDoc(doc(db, `schools/${SID}/members/admin`), { role: "role-admin", branchId: "all", status: "Active", username: "admin" });
    await setDoc(doc(db, `schools/${SID}/members/teacher`), { role: "role-teacher", branchId: "main", status: "Active", username: "teacher" });
    await setDoc(doc(db, `schools/${SID}/members/acct`), { role: "role-accountant", branchId: "north", status: "Active", username: "acct" });
    await setDoc(doc(db, `schools/${SID}/members/gone`), { role: "role-admin", branchId: "all", status: "Disabled", username: "gone" });
    await setDoc(doc(db, `schools/${OTHER}/members/otheradmin`), { role: "role-superadmin", branchId: "all", status: "Active", username: "x" });
    await setDoc(doc(db, `schools/${SID}/students/st1`), { admNo: "A1", first: "A", last: "B", classId: "c1", branchId: "main" });
    await setDoc(doc(db, `schools/${SID}/students/st2`), { admNo: "A2", first: "C", last: "D", classId: "c2", branchId: "north" });
    await setDoc(doc(db, `schools/${SID}/payments/p1`), { amount: 10, studentId: "st1", branchId: "main" });
    await setDoc(doc(db, `schools/${SID}/staffPay/sp1`), { salary: 300, branchId: "main" });
    await setDoc(doc(db, `schoolCodes/S1`), { schoolId: SID });
    // Every test user has a live session for the token time T0.
    for (const [sid, u] of [[SID, "super"], [SID, "admin"], [SID, "teacher"], [SID, "acct"], [SID, "gone"], [OTHER, "otheradmin"]])
      await setDoc(doc(db, `schools/${sid}/sessions/${u}_${T0}`), session(u, T0));
  });
});

// ---------- sessions ----------
const NOW = () => Math.floor(Date.now() / 1000);
const T0 = NOW() - 60;                       // the tokens below were issued a minute ago
const ago = s => Timestamp.fromMillis(Date.now() - s * 1000);
const session = (u, t, extra = {}) => ({ uid: u, username: u, authTime: t, createdAt: ago(60), lastActive: ago(5), remember: false, ended: false, ...extra });
const seed = (path, data) => env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), path), data));

const as = (u, token = {}) => env.authenticatedContext(u, { auth_time: T0, ...token }).firestore();
const anon = () => env.unauthenticatedContext().firestore();

// Writes a record together with its audit entry, the way the app does.
async function auditedSet(db, path, data, uidv) {
  const b = writeBatch(db);
  const aid = "a" + Math.random().toString(36).slice(2);
  b.set(doc(db, `schools/${SID}/audit/${aid}`), { uid: uidv, username: uidv, action: "set", col: path.split("/")[2], docId: path.split("/")[3], summary: "", at: serverTimestamp(), branchId: data.branchId || "all" });
  b.set(doc(db, path), { ...data, by: uidv, _audit: aid });
  return b.commit();
}

test("visitors can resolve a school code but read nothing else", async () => {
  await assertSucceeds(getDoc(doc(anon(), "schoolCodes/S1")));
  await assertFails(getDoc(doc(anon(), `schools/${SID}/students/st1`)));
  await assertFails(getDocs(collection(anon(), "schoolCodes")));
});

test("a school's members cannot read another school", async () => {
  await assertFails(getDoc(doc(as("otheradmin"), `schools/${SID}/students/st1`)));
  await assertFails(getDoc(doc(as("otheradmin"), `schools/${SID}`)));
});

test("disabled members lose access", async () => {
  await assertFails(getDoc(doc(as("gone"), `schools/${SID}/students/st1`)));
});

test("suspended schools are locked", async () => {
  await env.withSecurityRulesDisabled(ctx => updateDoc(doc(ctx.firestore(), `schools/${SID}`), { status: "suspended" }));
  await assertFails(getDoc(doc(as("super"), `schools/${SID}/students/st1`)));
});

test("teachers read students but not payments or salaries", async () => {
  await assertSucceeds(getDoc(doc(as("teacher"), `schools/${SID}/students/st1`)));
  await assertFails(getDoc(doc(as("teacher"), `schools/${SID}/payments/p1`)));
  await assertFails(getDoc(doc(as("teacher"), `schools/${SID}/staffPay/sp1`)));
});

test("branch-locked users only see their branch", async () => {
  await assertFails(getDoc(doc(as("teacher"), `schools/${SID}/students/st2`)));
  await assertSucceeds(getDocs(query(collection(as("teacher"), `schools/${SID}/students`), where("branchId", "==", "main"))));
  await assertFails(getDocs(collection(as("teacher"), `schools/${SID}/students`)));
});

test("writes need the role right, the author stamp and an audit entry", async () => {
  const p = `schools/${SID}/payments/p2`;
  await assertFails(auditedSet(as("teacher"), p, { amount: 5, studentId: "st1", branchId: "main" }, "teacher"));
  await assertSucceeds(auditedSet(as("admin"), p, { amount: 5, studentId: "st1", branchId: "main" }, "admin"));
  // no audit entry
  await assertFails(setDoc(doc(as("admin"), `schools/${SID}/payments/p3`), { amount: 5, studentId: "st1", branchId: "main", by: "admin" }));
  // forged author
  await assertFails(auditedSet(as("admin"), `schools/${SID}/payments/p4`, { amount: 5, studentId: "st1", branchId: "main" }, "super"));
  // invalid amount
  await assertFails(auditedSet(as("admin"), `schools/${SID}/payments/p5`, { amount: -1, studentId: "st1", branchId: "main" }, "admin"));
});

test("the audit trail cannot be changed or deleted", async () => {
  const db = as("admin");
  await auditedSet(db, `schools/${SID}/payments/p6`, { amount: 1, studentId: "st1", branchId: "main" }, "admin");
  const entries = await getDocs(collection(db, `schools/${SID}/audit`));
  const id = entries.docs[0].id;
  await assertFails(updateDoc(doc(db, `schools/${SID}/audit/${id}`), { summary: "edited" }));
  await assertFails(deleteDoc(doc(as("super"), `schools/${SID}/audit/${id}`)));
});

test("people cannot raise their own role", async () => {
  await assertFails(updateDoc(doc(as("admin"), `schools/${SID}/members/admin`), { role: "role-superadmin" }));
  await assertSucceeds(updateDoc(doc(as("admin"), `schools/${SID}/members/admin`), { lastLogin: "2026-12-14" }));
  // an Admin may not create a Super Admin
  await assertFails(setDoc(doc(as("admin"), `schools/${SID}/members/new1`), { role: "role-superadmin", branchId: "all", status: "Active" }));
  await assertSucceeds(setDoc(doc(as("admin"), `schools/${SID}/members/new2`), { role: "role-teacher", branchId: "main", status: "Active" }));
  // the Super Admin role itself cannot be edited by school users
  await assertFails(updateDoc(doc(as("super"), `schools/${SID}/roles/role-superadmin`), { perms: {} }));
});

test("only the verified owner email can become platform admin", async () => {
  await assertFails(setDoc(doc(as("x", { email: "someone@else.com", email_verified: true }), "platformAdmins/x"), { email: "someone@else.com" }));
  await assertFails(setDoc(doc(as("o", { email: OWNER, email_verified: false }), "platformAdmins/o"), { email: OWNER }));
  await assertSucceeds(setDoc(doc(as("o", { email: OWNER, email_verified: true }), "platformAdmins/o"), { email: OWNER }));
});

test("platform admins manage schools; school users cannot", async () => {
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "platformAdmins/o"), { email: OWNER }));
  await seed(`platformSessions/o_${T0}`, session("o", T0));
  await assertSucceeds(setDoc(doc(as("o"), "schools/s3"), { name: "New", status: "active", modules: [] }));
  await assertFails(updateDoc(doc(as("super"), `schools/${SID}`), { plan: "premium", modules: ["everything"] }));
});

test("modules outside the plan are blocked", async () => {
  await env.withSecurityRulesDisabled(ctx => updateDoc(doc(ctx.firestore(), `schools/${SID}`), { modules: ["stu"] }));
  await assertFails(getDoc(doc(as("admin"), `schools/${SID}/payments/p1`)));
});

// =====================================================================
//  Sessions, sign-out and revocation (server-enforced)
// =====================================================================
const st1 = db => getDoc(doc(db, `schools/${SID}/students/st1`));

test("no session document: no access, even with a valid sign-in token", async () => {
  await assertFails(st1(as("teacher", { auth_time: T0 - 5 })));
});

test("5 minutes without activity ends the session on the server", async () => {
  await seed(`schools/${SID}/sessions/teacher_${T0}`, session("teacher", T0, { lastActive: ago(4 * 60) }));
  await assertSucceeds(st1(as("teacher")));
  await seed(`schools/${SID}/sessions/teacher_${T0}`, session("teacher", T0, { lastActive: ago(7 * 60) }));
  await assertFails(st1(as("teacher")));
});

test("an expired session cannot revive itself with a heartbeat", async () => {
  await seed(`schools/${SID}/sessions/teacher_${T0}`, session("teacher", T0, { lastActive: ago(7 * 60) }));
  await assertFails(updateDoc(doc(as("teacher"), `schools/${SID}/sessions/teacher_${T0}`), { lastActive: serverTimestamp() }));
});

test("a live session extends itself with a heartbeat, and nothing else", async () => {
  const db = as("teacher"), p = `schools/${SID}/sessions/teacher_${T0}`;
  await assertSucceeds(updateDoc(doc(db, p), { lastActive: serverTimestamp() }));
  await assertFails(updateDoc(doc(db, p), { remember: true }));
  await assertFails(updateDoc(doc(db, p), { lastActive: Timestamp.fromMillis(Date.now() + 3600e3) }));
});

test("keep me signed in allows 30 idle minutes, and only when chosen at sign-in", async () => {
  await seed(`schools/${SID}/sessions/teacher_${T0}`, session("teacher", T0, { remember: true, lastActive: ago(20 * 60) }));
  await assertSucceeds(st1(as("teacher")));
  await seed(`schools/${SID}/sessions/teacher_${T0}`, session("teacher", T0, { remember: true, lastActive: ago(35 * 60) }));
  await assertFails(st1(as("teacher")));
});

test("sessions older than 12 hours end even when active", async () => {
  const old = NOW() - 13 * 3600;
  await seed(`schools/${SID}/sessions/teacher_${old}`, session("teacher", old));
  await assertFails(st1(as("teacher", { auth_time: old })));
});

test("signing out ends the session on the server: the old token stops working", async () => {
  const db = as("teacher"), p = `schools/${SID}/sessions/teacher_${T0}`;
  await assertSucceeds(updateDoc(doc(db, p), { ended: true, endedAt: serverTimestamp(), endReason: "signout" }));
  await assertFails(st1(db));
  await assertFails(updateDoc(doc(db, p), { ended: false }));
  await assertFails(updateDoc(doc(db, p), { lastActive: serverTimestamp() }));
});

test("a new session can only be opened right after signing in, for yourself", async () => {
  const t = NOW() - 10;
  const db = as("teacher", { auth_time: t });
  const good = { uid: "teacher", username: "teacher", authTime: t, createdAt: serverTimestamp(), lastActive: serverTimestamp(), remember: false, ended: false, ua: "test" };
  await assertFails(setDoc(doc(db, `schools/${SID}/sessions/admin_${t}`), { ...good, uid: "admin" }));
  await assertFails(setDoc(doc(db, `schools/${SID}/sessions/teacher_${t}`), { ...good, authTime: t - 1 }));
  await assertSucceeds(setDoc(doc(db, `schools/${SID}/sessions/teacher_${t}`), good));
  const stale = NOW() - 600;
  await assertFails(setDoc(doc(as("teacher", { auth_time: stale }), `schools/${SID}/sessions/teacher_${stale}`), { ...good, authTime: stale }));
  await assertFails(setDoc(doc(as("gone", { auth_time: t }), `schools/${SID}/sessions/gone_${t}`), { ...good, uid: "gone", username: "gone" }));
});

test("sign out everywhere: older tokens are refused, the confirming one keeps working", async () => {
  const t = NOW() - 5;
  await seed(`schools/${SID}/sessions/teacher_${t}`, session("teacher", t));
  const fresh = as("teacher", { auth_time: t });
  await assertFails(updateDoc(doc(fresh, `schools/${SID}/members/teacher`), { revokedBefore: t + 100 }));
  await assertSucceeds(updateDoc(doc(fresh, `schools/${SID}/members/teacher`), { revokedBefore: t }));
  await assertFails(st1(as("teacher")));
  await assertSucceeds(st1(fresh));
  await assertFails(updateDoc(doc(as("admin", { auth_time: NOW() - 900 }), `schools/${SID}/members/admin`), { revokedBefore: NOW() - 900 }));
});

test("you may end your other devices; a teacher may not end someone else's", async () => {
  const other = T0 - 100;
  await seed(`schools/${SID}/sessions/teacher_${other}`, session("teacher", other));
  await seed(`schools/${SID}/sessions/acct_${other}`, session("acct", other));
  const end = { ended: true, endedAt: serverTimestamp(), endReason: "revoked" };
  await assertSucceeds(updateDoc(doc(as("teacher"), `schools/${SID}/sessions/teacher_${other}`), end));
  await assertFails(updateDoc(doc(as("teacher"), `schools/${SID}/sessions/acct_${other}`), end));
  await assertSucceeds(updateDoc(doc(as("admin"), `schools/${SID}/sessions/acct_${other}`), { ...end, endReason: "admin" }));
});

test("people see their own sessions; only user managers see everyone's", async () => {
  await assertSucceeds(getDocs(query(collection(as("teacher"), `schools/${SID}/sessions`), where("uid", "==", "teacher"))));
  await assertFails(getDocs(collection(as("teacher"), `schools/${SID}/sessions`)));
  await assertSucceeds(getDocs(collection(as("admin"), `schools/${SID}/sessions`)));
});

test("an administrator's sign-out of a user takes effect on the server", async () => {
  await assertSucceeds(updateDoc(doc(as("admin"), `schools/${SID}/members/teacher`), { revokedBefore: NOW() }));
  await assertFails(st1(as("teacher")));
});

test("a disabled account loses access at once, even with a live session", async () => {
  await assertSucceeds(st1(as("teacher")));
  await env.withSecurityRulesDisabled(ctx => updateDoc(doc(ctx.firestore(), `schools/${SID}/members/teacher`), { status: "Disabled" }));
  await assertFails(st1(as("teacher")));
});

test("the platform owner also needs a live session", async () => {
  await seed("platformAdmins/o", { email: OWNER });
  await assertFails(getDocs(collection(as("o"), "schools")));
  await seed(`platformSessions/o_${T0}`, session("o", T0, { lastActive: ago(10 * 60) }));
  await assertFails(getDocs(collection(as("o"), "schools")));
  await seed(`platformSessions/o_${T0}`, session("o", T0));
  await assertSucceeds(getDocs(collection(as("o"), "schools")));
});

// =====================================================================
//  Permissions
// =====================================================================
test("someone who may edit users still cannot widen a role's permissions", async () => {
  await assertFails(updateDoc(doc(as("admin"), `schools/${SID}/roles/role-admin`), { perms: { stu: FULL, fee: FULL, usr: FULL, sys: FULL } }));
  await assertFails(setDoc(doc(as("admin"), `schools/${SID}/roles/role-x`), { name: "X", perms: { usr: FULL } }));
  await assertSucceeds(updateDoc(doc(as("super"), `schools/${SID}/roles/role-teacher`), { desc: "changed" }));
});

test("an accountant cannot enter or change exam marks", async () => {
  await assertFails(auditedSet(as("acct"), `schools/${SID}/exams/e1`, { name: "Mid", max: 100, branchId: "north" }, "acct"));
});

test("a teacher cannot record payments or read salaries", async () => {
  await assertFails(auditedSet(as("teacher"), `schools/${SID}/payments/px`, { amount: 5, studentId: "st1", branchId: "main" }, "teacher"));
  await assertFails(getDocs(query(collection(as("teacher"), `schools/${SID}/staffPay`), where("branchId", "==", "main"))));
});

test("no access at all without signing in", async () => {
  for (const p of [`schools/${SID}`, `schools/${SID}/students/st1`, `schools/${SID}/payments/p1`, `schools/${SID}/members/super`, `schools/${SID}/audit/a1`, `schools/${SID}/sessions/super_${T0}`, "platformAdmins/o"])
    await assertFails(getDoc(doc(anon(), p)));
  await assertFails(setDoc(doc(anon(), `schools/${SID}/students/hack`), { admNo: "X", first: "a", last: "b", classId: "c" }));
});

test("audit entries cannot be forged, oversized, edited or deleted", async () => {
  const db = as("teacher");
  await assertSucceeds(setDoc(doc(db, `schools/${SID}/audit/a1`), { uid: "teacher", username: "teacher", action: "signin", col: "auth", docId: "", summary: "Signed in", at: serverTimestamp(), branchId: "main", role: "Teacher", ua: "x", ok: true }));
  await assertFails(setDoc(doc(db, `schools/${SID}/audit/a2`), { uid: "admin", username: "admin", action: "signin", col: "auth", docId: "", summary: "", at: serverTimestamp(), branchId: "main" }));
  await assertFails(setDoc(doc(db, `schools/${SID}/audit/a3`), { uid: "teacher", username: "teacher", action: "x", col: "auth", docId: "", summary: "y".repeat(400), at: serverTimestamp(), branchId: "main" }));
  await assertFails(updateDoc(doc(as("super"), `schools/${SID}/audit/a1`), { summary: "changed" }));
  await assertFails(deleteDoc(doc(as("super"), `schools/${SID}/audit/a1`)));
});

test("a batch of 8 audited records (sample data size) stays within the rules' lookup limit", async () => {
  const db = as("super");
  const b = writeBatch(db);
  for (let i = 0; i < 8; i++) {
    const aid = "batch-a" + i;
    b.set(doc(db, `schools/${SID}/audit/${aid}`), { uid: "super", username: "super", action: "create", col: "students", docId: "b" + i, summary: "", at: serverTimestamp(), branchId: "main" });
    b.set(doc(db, `schools/${SID}/students/b${i}`), { admNo: "B" + i, first: "F", last: "L", classId: "c1", branchId: "main", by: "super", _audit: aid });
  }
  await assertSucceeds(b.commit());
});

test("session documents cannot be deleted, even by a Super Admin", async () => {
  await assertFails(deleteDoc(doc(as("super"), `schools/${SID}/sessions/teacher_${T0}`)));
  await assertFails(deleteDoc(doc(as("super"), `schools/${SID}/sessions/super_${T0}`)));
});
