# Al Manaal Modern School — secured edition

Live: https://caydiid26.github.io/AL-MANAAL-MODERN-SCHOOL/

School management system for live practicals, built on the SchoolHub code base.

## Security
- **Sign-in by Firebase Authentication** (email/password). Students and staff sign in with a username; the app maps it to an internal address `username@almanaal.schoolhub.app`. Passwords are never stored in the database.
- **Locked Firestore rules** (`firestore.rules`): every read and write is checked on the server against the person's role, module rights and branch. Nothing is open to the public.
- **Audit log**: every change is written with who, what and when, and cannot be edited or deleted.
- **First sign-in password change**: accounts made by an administrator (or the import) must choose their own password.
- **Idle sign-out** after 30 minutes; optional "keep me signed in".
- Content-Security-Policy on the page.

## Roles
- **Owner** (tab "Owner"): the email in `js/config.js` and `firestore.rules`. Imports the classroom data, gives support, can suspend the school.
- **Super Admin** and the school's roles: managed in Users & Roles.

## Administrators
- *Users › + Add user* or *+ Add many* (paste a class list).
- *Password* on a user sets a new password for someone who forgot theirs.

## Setup (once)
1. Firebase Console › Authentication › Sign-in method › Email/Password › Enable.
2. Firestore › Rules: paste `firestore.rules` and Publish.
3. Open the site › Owner › "First time? Create the owner account" › verify the email › sign in.
4. Owner console › **Import classroom data**.
