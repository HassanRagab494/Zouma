const ENTITY_COLUMNS = `
        id TEXT PRIMARY KEY,
        data TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        version INTEGER NOT NULL DEFAULT 1,
        device_id TEXT,
        is_deleted INTEGER NOT NULL DEFAULT 0,
        deleted_at TEXT,
        is_synced INTEGER NOT NULL DEFAULT 1,
        last_synced_at TEXT
`;

const TABLE_DEFINITIONS = [
  {
    name: "users",
    sql: `
      CREATE TABLE IF NOT EXISTS users (
${ENTITY_COLUMNS}
      )
    `,
  },
  {
    name: "products",
    sql: `
      CREATE TABLE IF NOT EXISTS products (
${ENTITY_COLUMNS}
      )
    `,
  },
  {
    name: "customers",
    sql: `
      CREATE TABLE IF NOT EXISTS customers (
${ENTITY_COLUMNS}
      )
    `,
  },
  {
    name: "suppliers",
    sql: `
      CREATE TABLE IF NOT EXISTS suppliers (
${ENTITY_COLUMNS}
      )
    `,
  },
  {
    name: "categories",
    sql: `
      CREATE TABLE IF NOT EXISTS categories (
${ENTITY_COLUMNS}
      )
    `,
  },
  {
    name: "invoices",
    sql: `
      CREATE TABLE IF NOT EXISTS invoices (
${ENTITY_COLUMNS}
      )
    `,
  },
  {
    name: "purchases",
    sql: `
      CREATE TABLE IF NOT EXISTS purchases (
${ENTITY_COLUMNS}
      )
    `,
  },
  {
    name: "expenses",
    sql: `
      CREATE TABLE IF NOT EXISTS expenses (
${ENTITY_COLUMNS}
      )
    `,
  },
  {
    name: "settings",
    sql: `
      CREATE TABLE IF NOT EXISTS settings (
${ENTITY_COLUMNS}
      )
    `,
  },
  {
    name: "ledger",
    sql: `
      CREATE TABLE IF NOT EXISTS ledger (
${ENTITY_COLUMNS}
      )
    `,
  },
];

function runMigrations(database) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  const insertMigration = database.prepare(
    "INSERT OR IGNORE INTO schema_migrations (name) VALUES (?)"
  );

  TABLE_DEFINITIONS.forEach((table) => {
    database.exec(table.sql);
    addEntityColumns(database, table.name);
    insertMigration.run(`create_${table.name}_table`);
  });

  database.exec(`
    CREATE TABLE IF NOT EXISTS sync_queue (
      id TEXT PRIMARY KEY,
      table_name TEXT NOT NULL,
      document_id TEXT NOT NULL,
      operation TEXT NOT NULL,
      payload TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      retry_count INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      processed_at TEXT
    )
  `);

  // base: the record as last synced, before the queued change. uploading: the copy last sent.
  const queueColumns = database.prepare("PRAGMA table_info(sync_queue)").all().map((column) => column.name);
  ["base", "uploading"].forEach((columnName) => {
    if (!queueColumns.includes(columnName)) database.exec(`ALTER TABLE sync_queue ADD COLUMN ${columnName} TEXT`);
  });

  database.exec(`
    CREATE INDEX IF NOT EXISTS idx_sync_queue_status_created_at
    ON sync_queue (status, created_at)
  `);

  database.exec(`
    CREATE TABLE IF NOT EXISTS app_metadata (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  insertMigration.run("create_sync_queue_table");
  insertMigration.run("create_app_metadata_table");
}

function addEntityColumns(database, tableName) {
  const existingColumns = database.prepare(`PRAGMA table_info(${tableName})`).all().map((column) => column.name);
  const columnDefinitions = {
    version: "INTEGER NOT NULL DEFAULT 1",
    device_id: "TEXT",
    is_deleted: "INTEGER NOT NULL DEFAULT 0",
    deleted_at: "TEXT",
    is_synced: "INTEGER NOT NULL DEFAULT 1",
    last_synced_at: "TEXT",
  };

  Object.entries(columnDefinitions).forEach(([columnName, definition]) => {
    if (!existingColumns.includes(columnName)) {
      database.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition}`);
    }
  });
}

module.exports = {
  TABLE_DEFINITIONS,
  runMigrations,
};
