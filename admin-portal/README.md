# AIPQ administration portal

Standalone Next.js App Router frontend for browsing the AIPQ public verification registers and managing staff accounts. The initial administrator is `aipqdatabases@gmail.com`. After signing in, open **Users & roles** to create staff accounts and set their initial passwords.

## Run locally

Use a local PostgreSQL database in `backend/.env`. Copy [the admin environment example](.env.example) to `admin-portal/.env.local`. Set `ADMIN_API_TOKEN` to the same 64-character lowercase hex value in both files. Generate one with:

~~~sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
~~~

Set `ADMIN_BOOTSTRAP_PASSWORD` in `backend/.env` to a password of 15 to 128 characters. From the repository root, install dependencies and initialize the database:

~~~sh
npm --prefix backend ci
npm --prefix admin-portal ci
npm run db:migrate
npm --prefix backend start
~~~

In a second terminal run `npm --prefix admin-portal run dev` and open [localhost:3001/login](http://localhost:3001/login). Sign in with the initial administrator email and the password you set. Start the public portal on [localhost:3000](http://localhost:3000) for **Verify a record** and PDF downloads.

The migration creates the initial account once. After it succeeds, you can remove `ADMIN_BOOTSTRAP_PASSWORD` from the backend environment. Subsequent runs preserve the stored password.

Run `npm run lint`, `npm run typecheck` and `npm run build` from this folder.

## Demo workflows

For local fixture workflows, set `ADMIN_DEMO_MODE=true` in `.env.local`, remove `ADMIN_API_URL`, and run the admin portal in development mode. Use the account menu to switch demo roles.

- Search, filter, view, edit and export register records. Create certificates, centres, memberships and programmes using the matching register.
- Add transcript subjects to certificates. Certificate revocation and supersession collect the register details required by each status.
- Review fraud reports, update their status and add notes. The report queue uses fixtures for the public portal's email-based submission flow.
- Download the certificate import template, preview a CSV, and commit the batch to the demo register.
- Changes and role selection persist in this browser. Clear the site's browser storage to restore the fixtures. Use fictional information in this workspace.

## Live verification

**Verify a record** calls the public portal's verification endpoint through a same-origin route. Set `VERIFICATION_PORTAL_URL` to the public Next.js portal origin at runtime. If omitted, the proxy uses `NEXT_PUBLIC_VERIFICATION_PORTAL_URL`. The public Next.js portal generates the PDF letter and performs a fresh lookup when it generates the letter.

## Deploy sign-in on Railway

Keep **Admin portal** and `VerificationBackend` in the same Railway project and environment. Set the Admin portal service root to `/admin-portal` and expose port `3001` on a public HTTPS domain under **Settings → Networking → Public Networking**. Keep the backend and PostgreSQL on private networking.

Configure these server-side variables.

| Variable | Service | Value |
| --- | --- | --- |
| `ADMIN_API_URL` | Admin portal | `http://${{VerificationBackend.RAILWAY_PRIVATE_DOMAIN}}:${{VerificationBackend.PORT}}` |
| `ADMIN_API_TOKEN` | Both | The same 64-character lowercase hex secret on both services |
| `ADMIN_BOOTSTRAP_PASSWORD` | VerificationBackend | Initial administrator password, 15 to 128 characters. Required for the first live admin migration. |
| `ADMIN_ACCESS_ORIGIN` | Admin portal | HTTPS origin, such as `https://admin.example.com`. Defaults to the Railway public domain. Set it explicitly for the hostname staff use if the service has multiple domains. |
| `VERIFICATION_PORTAL_URL` | Admin portal | Public verification portal origin used for record verification and PDF downloads |
| `NEXT_PUBLIC_VERIFICATION_PORTAL_URL` | Admin portal | Public verification portal origin used in the sidebar link |

Deploy the backend first so the pre-deploy migration creates the administrator. Then deploy the Admin portal and open its HTTPS `/login` page. Sign in, create a staff account, and verify that it can sign in and open the live registers. Sessions expire after eight hours and end immediately on sign-out. Remove the retired `ADMIN_ACCESS_TOKEN` and `ADMIN_GATEWAY_TOKEN` variables from the Admin portal service.

The live workspace supports paginated and filtered reads of certificates, learning centres and memberships, certificate transcripts, register totals and a programme list derived from issued certificates. Live counts and lists exclude seeded demo records. The CSV import, fraud queue, audit history, verification traffic chart and role switcher are demo features. The workbook importer remains available through the backend CLI.
