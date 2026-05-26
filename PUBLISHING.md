# NewerX Firebase And Free Publish Guide

NewerX can be published as a free prototype with Firebase for accounts/data and Render for the Node website. It is not ready to sell as investment advice without licensed market data, legal review, monitoring, and production security review.

## Why This Uses Render For The Website

Firebase Hosting is excellent for static files, but NewerX needs a live Node server for these routes:

- `/api/quotes`
- `/api/chart`
- `/api/charts`
- `/api/news`
- `/api/world-activity`
- `/api/world-outline`

If you upload only `index.html`, `styles.css`, and `app.js` to Firebase Hosting, charts and live data will eventually fail because the API routes will not exist. The free prototype setup is:

- Firebase Authentication: user sign-up and log-in
- Firestore: saved portfolio and notes
- Render free web service: runs `node server.js` and serves the frontend plus API routes

## Part 1: Make Firebase Work

1. Go to Firebase Console and create a project.
2. Open Project settings, then add a Web App.
3. Copy the Web App config object.
4. Open `firebase-config.js`.
5. Replace the placeholder values and set `enabled: true`.

Example shape:

```js
window.newerxFirebaseConfig = {
  enabled: true,
  firebaseConfig: {
    apiKey: "YOUR_REAL_VALUE",
    authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
    projectId: "YOUR_PROJECT_ID",
    storageBucket: "YOUR_PROJECT_ID.appspot.com",
    messagingSenderId: "YOUR_REAL_VALUE",
    appId: "YOUR_REAL_VALUE"
  }
};
```

6. In Firebase Console, open Authentication.
7. Go to Sign-in method.
8. Enable Email/Password and save.
9. Open Firestore Database.
10. Create a Firestore database in production mode.
11. Open Firestore Rules.
12. Paste the rules from `firestore.rules`, or deploy them with the CLI.

The included rule only allows a signed-in user to read and write their own `/users/{uid}` document.

## Part 2: Test Firebase Locally

1. Run the app:

```bash
npm start
```

2. Open `http://localhost:4173`.
3. Go to Log in.
4. Switch to Sign up.
5. Create a test account with a real email and password.
6. Add one portfolio holding.
7. Add a thesis note.
8. Sign out.
9. Log back in with the same account.
10. Confirm the saved portfolio and note return.

If the screen says local fallback is active, `firebase-config.js` is still disabled or has placeholder values.

## Part 3: Deploy Firestore Rules

If you want to use Firebase CLI:

```bash
npm install -g firebase-tools
firebase login
firebase use --add
firebase deploy --only firestore
```

Pick your Firebase project when prompted. The CLI uses `firebase.json` and `firestore.rules`.

## Part 4: Upload The Website For Free On Render

1. Push this folder to a GitHub repository.
2. Go to Render.
3. Create a new Web Service.
4. Connect the GitHub repository.
5. Use these settings:
   - Runtime: Node
   - Build command: `npm install`
   - Start command: `npm start`
   - Plan: Free
   - Node version: 20 or newer
6. Deploy.
7. Open the Render URL.

The included `render.yaml` can also create the service as a blueprint.

## Part 5: Test After Deploy

Open these URLs on your deployed domain:

```txt
/api/quotes?symbols=SPY,QQQ,NVDA
/api/chart?symbol=NVDA&range=1D
/api/news?symbols=QQQ,SPY,NVDA
/api/world-activity
/api/world-outline
```

Then test the app:

1. Search `^NDX`.
2. Switch to the `1m` timeframe.
3. Open News and confirm sourced Yahoo headlines load.
4. Open World and confirm GDELT events load.
5. Create a Firebase account.
6. Add a holding and note.
7. Sign out and log back in.

## Current Data Truth Rules

- Prices, candles, volume, and quote changes come from Yahoo chart endpoints.
- News cards only display Yahoo Finance RSS items with source links.
- The headline model uses transparent keyword rules on sourced Yahoo RSS text.
- World activity displays GDELT event records with source links.
- The world-risk overlay is calculated from GDELT category counts.
- The world basemap comes from public Natural Earth-derived GeoJSON.
- Model scores and scenario ranges are calculated research outputs, not factual predictions.
- If a source fails, NewerX should show waiting, cached, or error states instead of inventing data.

## Real Product Checklist

Before taking customers or money:

1. Replace informal Yahoo/GDELT usage with licensed data agreements.
2. Add terms of service, privacy policy, and support contact.
3. Add account deletion and data export.
4. Add monitoring for API failures, stale data, and bad symbols.
5. Add legal copy for research-only use and data delays.
6. Add automated browser tests for every tab.
7. Add App Check, abuse limits, and production security review.
8. Move secrets and privileged work to server-side infrastructure.
