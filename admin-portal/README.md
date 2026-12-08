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

## Live verification

**Verify a record** calls the public portal's verification endpoint through a same-origin route. Set `VERIFICATION_PORTAL_URL` to the public Next.js portal origin at runtime. If omitted, the proxy uses `NEXT_PUBLIC_VERIFICATION_PORTAL_URL`. The public Next.js portal generates the PDF letter and performs a fresh lookup when it generates the letter.

## Live register browsing on Railway

Put the admin frontend and `VerificationBackend` in the same Railway project and environment. Deploy the updated backend and admin frontend, then configure these server-side variables.

| Variable | Service | Value |
| --- | --- | --- |
| `ADMIN_API_URL` | Admin frontend | `http://${{VerificationBackend.RAILWAY_PRIVATE_DOMAIN}}:${{VerificationBackend.PORT}}` |
| `ADMIN_API_TOKEN` | Both | The same 64-character lowercase hex secret on both services |
| `ADMIN_GATEWAY_TOKEN` | Admin frontend and the access gateway | A separate 64-character lowercase hex secret |

Generate each token with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Keep these values in server-side variables.

Configure your trusted access gateway to allow only approved clients, strip any incoming `X-AIPQ-Admin-Access` header, and inject that header with the gateway token after the access check. Forward it on HTML, Next.js navigation and search requests. Configure the gateway to avoid caching admin responses. The app blocks live pages and search when the header is absent or incorrect. Leave `ADMIN_API_URL` unset to run the public demo while the gateway is being configured. The public lookup and PDF flow works in either mode.

The live workspace supports paginated and filtered reads of certificates, learning centres and memberships, certificate transcripts, register totals and a programme list derived from issued certificates. Live counts and lists exclude seeded demo records. The CSV import, fraud queue, audit history, verification traffic chart and role switcher are demo features. The workbook importer remains available through the backend CLI.
