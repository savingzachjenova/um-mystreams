# Stream Ledger

Apple Music and Spotify stream counts for every release on a UnitedMasters account, with YouTube in the same table. UnitedMasters does not publish a catalog API. A sign-in dialog takes the email and password for your own account, uses them once to open that account, and then reads the all-time chart on each live song. Drafts and taken-down releases are left out.

The password is not saved, logged, or sent anywhere except UnitedMasters. A sample catalog is shown until you sign in. You can also paste an Insights JSON response or a Wallet CSV.

Counts trail the stores by about 2–3 days. Streams from before a release was delivered through UnitedMasters are not included.

Sign-in opens Chrome on this computer. Install Google Chrome, Xvfb, and xdotool if they are not already there.

## Run it

```bash
npm install
npm run dev
```

Open the local site the dev server prints. The sign-in dialog opens on its own.

## Tests

```bash
npm test
```
