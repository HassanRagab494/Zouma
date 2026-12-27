const BetterSqlite3 = require("better-sqlite3");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { runMigrations } = require("./migrations");

const ALLOWED_TABLES = new Set([
  "users",
  "products",
  "customers",
  "suppliers",
  "categories",
  "invoices",
  "purchases",
  "expenses",
  "settings",
  "ledger",
]);

// Uploaded by merging with the server copy (see src/services/mergeUpload.js)
const MERGED_TABLES = new Set(["customers", "products"]);

class Database {
  constructor({ app, logger = console } = {}) {
    if (!app) {
      throw new Error("Electron app is required to initialize the local database.");
    }

    this.app = app;
    this.logger = logger;
    this.connection = null;
    this.databasePath = path.join(app.getPath("userData"), "zouma.sqlite3");
  }

  initialize() {
    if (this.connection) {
      return;
    }

    try {
      fs.mkdirSync(path.dirname(this.databasePath), { recursive: true });

      this.connection = new BetterSqlite3(this.databasePath);
      this.connection.pragma("journal_mode = WAL");
      this.connection.pragma("foreign_keys = ON");

      this.log("info", `SQLite database initialized at ${this.databasePath}`);
      runMigrations(this.connection);
      this.log("info", "SQLite migrations completed");
    } catch (error) {
      this.log("error", "Failed to initialize SQLite database", error);
      throw error;
    }
  }

  close() {
    if (!this.connection) {
      return;
    }

    try {
      this.connection.close();
      this.connection = null;
      this.log("info", "SQLite database connection closed");
    } catch (error) {
      this.log("error", "Failed to close SQLite database", error);
      throw error;
    }
  }

  getAll(tableName, options = {}) {
    return this.execute(tableName, "getAll", () => {
      const includeDeleted = Boolean(options.includeDeleted);
      const whereClause = includeDeleted ? "" : "WHERE is_deleted = 0";

      return this.connection
        .prepare(`SELECT * FROM ${this.getSafeTableName(tableName)} ${whereClause} ORDER BY updated_at DESC`)
        .all()
        .map(this.deserializeRow);
    });
  }

  getById(tableName, id) {
    return this.execute(tableName, "getById", () => {
      const row = this.connection
        .prepare(`SELECT * FROM ${this.getSafeTableName(tableName)} WHERE id = ?`)
        .get(id);

      return row ? this.deserializeRow(row) : null;
    });
  }

