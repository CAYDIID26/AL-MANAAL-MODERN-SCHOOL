// In-memory stand-in for the Firebase compat SDK, for UI flow tests only.
// It does NOT apply security rules; rules are covered by tests/rules.test.mjs.
(function () {
  const store = new Map();                 // path -> data
  const listeners = new Set();             // {match(path), fire()}
  const users = new Map();                 // email -> {uid,email,password,emailVerified}
  let seq = 0;
  const newId = () => "id" + (++seq).toString(36) + Math.random().toString(36).slice(2, 6);
  const SERVER_TS = { __ts: true };
  const clone = v => JSON.parse(JSON.stringify(v));
  const ts = () => { const d = new Date(); return { toDate: () => d, seconds: Math.floor(d / 1000) }; };
  function materialize(data) {
    const out = {};
    for (const [k, v] of Object.entries(data)) out[k] = v && v.__ts ? ts() : v;
    return out;
  }
  const parentOf = p => p.split("/").slice(0, -1).join("/");
  function notify(path) { for (const l of [...listeners]) if (l.match(path)) l.fire(); }

  function docRef(path) {
    return {
      id: path.split("/").pop(), path,
      collection: c => colRef(path + "/" + c),
      get: async () => snapDoc(path),
      set: async (d, opt) => { store.set(path, opt && opt.merge ? { ...(store.get(path) || {}), ...materialize(clone2(d)) } : materialize(clone2(d))); notify(path); },
      update: async d => { if (!store.has(path)) { const e = new Error("not found"); e.code = "not-found"; throw e; } store.set(path, { ...store.get(path), ...materialize(clone2(d)) }); notify(path); },
      delete: async () => { store.delete(path); notify(path); },
      onSnapshot: (next) => { const l = { match: p => p === path, fire: () => setTimeout(() => next(snapDoc(path, true)), 0) }; listeners.add(l); l.fire(); return () => listeners.delete(l); }
    };
  }
  const clone2 = d => { const o = {}; for (const [k, v] of Object.entries(d)) o[k] = v && v.__ts ? v : (v === undefined ? undefined : JSON.parse(JSON.stringify(v))); return o; };
  function snapDoc(path) { const d = store.get(path); return { id: path.split("/").pop(), exists: !!d, data: () => d ? clone(d) : undefined, ref: docRef(path) }; }
  function colRef(path, filters = [], order = null, lim = null) {
    const run = () => {
      let docs = [...store.keys()].filter(p => parentOf(p) === path).map(p => snapDoc(p));
      for (const [f, op, v] of filters) docs = docs.filter(d => op === "==" ? d.data()[f] === v : true);
      if (order) { const [f, dir] = order; docs.sort((a, b) => { const x = a.data()[f], y = b.data()[f]; const xv = x && x.seconds != null ? x.seconds : x, yv = y && y.seconds != null ? y.seconds : y; return (xv > yv ? 1 : xv < yv ? -1 : 0) * (dir === "desc" ? -1 : 1); }); }
      if (lim) docs = docs.slice(0, lim);
      return { docs, size: docs.length, empty: !docs.length, metadata: { fromCache: false } };
    };
    return {
      path,
      doc: id => docRef(path + "/" + (id || newId())),
      add: async d => { const r = docRef(path + "/" + newId()); await r.set(d); return r; },
      where: (f, op, v) => colRef(path, [...filters, [f, op, v]], order, lim),
      orderBy: (f, dir = "asc") => colRef(path, filters, [f, dir], lim),
      limit: n => colRef(path, filters, order, n),
      get: async () => run(),
      onSnapshot: (next, err) => { const l = { match: p => parentOf(p) === path, fire: () => setTimeout(() => next(run()), 0) }; listeners.add(l); l.fire(); return () => listeners.delete(l); }
    };
  }
  function batch() {
    const ops = [];
    return {
      set: (r, d, o) => ops.push(() => r.set(d, o)), update: (r, d) => ops.push(() => r.update(d)), delete: r => ops.push(() => r.delete()),
      commit: async () => { for (const op of ops) await op(); }
    };
  }
  const firestore = () => ({ collection: c => colRef(c), batch, settings() {}, useEmulator() {} });
  firestore.FieldValue = { serverTimestamp: () => SERVER_TS };

  function makeAuth() {
    let current = null; const subs = new Set();
    const emit = () => subs.forEach(f => setTimeout(() => f(current), 0));
    const wrap = u => u && ({
      uid: u.uid, email: u.email, get emailVerified() { return u.emailVerified; },
      reload: async () => {}, getIdToken: async () => "t",
      sendEmailVerification: async () => { u.emailVerified = true; window.__mails.push(["verify", u.email]); },
      reauthenticateWithCredential: async c => { if (c.password !== u.password) { const e = new Error("bad"); e.code = "auth/invalid-credential"; throw e; } },
      updatePassword: async p => { u.password = p; }
    });
    const a = {
      get currentUser() { return current; },
      onAuthStateChanged: f => { subs.add(f); setTimeout(() => f(current), 0); return () => subs.delete(f); },
      setPersistence: async () => {}, useEmulator() {},
      signInWithEmailAndPassword: async (email, pw) => { const u = users.get(email); if (!u || u.password !== pw) { const e = new Error("bad"); e.code = "auth/invalid-credential"; throw e; } current = wrap(u); emit(); return { user: current }; },
      createUserWithEmailAndPassword: async (email, pw) => { if (users.has(email)) { const e = new Error("x"); e.code = "auth/email-already-in-use"; throw e; } const u = { uid: "u" + newId(), email, password: pw, emailVerified: false }; users.set(email, u); return { user: wrap(u) }; },
      signOut: async () => { current = null; emit(); },
      sendPasswordResetEmail: async email => { window.__mails.push(["reset", email]); }
    };
    return a;
  }
  const apps = [];
  const mainAuth = makeAuth();
  window.__mails = [];
  window.__store = store; window.__users = users;
  window.firebase = {
    apps,
    initializeApp(cfg, name = "[DEFAULT]") { const app = { name, auth: name === "[DEFAULT]" ? () => mainAuth : (() => { const x = makeAuth(); return () => x; })() }; apps.push(app); return app; },
    app: () => apps[0],
    auth: Object.assign(() => mainAuth, { Auth: { Persistence: { LOCAL: "local", SESSION: "session", NONE: "none" } }, EmailAuthProvider: { credential: (email, password) => ({ email, password }) } }),
    firestore
  };
  // Shared-user registry: secondary auth must see the same accounts as the main one.
  const origInit = window.firebase.initializeApp;
  window.firebase.initializeApp = function (cfg, name) {
    const app = origInit.call(this, cfg, name);
    if (name && name !== "[DEFAULT]") { const sec = app.auth(); const base = makeAuthShared(); app.auth = () => base; }
    return app;
  };
  function makeAuthShared() { return makeAuth(); }
})();
