// Security-rules tests. Run with:  npm run test:rules
// (starts the Firestore emulator, then runs this file with node --test)
import { test, before, after, beforeEach } from "node:test";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, query, where, writeBatch, serverTimestamp } from "firebase/firestore";

const OWNER = "owner@example.com";
let env;
const SID = "s1", OTHER = "s2";
const FULL = ["view", "add", "edit", "delete"];

before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-schoolhub",
    firestore: { rules: readFileSync("firestore.rules", "utf8").replace("OWNER_EMAIL_HERE", OWNER) }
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
  });
});

const as = (u, token = {}) => env.authenticatedContext(u, token).firestore();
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
  await assertSucceeds(setDoc(doc(as("o"), "schools/s3"), { name: "New", status: "active", modules: [] }));
  await assertFails(updateDoc(doc(as("super"), `schools/${SID}`), { plan: "premium", modules: ["everything"] }));
});

test("modules outside the plan are blocked", async () => {
  await env.withSecurityRulesDisabled(ctx => updateDoc(doc(ctx.firestore(), `schools/${SID}`), { modules: ["stu"] }));
  await assertFails(getDoc(doc(as("admin"), `schools/${SID}/payments/p1`)));
});
