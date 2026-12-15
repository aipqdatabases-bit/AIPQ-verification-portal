# First sign-in email verification

## Deployment order

1. Use `otp@aipqusa.com` in cPanel. Confirm the TLS SMTP hostname and port 465 in Connect Devices. The relay uses `smtp_username` for authentication and the From address, defaulting to `otp@aipqusa.com` if omitted. Check domain email authentication and mailbox delivery limits.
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

### Optional new-account email

Upload the current `public/verification.php` to `public_html/report-mail/verification.php` before deploying the backend and portal. This adds the `welcome` template using the existing mailbox and relay token. The sign-in link points to https://registraroffice.aipqusa.com/login.

In Add a user, generate a password and select **Email sign-in details and generated password**. Check the recipient carefully. The password remains readable in the recipient’s mailbox until deleted and stays valid until changed. For separate delivery, leave the box unchecked and share the password privately. Manual password edits turn the checkbox off.

Only successful new accounts trigger a send. The audit log records the relay outcome without the password. Acceptance means the mail server accepted the message. If delivery is unconfirmed, check cPanel delivery tracking before arranging a password reset. Never log relay request bodies.

### Password recovery rollout

1. Replace only `public_html/report-mail/verification.php` with the latest [relay](public/verification.php). Keep the private config and Composer installation. The relay accepts existing login messages plus the fixed `reset` and `changed` templates. An older relay sends the wrong subject and rejects change notifications.
2. Deploy the backend with migration `011_password_recovery.sql` before deploying the admin login changes. Railway runs the migration in its pre-deploy step. Recovery uses the existing mail variables and a purpose-specific HMAC input. The portal uses Railway’s X-Real-IP header. Other hosting environments must set that header at a trusted proxy. Missing or invalid IPs share one limit.
3. Test with a controlled staff account. Enter a wrong password once, open **Forgot password?**, check the prefilled address, request a code, and reset the password. Check the confirmation email, verify the old session and password no longer work, and sign in with the new password. Also smoke-test a new account’s first login.

The recovery form reports “No active account found” for unknown or disabled addresses. These requests count toward the same limits and receive no code or email. This feedback lets unauthenticated visitors determine whether an address has an active account.

Requests are limited to five per address and twenty per IP in 15 minutes, with a one-minute address cooldown. A new request supersedes previous unverified recovery codes. Codes expire in ten minutes or after five incorrect attempts. The verified browser has five minutes to complete the reset. Password changes revoke sessions, all recovery grants, and pending first-login codes. A completed reset verifies the current email address.

Mail runs asynchronously after commit. Check **Audit log** for delivery failures. A backend restart can interrupt pending mail. Users can request another code after the cooldown. If a change notification fails, the completed password change still stands. For staff who lost mailbox access, an authorized administrator should independently verify identity before using the existing account management process. Primary administrator mailbox recovery requires the mailbox provider.

For SMTP or configuration failures, check `~/aipq-report-mail-private/verification-errors.log`. PHP creates it on the first failure if the private directory is writable. Otherwise it uses the server error log. Entries contain only a UTC timestamp and failure category.

Codes expire after 10 minutes or five incorrect guesses. Each account can request five deliveries per rolling 15 minutes with a minimum 60-second gap, including failed deliveries and address changes. Reloading the page discards the pending login. Sign in again after the cooldown. If SMTP fails, check the private configuration, server logs and cPanel delivery tracking. Unverified accounts stay locked until email works. Existing verified and legacy accounts can still sign in.

Run `npm --prefix admin-portal run test:users` from the repository root for isolated PostgreSQL and simulated delivery tests. This does not exercise live SMTP.
