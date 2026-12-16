const fs = require("node:fs/promises");
const path = require("node:path");

const EVENTS_FILE = path.join(__dirname, "..", "backups", "history", "runs.tsv");
const MAX_EVENT_BYTES = 128 * 1024;
const messages = {
  running: {
    dump: "Exporting the database",
    validation: "Checking the full archive",
    checksum: "Calculating SHA-256",
  },
  completed: {
    verified: "Archive checked and SHA-256 saved",
    legacy: "Archive created before full validation was added",
  },
  skipped: { disk: "Insufficient free disk space", lock: "Deployment or backup already running" },
  interrupted: { cleanup: "Interrupted export. Temporary files cleaned up." },
  failed: {
    dump: "Database export failed",
    validation: "Archive validation failed",
    checksum: "Checksum creation failed",
    publishing: "Could not save the final archive",
    retention: "Archive saved, but retention cleanup failed",
    terminated: "Database connection terminated during export",
    disk: "Disk full during export",
  },
};

function parseHostRuns(text, now = Date.now()) {
  const runs = new Map();
  for (const line of text.split(/\r?\n/)) {
    const [stamp, status, phase, time, size] = line.split("\t");
    if (!/^\d{8}-\d{6}$/.test(stamp)) continue;
    if (status === "removed" && phase === "retention") {
      const run = runs.get(stamp);
      if (run?.status === "completed") run.removed = true;
      continue;
    }
    if (!Object.hasOwn(messages, status) || !Object.hasOwn(messages[status], phase)) continue;
    const startedAt = stamp.replace(/^(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)$/, "$1-$2-$3T$4:$5:$6Z");
    if (!Number.isFinite(Date.parse(startedAt)) || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(time) || !Number.isFinite(Date.parse(time))) continue;
    const stale = status === "running" && now - Date.parse(time) > 24 * 3600_000;
    runs.set(stamp, {
      id: stamp, source: "database", startedAt,
      status: stale ? "unknown" : status,
      finishedAt: ["running", "interrupted", "skipped"].includes(status) ? null : time,
      bytes: status === "completed" && Number.isSafeInteger(+size) && +size > 0 ? +size : null,
      detail: stale ? "No progress reported in 24 hours" : messages[status][phase],
    });
  }
  return Array.from(runs.values());
}

// The host publishes only these small events. Never open an archive or parse
// the raw PostgreSQL log in a web request.
async function readHostRuns(file) {
  const handle = await fs.open(file, "r");
  try {
    const { size } = await handle.stat();
    const length = Math.min(size, MAX_EVENT_BYTES);
    const buffer = Buffer.alloc(length);
    const { bytesRead } = await handle.read(buffer, 0, length, size - length);
    const text = buffer.toString("utf8", 0, bytesRead);
    return parseHostRuns(text.slice(0, text.lastIndexOf("\n") + 1));
  } finally {
    await handle.close();
  }
}

function appRun(row) {
  const state = String(row.status || "").toLowerCase();
  const status = ["success", "done", "ok", "completed"].includes(state) ? "completed"
    : ["cancelled", "canceled", "stopped"].includes(state) ? "stopped"
    : ["queued", "running", "failed", "warning"].includes(state) ? state : "unknown";
  const scope = row.include_source_catalog === "true" ? "Including source catalog" : "Operational tables";
  const rows = Number(row.processed_rows);
  return {
    id: String(row.job_id), source: "job", jobNumber: Number(row.job_number) || null, status,
    startedAt: row.started_at || row.created_at, finishedAt: row.ended_at || null, bytes: null,
    detail: ["failed", "warning", "stopped"].includes(status) ? "See job details for the recorded outcome"
      : rows > 0 ? scope + " · " + rows.toLocaleString("en-US") + " rows" : scope,
  };
}

async function readBackupHistory({ readJobs, file = EVENTS_FILE }) {
  const [host, jobs] = await Promise.allSettled([readHostRuns(file), readJobs().then(rows => rows.map(appRun))]);
  const warnings = [];
  if (host.status === "rejected" || !host.value.length) warnings.push("Full database backup history is unavailable.");
  if (jobs.status === "rejected") warnings.push("App backup jobs could not be loaded.");
  const runs = [...(host.value || []), ...(jobs.value || [])]
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))
    .slice(0, 50);
  return { runs, warnings };
}

module.exports = { readBackupHistory, parseHostRuns };
