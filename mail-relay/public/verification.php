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
try {
    $config = require $private . '/verification-config.php';
    if (!is_array($config) || !is_string($config['relay_token'] ?? null)
        || !preg_match('/\A[a-f0-9]{64}\z/', $config['relay_token'])
        || !is_string($config['smtp_host'] ?? null) || $config['smtp_host'] === ''
        || !is_string($config['smtp_password'] ?? null) || $config['smtp_password'] === '') {
        finishVerification(503);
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
    if (!is_string($email) || strlen($email) > 254 || !filter_var($email, FILTER_VALIDATE_EMAIL)
        || !is_string($code) || !preg_match('/\A[0-9]{6}\z/', $code)) {
        finishVerification(400);
    }

    require $private . '/vendor/autoload.php';
    $mailer = new PHPMailer(true);
    $mailer->isSMTP();
    $mailer->Host = $config['smtp_host'];
    $mailer->Port = 465;
    $mailer->SMTPSecure = PHPMailer::ENCRYPTION_SMTPS;
    $mailer->SMTPAuth = true;
    $mailer->Username = 'noreply@aipqusa.com';
    $mailer->Password = $config['smtp_password'];
    $mailer->Timeout = 8;
    $mailer->CharSet = PHPMailer::CHARSET_UTF8;
    $mailer->Encoding = PHPMailer::ENCODING_QUOTED_PRINTABLE;
    $mailer->setFrom($mailer->Username, 'AIPQ Account Security');
    $mailer->addAddress($email);
    $mailer->Subject = 'Your AIPQ verification code';
    $mailer->isHTML(true);
    $warning = 'Never share this code. If you did not try to sign in, contact your administrator immediately.';
    $mailer->Body = <<<HTML
    <div style="max-width:480px;margin:24px auto;font:16px/1.5 Arial,sans-serif;color:#112848;border:1px solid #dce3ed">
      <div style="background:#112848;color:white;padding:16px 24px;border-bottom:4px solid #c79b47"><b>AIPQ</b> &nbsp; Account Security</div>
      <div style="padding:0 24px 20px">
        <h2>Verify your email address</h2>
        <p>Enter this code in the AIPQ Administration Portal to complete your sign-in.</p>
        <p style="background:#f3f6fb;text-align:center;padding:16px;font:bold 32px monospace;letter-spacing:6px">$code</p>
        <p>This code expires in <b>10 minutes</b>. $warning</p>
        <small>This is an automated email. Please do not reply.</small>
      </div>
    </div>
    HTML;
    $mailer->AltBody = "Your AIPQ sign-in code is $code. It expires in 10 minutes. $warning";
    $mailer->send();
} catch (Throwable) {
    error_log('AIPQ verification email delivery failed.');
    finishVerification(502);
}
finishVerification(204);
