import { config } from "./config.js";
import { createClickHouse, executeClickHouse, executeMysql } from "./clients.js";
import {
  DEFAULT_SCRIPT_ORDER,
  optimizeSql,
  readClickHouseScript,
  readMysqlInitScript,
  renderClickHouseSql
} from "./scripts.js";

const command = process.argv[2] ?? "init-clickhouse";
const arg = process.argv[3];

async function initClickHouse(): Promise<void> {
  const client = createClickHouse(config);
  try {
    const sql = renderClickHouseSql(await readClickHouseScript(config, "init"), config, "init");
    await executeClickHouse(client, sql, config.dryRun);
  } finally {
    await client.close();
  }
}

async function runScript(name: string): Promise<void> {
  const client = createClickHouse(config);
  try {
    const sql = renderClickHouseSql(await readClickHouseScript(config, name), config, name);
    await executeClickHouse(client, sql, config.dryRun);
    await executeClickHouse(client, optimizeSql(config, name), config.dryRun);
  } finally {
    await client.close();
  }
}

async function runAll(): Promise<void> {
  for (const name of DEFAULT_SCRIPT_ORDER) {
    console.log(`running ${name}`);
    await runScript(name);
  }
}

async function initMysql(): Promise<void> {
  await executeMysql(config, await readMysqlInitScript(config));
}

async function renderScript(name: string): Promise<void> {
  const sql = renderClickHouseSql(await readClickHouseScript(config, name), config, name);
  console.log(sql.trim());
}

async function main(): Promise<void> {
  switch (command) {
    case "init-clickhouse":
      await initClickHouse();
      break;
    case "run-script":
      if (!arg) throw new Error("run-script requires a script name");
      await runScript(arg);
      break;
    case "run-all":
      await runAll();
      break;
    case "init-mysql":
      await initMysql();
      break;
    case "render-script":
      if (!arg) throw new Error("render-script requires a script name");
      await renderScript(arg);
      break;
    default:
      throw new Error(`unknown command: ${command}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
