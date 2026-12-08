# AIPQ administration portal

Standalone Next.js App Router frontend for managing the AIPQ public verification registers. The app opens in the administrator demo workspace. Use the account menu to preview the certificate officer, centre officer, verification officer and auditor roles.

## Run locally

From the repository root:

~~~sh
cd admin-portal
npm ci
npm run dev
~~~

Open [localhost:3001](http://localhost:3001). The public portal link defaults to [localhost:3000](http://localhost:3000). Set `NEXT_PUBLIC_VERIFICATION_PORTAL_URL` in `.env.local` to use a different URL.

Run `npm run lint`, `npm run typecheck` and `npm run build` from this folder.

## Demo workflows

- Search, filter, view, edit and export register records. Create certificates, centres, memberships and programmes using the matching register.
- Add transcript subjects to certificates. Certificate revocation and supersession collect the register details required by each status.
- Review fraud reports, update their status and add notes. The report queue uses fixtures for the public portal's email-based submission flow.
- Download the certificate import template, preview a CSV, and commit the batch to the demo register.
- Changes and role selection persist in this browser. Clear the site's browser storage to restore the fixtures. Use fictional information in this workspace.

## Backend integration

- `src/app` defines routing, metadata and the shared layout.
- `src/components` contains the shell, navigation and shared UI. `src/features` contains the dashboard, register and operations screens.
- `src/domain` defines register types, validation and the repository interface. Update these input models and validators alongside the eventual admin API.
- `src/data` contains fixtures, the browser repository and its React subscription. Connect the screens through the repository boundary. Move session and role enforcement to the server and replace browser storage with authenticated admin endpoints. Treat demo audit entries and traffic figures as fixtures when wiring live history and metrics.
