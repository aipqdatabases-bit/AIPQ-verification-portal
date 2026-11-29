import { fraudReportAction, fraudReportLimits } from "../../fraud-report";

export const runtime = "nodejs";

const maxRequestBytes = 32 * 1024;
const siteverify = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const replyEmailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const responseHeaders = { "Cache-Control": "no-store" };

function error(status: number, message: string) {
  return Response.json({ error: message }, { status, headers: responseHeaders });
}

function unavailable() {
  return error(503, "The report could not be sent. You can email the verification team directly.");
}

async function readReport(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return null;

  const decoder = new TextDecoder("utf-8", { fatal: true });
  let text = "";
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      bytes += value.byteLength;
      if (bytes > maxRequestBytes) {
        await reader.cancel();
        return undefined;
      }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode()) as unknown;
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

function normalizeReport(body: unknown) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const {
    description, reference = "", replyEmail = "", turnstileToken,
  } = body as Record<string, unknown>;
  if (typeof description !== "string" || typeof reference !== "string"
    || typeof replyEmail !== "string" || typeof turnstileToken !== "string") {
    return null;
  }

  const report = {
    description: description.trim(),
    reference: reference.trim(),
    replyEmail: replyEmail.trim(),
  };
  if (!report.description || report.description.length > fraudReportLimits.description
    || report.reference.length > fraudReportLimits.reference
    || /[\r\n]/.test(report.reference)
    || report.replyEmail.length > fraudReportLimits.replyEmail
    || (report.replyEmail && !replyEmailPattern.test(report.replyEmail))
    || !turnstileToken || turnstileToken.length > fraudReportLimits.turnstileToken) {
    return null;
  }

  return { report, turnstileToken };
}

export async function POST(request: Request) {
  if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") {
    return error(415, "Send the report as JSON.");
  }

  const body = await readReport(request);
  if (body === undefined) return error(413, "The report is too large.");

  const submission = normalizeReport(body);
  if (!submission) return error(400, "Check the report fields and try again.");

  const relayAddress = process.env.FRAUD_REPORT_RELAY_URL ?? "";
  const relayUrl = URL.canParse(relayAddress) ? new URL(relayAddress) : null;
  const relayToken = process.env.FRAUD_REPORT_RELAY_TOKEN;
  const turnstileSecret = process.env.TURNSTILE_SECRET_KEY;
  if (relayUrl?.protocol !== "https:" || relayUrl.username || relayUrl.password
    || !relayToken || !/^[a-f0-9]{64}$/.test(relayToken) || !turnstileSecret) {
    console.error("Fraud reporting configuration is missing or invalid.");
    return unavailable();
  }

  try {
    const response = await fetch(siteverify, {
      method: "POST",
      body: new URLSearchParams({ secret: turnstileSecret, response: submission.turnstileToken }),
      signal: AbortSignal.timeout(5_000),
      redirect: "error",
      cache: "no-store",
    });
    if (!response.ok) throw new Error("Turnstile request failed");
    const result = await response.json();
    if (result.success !== true || result.action !== fraudReportAction) {
      return error(422, "Complete the security check and try again.");
    }
  } catch {
    console.error("Fraud report security check could not be completed.");
    return unavailable();
  }

  if (request.signal.aborted) return unavailable();

  try {
    const response = await fetch(relayUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Fraud-Report-Token": relayToken },
      body: JSON.stringify(submission.report),
      signal: AbortSignal.timeout(20_000),
      redirect: "error",
      cache: "no-store",
    });
    await response.body?.cancel();
    if (response.status === 204) return new Response(null, { status: 204, headers: responseHeaders });
    if (response.status === 400 || response.status === 413) {
      return error(response.status, "Check the report fields and try again.");
    }
    console.error("Fraud report relay returned HTTP %d.", response.status);
  } catch {
    console.error("Fraud report relay request failed.");
  }
  return unavailable();
}
