<?php

declare(strict_types=1);

use PHPMailer\PHPMailer\PHPMailer;

function finishVerification(int $status): never
{
    http_response_code($status);
    exit;
}

ini_set('display_errors', '0');
header('Cache-Control: no-store');
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    header('Allow: POST');
    finishVerification(405);
}

$private = dirname(__DIR__, 2) . '/aipq-report-mail-private';
$stage = 'configuration';
try {
    $config = require $private . '/verification-config.php';
    if (!is_array($config) || !is_string($config['relay_token'] ?? null)
        || !preg_match('/\A[a-f0-9]{64}\z/', $config['relay_token'])
        || !is_string($config['smtp_host'] ?? null) || $config['smtp_host'] === ''
        || !is_string($config['smtp_password'] ?? null) || $config['smtp_password'] === '') {
        throw new RuntimeException('Invalid relay configuration');
    }
    if (!hash_equals($config['relay_token'], $_SERVER['HTTP_X_VERIFICATION_TOKEN'] ?? '')) {
        finishVerification(401);
    }
    if (strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0])) !== 'application/json') {
        finishVerification(415);
    }
    $raw = file_get_contents('php://input', false, null, 0, 2049);
    if ($raw === false || strlen($raw) > 2048) {
        finishVerification(413);
    }
    $data = json_decode($raw, true);
    $email = $data['email'] ?? null;
    $code = $data['code'] ?? null;
    $purpose = $data['purpose'] ?? 'login';
    if (!is_string($email) || strlen($email) > 254 || !filter_var($email, FILTER_VALIDATE_EMAIL)
        || !in_array($purpose, ['login', 'reset', 'changed', 'welcome'], true)
        || (in_array($purpose, ['login', 'reset'], true) && (!is_string($code) || !preg_match('/\A[0-9]{6}\z/', $code)))) {
        finishVerification(400);
    }

    $codeBlock = '';
    $codeText = '';
    if ($purpose === 'welcome') {
        $password = $data['password'] ?? null;
        if (!is_string($password) || !preg_match('/\A[A-HJ-NP-Za-km-np-z2-9!@#$%&*?]{20}\z/', $password)) {
            finishVerification(400);
        }
        $portal = 'https://registraroffice.aipqusa.com/login';
        $safeEmail = htmlspecialchars($email, ENT_QUOTES, 'UTF-8');
        $safePassword = htmlspecialchars($password, ENT_QUOTES, 'UTF-8');
        $subject = 'Your AIPQ Administration Portal account';
        $title = 'Welcome to AIPQ';
        $intro = 'Your administrator created an account for you. Use these details to sign in.';
        $codeBlock = <<<HTML
        <div style="padding:16px;background:#f3f6fb;overflow-wrap:anywhere">
          <b>Email address</b><br>$safeEmail<br><br>
          <b>Initial password</b><br><code style="font-size:16px">$safePassword</code>
        </div>
        <p><a href="$portal" style="display:inline-block;padding:12px 18px;background:#112848;color:#fff;text-decoration:none;border-radius:6px">Sign in to AIPQ</a></p>
        HTML;
        $codeText = "\r\n\r\nSign in at $portal\r\nEmail address: $email\r\nInitial password: $password";
        $warning = 'We will email you a verification code when you first sign in. Change your password after signing in and delete this email. If you were not expecting an account, contact your administrator.';
    } elseif ($purpose === 'changed') {
        $timestamp = $data['changedAt'] ?? null;
        if (!is_string($timestamp) || !preg_match('/\A\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z\z/', $timestamp)) {
            finishVerification(400);
        }
        $when = (new DateTimeImmutable($timestamp))->setTimezone(new DateTimeZone('Asia/Colombo'))->format('j F Y, g:i A (P)');
        $subject = 'Your AIPQ password has been changed';
        $title = 'Password updated';
        $intro = "Your AIPQ Administration Portal password was changed on $when. All existing sessions have been signed out.";
        $warning = 'If you did not make this change, contact your administrator immediately.';
    } else {
        $reset = $purpose === 'reset';
        $subject = $reset ? 'Reset your AIPQ password' : 'Your AIPQ verification code';
        $title = $reset ? 'Reset your password' : 'Verify your email address';
        $intro = $reset
            ? 'Enter this code in the AIPQ Administration Portal to reset your password.'
            : 'Enter this code in the AIPQ Administration Portal to complete your sign-in.';
        $warning = 'This code expires in 10 minutes. Never share it. ' . ($reset
            ? 'If you did not request a reset, ignore this email. Your password will remain unchanged.'
            : 'If you did not try to sign in, contact your administrator immediately.');
        $codeBlock = '<p style="background:#f3f6fb;text-align:center;padding:16px;font:bold 32px monospace;letter-spacing:6px">' . $code . '</p>';
        $codeText = "\r\n\r\n" . $code;
    }

    $stage = 'PHPMailer installation';
    require $private . '/vendor/autoload.php';
    $mailer = new PHPMailer(true);
    $stage = 'sender or recipient setup';
    $mailer->isSMTP();
    $mailer->Host = $config['smtp_host'];
    $mailer->Port = 465;
    $mailer->SMTPSecure = PHPMailer::ENCRYPTION_SMTPS;
    $mailer->SMTPAuth = true;
    $mailer->Username = $config['smtp_username'] ?? 'otp@aipqusa.com';
    $mailer->Password = $config['smtp_password'];
    $mailer->Timeout = 8;
    $mailer->CharSet = PHPMailer::CHARSET_UTF8;
    $mailer->Encoding = PHPMailer::ENCODING_QUOTED_PRINTABLE;
    $mailer->setFrom($mailer->Username, 'AIPQ Account Security');
    $mailer->addAddress($email);
    $mailer->Subject = $subject;
    $mailer->isHTML(true);
    $mailer->Body = <<<HTML
    <div style="max-width:480px;margin:24px auto;font:16px/1.5 Arial,sans-serif;color:#112848;border:1px solid #dce3ed">
      <div style="background:#112848;color:white;padding:16px 24px;border-bottom:4px solid #c79b47"><b>AIPQ</b> &nbsp; Account Security</div>
      <div style="padding:0 24px 20px">
        <h2>$title</h2>
        <p>$intro</p>
        $codeBlock
        <p>$warning</p>
        <small>This is an automated email. Please do not reply.</small>
      </div>
    </div>
    HTML;
    $mailer->AltBody = "$intro$codeText\r\n\r\n$warning";
    $stage = 'SMTP delivery';
    $mailer->send();
} catch (Throwable $error) {
    // Record only fixed categories. SMTP messages can contain addresses and credentials.
    if ($stage === 'SMTP delivery') {
        $message = strtolower($error->getMessage());
        if (str_contains($message, 'authenticate')) {
            $stage = 'SMTP authentication';
        } elseif (str_contains($message, 'connect')) {
            $stage = 'SMTP connection';
        }
    }
    $entry = gmdate('c') . " AIPQ verification failed: $stage";
    if (!@error_log($entry . PHP_EOL, 3, $private . '/verification-errors.log')) {
        error_log($entry);
    }
    finishVerification($stage === 'configuration' ? 503 : 502);
}
finishVerification(204);
