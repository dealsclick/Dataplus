"use strict";

// No relationships to DataPlus users, companies or fulfillment records.
function createBuySupplyAccountStore(getPool) {
  let ready;
  async function database() {
    const pool = getPool();
    if (!pool) throw new Error("BuySupply accounts require PostgreSQL.");
    ready ||= pool.query(`CREATE TABLE IF NOT EXISTS bs_demo_accounts (
      account_key text PRIMARY KEY,
      version bigint NOT NULL DEFAULT 1,
      account jsonb NOT NULL
    )`).catch(error => { ready = null; throw error; });
    await ready;
    return pool;
  }

  return {
    async pending() {
      const pool = await database();
      const result = await pool.query(`SELECT account->>'id' AS id, account->>'email' AS email,
        account->>'fullName' AS "fullName", account->>'status' AS status, account->'profile' AS profile,
        account->'revision' AS revision, pending.orders
        FROM bs_demo_accounts
        CROSS JOIN LATERAL (
          SELECT coalesce(jsonb_agg(entry - 'requestId'), '[]'::jsonb) AS orders
          FROM jsonb_array_elements(account->'orders') AS entry WHERE entry->>'status' = 'pending'
        ) AS pending
        WHERE account->>'status' = 'pending' OR pending.orders <> '[]'::jsonb
        ORDER BY jsonb_array_length(pending.orders) DESC, account->>'email' LIMIT 100`);
      return result.rows;
    },
    async keyForId(id) {
      const pool = await database();
      const { rows } = await pool.query("SELECT account_key FROM bs_demo_accounts WHERE account->>'id' = $1", [id]);
      return rows[0]?.account_key;
    },
    async read(key) {
      const pool = await database();
      const { rows: [row] } = await pool.query("SELECT account, version FROM bs_demo_accounts WHERE account_key=$1", [key]);
      return row ? { ...row.account, version: row.version } : null;
    },
    async write(key, { version, ...data }) {
      const pool = await database();
      const result = version
        ? await pool.query("UPDATE bs_demo_accounts SET account=$2, version=version+1 WHERE account_key=$1 AND version=$3", [key, data, version])
        : await pool.query("INSERT INTO bs_demo_accounts (account_key, account) VALUES ($1, $2) ON CONFLICT DO NOTHING", [key, data]);
      if (!result.rowCount) throw Object.assign(new Error("Account changed"), { code: "CONFLICT" });
    }
  };
}
module.exports = { createBuySupplyAccountStore };
