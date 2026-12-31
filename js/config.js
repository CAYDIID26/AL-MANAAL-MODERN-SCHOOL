/* Al Manaal Modern School — secured edition (built on SchoolHub).
   The Firebase web config is not a secret: access is controlled by
   Firebase Authentication and the security rules in firestore.rules. */
window.SCHOOLHUB_CONFIG = {
  firebase: {
    apiKey: "AIzaSyALUU-GZ2c_Bf0PnHLfWt2G7-TDka1KKDQ",
    authDomain: "al-manaal-school-system.firebaseapp.com",
    projectId: "al-manaal-school-system",
    storageBucket: "al-manaal-school-system.firebasestorage.app",
    messagingSenderId: "400990850007",
    appId: "1:400990850007:web:b30c18322479cc17241992"
  },
  // The earlier classroom project: read once by "Import classroom data".
  legacyFirebase: {
    apiKey: "AIzaSyAe7Mjf9MSBdtRwX2eyNtIUHE4RTxXkxls",
    authDomain: "al-manaal-modern-school.firebaseapp.com",
    projectId: "al-manaal-modern-school",
    storageBucket: "al-manaal-modern-school.firebasestorage.app",
    messagingSenderId: "433622050570",
    appId: "1:433622050570:web:79d2060f9678224eeebcf3"
  },
  ownerEmail: "ilkadigir2014@gmail.com",   // must match the owner email in firestore.rules
  platformName: "Al Manaal Modern School",
  tagline: "School management system · live practical",
  fixedSchoolCode: "ALMANAAL",            // one school: the sign-in form hides the school-code field
  // Shortcut buttons on the sign-in page: pick a role, then type that account's password.
  roleLogins: [
    { role: "Super Admin", user: "superadmin" },
    { role: "Admin", user: "admin" },
    { role: "Principal", user: "principal" },
    { role: "Accountant", user: "accountant" },
    { role: "Teacher", user: "teacher" },
    { role: "Receptionist", user: "reception" }
  ],
  legacyImport: true,                     // owner console offers "Import classroom data"
  loginDomain: "schoolhub.app",
  // Sign-in security. The same limits are written into firestore.rules, which enforce them.
  security: { idleMinutes: 5, rememberIdleMinutes: 30, warnSeconds: 60, maxHours: 12, rememberMaxDays: 7, passwordMinLength: 12 },
  useEmulators: ["localhost", "127.0.0.1"].includes(location.hostname) && new URLSearchParams(location.search).has("emulator")
};
