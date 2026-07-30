# Art of Living Submission Portal

**Developed by A.N.M. Adib Hasan — LOOPLN**

A premium, mobile-first submission portal for the Art of Living (AOL) course.
Built with pure HTML, CSS, and JavaScript — no frameworks. Powered by Firebase.

---

## Project Structure

```
project/
├── index.html          — Homepage
├── submit.html         — Submission form
├── zebra.html          — Admin login + dashboard (private route)
├── css/
│   ├── style.css       — Global shared styles
│   ├── submit.css      — Submission page styles
│   └── admin.css       — Admin panel styles
├── js/
│   ├── firebase-config.js  — Firebase initialisation (add your keys here)
│   ├── main.js             — Shared utilities (nav, animations, footer)
│   ├── submit.js           — Form logic, file upload, edit timer
│   └── admin.js            — Dashboard, auth, search, export, delete
└── assets/
    ├── logo/
    │   ├── logo.svg          — AOL portal logo
    │   └── loopln-logo.svg   — LOOPLN brand mark
    ├── icons/
    └── images/
```

---

## Firebase Setup

### 1. Create a Firebase Project

1. Go to [https://console.firebase.google.com](https://console.firebase.google.com)
2. Click **Add Project** → name it (e.g. `aol-portal`)
3. Enable Google Analytics if you want (optional)

### 2. Enable Authentication

1. In Firebase Console → **Authentication** → **Get Started**
2. Go to **Sign-in method** → Enable **Email/Password**
3. Go to **Users** tab → **Add User**
4. Enter your admin email and a strong password

### 3. Enable Firestore

1. Firebase Console → **Firestore Database** → **Create Database**
2. Choose **Start in production mode**
3. Select your nearest region
4. After creation, go to **Rules** and paste:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    // Submissions: anyone can create, only auth users can read/update/delete
    match /submissions/{docId} {
      allow create: if true;
      allow read, update, delete: if request.auth != null;
    }

    // Settings: anyone can read (to check portal open/closed)
    // Only auth users can write
    match /settings/{docId} {
      allow read: if true;
      allow write: if request.auth != null;
    }
  }
}
```

### 4. Enable Firebase Storage

1. Firebase Console → **Storage** → **Get Started**
2. Choose **Start in production mode**
3. Select your region
4. Go to **Rules** and paste:

```
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /uploads/{studentId}/{fileName} {
      allow write: if request.resource.size < 100 * 1024 * 1024
                   && request.resource.contentType.matches('application/.*|image/.*|video/.*');
      allow read: if request.auth != null;
    }
  }
}
```

### 5. Add Your Firebase Config

1. Firebase Console → **Project Settings** → **General** → scroll to **Your apps**
2. Click **Add App** → choose **Web** (`</>`)
3. Register the app, copy the config object
4. Open `js/firebase-config.js` and replace the placeholder values:

```js
const firebaseConfig = {
  apiKey:            "YOUR_ACTUAL_API_KEY",
  authDomain:        "YOUR_PROJECT_ID.firebaseapp.com",
  projectId:         "YOUR_PROJECT_ID",
  storageBucket:     "YOUR_PROJECT_ID.appspot.com",
  messagingSenderId: "YOUR_MESSAGING_SENDER_ID",
  appId:             "YOUR_APP_ID"
};
```

---

## Changing Admin Credentials

Admin login is handled entirely by Firebase Authentication.

- To **change the admin email or password**:
  Firebase Console → Authentication → Users → click the user → edit
- To **add more admins**: Add additional users under Authentication → Users

No code changes needed.

---

## Running Locally

This project uses no bundler. Simply open with a local server:

**Option A — VS Code Live Server:**
1. Install the **Live Server** extension
2. Right-click `index.html` → Open with Live Server

**Option B — Python:**
```bash
cd aol-portal
python -m http.server 8000
# Open http://localhost:8000
```

**Option C — Node.js:**
```bash
npx serve .
```

> Important: Firebase Storage and Firestore work correctly on localhost.
> You do NOT need to deploy to test functionality.

---

## Deployment — Firebase Hosting (Recommended)

### Install Firebase CLI

```bash
npm install -g firebase-tools
```

### Login and Initialize

```bash
firebase login
firebase init hosting
```

When prompted:
- Select your Firebase project
- Set **public directory** to `.` (current folder)
- Configure as a **single-page app**: **No**
- Do NOT overwrite `index.html`

### Deploy

```bash
firebase deploy
```

Your site will be live at:
```
https://YOUR_PROJECT_ID.web.app
```

---

## Deployment — Netlify (Alternative)

1. Drag and drop the project folder to [https://netlify.com/drop](https://netlify.com/drop)
2. Or connect your GitHub repo for continuous deployment

---

## Admin Access URL

The admin panel is accessible at:
```
/zebra.html
```

Example: `https://your-site.web.app/zebra.html`

This is intentionally obscure. Do not share this URL publicly.

---

## Features Summary

| Feature                    | Status |
|----------------------------|--------|
| Student submission form     | Done   |
| File upload (100MB, 10+ types) | Done |
| Link submission             | Done   |
| 10-minute edit window       | Done   |
| Firebase Storage upload     | Done   |
| Firestore data storage      | Done   |
| Admin login (Firebase Auth) | Done   |
| Admin dashboard             | Done   |
| Real-time submission feed   | Done   |
| Live search                 | Done   |
| View details modal          | Done   |
| Download Excel export       | Done   |
| Stop / Resume submissions   | Done   |
| Delete all (with password)  | Done   |
| Toast notifications         | Done   |
| Skeleton loading            | Done   |
| Mobile responsive           | Done   |
| Accessibility (ARIA, labels)| Done   |
| Reduced motion support      | Done   |

---

## Tech Stack

- **Frontend**: HTML5, CSS3, Vanilla JavaScript (ES6+)
- **Backend**: Firebase (Auth, Firestore, Storage)
- **Excel Export**: SheetJS (via CDN)
- **Fonts**: Google Fonts (Playfair Display + Inter)
- **Icons**: Inline SVG (zero dependencies)

---

## Credits

Designed and developed by **A.N.M. Adib Hasan**
Powered by **LOOPLN** — [https://loopln.netlify.app](https://loopln.netlify.app)
Facebook: [https://www.facebook.com/share/1G1LxDBsyt/](https://www.facebook.com/share/1G1LxDBsyt/)
