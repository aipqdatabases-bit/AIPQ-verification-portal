// Loaded only by the isolated test servers via node --import.
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";

process.env.ADMIN_EMAIL_RELAY_URL = "https://mail.invalid/verification.php";
process.env.ADMIN_EMAIL_RELAY_TOKEN = randomBytes(32).toString("hex");
process.env.ADMIN_EMAIL_CODE_KEY = randomBytes(32).toString("hex");
globalThis.fetch = async (url, options) => {
  assert.equal(String(url), process.env.ADMIN_EMAIL_RELAY_URL);
  assert.equal(options.headers["X-Verification-Token"], process.env.ADMIN_EMAIL_RELAY_TOKEN);
  const { email, code, purpose, changedAt, password } = JSON.parse(options.body);
  if (purpose === "welcome") {
    assert.equal(code, undefined);
    assert.equal(password.length, 20);
    process.send({ email, purpose });
    return new Response(null, { status: email === "failed-welcome@example.com" ? 502 : 204 });
  }
  assert.equal(password, undefined);
  if (purpose === "changed") {
    assert.ok(Date.parse(changedAt));
    assert.equal(code, undefined);
    process.send({ email, purpose });
    return new Response(null, { status: 204 });
  }
  assert.match(code, /^\d{6}$/);
  if (email === "bounce@example.com") return new Response(null, { status: 502 });
  process.send({ email, code, purpose });
  return new Response(null, { status: 204 });
};
