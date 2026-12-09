# AIPQ verification portal

## Deploy on Railway

1. Connect two services to this repository in the same Railway project and environment as PostgreSQL. Keep the Next.js service’s root directory set to `/`. Give the backend service the name `VerificationBackend`, set its root directory to `/backend`, and set its config file path to `/backend/railway.json`.
2. In `VerificationBackend`’s **Variables** tab, set `PORT=4000` and `DATABASE_URL=${{Postgres.DATABASE_URL}}`. Replace `Postgres` with the actual PostgreSQL service name if it differs. Keep the backend on private networking.
3. In the Next.js service’s **Variables** tab, set `VERIFICATION_BACKEND_URL=http://${{VerificationBackend.RAILWAY_PRIVATE_DOMAIN}}:${{VerificationBackend.PORT}}`. If the frontend was previously configured to use PostgreSQL directly, remove its `DATABASE_URL` and any manually configured database pre-deploy command.
4. Deploy the backend, then the frontend. The backend config runs `npm run db:migrate` before starting Node. The database role needs permission to create the `aipq` schema and its tables on the first deployment. Check the backend pre-deploy log for `Applied 001_create_register.sql.` or `No pending migrations.`
5. In the portal, submit a correctly formatted certificate reference and confirm that the empty register returns “No matching record found.”

[Railway monorepo setup](https://docs.railway.com/deployments/monorepo) · [Railway private domains](https://docs.railway.com/networking/domains/working-with-domains) · [Railway PostgreSQL](https://docs.railway.com/databases/postgresql)

For administrator sign-in and staff accounts, follow the [Admin portal setup](admin-portal/README.md).

## Register identifiers and certificate imports

The register generates identifiers from their stored segments. For new records, enter the program or designation, year, and issued sequence in the corresponding columns. Enter a two-letter ISO country code and five-digit sequence for a learning centre. Keep the original sequence text, including leading zeros. Legacy identifiers remain searchable. Keep retired records in the register with their applicable status so their identifiers stay reserved.

| Identifier | Format | Example |
| --- | --- | --- |
| Certificate | `AIPQ/PROGRAM/YYYY/NUMBER` | `AIPQ/CPIRM/2026/31` |
| Membership | `AIPQ/DESIGNATION/YYYY/NUMBER` | `AIPQ/FCPIRM/2026/05` |
| Learning centre | `AIPQ/CTR/COUNTRY/NUMBER` | `AIPQ/CTR/LK/00001` |
| Learner registration | `AIPQ/REGISTRAR/PROGRAM/YYYY/NUMBER` | `AIPQ/AIPQUSA/CPIRM/2026/31` |

Use the certificate workbook with `Certificate Summary` and `Results` sheets. Validate it before connecting to PostgreSQL:

```sh
npm --prefix backend run db:import:certificates -- "path/to/batch.xlsx" --validate
```

Set `DATABASE_URL` to the intended register, apply `npm run db:migrate`, then import the workbook:

```sh
npm --prefix backend run db:import:certificates -- "path/to/batch.xlsx"
```

Add `--replace-demo` to remove records marked `is_demo` and their transcript rows in the same transaction as the import. The importer verifies stored certificate and transcript values against both sheets. An identical rerun keeps existing records, and a conflicting record rolls back the entire import. The workbook contains awarded certificates, so the import records them as valid. It uses the award date as the issue date and leaves unavailable fields empty. Keep source workbooks out of version control.

## Deploy fraud report email

The Next.js service verifies Cloudflare Turnstile and calls an authenticated PHP endpoint over HTTPS. PHP sends the report from `fraud-reports@aipqusa.com` to `verify@aipqusa.com` using cPanel SMTP. This works on Railway Hobby and Free. cPanel’s hosting mail limits still apply.

1. In cPanel **Email Accounts**, confirm `verify@aipqusa.com` can receive mail. Create `fraud-reports@aipqusa.com` with its own password. Open **Connect Devices** for the sender and confirm the secure SMTP hostname. The template uses `mail.aipqusa.com` and the relay uses port `465` with implicit TLS.
2. In cPanel **Domains**, create `report-mail.aipqusa.com` with the separate document root `public_html/report-mail`. Point this subdomain’s DNS record to the hosting server and verify that HTTPS serves a valid certificate for it. Use a supported PHP version of at least 8.2 with OpenSSL enabled.
3. Run `composer install --working-dir=mail-relay/private --no-dev --optimize-autoloader`. Upload `mail-relay/public/send.php` to `public_html/report-mail/send.php`. Upload the generated `mail-relay/private/vendor` directory and `config.example.php` to `aipq-report-mail-private` in the cPanel account’s home directory, outside `public_html` and any other web document root. A deployment ZIP with those paths and the Composer dependencies can be uploaded and extracted in the cPanel home directory instead.
4. In the private directory, copy `config.example.php` to `config.php`. Set `smtp_host`, `smtp_password`, and `relay_token`. Generate `relay_token` as 64 lowercase hex characters, for example with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Restrict the config file to the account that runs PHP, usually mode `0600`. In Railway, set `FRAUD_REPORT_RELAY_URL=https://report-mail.aipqusa.com/send.php` and `FRAUD_REPORT_RELAY_TOKEN` to the same token. Keep the mailbox password on cPanel.
5. Create a managed Turnstile widget for the public portal hostname. Set `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` in the Next.js service’s Railway variables, then redeploy so the public widget key is included in the build.
6. Verify an unauthenticated POST to `send.php` returns `401`. Submit a synthetic report through the deployed portal, confirm it arrives in cPanel Webmail, and check that **Reply** uses the supplied test address. Use cPanel **Track Delivery** if SMTP accepted the message and it has yet to reach Webmail.

[cPanel Email Accounts](https://docs.cpanel.net/cpanel/email/email-accounts/) · [cPanel Domains](https://docs.cpanel.net/cpanel/domains/domains/) · [Cloudflare Turnstile](https://developers.cloudflare.com/turnstile/get-started/) · [Railway outbound networking](https://docs.railway.com/networking/outbound-networking)

## Develop and test locally

Install each service’s dependencies from the repository root.

```sh
npm ci
npm --prefix backend ci
```

Use [backend/.env.example](backend/.env.example) to configure `backend/.env` with a development `DATABASE_URL` and `PORT`. A `*.railway.internal` database URL works inside its Railway environment. From your laptop, use a local PostgreSQL instance or an external Railway connection that you have already enabled. The backend start and migration commands load `backend/.env`. Shell variables take precedence.

Set `VERIFICATION_BACKEND_URL=http://127.0.0.1:4000` in the frontend’s `.env.local`, as shown in [the frontend example](.env.example).

Run the migration and start the backend in one terminal.

```sh
npm run db:migrate
npm --prefix backend start
```

Start the frontend in a second terminal.

```sh
npm run dev
```

To run integration tests, set `TEST_DATABASE_URL` to a disposable local PostgreSQL instance with a role that can create and drop databases. The tests launch both services and load sample records into a new test database.

```sh
npm run lint
npm run build
npm run test:integration
```