  insert(tableName, record, options = {}) {
    return this.execute(tableName, "insert", () => {
      const deviceId = this.getDeviceId();
      const id = this.resolveId(record);
      const existing = this.getById(tableName, id);
      const now = new Date().toISOString();
      const normalizedRecord = this.normalizeRecord(record, {
        id,
        now,
        deviceId,
        isSynced: Boolean(options.isSynced),
      });

      this.connection
        .prepare(
          `INSERT OR REPLACE INTO ${this.getSafeTableName(tableName)}
           (id, data, created_at, updated_at, version, device_id, is_deleted, deleted_at, is_synced, last_synced_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          this.serializeRecord(normalizedRecord),
          normalizedRecord.createdAt,
          normalizedRecord.updatedAt,
          normalizedRecord.version,
          normalizedRecord.deviceId,
          normalizedRecord.isDeleted ? 1 : 0,
          normalizedRecord.deletedAt || null,
          normalizedRecord.isSynced ? 1 : 0,
          normalizedRecord.lastSyncedAt || null
        );

      if (options.queue !== false && !options.isRemote) {
        this.enqueue(tableName, id, "insert", normalizedRecord, existing);
      }

      return this.getById(tableName, id);
    });
  }

  update(tableName, id, changes, options = {}) {
    return this.execute(tableName, "update", () => {
      const existing = this.getById(tableName, id);
      const now = new Date().toISOString();
      const deviceId = this.getDeviceId();

      const updatedRecord = this.normalizeRecord({
        ...(existing || {}),
        ...(changes || {}),
        id,
        version: options.isRemote ? changes.version : Number(existing?.version || 0) + 1,
      }, {
        id,
        now,
        deviceId: options.isRemote ? changes.deviceId || existing?.deviceId || deviceId : deviceId,
        isSynced: Boolean(options.isSynced),
      });

      this.connection
        .prepare(
          `INSERT OR REPLACE INTO ${this.getSafeTableName(tableName)}
           (id, data, created_at, updated_at, version, device_id, is_deleted, deleted_at, is_synced, last_synced_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          this.serializeRecord(updatedRecord),
          updatedRecord.createdAt,
          updatedRecord.updatedAt,
          updatedRecord.version,
          updatedRecord.deviceId,
          updatedRecord.isDeleted ? 1 : 0,
          updatedRecord.deletedAt || null,
          updatedRecord.isSynced ? 1 : 0,
          updatedRecord.lastSyncedAt || null
        );

      if (options.queue !== false && !options.isRemote) {
        this.enqueue(tableName, id, "update", updatedRecord, existing);
      }

      return this.getById(tableName, id);
    });
  }

  delete(tableName, id, options = {}) {
    return this.execute(tableName, "delete", () => {
      const existing = this.getById(tableName, id);
      const now = new Date().toISOString();
      const deletedRecord = this.normalizeRecord({
        ...(existing || {}),
        id,
        isDeleted: true,
        deletedAt: now,
        version: options.isRemote ? existing?.version || 1 : Number(existing?.version || 0) + 1,
      }, {
        id,
        now,
        deviceId: options.isRemote ? existing?.deviceId || this.getDeviceId() : this.getDeviceId(),
        isSynced: Boolean(options.isSynced),
      });

      this.connection
        .prepare(
          `INSERT OR REPLACE INTO ${this.getSafeTableName(tableName)}
           (id, data, created_at, updated_at, version, device_id, is_deleted, deleted_at, is_synced, last_synced_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          this.serializeRecord(deletedRecord),
          deletedRecord.createdAt,
          deletedRecord.updatedAt,
          deletedRecord.version,
          deletedRecord.deviceId,
          1,
          deletedRecord.deletedAt,
          deletedRecord.isSynced ? 1 : 0,
          deletedRecord.lastSyncedAt || null
        );

      if (options.queue !== false && !options.isRemote) {
        this.enqueue(tableName, id, "delete", deletedRecord, existing);
      }

      return { deleted: true };
    });
  }

  restore(tableName, id, changes = {}, options = {}) {
    return this.execute(tableName, "restore", () => {
      const existing = this.getById(tableName, id);
      const now = new Date().toISOString();
      const deviceId = this.getDeviceId();
      const restoredRecord = this.normalizeRecord({
        ...(existing || {}),
        ...(changes || {}),
        id,
        isDeleted: false,
        deletedAt: null,
        version: options.isRemote ? changes.version : Number(existing?.version || 0) + 1,
      }, {
        id,
        now,
        deviceId: options.isRemote ? changes.deviceId || existing?.deviceId || deviceId : deviceId,
        isSynced: Boolean(options.isSynced),
      });

      this.connection
        .prepare(
          `INSERT OR REPLACE INTO ${this.getSafeTableName(tableName)}
           (id, data, created_at, updated_at, version, device_id, is_deleted, deleted_at, is_synced, last_synced_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          this.serializeRecord(restoredRecord),
          restoredRecord.createdAt,
          restoredRecord.updatedAt,
          restoredRecord.version,
          restoredRecord.deviceId,
          0,
          null,
          restoredRecord.isSynced ? 1 : 0,
          restoredRecord.lastSyncedAt || null
        );

      if (options.queue !== false && !options.isRemote) {
        this.enqueue(tableName, id, "restore", restoredRecord, existing);
      }

      return this.getById(tableName, id);
    });
  }

  // Applies every operation or none. Returns { committed: false } when a record's version
  // is no longer the one the caller computed from, so the caller can read again and retry.
  applyBatch(operations) {
    this.ensureInitialized();
    const now = new Date().toISOString();

    return this.connection.transaction(() => {
      const isStale = operations.some(({ tableName, id, expectedVersion }) => {
        if (expectedVersion === undefined) return false;
        const existing = this.getById(tableName, id);
        return (existing ? existing.version : null) !== expectedVersion;
      });
      if (isStale) return { committed: false };

      operations.forEach(({ type, tableName, id, data }) => {
        if (type === "insert") this.insert(tableName, { ...data, id, updatedAt: now });
        else if (type === "update") this.update(tableName, id, { ...data, updatedAt: now });
        else if (type === "delete") this.delete(tableName, id);
        else throw new Error(`Unsupported batch operation: ${type}`);
      });
      return { committed: true };
    }).immediate();
  }

  // The website writes ledger entries without version or updatedAt and hard-deletes them,
  // so the remote copy wins unless this device still has a change waiting to upload.
  upsertRemoteLedger(record) {
    const existing = this.getById("ledger", record.id);
    if (existing && !existing.isSynced) return existing;

    const remote = { queue: false, isRemote: true, isSynced: true };
    if (record.isDeleted) {
      if (existing && !existing.isDeleted) this.delete("ledger", record.id, remote);
      return this.getById("ledger", record.id);
    }
    return this.insert("ledger", record, remote);
  }

  removeMissingRemote(tableName, remoteIds) {
    return this.execute(tableName, "removeMissingRemote", () => {
      const remote = new Set(remoteIds);
      const missing = this.getAll(tableName).filter((record) => record.isSynced && !remote.has(record.id));
      this.connection.transaction(() => missing.forEach((record) =>
        this.delete(tableName, record.id, { queue: false, isRemote: true, isSynced: true })
      ))();
      return missing.length;
    });
  }

  upsertRemote(tableName, record) {
    if (tableName === "ledger") {
      return this.upsertRemoteLedger(record);
    }

    // A local change waiting to upload is merged with the server copy during the upload.
    // Without one, the server copy is the truth whatever the clocks say.
    if (MERGED_TABLES.has(tableName)) {
      if (this.getPendingItem(tableName, record.id)) return this.getById(tableName, record.id);
      return this.insert(tableName, record, { queue: false, isRemote: true, isSynced: true });
    }

    const existing = record?.id ? this.getById(tableName, record.id) : null;

    if (existing && !this.shouldAcceptRemote(existing, record)) {
      return existing;
    }

    if (existing && existing.isDeleted && record.isDeleted === false) {
      return this.restore(tableName, record.id, record, { queue: false, isRemote: true, isSynced: true });
    }

    return existing
      ? this.update(tableName, record.id, record, { queue: false, isRemote: true, isSynced: true })
      : this.insert(tableName, record, { queue: false, isRemote: true, isSynced: true });
  }

  getPendingQueue(limit = 50) {
    this.ensureInitialized();
    return this.connection
      .prepare(
        `SELECT id, table_name AS tableName, document_id AS documentId, operation, payload, base, uploading, status,
                created_at AS createdAt, retry_count AS retryCount, last_error AS lastError,
                processed_at AS processedAt
         FROM sync_queue
         WHERE status IN ('pending', 'failed')
         ORDER BY created_at ASC
         LIMIT ?`
      )
      .all(limit)
      .map((item) => {
        const parse = (value) => (value ? JSON.parse(value) : null);
        return { ...item, payload: parse(item.payload), base: parse(item.base), uploading: parse(item.uploading) };
      });
  }

  getTableSyncState(tableName) {
    return this.execute(tableName, "getTableSyncState", () => {
      const safeTableName = this.getSafeTableName(tableName);
      const countRow = this.connection.prepare(`SELECT COUNT(*) AS count FROM ${safeTableName}`).get();
      const syncRow = this.connection
        .prepare(
          `SELECT MAX(COALESCE(updated_at, created_at)) AS lastSyncedAt
           FROM ${safeTableName}
           WHERE is_synced = 1`
        )
        .get();

      return {
        isEmpty: Number(countRow?.count || 0) === 0,
        lastSyncedAt: syncRow?.lastSyncedAt || null,
      };
    });
  }

  beginUpload(queueId, base, uploading) {
    this.ensureInitialized();
    this.connection
      .prepare("UPDATE sync_queue SET base = ?, uploading = ? WHERE id = ?")
      .run(base ? this.serializeRecord(base) : null, this.serializeRecord(uploading), queueId);
  }

  // Stores the merged record after its upload and returns the changed tables. If the record
  // changed again meanwhile, that change stays queued on top of what was just uploaded.
  completeUpload(queueId, uploadedVersion, { record, ledger = [] }) {
    this.ensureInitialized();
    return this.connection.transaction(() => {
      const item = this.connection
        .prepare("SELECT table_name AS tableName, payload, uploading FROM sync_queue WHERE id = ?")
        .get(queueId);
      const current = JSON.parse(item.payload);
      const uploaded = JSON.parse(item.uploading);
      const remote = { queue: false, isRemote: true, isSynced: true };

      if (current.version === uploadedVersion) {
        this.insert(item.tableName, record, remote);
        this.markQueueProcessed(queueId);
      } else {
        this.connection
          .prepare("UPDATE sync_queue SET base = uploading, uploading = NULL WHERE id = ?")
          .run(queueId);
      }

      const orderIn = (data, id) => JSON.stringify((data.orders || []).find((order) => order.ledgerId === id));
      ledger.forEach(({ id, entry }) => {
        // the order was edited here again after the upload, so its own ledger change is newer
        if (orderIn(current, id) !== orderIn(uploaded, id)) return;
        const pending = this.getPendingItem("ledger", id);
        if (pending) this.markQueueProcessed(pending.id);
        if (entry) this.insert("ledger", { ...entry, id }, remote);
        else if (this.getById("ledger", id)) this.delete("ledger", id, remote);
      });
      return ledger.length > 0 ? [item.tableName, "ledger"] : [item.tableName];
    }).immediate();
  }

  // Closes an uploaded queue item, unless the record changed again during the upload:
  // then the item stays pending so the newer change is uploaded too.
  completeQueueItem({ id, tableName, documentId, payload }) {
    this.ensureInitialized();
    return this.connection.transaction(() => {
      const row = this.connection.prepare("SELECT payload FROM sync_queue WHERE id = ?").get(id);
      const current = row && row.payload ? JSON.parse(row.payload) : null;
      if (current && payload && current.version !== payload.version) return false;
      this.markSynced(tableName, documentId);
      this.markQueueProcessed(id);
      return true;
    })();
  }

  markQueueProcessed(id) {
    this.ensureInitialized();
    this.connection
      .prepare("UPDATE sync_queue SET status = 'processed', processed_at = ?, last_error = NULL WHERE id = ?")
      .run(new Date().toISOString(), id);
  }

  markQueueFailed(id, error) {
    this.ensureInitialized();
    this.connection
      .prepare("UPDATE sync_queue SET status = 'failed', retry_count = retry_count + 1, last_error = ? WHERE id = ?")
      .run(String(error && error.message ? error.message : error), id);
  }

  markSynced(tableName, id) {
    return this.execute(tableName, "markSynced", () => {
      const syncedAt = new Date().toISOString();
      const safeTableName = this.getSafeTableName(tableName);
      const existing = this.getById(tableName, id);

      if (!existing) {
        return null;
      }

      const syncedRecord = {
        ...existing,
        isSynced: true,
        lastSyncedAt: syncedAt,
      };

      this.connection
        .prepare(
          `UPDATE ${safeTableName}
           SET data = ?, is_synced = 1, last_synced_at = ?
           WHERE id = ?`
        )
        .run(this.serializeRecord(syncedRecord), syncedAt, id);

      return this.getById(tableName, id);
    });
  }

  getDeviceId() {
    this.ensureInitialized();
    const row = this.connection.prepare("SELECT value FROM app_metadata WHERE key = ?").get("deviceId");

    if (row) {
      return row.value;
    }

    const deviceId = crypto.randomUUID();
    this.connection
      .prepare("INSERT INTO app_metadata (key, value, updated_at) VALUES (?, ?, ?)")
      .run("deviceId", deviceId, new Date().toISOString());
    this.log("info", `Generated desktop device id ${deviceId}`);
    return deviceId;
  }

  execute(tableName, operation, callback) {
    this.ensureInitialized();
    this.getSafeTableName(tableName);

    try {
      this.log("info", `SQLite ${operation} on ${tableName}`);
      return callback();
    } catch (error) {
      this.log("error", `SQLite ${operation} failed on ${tableName}`, error);
      throw error;
    }
  }

  ensureInitialized() {
    if (!this.connection) {
      this.initialize();
    }
  }

  getSafeTableName(tableName) {
    if (!ALLOWED_TABLES.has(tableName)) {
      throw new Error(`Unsupported local database table: ${tableName}`);
    }

    return tableName;
  }

  resolveId(record = {}) {
    return record.id || crypto.randomUUID();
  }

  normalizeRecord(record = {}, { id, now, deviceId, isSynced }) {
    return {
      ...record,
      id,
      createdAt: record.createdAt || now,
      updatedAt: record.updatedAt || now,
      version: Number(record.version || 1),
      deviceId: record.deviceId || deviceId,
      isDeleted: Boolean(record.isDeleted),
      deletedAt: record.deletedAt || null,
      isSynced,
      lastSyncedAt: isSynced ? record.lastSyncedAt || now : record.lastSyncedAt || null,
    };
  }

  enqueue(tableName, documentId, operation, payload, previous) {
    this.ensureInitialized();
    const existing = this.getPendingItem(tableName, documentId);

    if (existing) {
      const nextOperation = existing.operation === "insert" && operation !== "delete" ? "insert" : operation;
      this.log("info", `Coalesce queued ${nextOperation} for ${tableName}/${documentId}`);
      this.connection
        .prepare(
          `UPDATE sync_queue
           SET operation = ?, payload = ?, status = 'pending', retry_count = 0, last_error = NULL, processed_at = NULL
           WHERE id = ?`
        )
        .run(nextOperation, this.serializeRecord(payload), existing.id);
      return;
    }

    const queueId = crypto.randomUUID();
    this.log("info", `Queue ${operation} for ${tableName}/${documentId}`);
    this.connection
      .prepare(
        `INSERT INTO sync_queue
         (id, table_name, document_id, operation, payload, base, status, created_at, retry_count)
         VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, 0)`
      )
      .run(queueId, tableName, documentId, operation, this.serializeRecord(payload),
        previous && previous.isSynced ? this.serializeRecord(previous) : null, new Date().toISOString());
  }

  getPendingItem(tableName, documentId) {
    return this.connection
      .prepare(
        `SELECT id, operation
         FROM sync_queue
         WHERE table_name = ?
           AND document_id = ?
           AND status IN ('pending', 'failed')
         ORDER BY created_at DESC
         LIMIT 1`
      )
      .get(tableName, documentId);
  }

  shouldAcceptRemote(localRecord, remoteRecord = {}) {
    const localUpdatedAt = new Date(localRecord.updatedAt || localRecord.updated_at || 0).getTime();
    const remoteUpdatedAt = new Date(remoteRecord.updatedAt || 0).getTime();

    if (remoteUpdatedAt !== localUpdatedAt) {
      return remoteUpdatedAt > localUpdatedAt;
    }

    const localVersion = Number(localRecord.version || 0);
    const remoteVersion = Number(remoteRecord.version || 0);

    if (remoteVersion !== localVersion) {
      return remoteVersion > localVersion;
    }

    return String(remoteRecord.deviceId || "") > String(localRecord.deviceId || "");
  }

  serializeRecord(record) {
    return JSON.stringify(record || {});
  }

  deserializeRow(row) {
    return {
      ...JSON.parse(row.data),
      id: row.id,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      version: row.version,
      deviceId: row.device_id,
      isDeleted: Boolean(row.is_deleted),
      deletedAt: row.deleted_at,
      isSynced: Boolean(row.is_synced),
      lastSyncedAt: row.last_synced_at,
    };
  }

  log(level, message, error) {
    if (typeof this.logger[level] === "function") {
      this.logger[level](`[database] ${message}`, error || "");
      return;
    }

    this.logger.log(`[database] ${message}`, error || "");
  }
}

module.exports = {
  ALLOWED_TABLES,
  Database,
};
