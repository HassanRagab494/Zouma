import { localDatabaseApi } from "../api/localDatabaseApi";
import {
  firebaseGetAll,
  firebaseGetById,
  firebaseHardDelete,
  firebaseInsert,
  firebaseRestore,
  firebaseSoftDelete,
  firebaseUpdate,
} from "./firebaseCollectionRepository";

function isDesktop() {
  return Boolean(window.electronAPI && window.electronAPI.localDatabase);
}

class BaseRepository {
  constructor(tableName) {
    this.tableName = tableName;
  }

  getAll(options = {}) {
    console.info("[repository] read getAll", { tableName: this.tableName, target: isDesktop() ? "sqlite" : "firebase" });
    if (isDesktop()) {
      return localDatabaseApi.getAll(this.tableName, options);
    }

    return firebaseGetAll(this.tableName, options.orderBy);
  }

  getById(id) {
    console.info("[repository] read getById", { tableName: this.tableName, id, target: isDesktop() ? "sqlite" : "firebase" });
    if (isDesktop()) {
      return localDatabaseApi.getById(this.tableName, id);
    }

    return firebaseGetById(this.tableName, id);
  }

  insert(record) {
    const payload = this.withMetadata(record);
    console.info("[repository] write insert", { tableName: this.tableName, target: isDesktop() ? "sqlite" : "firebase", id: payload.id || null });

    if (isDesktop()) {
      return localDatabaseApi.insert(this.tableName, payload);
    }

    return firebaseInsert(this.tableName, { ...payload, isSynced: true, lastSyncedAt: new Date().toISOString() });
  }

  update(id, changes) {
    const payload = this.withMetadata(changes, { isUpdate: true });
    console.info("[repository] write update", { tableName: this.tableName, id, target: isDesktop() ? "sqlite" : "firebase" });

    if (isDesktop()) {
      return localDatabaseApi.update(this.tableName, id, payload);
    }

    return firebaseUpdate(this.tableName, id, { ...payload, isSynced: true, lastSyncedAt: new Date().toISOString() });
  }

  delete(id) {
    console.info("[repository] write delete", { tableName: this.tableName, id, target: isDesktop() ? "sqlite" : "firebase" });
    if (isDesktop()) {
      return localDatabaseApi.delete(this.tableName, id);
    }

    return firebaseSoftDelete(this.tableName, id, {
      isDeleted: true,
      deletedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      isSynced: true,
      lastSyncedAt: new Date().toISOString(),
    });
  }

  restore(id, changes = {}) {
    const payload = this.withMetadata({
      ...changes,
      isDeleted: false,
      deletedAt: null,
    }, { isUpdate: true });

    console.info("[repository] write restore", { tableName: this.tableName, id, target: isDesktop() ? "sqlite" : "firebase" });

    if (isDesktop()) {
      return localDatabaseApi.restore(this.tableName, id, payload);
    }

    return firebaseRestore(this.tableName, id, { ...payload, isSynced: true, lastSyncedAt: new Date().toISOString() });
  }

  hardDelete(id) {
    if (isDesktop()) {
      return localDatabaseApi.delete(this.tableName, id);
    }

    return firebaseHardDelete(this.tableName, id);
  }

  withMetadata(record = {}, { isUpdate = false } = {}) {
    const now = new Date().toISOString();

    const payload = {
      ...record,
      updatedAt: now,
      version: Number(record.version || 0) + 1,
      isDeleted: Boolean(record.isDeleted),
      deletedAt: record.deletedAt || null,
      isSynced: false,
      lastSyncedAt: record.lastSyncedAt || null,
    };

    if (!isUpdate) {
      payload.createdAt = record.createdAt || now;
    }

    return payload;
  }
}

export default BaseRepository;
