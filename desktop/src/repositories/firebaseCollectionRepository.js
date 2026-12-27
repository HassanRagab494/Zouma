import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  setDoc,
} from "firebase/firestore";
import { db } from "../firebaseConfig";

export const COLLECTION_NAMES = {
  users: "users",
  products: "products",
  customers: "clients",
  suppliers: "suppliers",
  categories: "categories",
  invoices: "invoices",
  purchases: "purchases",
  expenses: "expenses",
  settings: "settings",
  ledger: "ledger",
};

export function getFirebaseCollectionName(tableName) {
  return COLLECTION_NAMES[tableName] || tableName;
}

export async function firebaseGetAll(tableName, orderField) {
  const collectionName = getFirebaseCollectionName(tableName);
  const collectionRef = collection(db, collectionName);
  const snapshot = await getDocs(orderField ? query(collectionRef, orderBy(orderField, "asc")) : query(collectionRef));
  return snapshot.docs.map((item) => ({ id: item.id, ...item.data() })).filter((item) => !item.isDeleted);
}

export async function firebaseGetById(tableName, id) {
  const snapshot = await getDoc(doc(db, getFirebaseCollectionName(tableName), id));
  return snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
}

export async function firebaseInsert(tableName, record) {
  const collectionName = getFirebaseCollectionName(tableName);
  const recordId = record.id;
  const payload = removeUndefined({ ...record });

  if (recordId) {
    await setDoc(doc(db, collectionName, recordId), payload, { merge: true });
    return { ...payload, id: recordId };
  }

  const ref = await addDoc(collection(db, collectionName), payload);
  return { ...payload, id: ref.id };
}

export async function firebaseUpdate(tableName, id, changes) {
  const ref = doc(db, getFirebaseCollectionName(tableName), id);
  const existingSnapshot = await getDoc(ref);
  const existing = existingSnapshot.exists() ? existingSnapshot.data() : {};
  const payload = removeUndefined({
    ...changes,
    createdAt: changes.createdAt || existing.createdAt,
    updatedAt: changes.updatedAt || new Date().toISOString(),
    version: Math.max(Number(changes.version || 0), Number(existing.version || 0)) + 1,
    isDeleted: Boolean(changes.isDeleted),
    deletedAt: changes.deletedAt || null,
    isSynced: true,
    lastSyncedAt: changes.lastSyncedAt || new Date().toISOString(),
  });

  await setDoc(ref, payload, { merge: true });
  return { id, ...payload };
}

export async function firebaseSoftDelete(tableName, id, payload = {}) {
  const ref = doc(db, getFirebaseCollectionName(tableName), id);
  const existingSnapshot = await getDoc(ref);
  const existing = existingSnapshot.exists() ? existingSnapshot.data() : {};
  const deletedAt = payload.deletedAt || new Date().toISOString();
  const softDeletePayload = removeUndefined({
    ...payload,
    isDeleted: true,
    deletedAt,
    updatedAt: payload.updatedAt || deletedAt,
    version: Math.max(Number(payload.version || 0), Number(existing.version || 0)) + 1,
    isSynced: true,
    lastSyncedAt: payload.lastSyncedAt || new Date().toISOString(),
  });

  await setDoc(ref, softDeletePayload, { merge: true });
  return { deleted: true };
}

export async function firebaseRestore(tableName, id, changes = {}) {
  const ref = doc(db, getFirebaseCollectionName(tableName), id);
  const existingSnapshot = await getDoc(ref);
  const existing = existingSnapshot.exists() ? existingSnapshot.data() : {};
  const payload = removeUndefined({
    ...changes,
    isDeleted: false,
    deletedAt: null,
    updatedAt: changes.updatedAt || new Date().toISOString(),
    version: Math.max(Number(changes.version || 0), Number(existing.version || 0)) + 1,
    isSynced: true,
    lastSyncedAt: changes.lastSyncedAt || new Date().toISOString(),
  });

  await setDoc(ref, payload, { merge: true });
  return { id, ...payload };
}

export async function firebaseHardDelete(tableName, id) {
  await deleteDoc(doc(db, getFirebaseCollectionName(tableName), id));
  return { deleted: true };
}

export function listenToFirebaseCollection(tableName, onChange, options = {}) {
  const collectionName = getFirebaseCollectionName(tableName);
  const collectionRef = collection(db, collectionName);

  console.info("[sync] before registering firebase listener", {
    tableName,
    collectionName,
    changedSince: options.changedSince || null,
    filterApplied: false,
  });

  const unsubscribe = onSnapshot(collectionRef, (snapshot) => {
    console.info("[sync] snapshot callback started", {
      tableName,
      collectionName,
      size: snapshot.size,
      changes: snapshot.docChanges().length,
      fromCache: snapshot.metadata.fromCache,
      hasPendingWrites: snapshot.metadata.hasPendingWrites,
    });

    if (options.onServerSnapshot && !snapshot.metadata.fromCache) {
      options.onServerSnapshot(snapshot.docs.map((item) => item.id));
    }

    snapshot.docChanges().forEach((change) => {
      const record = { id: change.doc.id, ...change.doc.data() };
      console.info("[sync] snapshot docChange", {
        tableName,
        collectionName,
        type: change.type,
        id: record.id,
        updatedAt: record.updatedAt || null,
        isDeleted: Boolean(record.isDeleted),
      });

      onChange({
        type: change.type,
        record,
      });
    });
  }, (error) => {
    console.error("[sync] firebase listener failed", {
      tableName,
      collectionName,
      code: error.code || null,
      message: error.message || String(error),
      error,
    });
  });

  console.info("[sync] firebase listener attached", {
    tableName,
    collectionName,
  });

  return unsubscribe;
}

function removeUndefined(value) {
  return Object.fromEntries(Object.entries(value || {}).filter(([, entryValue]) => entryValue !== undefined));
}
