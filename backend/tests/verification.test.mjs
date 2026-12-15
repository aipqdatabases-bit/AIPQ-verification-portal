import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import { promisify } from "node:util";
import { PDFDocument } from "pdf-lib";
import pg from "pg";
import { centres, certificates, members } from "../db/demo-records.mjs";

const run = promisify(execFile);
const certificateReference = "AIPQ/DEMO1/2024/01";
const adminEmail = "aipqdatabases@gmail.com";

async function listeningPort(server, portPattern, name) {
  let output = "";
  const exited = once(server, "exit").then(() => {
    throw new Error(`The ${name} test server exited before starting.`);
  });
  const listening = (async () => {
    for await (const chunk of server.stdout.iterator({ destroyOnReturn: false })) {
      output += chunk.toString();
      const port = output.match(portPattern)?.[1];
      if (port) return port;
    }
    throw new Error(`The ${name} test server did not report its port.`);
  })();
  const port = await Promise.race([listening, exited]);
  server.stdout.resume();
  return port;
}

async function stopServer(server) {
  if (!server || server.exitCode !== null || server.signalCode !== null) return;
  const closed = once(server, "close");
  server.kill();
  await closed;
}

async function verify(endpoint, type, query, expectedStatus = 200, timeout = 20_000) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type, query }),
    signal: AbortSignal.timeout(timeout),
  });
  assert.equal(response.status, expectedStatus);
  assert.equal(response.headers.get("cache-control"), "no-store");
  return response.json();
}

