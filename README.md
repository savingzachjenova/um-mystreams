# Stream Ledger

Apple Music and Spotify stream counts for every release on a UnitedMasters account, with YouTube in the same table. UnitedMasters does not publish a catalog API. The ledger reads the Insights data already on your account, using the `session` cookie from a browser where you are logged in.

The cookie is sent only to UnitedMasters for that request. It is not saved, and it is not written to the page again after a successful load.

Counts trail the stores by about 2–3 days. Streams from before a release was delivered through UnitedMasters are not included. A sample catalog is shown until you connect.

## Run it

```bash
npm install
npm run dev
```

Open the local site the dev server prints. Paste your session cookie, or import an Insights JSON response or a Wallet CSV.

## Tests

```bash
npm test
```
