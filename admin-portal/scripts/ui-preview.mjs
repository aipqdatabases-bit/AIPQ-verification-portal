import { execFile, spawn } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { createRequire } from "node:module";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { appendAudit } from "../../backend/admin-data.mjs";

const require = createRequire(import.meta.url);
const run = promisify(execFile);
const backendDirectory = fileURLToPath(new URL("../../backend/", import.meta.url));
const host = "127.0.0.1";
const port = Number(process.env.AIPQ_UI_PREVIEW_PORT || 3002);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("Choose a preview port between 1024 and 65535.");
const user = "aipqdatabases@gmail.com";
const serviceToken = randomBytes(32).toString("hex");
const session = randomBytes(32).toString("hex");
const children = new Set();

function start(args, options) {
  const child = spawn(process.execPath, args, options);
  children.add(child);
  const exited = once(child, "exit");
  child.once("close", () => children.delete(child));
  return { child, exited };
}

function stopChildren() {
  for (const child of children) {
    if (child.exitCode === null && child.signalCode === null) child.kill();
  }
}

async function backendPort({ child, exited }) {
  const lines = createInterface({ input: child.stdout });
  return Promise.race([
    (async () => {
      for await (const line of lines) {
        console.log(line);
        const match = line.match(/Verification backend listening on port (\d+)\./);
        if (match) return Number(match[1]);
      }
      throw new Error("The preview backend did not start.");
    })(),
    exited.then(() => { throw new Error("The preview backend exited during startup."); }),
  ]);
}

async function seedPreview(db) {
  // Sample records use the live schema so the standard admin API can read and edit them.
  await db.exec(`
    UPDATE aipq.learning_centres SET is_demo = false;
    UPDATE aipq.memberships SET is_demo = false;
    UPDATE aipq.certificates SET is_demo = false, qualification_code = reference_program_id;

    UPDATE aipq.certificates AS certificate SET centre_id = centre.approval_id
    FROM aipq.learning_centres AS centre
    WHERE starts_with(certificate.delivery_centre, centre.name || ' —');

    INSERT INTO aipq.programmes (code, name, level, subjects, grades)
    SELECT DISTINCT ON (certificate.qualification_code) certificate.qualification_code,
      certificate.qualification_name, certificate.qualification_level,
      (SELECT jsonb_agg(jsonb_build_object('code', subject_code, 'name', subject_name, 'credits', credits) ORDER BY display_order)
        FROM aipq.transcript_subjects WHERE certificate_reference = certificate.reference_number),
      ARRAY['Distinction', 'Merit', 'Pass']
    FROM aipq.certificates AS certificate
    ORDER BY certificate.qualification_code, certificate.issue_date DESC, certificate.reference_number;

    UPDATE aipq.certificates SET transcript_grade_scale = ARRAY['Distinction', 'Merit', 'Pass'];
    UPDATE aipq.learning_centres AS centre SET delivery_scope = delivery_scope || ARRAY(
      SELECT DISTINCT qualification_code FROM aipq.certificates WHERE centre_id = centre.approval_id
    );
  `);
  await db.query(`
    INSERT INTO aipq.admin_users (id, email, role, password_hash)
    VALUES ($1, 'preview.staff@example.com', 'staff', 'preview')
  `, [randomUUID()]);
  await db.query(`
    INSERT INTO aipq.admin_sessions (token_hash, user_id, expires_at)
    SELECT decode($1, 'hex'), id, 'infinity' FROM aipq.admin_users WHERE email = $2
  `, [createHash("sha256").update(session).digest("hex"), user]);
  await appendAudit(db, user, "certificates", "Record created", "AIPQ/DEMO1/2024/01");
}

async function main() {
  console.log("Starting an isolated admin preview with sample records.");
  const db = await PGlite.create();
  const socket = new PGLiteSocketServer({ db, host, port: 0, maxConnections: 8 });
  let socketStarted = false;
  const shutdown = new AbortController();
  const interrupt = () => {
    shutdown.abort();
    stopChildren();
  };
  process.on("SIGINT", interrupt);
  process.on("SIGTERM", interrupt);
  try {
    await socket.start();
    socketStarted = true;
    const env = {
      ...process.env,
      // Always replace any database or backend configured in the shell or .env files.
      DATABASE_URL: `postgresql://postgres@${socket.getServerConn()}/postgres?sslmode=disable`,
      ADMIN_API_TOKEN: serviceToken,
      ADMIN_BOOTSTRAP_PASSWORD: randomBytes(32).toString("hex"),
      HOST: host,
      PORT: "0",
    };
    const setup = { cwd: backendDirectory, env, timeout: 60_000, signal: shutdown.signal };
    await run(process.execPath, ["db/migrate.mjs"], setup);
    await run(process.execPath, ["db/seed-demo.mjs"], setup);
    await seedPreview(db);
    shutdown.signal.throwIfAborted();

    const backend = start(["server.mjs"], { cwd: backendDirectory, env, stdio: ["ignore", "pipe", "inherit"] });
    const apiPort = await backendPort(backend);
    const frontend = start([
      require.resolve("next/dist/bin/next"), "dev", "--hostname", host, "--port", String(port),
    ], {
      stdio: "inherit",
      env: {
        ...process.env,
        NODE_ENV: "development",
        AIPQ_UI_PREVIEW: "true",
        AIPQ_UI_PREVIEW_SESSION: session,
        ADMIN_DEMO_MODE: "false",
        ADMIN_ACCESS_ORIGIN: `http://${host}:${port}`,
        ADMIN_API_URL: `http://${host}:${apiPort}`,
        ADMIN_API_TOKEN: serviceToken,
        VERIFICATION_PORTAL_URL: `http://${host}:3000`,
      },
    });
    process.exitCode = await Promise.race([
      frontend.exited.then(([code]) => code ?? 0),
      backend.exited.then(([code, signal]) => signal ? 0 : code || 1),
    ]);
  } catch (error) {
    if (!shutdown.signal.aborted) throw error;
  } finally {
    const closed = [...children].map((child) => once(child, "close"));
    stopChildren();
    await Promise.allSettled(closed);
    try {
      if (socketStarted) await socket.stop();
    } finally {
      await db.close();
      process.off("SIGINT", interrupt);
      process.off("SIGTERM", interrupt);
    }
  }
}

try {
  await main();
} catch (error) {
  console.error(error.stderr?.trim() || error.message);
  process.exitCode = 1;
}
