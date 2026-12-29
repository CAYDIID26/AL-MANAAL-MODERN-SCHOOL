# SchoolHub SaaS

Multi-school management system (SaaS) on Firebase: one deployment serves many schools,
each sealed off from the others by Firebase Authentication and Firestore security rules.

## What is in Phase 1

| Area | What it does |
|---|---|
| Sign-in | Firebase Authentication. Staff sign in with **school code + username (or email) + password**. Passwords are stored by Google, never in the database. Repeated failures lock the account temporarily. |
| Multi-school | `/schools/{schoolId}/...` holds each school's data. A school code maps to its id. |
| Security rules | `firestore.rules`: the server checks school membership, account status, school status (active/suspended), the role's permission for the module, the plan's modules, the person's branch, field validity, and that each write names its author and comes with an audit entry. |
| Roles | Super Admin, Admin, Teacher, Accountant, Receptionist, plus custom roles with a View/Add/Edit/Delete matrix over 14 modules. Nobody can raise their own role; only a Super Admin can create or change Super Admins. |
| Audit log | Every create, update and delete writes an entry in the same batch. Entries cannot be edited or deleted. Users & Roles › Audit Log. |
| Platform console | The owner creates schools (code, plan, first administrator), switches modules on or off, suspends or reactivates a school, and opens any school in support mode. |
| Sessions | Optional "keep me signed in"; automatic sign-out after 30 idle minutes (config). |
| Salaries | Stored in `staffPay`, readable only by roles with Human Resource access. |
| Browser hardening | Content-Security-Policy, no inline scripts, security headers on Firebase Hosting. |

## Project layout

```
public/index.html        page shell (CSP, script order)
public/css/app.css       styles (light and dark themes, responsive)
public/js/config.js      Firebase config, owner email, platform name, idle timeout
public/js/data.js        Firebase connection, live listeners, audited writes
public/js/core.js        helpers, navigation, forms, page shell
public/js/views.js       module screens
public/js/sample.js      fictional sample school
public/js/auth.js        sign-in, permissions, platform console, users, roles, audit, plan
firestore.rules          security rules
tests/rules.test.mjs     security-rule tests (Firestore emulator)
firebase.json            hosting headers, emulator ports
```

## Set up a new deployment

1. **Create the Firebase project** (console.firebase.google.com), for example `schoolhub-saas`.
2. **Authentication** › Get started › Email/Password › Enable. In Authentication › Settings,
   set a password policy (minimum 8 characters) and keep email enumeration protection on.
3. **Firestore Database** › Create database › Standard edition › production mode.
4. **Rules**: open `firestore.rules`, replace `OWNER_EMAIL_HERE` with the owner's email,
   paste the whole file into Firestore › Rules and press Publish.
5. **Web app**: Project settings › Your apps › `</>` › Register. Copy the config object into
   `public/js/config.js` (`firebase: {...}`) and set `ownerEmail` to the same email as in step 4.
6. **Host** the `public` folder: Firebase Hosting (`npx firebase deploy --only hosting`) or GitHub Pages.
7. **First sign-in**: open the site › Platform owner › *First time? Create the owner account* ›
   open the verification email › sign in. You now see the platform console.
8. **Create a school** in the console. Give the school its code, username and password.
9. Optional: inside the school, System Settings › General Setting › *Load sample data* for a demo.

## Run the rule tests

Needs Java 11+ and internet access to download the emulator once.

```
npm install
npm run test:rules
```

## Known limits of Phase 1 (planned for Phase 2, needs Firebase Blaze + Cloud Functions)

- Administrators cannot reset a username-only account's password; accounts with a real email
  get a reset link. Workaround: disable the account and create a new one.
- Removing a user ends their access to the school, but their Firebase login stays until deleted
  in the Firebase console.
- Two-factor sign-in (SMS/OTP) needs Firebase Identity Platform.
- Student and parent portals, EVC Plus / Zaad payments, SMS and the Android app.

---
## Branches of this repository
- `main`: the site served on GitHub Pages (classroom edition used for live practicals).
- `secured-edition`: the secured build, ready to replace `main` once Firebase Authentication and the new rules are on.
- `source`: full source of SchoolHub (secured edition): `public/` app, `firestore.rules`, tests, tooling.