test("the portal uses the separate verification backend and PostgreSQL register", { timeout: 240_000 }, async (t) => {
  assert.ok(process.env.TEST_DATABASE_URL, "Set TEST_DATABASE_URL to a local PostgreSQL server with CREATE DATABASE access.");
  const admin = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL });
  await admin.connect();

  const databaseName = `aipq_test_${randomUUID().replaceAll("-", "")}`;
  const testUrl = new URL(process.env.TEST_DATABASE_URL);
  testUrl.pathname = `/${databaseName}`;
  const env = { ...process.env, DATABASE_URL: testUrl.href };
  const adminToken = randomBytes(32).toString("hex");
  const bootstrapPassword = randomBytes(24).toString("hex");
  let backend;
  let frontend;
  let databaseCreated = false;
  t.after(async () => {
    try {
      await stopServer(frontend);
      await stopServer(backend);
      if (databaseCreated) await admin.query(`DROP DATABASE "${databaseName}" WITH (FORCE)`);
    } finally {
      await admin.end();
    }
  });

  await admin.query(`CREATE DATABASE "${databaseName}"`);
  databaseCreated = true;
  const runDatabaseScript = (file, variables = {}) => run(process.execPath, [file], { env: { ...env, ...variables }, timeout: 45_000 });
  const migrate = (password = bootstrapPassword) => runDatabaseScript("db/migrate.mjs", {
    ADMIN_API_TOKEN: adminToken, ADMIN_BOOTSTRAP_PASSWORD: password,
  });
  const seedDemo = () => runDatabaseScript("db/seed-demo.mjs");
  await assert.rejects(migrate(""), /Set ADMIN_BOOTSTRAP_PASSWORD/);
  assert.match((await migrate()).stdout, /Applied 001_create_register\.sql, 002_mark_demo_records\.sql, 003_identifier_standard\.sql, 004_admin_accounts\.sql, 005_live_administration\.sql, 006_certificate_learner_details\.sql, 007_register_deletion\.sql, 008_user_roles\.sql, 009_programme_scales\.sql, 010_email_verification\.sql, 011_password_recovery\.sql, 012_session_password\.sql\./);
  assert.match((await migrate(randomBytes(24).toString("hex"))).stdout, /No pending migrations/);

  backend = spawn(process.execPath, ["--import", "./tests/mock-mail.mjs", "server.mjs"], {
    env: { ...env, PORT: "0", HOST: "127.0.0.1", ADMIN_API_TOKEN: adminToken },
    stdio: ["ignore", "pipe", "inherit", "ipc"],
    windowsHide: true,
  });
  const mail = new Map();
  backend.on("message", ({ email, code }) => mail.set(email, code));
  const backendPort = await listeningPort(backend, /listening on port (\d+)\./, "backend");
  const backendOrigin = `http://127.0.0.1:${backendPort}`;
  function adminRequest(resource, { token, method, body } = {}) {
    const headers = { "X-AIPQ-Admin-Token": adminToken };
    if (token) headers["X-AIPQ-Admin-Session"] = token;
    if (body) headers["Content-Type"] = "application/json";
    return fetch(`${backendOrigin}/api/admin/${resource}`, {
      method, headers, body: body && JSON.stringify(body), signal: AbortSignal.timeout(10_000),
    });
  }

  async function login(email, password, expectedStatus = 201) {
    let response = await adminRequest("session", { method: "POST", body: { email, password } });
    if (response.status === 202 && expectedStatus === 201) {
      const { challenge } = await response.json();
      response = await adminRequest("session", { method: "POST", body: { action: "verify", challenge, code: mail.get(email.toLowerCase()) } });
    }
    assert.equal(response.status, expectedStatus);
    return response;
  }
  const frontendEnv = { ...process.env, VERIFICATION_BACKEND_URL: backendOrigin };
  delete frontendEnv.DATABASE_URL;
  delete frontendEnv.TEST_DATABASE_URL;
  frontend = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", "0"],
    {
      cwd: new URL("../../", import.meta.url),
      env: frontendEnv,
      stdio: ["ignore", "pipe", "inherit"],
      windowsHide: true,
    },
  );
  const frontendPort = await listeningPort(frontend, /http:\/\/127\.0\.0\.1:(\d+)[\s\S]*Ready in/, "Next.js");
  const endpoint = `http://127.0.0.1:${frontendPort}/api/verification`;

  await t.test("serves the verification endpoint from the standalone backend", async () => {
    const { result } = await verify(`${backendOrigin}/api/verification`, "cert", certificateReference);
    assert.equal(result.id, certificateReference);
    assert.equal(result.record, undefined);
  });

  await t.test("returns a normal no-match result against the empty database", async () => {
    for (const [type, query] of [
      ["cert", certificateReference], ["centre", "Missing Centre"], ["member", "AIPQ/FDEMO/2026/01"],
    ]) {
      const { result } = await verify(endpoint, type, query, 200, 75_000);
      assert.equal(result.id, query);
      assert.equal(result.type, type);
      assert.equal(result.record, undefined);
      assert.equal(result.isDemo, undefined);
      assert.match(result.reference, /^VR-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
      assert.equal(new Date(result.checkedAt).toISOString(), result.checkedAt);
    }
  });

  await t.test("seeds every demo once and returns its demo status through the portal API", async () => {
    assert.match((await seedDemo()).stdout, /3 certificates, 3 centres, 4 memberships/);
    assert.match((await migrate()).stdout, /No pending migrations/);
    assert.match((await seedDemo()).stdout, /0 certificates, 0 centres, 0 memberships/);

    for (const [type, records] of [
      ["cert", certificates], ["centre", centres], ["member", members],
    ]) {
      for (const [id, record] of Object.entries(records)) {
        const { result } = await verify(endpoint, type, id);
        assert.equal(result.id, id);
        assert.equal(result.type, type);
        assert.equal(result.isDemo, true);
        assert.deepEqual(result.record, record);
      }
    }
  });

  await t.test("protects live admin reads and excludes demo records", async () => {
    const { token } = await (await login(adminEmail, bootstrapPassword)).json();
    async function read(resource, expectedStatus = 200) {
      const response = await adminRequest(resource, { token });
      assert.equal(response.status, expectedStatus);
      assert.equal(response.headers.get("cache-control"), "no-store");
      return response.json();
    }

    const reference = new URLSearchParams({ reference: certificateReference });
    assert.equal((await fetch(`${backendOrigin}/api/admin/certificates`)).status, 404);
    assert.equal((await adminRequest("certificates")).status, 401);
    assert.deepEqual(await read("certificates"), { records: [], total: 0, page: 1, limit: 20 });
    await read(`certificates?${reference}`, 404);
    await read("memberships?status=revoked", 400);
    assert.equal((await fetch(`${backendOrigin}/api/admin/certificates`, {
      method: "POST", headers: { "X-AIPQ-Admin-Token": adminToken },
    })).status, 405);

    const connection = new pg.Client({ connectionString: testUrl.href });
    await connection.connect();
    try {
      await connection.query("UPDATE aipq.certificates SET is_demo = false WHERE reference_number = $1", [certificateReference]);
      const page = await read("certificates?q=DEMO1&status=valid&limit=1");
      assert.equal(page.total, 1);
      assert.equal(page.records[0].reference, certificateReference);
      assert.deepEqual((await read("certificates?page=2&limit=1")).records, []);
      assert.deepEqual((await read(`certificates?${reference}`)).record.record, certificates[certificateReference]);
      assert.deepEqual((await read("overview")).totals, { certificates: { valid: 1 }, centres: {}, memberships: {} });
      assert.deepEqual((await read("search?q=Diploma+in+Business+Administration")).results.map(({ register }) => register), ["certificates", "programmes"]);
      assert.ok((await read("programmes")).records.some(({ reference }) => reference === certificates[certificateReference].progCode));
    } finally {
      await connection.query("UPDATE aipq.certificates SET is_demo = true WHERE reference_number = $1", [certificateReference]);
      await connection.end();
    }
  });

  await t.test("bootstraps the administrator and restricts account management to that account", async () => {
    const staffEmail = "staff@example.com";
    const staffPassword = randomBytes(24).toString("hex");
    const { token } = await (await login(adminEmail.toUpperCase(), bootstrapPassword)).json();
    const { users: [initialUser, ...otherUsers] } = await (await adminRequest("users", { token })).json();
    assert.deepEqual(otherUsers, []);
    assert.equal(initialUser.email, adminEmail);
    assert.equal(initialUser.role, "admin");
    assert.equal(initialUser.active, true);
    assert.ok(Date.parse(initialUser.lastSignIn));
    const body = { email: "Staff@Example.com", password: staffPassword, role: "staff" };
    const responses = await Promise.all([
      adminRequest("users", { token, method: "POST", body }),
      adminRequest("users", { token, method: "POST", body: { ...body, email: staffEmail } }),
    ]);
    assert.deepEqual(responses.map(({ status }) => status).sort(), [201, 409]);
    const created = responses.find(({ status }) => status === 201);
    assert.deepEqual(await created.json(), { user: { email: staffEmail, role: "staff" } });

    const { token: staffToken } = await (await login(staffEmail, staffPassword)).json();
    assert.equal((await adminRequest("overview", { token: staffToken })).status, 200);
    assert.equal((await adminRequest("users", { token: staffToken })).status, 403);
    assert.equal((await adminRequest("users", { token: staffToken, method: "POST", body })).status, 403);
    assert.equal((await adminRequest("users", { method: "POST", body })).status, 401);
    for (const resource of ["audit", "manage?register=certificates", "certificates?export=1", "dashboard"]) {
      assert.equal((await adminRequest(resource, { token: staffToken })).status, 403);
    }
    for (const resource of ["manage", "import"]) {
      assert.equal((await adminRequest(resource, { token: staffToken, method: "POST", body: {} })).status, 403);
    }
    assert.equal((await adminRequest("users", { token, method: "PATCH", body: { email: adminEmail, active: false } })).status, 409);
    assert.equal((await adminRequest("users", { token, method: "PATCH", body: { email: staffEmail, active: false } })).status, 200);
    assert.equal((await adminRequest("overview", { token: staffToken })).status, 401);
    await login(staffEmail, staffPassword, 401);
    assert.equal((await adminRequest("users", { token, method: "PATCH", body: { email: staffEmail, active: true } })).status, 200);
    const { token: newStaffToken } = await (await login(staffEmail, staffPassword)).json();
    assert.equal((await adminRequest("overview", { token: staffToken })).status, 401);
    assert.equal((await adminRequest("session", { token: newStaffToken, method: "DELETE" })).status, 204);
    assert.equal((await adminRequest("overview", { token: newStaffToken })).status, 401);

    const connection = new pg.Client({ connectionString: testUrl.href });
    await connection.connect();
    try {
      const { rowCount } = await connection.query("SELECT 1 FROM aipq.admin_users WHERE password_hash = ANY($1::text[])", [
        [bootstrapPassword, staffPassword],
      ]);
      assert.equal(rowCount, 0);
      await connection.query("UPDATE aipq.admin_sessions SET expires_at = now() - interval '1 second'");
      assert.equal((await adminRequest("session", { token })).status, 401);
    } finally {
      await connection.end();
    }
  });

  await t.test("returns generic login errors and throttles repeated attempts", async () => {
    const wrong = randomBytes(24).toString("hex");
    const invalid = await (await login("unknown@example.com", wrong, 401)).json();
    assert.deepEqual(await (await login(adminEmail, wrong, 401)).json(), invalid);
    for (let attempt = 1; attempt < 10; attempt++) {
      await (await login("UNKNOWN@example.com", wrong, 401)).body?.cancel();
    }
    assert.equal((await login("unknown@example.com", wrong, 429)).headers.get("retry-after"), "900");
  });

  await t.test("normalizes references and resolves centre names consistently", async () => {
    const cert = await verify(endpoint, "cert", "  aipq / demo1 / 2024 / 01 ");
    assert.equal(cert.result.id, certificateReference);
    const member = await verify(endpoint, "member", " aipq / ademo / 2024 / 02 ");
    assert.equal(member.result.id, "AIPQ/ADEMO/2024/02");
    assert.equal(member.result.record.title, "");
    assert.equal(member.result.record.post, "");
    const centre = await verify(endpoint, "centre", "  pACifiC   inSTitute ");
    assert.equal(centre.result.id, "AIPQ/CTR/US/00117");
    const ambiguousCentre = await verify(endpoint, "centre", "a");
    assert.equal(ambiguousCentre.result.id, "AIPQ/CTR/US/00043");
    const wildcard = await verify(endpoint, "centre", "%");
    assert.equal(wildcard.result.record, undefined);
  });

  await t.test("downloads an A4 verification letter through the portal API", async () => {
    const headers = { "Content-Type": "application/json", Accept: "application/pdf" };
    const response = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify({ type: "cert", query: certificateReference }),
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "application/pdf");
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.match(response.headers.get("content-disposition"), /^attachment; filename="AIPQ-Verification-Letter-VR-[A-Z2-9]{4}-[A-Z2-9]{4}\.pdf"$/);
    const letter = await PDFDocument.load(await response.arrayBuffer());
    assert.equal(letter.getTitle(), "AIPQ Credential Verification Letter");
    assert.equal(letter.getPageCount(), 1);
    const { width, height } = letter.getPage(0).getSize();
    assert.equal(Math.round(width), 595);
    assert.equal(Math.round(height), 842);

    const invalid = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify({ type: "cert", query: "invalid certificate reference" }),
    });
    assert.equal(invalid.status, 400);
    assert.match(invalid.headers.get("content-type"), /application\/json/);
  });

  await t.test("fits 15 transcript subjects on one page and paginates 20 subjects", async () => {
    const fixtureSubjectCount = certificates[certificateReference].subjects.length;
    const client = new pg.Client({ connectionString: testUrl.href });
    await client.connect();
    try {
      let firstNewSubject = fixtureSubjectCount + 1;
      for (const [subjectCount, pageCount] of [[15, 1], [20, 2]]) {
        await client.query(
          `INSERT INTO aipq.transcript_subjects
            (certificate_reference, display_order, subject_code, subject_name, grade, credits)
            SELECT $1, position, 'QA-' || position, 'Transcript subject ' || position, 'Merit', 20
            FROM generate_series($2::integer, $3::integer) AS subject(position)`,
          [certificateReference, firstNewSubject, subjectCount],
        );
        firstNewSubject = subjectCount + 1;

        const response = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/pdf" },
          body: JSON.stringify({ type: "cert", query: certificateReference }),
        });
        assert.equal(response.status, 200);
        const letter = await PDFDocument.load(await response.arrayBuffer());
        assert.equal(letter.getPageCount(), pageCount);
      }
    } finally {
      await client.query(
        "DELETE FROM aipq.transcript_subjects WHERE certificate_reference = $1 AND display_order > $2",
        [certificateReference, fixtureSubjectCount],
      ).finally(() => client.end());
    }
  });

  await t.test("preserves existing IDs and prioritizes real centre names", async () => {
    const client = new pg.Client({ connectionString: testUrl.href });
    await client.connect();
    try {
      await client.query(
        "UPDATE aipq.certificates SET is_demo = false, qualification_name = 'Existing qualification' WHERE reference_number = $1",
        [certificateReference],
      );
      await client.query(
        "DELETE FROM aipq.transcript_subjects WHERE certificate_reference = $1",
        [certificateReference],
      );
      await client.query(
        "UPDATE aipq.learning_centres SET is_demo = false, name = 'Existing Atlantic Professional College' WHERE approval_id = $1",
        ["AIPQ/CTR/US/00117"],
      );
      await client.query(
        "UPDATE aipq.memberships SET is_demo = false, name = 'Existing member' WHERE membership_number = $1",
        ["AIPQ/FDEMO/2019/01"],
      );
    } finally {
      await client.end();
    }

    assert.match((await seedDemo()).stdout, /0 certificates, 0 centres, 0 memberships/);
    const cert = await verify(endpoint, "cert", certificateReference);
    assert.equal(cert.result.record.progName, "Existing qualification");
    assert.deepEqual(cert.result.record.subjects, []);
    assert.equal(cert.result.isDemo, undefined);
    const centre = await verify(endpoint, "centre", "Atlantic Professional College");
    assert.equal(centre.result.id, "AIPQ/CTR/US/00117");
    assert.equal(centre.result.record.name, "Existing Atlantic Professional College");
    assert.equal(centre.result.isDemo, undefined);
    const demoCentre = await verify(endpoint, "centre", "AIPQ/CTR/US/00043");
    assert.equal(demoCentre.result.isDemo, true);
    const member = await verify(endpoint, "member", "AIPQ/FDEMO/2019/01");
    assert.equal(member.result.record.name, "Existing member");
    assert.equal(member.result.isDemo, undefined);
  });

  await t.test("manages live registers, imports and exports, and verifies the audit chain", async () => {
    const { token } = await (await login(adminEmail, bootstrapPassword)).json();
    async function post(resource, body, status = 201) {
      const response = await adminRequest(resource, { token, body, method: "POST" });
      const result = await response.json();
      assert.equal(response.status, status, JSON.stringify(result));
      return result;
    }
    async function get(resource) {
      const response = await adminRequest(resource, { token });
      assert.equal(response.status, 200, resource);
      return response.json();
    }
    const readEditor = async (register, reference) => (await get(`manage?${new URLSearchParams({ register, reference })}`)).record;
    const programme = {
      register: "programmes", action: "create", code: "TADMIN", name: "Test Administration", level: "Level 4",
      grades: ["A", "B"], subjects: [{ code: "SUB1", name: "Original Subject", credits: 15 }],
    };
    await post("manage", programme);
    const centreData = {
      register: "centres", action: "create", name: "Integration Centre", country: "US", location: "Boston, MA",
      registrar: "INTEG", date: "2020-01-01", validThrough: "2038-01-01", scope: [programme.code],
    };
    const { reference: centre } = await post("manage", centreData);
    assert.match(centre, /^AIPQ\/CTR\/US\/\d{5}$/);
    const centreRecord = await readEditor("centres", centre);
    await post("manage", { ...centreData, action: "edit", reference: centre, version: centreRecord.version, location: "Boston, Massachusetts" }, 200);
    assert.equal((await verify(endpoint, "centre", centre)).result.record.loc, "Boston, Massachusetts");
    const cert = {
      register: "certificates", action: "create", name: "Test Learner", programme: programme.code, centre,
      registrar: "INTEG", date: "2026-09-14", grades: ["A"],
    };
    const passport = "X12345678";
    const dateOfBirth = "2000-02-29";
    await post("manage", { ...cert, dateOfBirth: "2001-02-29" }, 400);
    await post("manage", { ...cert, dateOfBirth: "2026-09-15" }, 400);
    const created = await Promise.all([
      post("manage", { ...cert, dateOfBirth, passport }),
      post("manage", { ...cert, name: "Second Learner", maskedIdentity: "X****123" }),
    ]);
    const [{ reference }, { reference: replacement }] = created;
    assert.notEqual(reference, replacement);
    assert.match(reference, /^AIPQ\/TADMIN\/2026\/\d+$/);
    const before = (await verify(endpoint, "cert", reference)).result;
    assert.match(before.record.learnerRef, /^AIPQ\/INTEG\/TADMIN\/2026\/\d+$/);
    assert.equal(before.record.subjects[0].name, "Original Subject");
    assert.equal(before.record.passport, "••••5678");
    assert.ok(!JSON.stringify(before).includes(passport) && !JSON.stringify(before).includes(dateOfBirth));
    const [listed] = (await get(`certificates?${new URLSearchParams({ q: before.record.learnerRef })}`)).records;
    assert.equal(listed.learnerReference, before.record.learnerRef);
    assert.equal(listed.centreName, centreData.name);
    assert.equal(listed.registrar, "INTEG");
    assert.equal(listed.dateOfBirth, dateOfBirth);
    assert.equal(listed.passport, passport);
    const search = await get("search?q=Test+Learner");
    assert.ok(search.results.some((entry) => entry.reference === reference));
    assert.ok(!JSON.stringify(search).includes(passport) && !JSON.stringify(search).includes(dateOfBirth));

    const { version } = await readEditor("programmes", programme.code);
    await post("manage", { ...programme, action: "edit", reference: programme.code, version,
      subjects: [{ code: "SUB2", name: "Revised Subject", credits: 20 }], grades: ["C"] }, 200);
    const oldCert = await readEditor("certificates", reference);
    assert.equal(oldCert.dateOfBirth, dateOfBirth);
    assert.equal(oldCert.passport, passport);
    await post("manage", { ...cert, action: "edit", reference, version: oldCert.version, grades: ["B"] }, 200);
    await post("manage", { ...cert, action: "edit", reference, version: oldCert.version, grades: ["B"] }, 409);
    assert.deepEqual((await verify(endpoint, "cert", reference)).result.record.subjects,
      [{ code: "SUB1", name: "Original Subject", grade: "B", credits: 15 }]);
    const editedCert = await readEditor("certificates", reference);
    assert.equal(editedCert.dateOfBirth, dateOfBirth);
    assert.equal(editedCert.passport, passport);

    const qr = new URL("/qr", endpoint);
    qr.searchParams.set("ref", reference);
    const statusChange = async (register, reference, status, fields = {}, expected = 200) => {
      const { version } = await readEditor(register, reference);
      return post("manage", { register, action: "status", reference, version, status, reason: "Integration test",
        confirmed: true, ...fields }, expected);
    };
    await statusChange("certificates", reference, "revoked", { confirmed: false }, 400);
    await statusChange("certificates", reference, "revoked");
    assert.equal((await verify(endpoint, "cert", reference)).result.record.status, "revoked");
    assert.match(await (await fetch(qr)).text(), /Revoked certificate/);
    await statusChange("certificates", reference, "superseded", { replacement: reference }, 400);
    await statusChange("certificates", reference, "superseded", { replacement });
    assert.equal((await verify(endpoint, "cert", reference)).result.record.supersededBy, replacement);
    await statusChange("certificates", reference, "valid");
    assert.match(await (await fetch(qr)).text(), /Valid certificate/);
    await statusChange("centres", centre, "suspended");
    await post("manage", { ...cert, grades: ["C"] }, 400);
    await statusChange("centres", centre, "approved");

    await post("manage", { register: "memberships", action: "level", name: "Test Fellow", designation: "FTST" });
    const membership = {
      register: "memberships", action: "create", name: "Integration Member", level: "Test Fellow", payment: "due",
      admission: "programme", programme: programme.code, centre, credential: reference, date: "2026-09-14", expires: "2027-09-14",
    };
    const { reference: member } = await post("manage", membership);
    assert.match(member, /^AIPQ\/FTST\/2026\/\d+$/);
    const memberRecord = await readEditor("memberships", member);
    await post("manage", { ...membership, action: "edit", reference: member, version: memberRecord.version, title: "Test Fellow Designation" }, 200);
    assert.equal((await verify(endpoint, "member", member)).result.record.title, "Test Fellow Designation");
    await statusChange("memberships", member, "inactive");
    await statusChange("memberships", member, "active");
    await post("manage", { register: "memberships", action: "level-edit", originalLevel: "Test Fellow", name: "Test Fellow Level", designation: "FTST" }, 200);
    assert.equal((await get("memberships?level=Test+Fellow+Level&admission=programme&payment=outstanding")).total, 1);

    const importRow = { ...cert, name: "CSV Learner", grades: ["C"] };
    const rows = [importRow, importRow, { ...importRow, grades: ["D"] }, { reference }];
    const { results: preview } = await post("import", { action: "preview", rows }, 200);
    assert.deepEqual(preview.map(({ status }) => status), ["ready", "duplicate", "error", "duplicate"]);
    const { results: committed } = await post("import", { action: "commit", confirmed: true, rows }, 200);
    assert.deepEqual(committed.map(({ status }) => status), ["imported", "duplicate", "error", "duplicate"]);
    const { results: retried } = await post("import", { action: "commit", confirmed: true, rows }, 200);
    assert.deepEqual(retried.map(({ status }) => status), ["duplicate", "duplicate", "error", "duplicate"]);
    const filter = new URLSearchParams({ programme: programme.code, level: "Level 4", centre, month: "2026-09", status: "valid" });
    assert.equal((await get(`certificates?${filter}`)).total, 3);
    const exported = await adminRequest(`certificates?export=1&${filter}`, { token });
    assert.match(exported.headers.get("content-type"), /^text\/csv/);
    const csv = await exported.text();
    assert.equal(csv.trim().split("\r\n").length, 4);
    assert.ok(!csv.includes(passport) && !csv.includes(dateOfBirth));
    for (const register of ["centres", "memberships", "audit"]) {
      const csv = await adminRequest(`${register}?export=1`, { token });
      assert.equal(csv.status, 200);
      assert.match(csv.headers.get("content-type"), /^text\/csv/);
      await csv.body?.cancel();
    }
    const detail = await get(`audit?${new URLSearchParams({ register: "certificates", target: reference })}`);
    assert.equal(detail.entries.filter(({ event }) => event.action === "Status changed").length, 3);
    assert.equal((await get("audit?check=1")).valid, true);
    const dash = await get("dashboard");
    assert.ok(dash.programmes.some(({ code, total }) => code === programme.code && total === 3));
    assert.equal(dash.period, "6m");
    assert.equal(dash.issuanceTrend.length, 6);
    assert.ok(dash.totalCertificates >= 3);
    assert.ok(dash.activeCentres >= 1);
    assert.equal(typeof dash.overdueApprovals, "number");
    assert.ok(Array.isArray(dash.recentActivity) && dash.recentActivity.length > 0);
    assert.equal((await get("dashboard?period=3m")).issuanceTrend.length, 3);
    assert.equal((await get("dashboard?period=12m")).issuanceTrend.length, 12);
    assert.ok((await get("dashboard?period=all")).issuanceTrend.length >= 1);
    assert.equal((await adminRequest("dashboard?period=invalid", { token })).status, 400);
    assert.equal((await get(`centres?${new URLSearchParams({ q: centre, renewals: "overdue" })}`)).total, 0);

    for (const [code, count] of Object.entries({ CPSLS: 5, CPIR: 6, CPQS: 5, CPOHS: 6, CPSM: 5 })) {
      const seeded = await readEditor("programmes", code);
      assert.equal(seeded.level, "Certified");
      assert.deepEqual(seeded.grades, ["Pass"]);
      assert.equal(seeded.subjects.length, count);
      assert.ok(seeded.subjects.every(({ credits }) => credits === null));
    }
    const mixed = {
      ...programme, action: "edit", reference: programme.code, level: "Certified",
      version: (await readEditor("programmes", programme.code)).version,
      gradeScales: [{ name: "Letters", grades: ["A", "B"] }, { name: "Practical", grades: ["Pass"] }],
      subjects: [{ code: "S1", name: "Theory", credits: 5, scale: 0 }, { code: "S2", name: "Lab", credits: null, scale: 1 }],
    };
    await post("manage", { ...mixed, gradeScales: mixed.gradeScales.slice(0, 1) }, 400);
    await post("manage", mixed, 200);
    await post("manage", { ...cert, grades: ["Pass", "A"] }, 400);
    const issued = await post("manage", { ...cert, grades: ["A", "Pass"] });
    const snapshot = await readEditor("certificates", issued.reference);
    assert.equal(snapshot.subjects[1].credits, null);
    assert.deepEqual(snapshot.subjects[1].allowedGrades, ["Pass"]);
    await post("manage", { ...cert, action: "edit", reference: issued.reference, version: snapshot.version, grades: ["A", "B"] }, 400);

    const custom = {
      ...mixed, version: (await readEditor("programmes", programme.code)).version,
      gradeScales: undefined, grades: ["Pass", "Fail"],
      subjects: [{ code: "S1", name: "Theory", credits: null, defaultGrade: "Pass" }],
    };
    await post("manage", { ...custom, grades: ["Fail"] }, 400);
    await post("manage", custom, 200);
    const saved = await readEditor("programmes", programme.code);
    assert.deepEqual(saved.grades, ["Pass", "Fail"]);
    assert.equal(saved.subjects[0].defaultGrade, "Pass");
    await post("manage", { ...cert, grades: ["Fail"] });

    const connection = new pg.Client({ connectionString: testUrl.href });
    await connection.connect();
    try {
      await assert.rejects(connection.query("UPDATE aipq.admin_audit SET event = '{}' WHERE sequence = 1"), /append-only/);
      await connection.query("ALTER TABLE aipq.admin_audit DISABLE TRIGGER audit_append_only");
      await connection.query("UPDATE aipq.admin_audit SET event = event || '{\"tampered\":true}'::jsonb WHERE sequence = 1");
      await connection.query("ALTER TABLE aipq.admin_audit ENABLE TRIGGER audit_append_only");
      assert.deepEqual(await get("audit?check=1").then(({ valid, firstError }) => ({ valid, firstError })), { valid: false, firstError: "1" });
    } finally {
      await connection.end();
    }
  });

  await t.test("distinguishes invalid input from a database outage", async () => {
    assert.match((await verify(endpoint, "cert", "invalid", 400)).error, /Use the format/);
    assert.match((await verify(endpoint, "member", "  ", 400)).error, /Please enter a membership number/);
    assert.match((await verify(endpoint, "invalid", "query", 400)).error, /valid verification type/);
    assert.match((await verify(endpoint, "centre", "a".repeat(121), 400)).error, /valid reference or name/);
    assert.match((await verify(endpoint, "centre", "a".repeat(5000), 413)).error, /too large/);

    await admin.query(`ALTER DATABASE "${databaseName}" ALLOW_CONNECTIONS false`);
    await admin.query(
      "SELECT pg_terminate_backend(pid, 5000) FROM pg_stat_activity WHERE datname = $1",
      [databaseName],
    );
    const response = await verify(endpoint, "cert", certificateReference, 503);
    assert.deepEqual(response, { error: "Verification is temporarily unavailable. Please try again shortly." });
  });

  await t.test("reports a temporary outage when the backend itself is down", async () => {
    await stopServer(backend);
    const response = await verify(endpoint, "cert", certificateReference, 503);
    assert.deepEqual(response, { error: "Verification is temporarily unavailable. Please try again shortly." });
  });
});
