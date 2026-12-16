const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { parseHostRuns, readBackupHistory } = require("../lib/backup-history");

const line = (id, status, phase, at, size = 0) => [id, status, phase, at, size].join("\t") + "\n";
const start = "20261216-071501";
const finish = "2026-12-16T11:41:52Z";
const success = line(start, "completed", "verified", finish, 16219157626);

test("one full run across phases, exact UTC times and byte count, retained history after rotation", () => {
  const log = line(start, "running", "dump", "2026-12-16T07:15:01Z")
    + line(start, "running", "validation", "2026-12-16T11:25:35Z")
    + line(start, "running", "checksum", "2026-12-16T11:38:44Z") + success;
  const [run] = parseHostRuns(log);
  assert.equal(parseHostRuns(log).length, 1);
  assert.equal(run.startedAt, "2026-12-16T07:15:01Z");
  assert.equal(run.finishedAt, finish);
  assert.equal(run.bytes, 16219157626);
  assert.equal(run.status, "completed");
  assert.equal(parseHostRuns(log + line(start, "removed", "retention", "2026-12-20T12:00:00Z"))[0].removed, true);
  assert.equal(parseHostRuns(line(start, "completed", "legacy", finish))[0].detail.includes("SHA"), false);
});

test("stale, active, interrupted, failed and skipped runs have separate outcomes", () => {
  const log = line(start, "running", "validation", finish);
  const running = parseHostRuns(log, Date.parse(finish))[0];
  assert.equal(running.status, "running");
  assert.equal(running.finishedAt, null);
  assert.equal(parseHostRuns(log, Date.parse(finish) + 86401000)[0].status, "unknown");
  assert.equal(parseHostRuns(log + line(start, "interrupted", "cleanup", finish))[0].status, "interrupted");
  assert.equal(parseHostRuns(log + line(start, "failed", "validation", finish))[0].status, "failed");
  assert.match(parseHostRuns(line(start, "skipped", "disk", finish))[0].detail, /disk/);
  assert.match(parseHostRuns(line(start, "skipped", "lock", finish))[0].detail, /running/);
  assert.deepEqual(parseHostRuns(line(start, "failed", "private log", finish) + line(start, "constructor", "toString", finish)
    + line("../../secret", "completed", "verified", finish)), []);
});

test("combined history is bounded, excludes partial lines and never forwards private job fields", async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "dataplus-history-"));
  const file = path.join(dir, "runs.tsv");
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await fs.writeFile(file, "x".repeat(135000) + "\n" + success + line(start, "failed", "dump", finish).trimEnd());
  const readJobs = async () => [{
    job_id: "job-42", job_number: 42, status: "success", created_at: "2026-12-17T07:15:00Z",
    ended_at: "2026-12-17T07:16:33Z", include_source_catalog: "true", processed_rows: 310,
    output_path: "/private/database", message: "private log", raw: { token: "private token" },
  }];
  const result = await readBackupHistory({ file, readJobs });
  assert.deepEqual(result.runs.map(run => run.source), ["job", "database"]);
  assert.deepEqual(result.warnings, []);
  assert.equal(result.runs[0].jobNumber, 42);
  assert.equal(result.runs[1].status, "completed");
  assert.doesNotMatch(JSON.stringify(result), /private/);
  const jobsUnavailable = await readBackupHistory({ file, readJobs: async () => { throw Error("private"); } });
  assert.equal(jobsUnavailable.runs.length, 1);
  assert.equal(jobsUnavailable.warnings.length, 1);
  assert.doesNotMatch(JSON.stringify(jobsUnavailable), /private/);
  const noHost = await readBackupHistory({ file: path.join(dir, "missing"), readJobs });
  assert.equal(noHost.runs[0].source, "job");
  assert.equal(noHost.warnings.length, 1);
  const manyJobs = await readBackupHistory({ file, readJobs: async () => Array(60).fill((await readJobs())[0]) });
  assert.equal(manyJobs.runs.length, 50);
});
