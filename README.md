# Stream Ledger

A lookup tool for any UnitedMasters artist. Enter that account's email and password, and the page loads all-time Spotify, Apple Music, and YouTube streams for each live song. Drafts and taken-down releases are left out. UnitedMasters does not publish a catalog API, so the tool signs in once, reads the all-time charts, and discards the password.

The password is not saved, logged, or sent anywhere except UnitedMasters. A sample catalog is shown until you sign in. You can also paste an Insights JSON response or a Wallet CSV.

Counts trail the stores by about 2–3 days. Streams from before a release was delivered through UnitedMasters are not included.

Sign-in opens Chrome on this computer. Install Google Chrome, Xvfb, and xdotool if they are not already there.

## Run it

```bash
npm install
npm run dev
```

Open the local site the dev server prints. The lookup form is on the page. Enter any UnitedMasters email and password, then choose Get my streams. After the songs load, Check another account clears them so the next person can look up theirs.

## Tests

```bash
npm test
```
