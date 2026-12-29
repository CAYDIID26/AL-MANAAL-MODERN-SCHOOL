/* Al Manaal Modern School — secured edition (built on SchoolHub).
   The Firebase web config is not a secret: access is controlled by
   Firebase Authentication and the security rules in firestore.rules. */
window.SCHOOLHUB_CONFIG = {
  firebase: {
    apiKey: "AIzaSyAe7Mjf9MSBdtRwX2eyNtIUHE4RTxXkxls",
    authDomain: "al-manaal-modern-school.firebaseapp.com",
    projectId: "al-manaal-modern-school",
    storageBucket: "al-manaal-modern-school.firebasestorage.app",
    messagingSenderId: "433622050570",
    appId: "1:433622050570:web:79d2060f9678224eeebcf3"
  },
  ownerEmail: "OWNER_EMAIL_HERE",          // must match OWNER_EMAIL_HERE in firestore.rules
  platformName: "Al Manaal Modern School",
  tagline: "School management system · live practical",
  fixedSchoolCode: "ALMANAAL",            // one school: the sign-in form hides the school-code field
  legacyImport: true,                     // owner console offers "Import classroom data"
  loginDomain: "schoolhub.app",
  sessionTimeoutMinutes: 30,
  useEmulators: ["localhost", "127.0.0.1"].includes(location.hostname) && new URLSearchParams(location.search).has("emulator")
};
