import { deleteDoc, doc, setDoc } from "firebase/firestore";
import { localDatabaseApi } from "../api/localDatabaseApi";
import { db } from "../firebaseConfig";
import { COLLECTION_NAMES, getFirebaseCollectionName, listenToFirebaseCollection } from "../repositories/firebaseCollectionRepository";
import { connectivityService } from "./connectivityService";
import { MERGED_TABLES, uploadMerged } from "./mergeUpload";

const SYNC_INTERVAL_MS = 15000;
const SYNC_TABLES = Object.keys(COLLECTION_NAMES);

// حركات الدفتر اللي بيكتبها الموقع تاريخها Timestamp، والجهاز بيخزن نصوص بس
const toIso = (value) => (value?.toDate ? value.toDate().toISOString() : value);
const withIsoDates = (record) => {
  const copy = { ...record };
  ["createdAt", "updatedAt"].forEach((key) => { if (copy[key]) copy[key] = toIso(copy[key]); });
  return copy;
};

class SyncService {
  constructor() {
    this.started = false;
    this.processing = false;
    this.intervalId = null;
    this.unsubscribeConnectivity = null;
    this.unsubscribeFirebase = [];
    this.deviceId = null;
  }

  async start() {
    if (this.started) {
      console.info("[sync] start skipped because service is already started");
      return;
    }

    if (!this.isDesktop()) {
      console.info("[sync] start skipped because Electron local database bridge is unavailable");
      return;
    }

    this.started = true;
    connectivityService.start();
    this.deviceId = await localDatabaseApi.getDeviceId();
    console.info("[sync] started", { deviceId: this.deviceId });

    await this.startRealtimeListeners();
    this.unsubscribeConnectivity = connectivityService.subscribe((isOnline) => {
      console.info("[sync] connectivity changed", { isOnline });
      if (isOnline) {
        this.processQueue();
      }
    });

    this.intervalId = window.setInterval(() => this.processQueue(), SYNC_INTERVAL_MS);
    await this.processQueue();
  }

  stop() {
    if (this.intervalId) {
      window.clearInterval(this.intervalId);
    }

    if (this.unsubscribeConnectivity) {
      this.unsubscribeConnectivity();
    }

    this.unsubscribeFirebase.forEach((unsubscribe) => unsubscribe());
    this.unsubscribeFirebase = [];
    this.started = false;
  }

  async processQueue() {
    if (this.processing || !connectivityService.isOnline() || !this.isDesktop()) {
      return;
    }

    this.processing = true;

    try {
      let refresh;
      do {
        refresh = false;
        const pendingItems = await localDatabaseApi.getPendingQueue(50);

        for (const item of pendingItems) {
          try {
            if (MERGED_TABLES.includes(item.tableName)) {
              const { hadConflicts } = await uploadMerged(item, this.deviceId || await localDatabaseApi.getDeviceId());
              // حل التعارض ممكن يكون قفل حركات دفتر من القايمة دي، فلازم نقراها من جديد
              if (hadConflicts) {
                refresh = true;
                break;
              }
              continue;
            }

            if (await this.isStaleQueueItem(item)) {
              await localDatabaseApi.markQueueProcessed(item.id);
              console.info("[sync] skipped stale queue item", item.id);
              continue;
            }

            await this.uploadQueueItem(item);
            await localDatabaseApi.completeQueueItem(item);
            console.info("[sync] processed queue item", item.id);
          } catch (error) {
            console.error("[sync] queue item failed", item.id, error);
            await localDatabaseApi.markQueueFailed(item.id, error.message || String(error));
          }
        }
      } while (refresh);
    } finally {
      this.processing = false;
    }
  }

  async uploadQueueItem(item) {
    const collectionName = getFirebaseCollectionName(item.tableName);
    const ref = doc(db, collectionName, item.documentId);
    const payload = {
      ...(item.payload || {}),
      id: item.documentId,
      isSynced: true,
      lastSyncedAt: new Date().toISOString(),
    };

    if (item.operation === "delete" && item.tableName === "ledger") {
      await deleteDoc(ref);
      return;
    }

    if (item.operation === "delete") {
      await setDoc(ref, {
        ...payload,
        isDeleted: true,
        deletedAt: payload.deletedAt || new Date().toISOString(),
      }, { merge: true });
      return;
    }

    await setDoc(ref, payload, { merge: true });
  }

  async isStaleQueueItem(item) {
    const currentRecord = await localDatabaseApi.getById(item.tableName, item.documentId);

    if (!currentRecord || !currentRecord.isSynced || !item.payload) {
      return false;
    }

    const currentUpdatedAt = new Date(currentRecord.updatedAt || 0).getTime();
    const queuedUpdatedAt = new Date(item.payload.updatedAt || 0).getTime();
    const currentVersion = Number(currentRecord.version || 0);
    const queuedVersion = Number(item.payload.version || 0);

    if (currentUpdatedAt !== queuedUpdatedAt) {
      return currentUpdatedAt > queuedUpdatedAt;
    }

    return currentVersion > queuedVersion;
  }

  async startRealtimeListeners() {
    const tableStates = await Promise.all(
      SYNC_TABLES.map(async (tableName) => ({
        tableName,
        state: await localDatabaseApi.getTableSyncState(tableName),
      }))
    );

    this.unsubscribeFirebase = tableStates.map(({ tableName, state }) =>
      listenToFirebaseCollection(tableName, async ({ type, record: remoteRecord }) => {
        const record = tableName === "ledger" ? withIsoDates(remoteRecord) : remoteRecord;
        try {
          console.info("[sync] firebase change received", {
            tableName,
            type,
            id: record.id,
            recordDeviceId: record.deviceId || null,
            desktopDeviceId: this.deviceId,
          });

          if (type === "removed") {
            console.info("[sync] before remoteUpsert", { tableName, id: record.id, type, isDeleted: true });
            await localDatabaseApi.upsertRemote(tableName, {
              ...record,
              isDeleted: true,
              deletedAt: record.deletedAt || new Date().toISOString(),
            });
            console.info("[sync] sqlite remoteUpsert succeeded", { tableName, id: record.id, type, isDeleted: true });
            return;
          }

          console.info("[sync] before remoteUpsert", {
            tableName,
            id: record.id,
            type,
            isDeleted: Boolean(record.isDeleted),
          });
          await localDatabaseApi.upsertRemote(tableName, {
            ...record,
            isSynced: true,
            lastSyncedAt: record.lastSyncedAt || new Date().toISOString(),
          });
          console.info("[sync] sqlite remoteUpsert succeeded", {
            tableName,
            id: record.id,
            type,
            isDeleted: Boolean(record.isDeleted),
          });
        } catch (error) {
          console.error("[sync] realtime update failed", { tableName, error });
        }
      }, {
        changedSince: state.isEmpty ? null : state.lastSyncedAt,
        onServerSnapshot: tableName === "ledger" ? this.createLedgerCleanup() : undefined,
      })
    );
  }

  // حركة اتمسحت من الموقع والبرنامج مقفول مابيجيش عنها إشعار، فبنقارن مرة واحدة عند الفتح
  createLedgerCleanup() {
    let done = false;
    return (remoteIds) => {
      if (done) return;
      done = true;
      localDatabaseApi.removeMissingRemote("ledger", remoteIds)
        .catch((error) => console.error("[sync] ledger cleanup failed", error));
    };
  }

  isDesktop() {
    return Boolean(window.electronAPI && window.electronAPI.localDatabase);
  }
}

export const syncService = new SyncService();
