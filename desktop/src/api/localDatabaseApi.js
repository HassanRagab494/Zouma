function getLocalDatabaseBridge() {
  const bridge = window.electronAPI && window.electronAPI.localDatabase;

  if (!bridge) {
    throw new Error("Local database IPC bridge is not available.");
  }

  return bridge;
}

export const localDatabaseApi = {
  getAll(tableName, options) {
    return getLocalDatabaseBridge().getAll(tableName, options);
  },

  getById(tableName, id) {
    return getLocalDatabaseBridge().getById(tableName, id);
  },

  insert(tableName, record) {
    return getLocalDatabaseBridge().insert(tableName, record);
  },

  update(tableName, id, changes) {
    return getLocalDatabaseBridge().update(tableName, id, changes);
  },

  delete(tableName, id) {
    return getLocalDatabaseBridge().delete(tableName, id);
  },

  restore(tableName, id, changes) {
    return getLocalDatabaseBridge().restore(tableName, id, changes);
  },

  upsertRemote(tableName, record) {
    return getLocalDatabaseBridge().upsertRemote(tableName, record);
  },

  applyBatch(operations) {
    return getLocalDatabaseBridge().applyBatch(operations);
  },

  removeMissingRemote(tableName, remoteIds) {
    return getLocalDatabaseBridge().removeMissingRemote(tableName, remoteIds);
  },

  beginUpload(queueId, base, uploading) {
    return getLocalDatabaseBridge().beginUpload(queueId, base, uploading);
  },

  completeUpload(queueId, uploadedVersion, result) {
    return getLocalDatabaseBridge().completeUpload(queueId, uploadedVersion, result);
  },

  completeQueueItem(item) {
    return getLocalDatabaseBridge().completeQueueItem(item);
  },

  getPendingQueue(limit) {
    return getLocalDatabaseBridge().getPendingQueue(limit);
  },

  getTableSyncState(tableName) {
    return getLocalDatabaseBridge().getTableSyncState(tableName);
  },

  markQueueProcessed(id) {
    return getLocalDatabaseBridge().markQueueProcessed(id);
  },

  markQueueFailed(id, error) {
    return getLocalDatabaseBridge().markQueueFailed(id, error);
  },

  markSynced(tableName, id) {
    return getLocalDatabaseBridge().markSynced(tableName, id);
  },

  getDeviceId() {
    return getLocalDatabaseBridge().getDeviceId();
  },

  onChanged(callback) {
    return getLocalDatabaseBridge().onChanged(callback);
  },
};
