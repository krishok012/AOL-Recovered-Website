/**
 * Firebase Configuration
 * Art of Living Submission Portal
 * Developed by A.N.M. Adib Hasan — LOOPLN
 *
 * Replace all placeholder values with your actual Firebase project credentials.
 * You can find these in: Firebase Console → Project Settings → General → Your Apps
 */

const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT_ID.appspot.com",
  messagingSenderId: "YOUR_MESSAGING_SENDER_ID",
  appId: "YOUR_APP_ID"
};

// Initialize Firebase
firebase.initializeApp(firebaseConfig);

// Export service references for use across the project
const auth = firebase.auth();
const db = firebase.firestore();
const storage = firebase.storage();

/**
 * Firestore Schema Reference:
 *
 * Collection: "submissions"
 *   Document ID: auto-generated
 *   Fields:
 *     - name              (string)
 *     - studentId         (string)
 *     - registrationNumber(string)
 *     - department        (string)
 *     - batch             (string)
 *     - workTitle         (string)
 *     - fileUrl           (string | null)
 *     - fileName          (string | null)
 *     - linkSubmission    (string | null)
 *     - submissionTimestamp (Firestore Timestamp)
 *     - editableUntil     (Firestore Timestamp)
 *
 * Collection: "settings"
 *   Document ID: "portal"
 *   Fields:
 *     - submissionsOpen  (boolean)
 */
