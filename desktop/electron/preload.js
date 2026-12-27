const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("electronAPI", {
  getAppVersion: () => ipcRenderer.invoke("app:get-version"),
  localDatabase: {
    getAll: (tableName, options) => ipcRenderer.invoke("local-db:get-all", tableName, options),
    getById: (tableName, id) => ipcRenderer.invoke("local-db:get-by-id", tableName, id),
    insert: (tableName, record) => ipcRenderer.invoke("local-db:insert", tableName, record),
    update: (tableName, id, changes) => ipcRenderer.invoke("local-db:update", tableName, id, changes),
    delete: (tableName, id) => ipcRenderer.invoke("local-db:delete", tableName, id),
    restore: (tableName, id, changes) => ipcRenderer.invoke("local-db:restore", tableName, id, changes),
    upsertRemote: (tableName, record) => ipcRenderer.invoke("local-db:upsert-remote", tableName, record),
    applyBatch: (operations) => ipcRenderer.invoke("local-db:apply-batch", operations),
    removeMissingRemote: (tableName, remoteIds) => ipcRenderer.invoke("local-db:remove-missing-remote", tableName, remoteIds),
    beginUpload: (queueId, base, uploading) => ipcRenderer.invoke("local-db:begin-upload", queueId, base, uploading),
    completeUpload: (queueId, uploadedVersion, result) => ipcRenderer.invoke("local-db:complete-upload", queueId, uploadedVersion, result),
    completeQueueItem: (item) => ipcRenderer.invoke("local-db:complete-queue-item", item),
    getPendingQueue: (limit) => ipcRenderer.invoke("local-db:get-pending-queue", limit),
    getTableSyncState: (tableName) => ipcRenderer.invoke("local-db:get-table-sync-state", tableName),
    markQueueProcessed: (id) => ipcRenderer.invoke("local-db:mark-queue-processed", id),
    markQueueFailed: (id, error) => ipcRenderer.invoke("local-db:mark-queue-failed", id, error),
    markSynced: (tableName, id) => ipcRenderer.invoke("local-db:mark-synced", tableName, id),
    getDeviceId: () => ipcRenderer.invoke("local-db:get-device-id"),
    onChanged: (callback) => {
      const listener = (_event, payload) => callback(payload);
      ipcRenderer.on("local-db:changed", listener);
      return () => ipcRenderer.removeListener("local-db:changed", listener);
    },
  },
});
