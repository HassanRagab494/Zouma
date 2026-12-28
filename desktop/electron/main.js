const { app, BrowserWindow, ipcMain, net, protocol, shell } = require("electron");
const path = require("path");
const fs = require("fs");
const { pathToFileURL } = require("url");
const { Database } = require("./database/database");
const { startAutoUpdates } = require("./updater");

const isDev = !app.isPackaged;
const devServerUrl = process.env.ELECTRON_START_URL || "http://localhost:3000";
const localDatabase = new Database({ app });
const appIconPath = path.join(__dirname, "..", "public", "icon.ico");

protocol.registerSchemesAsPrivileged([
  {
    scheme: "app",
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
]);

function createWindow() {
  const mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    icon: appIconPath,
    backgroundColor: "#ffffff",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.once("ready-to-show", () => {
    mainWindow.show();
  });

  // واتساب بيرفض يفتح جوه نافذة البرنامج، فبيتفتح في متصفح الجهاز. نافذة الطباعة بتفضل هنا
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (!url.startsWith("https://wa.me/")) return { action: "allow" };
    shell.openExternal(url).catch((error) => console.error("Could not open WhatsApp", error));
    return { action: "deny" };
  });

  if (isDev) {
    mainWindow.loadURL(devServerUrl);
    mainWindow.webContents.openDevTools({ mode: "detach" });
  } else {
    mainWindow.loadURL("app://zouma/");
  }
}

function notifyLocalDatabaseChanged(tableName) {
  BrowserWindow.getAllWindows().forEach((window) => {
    window.webContents.send("local-db:changed", { tableName });
  });
}

function registerAppProtocol() {
  protocol.handle("app", (request) => {
    const buildPath = path.join(__dirname, "..", "build");
    const requestUrl = new URL(request.url);
    const requestedPath = decodeURIComponent(requestUrl.pathname);
    const normalizedPath = requestedPath === "/" ? "/index.html" : requestedPath;
    const filePath = path.normalize(path.join(buildPath, normalizedPath));

    if (filePath.startsWith(buildPath) && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      return net.fetch(pathToFileURL(filePath).toString());
    }

    return net.fetch(pathToFileURL(path.join(buildPath, "index.html")).toString());
  });
}

app.whenReady().then(() => {
  app.setName("Zouma");
  localDatabase.initialize();
  registerDatabaseIpcHandlers();
  registerAppProtocol();
  createWindow();
  startAutoUpdates(() => BrowserWindow.getAllWindows()[0]);

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("before-quit", () => {
  localDatabase.close();
});

ipcMain.handle("app:get-version", () => app.getVersion());

function registerDatabaseIpcHandlers() {
  ipcMain.handle("local-db:get-all", (_event, tableName, options) => localDatabase.getAll(tableName, options));
  ipcMain.handle("local-db:get-by-id", (_event, tableName, id) => localDatabase.getById(tableName, id));
  ipcMain.handle("local-db:insert", (_event, tableName, record) => {
    const result = localDatabase.insert(tableName, record);
    notifyLocalDatabaseChanged(tableName);
    return result;
  });
  ipcMain.handle("local-db:update", (_event, tableName, id, changes) => {
    const result = localDatabase.update(tableName, id, changes);
    notifyLocalDatabaseChanged(tableName);
    return result;
  });
  ipcMain.handle("local-db:delete", (_event, tableName, id) => {
    const result = localDatabase.delete(tableName, id);
    notifyLocalDatabaseChanged(tableName);
    return result;
  });
  ipcMain.handle("local-db:restore", (_event, tableName, id, changes) => {
    const result = localDatabase.restore(tableName, id, changes);
    notifyLocalDatabaseChanged(tableName);
    return result;
  });
  ipcMain.handle("local-db:upsert-remote", (_event, tableName, record) => {
    const result = localDatabase.upsertRemote(tableName, record);
    notifyLocalDatabaseChanged(tableName);
    return result;
  });
  ipcMain.handle("local-db:apply-batch", (_event, operations) => {
    const result = localDatabase.applyBatch(operations);
    if (result.committed) {
      new Set(operations.map((operation) => operation.tableName)).forEach(notifyLocalDatabaseChanged);
    }
    return result;
  });
  ipcMain.handle("local-db:remove-missing-remote", (_event, tableName, remoteIds) => {
    const removed = localDatabase.removeMissingRemote(tableName, remoteIds);
    if (removed > 0) notifyLocalDatabaseChanged(tableName);
    return removed;
  });
  ipcMain.handle("local-db:begin-upload", (_event, queueId, base, uploading) => localDatabase.beginUpload(queueId, base, uploading));
  ipcMain.handle("local-db:complete-upload", (_event, queueId, uploadedVersion, result) => {
    const changedTables = localDatabase.completeUpload(queueId, uploadedVersion, result);
    changedTables.forEach(notifyLocalDatabaseChanged);
    return changedTables.length > 0;
  });
  ipcMain.handle("local-db:complete-queue-item", (_event, item) => {
    const completed = localDatabase.completeQueueItem(item);
    if (completed) notifyLocalDatabaseChanged(item.tableName);
    return completed;
  });
  ipcMain.handle("local-db:get-pending-queue", (_event, limit) => localDatabase.getPendingQueue(limit));
  ipcMain.handle("local-db:get-table-sync-state", (_event, tableName) => localDatabase.getTableSyncState(tableName));
  ipcMain.handle("local-db:mark-queue-processed", (_event, id) => localDatabase.markQueueProcessed(id));
  ipcMain.handle("local-db:mark-queue-failed", (_event, id, error) => localDatabase.markQueueFailed(id, error));
  ipcMain.handle("local-db:mark-synced", (_event, tableName, id) => {
    const result = localDatabase.markSynced(tableName, id);
    notifyLocalDatabaseChanged(tableName);
    return result;
  });
  ipcMain.handle("local-db:get-device-id", () => localDatabase.getDeviceId());
}
