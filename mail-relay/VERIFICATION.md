# First sign-in email verification

## Deployment order

1. Create `noreply@aipqusa.com` in cPanel. Confirm the TLS SMTP hostname and port 465 in Connect Devices. Check domain email authentication and mailbox delivery limits.
2. Generate two separate 32-byte secrets. Run `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` twice in a trusted terminal. Keep both values out of source control and logs.
3. Copy `private/verification-config.example.php` to `~/aipq-report-mail-private/verification-config.php` on cPanel, alongside the existing Composer vendor directory **outside public_html**. Set the first secret as `relay_token`, the SMTP hostname and the new mailbox password. Restrict read access to the PHP account.
4. Upload `public/verification.php` alongside `send.php` in `~/public_html/report-mail/`. Leave the fraud-report files and credentials untouched. Use the same PHP runtime as the existing relay (PHP 8.2+ with OpenSSL). An unauthenticated POST must return 401.
5. Set these variables on the **backend service only**.

   | Variable | Value |
   | --- | --- |
   | ADMIN_EMAIL_RELAY_URL | Full HTTPS URL for verification.php, without redirects |
   | ADMIN_EMAIL_RELAY_TOKEN | First secret, matching the PHP configuration |
   | ADMIN_EMAIL_CODE_KEY | Second secret, used only by the backend |

6. Deploy the updated admin portal first so it handles the pending response. Railway runs migrations automatically through `backend/railway.json`. For manual deployment run `npm --prefix backend run db:migrate` against the target database before starting the new backend. Avoid overlapping old and new login traffic during cutover. Confirm migration 010 ran. Existing accounts with prior sign-ins retain access. A newly bootstrapped administrator needs access to the configured bootstrap mailbox.
7. Test with a fresh staff account you control. Confirm sender and inbox delivery, try a wrong code, resend after 60 seconds, confirm the newest code and sign out. Sign back in and confirm no email is sent. Verify a changed address requires a new code. Check the audit trail and test the existing fraud form in staging.

## Operations

Codes expire after 10 minutes or five incorrect guesses. Each account can request five deliveries per rolling 15 minutes with a minimum 60-second gap, including failed deliveries and address changes. Reloading the page discards the pending login. Sign in again after the cooldown. If SMTP fails, check the private configuration, server logs and cPanel delivery tracking. Unverified accounts stay locked until email works. Existing verified and legacy accounts can still sign in.

Run `npm --prefix admin-portal run test:users` from the repository root for isolated PostgreSQL and simulated delivery tests. This does not exercise live SMTP.
