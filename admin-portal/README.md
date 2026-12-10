# AIPQ administration portal

Standalone Next.js App Router frontend for managing the AIPQ public verification registers. The initial administrator is `aipqdatabases@gmail.com`. The administrator manages live records, CSV batches, staff access, and the audit log. Staff can browse the registers and view record details.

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

In a second terminal run `npm --prefix admin-portal run dev` and open [localhost:3001/login](http://localhost:3001/login). Sign in with the initial administrator email and the password you set. Start the public portal on [localhost:3000](http://localhost:3000) to open certificate verification links.

The migration creates the initial account once. After it succeeds, you can remove `ADMIN_BOOTSTRAP_PASSWORD` from the backend environment. Subsequent runs preserve the stored password.

Run `npm run lint`, `npm run typecheck` and `npm run build` from this folder.

## Preview the hosted UI locally

From the repository root, install the dependencies for both apps, then start the preview:

~~~sh
npm --prefix backend ci
npm --prefix admin-portal ci
npm --prefix admin-portal run dev:preview
~~~

Open [127.0.0.1:3002](http://127.0.0.1:3002). The preview renders the same admin pages as the hosted portal and reloads changes to shared UI code as you work. It opens as the administrator automatically and can run alongside the signed-in portal on port 3001.

The command starts the standard admin backend with a fresh in-memory database and sample records. Edits, imports, and account changes apply to that database and reset when you restart the preview.

Set `AIPQ_UI_PREVIEW_PORT` to run a second isolated preview on another port (for example, `3003`). It uses a separate Next.js development output directory.

### User management

Open **User management** (`/team`) to search and filter accounts, export the filtered user list, and add, view or edit users in dialogs. Use the role button in a table row to select a role and preview its access. Accounts use the existing email, password, active status and last sign-in fields; new accounts are active immediately.

**Roles & permissions** contains the predefined Administrator and Staff roles and lets permitted users create or edit custom roles. Every role retains Staff's read access to the overview and registers. Custom permissions add management for selected registers, imports into those registers, dashboard reports, audit access, or user and role management. User management permission includes the ability to grant full access. Permissions are enforced by the backend on each request.

The primary administrator and the signed-in account cannot be changed here. Changing a user's role, email or password, deactivating them, or editing their custom role ends their active sessions. Role and user changes are recorded in the audit log. Predefined roles cannot be edited.

Apply backend migration `008_user_roles.sql` with `npm run db:migrate` before running the updated backend. Run `npm --prefix admin-portal run test:users` from the repository root to verify the account and permission flows against an isolated in-memory PostgreSQL database.

## Live verification

The certificate detail page can open the current result on the public verification portal or download a QR code. Set `VERIFICATION_PORTAL_URL` to the public Next.js portal origin at runtime. If omitted, the portal uses `NEXT_PUBLIC_VERIFICATION_PORTAL_URL`.

### Issue and manage live records

1. Open **Programmes** and complete the catalogue entry with ordered subjects, credits, and allowed grades. Migrated entries use programme codes and details from issued certificates. Previously issued transcripts keep their recorded subjects and credits.
2. Open **Learning centres** and assign the programmes an approved centre can deliver. Then open **Certificates** to issue a certificate and enter grades. The portal generates the certificate and learner references. Use **Download QR code** in the certificate details to link to the public portal's current verification result.
3. Use **Change status** in a record to confirm a status change and record its reason. Certificate supersession requires the reference of a different, currently valid certificate. Use **Audit log** to review activity, export filtered entries, or verify the hash chain.
4. Open **Memberships** to add members and membership levels. Programme-based admission records the programme and delivering centre. **Users & roles** shows staff status and last sign-in, and deactivating a staff account ends its sessions.

### Import and export certificates

Use **Bulk import** to download the CSV template, upload or paste it, and validate the rows. Each new row identifies the learner, programme code, approved centre ID, and issue date. Separate supplied grades with `|` in programme subject order. Leave references blank for new issues. Existing references and repeated imported rows are marked as duplicates. Confirm **Commit valid rows** to issue the rows that pass validation again at commit time.

Each batch accepts up to 250 records and a file of up to 350 KB. **Export CSV** downloads records matching the register filters. The backend [workbook importer](../README.md#register-identifiers-and-certificate-imports) remains available for historical workbooks with issued identifiers.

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
| `NEXT_PUBLIC_VERIFICATION_PORTAL_URL` | Admin portal | Fallback public verification portal origin |

Deploy the backend first so the pre-deploy command applies the database migrations. Deploy the public verification portal to add QR lookups, then deploy the Admin portal. Open the admin HTTPS `/login` page and confirm that the administrator can manage registers, export a filtered list, and run the audit integrity check. Check an existing verification reference and a new QR link through the public portal. Sign in with a staff account to confirm that it can browse records. Sessions expire after eight hours and end immediately on sign-out or account deactivation.
