<?php

declare(strict_types=1);

use PHPMailer\PHPMailer\PHPMailer;

const MAX_REQUEST_BYTES = 32 * 1024;
const SENDER = 'fraud-reports@aipqusa.com';
const RECIPIENT = 'verify@aipqusa.com';

function finishRequest(int $status): never
{
    http_response_code($status);
    exit;
}

ini_set('display_errors', '0');
header('Cache-Control: no-store');

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    header('Allow: POST');
    finishRequest(405);
}

// The subdomain uses public_html/report-mail. Keep secrets above public_html.
$privateDirectory = dirname(__DIR__, 2) . '/aipq-report-mail-private';

try {
    $configFile = $privateDirectory . '/config.php';
    $config = is_readable($configFile) ? require $configFile : null;
} catch (Throwable) {
    $config = null;
}

if (!is_array($config) || !is_string($config['relay_token'] ?? null)
    || !preg_match('/\A[a-f0-9]{64}\z/', $config['relay_token'])
    || !is_string($config['smtp_host'] ?? null) || $config['smtp_host'] === ''
    || !is_string($config['smtp_password'] ?? null) || $config['smtp_password'] === '') {
    error_log('AIPQ fraud report relay configuration is missing or invalid.');
    finishRequest(503);
}

if (!hash_equals($config['relay_token'], $_SERVER['HTTP_X_FRAUD_REPORT_TOKEN'] ?? '')) {
    finishRequest(401);
}

$contentType = strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '', 2)[0]));
if ($contentType !== 'application/json') {
    finishRequest(415);
}

$body = file_get_contents('php://input', false, null, 0, MAX_REQUEST_BYTES + 1);
if ($body === false) {
    finishRequest(400);
}
if (strlen($body) > MAX_REQUEST_BYTES) {
    finishRequest(413);
}

$data = json_decode($body);
if (!is_object($data) || !is_string($data->description ?? null)
    || !is_string($data->reference ?? null) || !is_string($data->replyEmail ?? null)) {
    finishRequest(400);
}

$description = trim($data->description);
$reference = trim($data->reference);
$replyEmail = trim($data->replyEmail);
if (!preg_match('/\A.{1,3000}\z/us', $description)
    || !preg_match('/\A[^\r\n]{0,120}\z/u', $reference)
    || strlen($replyEmail) > 254
    || ($replyEmail !== '' && !filter_var($replyEmail, FILTER_VALIDATE_EMAIL))) {
    finishRequest(400);
}

$autoload = $privateDirectory . '/vendor/autoload.php';
if (!is_readable($autoload)) {
    error_log('AIPQ fraud report relay is missing its Composer dependencies.');
    finishRequest(503);
}

try {
    require $autoload;
    $mailer = new PHPMailer(true);
    $mailer->isSMTP();
    $mailer->Host = $config['smtp_host'];
    $mailer->Port = 465;
    $mailer->SMTPSecure = PHPMailer::ENCRYPTION_SMTPS;
    $mailer->SMTPAuth = true;
    $mailer->Username = SENDER;
    $mailer->Password = $config['smtp_password'];
    $mailer->Timeout = 10;
    $mailer->CharSet = PHPMailer::CHARSET_UTF8;
    $mailer->Encoding = PHPMailer::ENCODING_QUOTED_PRINTABLE;
    $mailer->setFrom(SENDER, 'AIPQ Fraud Reports');
    $mailer->addAddress(RECIPIENT);
    if ($replyEmail !== '') {
        $mailer->addReplyTo($replyEmail);
    }
    $mailer->Subject = 'AIPQ fraud report';
    $mailer->Body = ($reference === '' ? '' : "Certificate or centre reference: $reference\r\n\r\n") . $description;
    $mailer->send();
} catch (Throwable) {
    error_log('AIPQ fraud report SMTP delivery failed.');
    finishRequest(502);
}

finishRequest(204);
