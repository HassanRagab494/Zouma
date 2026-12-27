/* eslint-disable testing-library/no-node-access */
import { deleteDoc, onSnapshot, setDoc } from "firebase/firestore";
import { repositories } from "../repositories";
import { saveOrder, removeOrder, changeOrderStatus } from "./orderService";
import { addProduct, addStockToProduct } from "./productService";
import { restoreBackup } from "./backupService";
import { syncService } from "./syncService";
import { commitLocal } from "./localTransaction";

const fs = require("fs");
const os = require("os");
const path = require("path");
const { Database } = require("../../electron/database/database");

// قاعدة SQLite حقيقية في فولدر مؤقت، و Firestore وهمي بالكامل
jest.mock("../firebaseConfig", () => ({ db: {} }));
jest.mock("firebase/firestore", () => ({
  collection: (_db, name) => ({ name }),
  doc: (_db, name, id) => ({ name, id }),
  setDoc: jest.fn(),
  deleteDoc: jest.fn(),
  onSnapshot: jest.fn(),
}));

let database;
let folder;

beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), "zouma-test-"));
  database = new Database({ app: { getPath: () => folder }, logger: { info() {}, error() {}, log() {} } });
  database.initialize();
  const names = ["getAll", "getById", "insert", "update", "delete", "restore", "upsertRemote", "applyBatch",
    "removeMissingRemote", "completeQueueItem", "getPendingQueue", "getTableSyncState", "markQueueProcessed",
    "markQueueFailed", "markSynced", "getDeviceId"];
  const bridge = { onChanged: () => () => {} };
  names.forEach((name) => {
    // نفس اللي بيحصل بين النافذة والبرنامج: البيانات بتتنسخ مش بتتشارك
    bridge[name] = async (...args) => {
      const result = database[name](...args.map((a) => (a === undefined ? a : JSON.parse(JSON.stringify(a)))));
      return result === undefined ? result : JSON.parse(JSON.stringify(result));
    };
  });
  window.electronAPI = { localDatabase: bridge };
  if (!window.crypto?.randomUUID) {
    Object.defineProperty(window, "crypto", { configurable: true, value: require("crypto").webcrypto });
  }
  jest.spyOn(console, "info").mockImplementation(() => {});
  setDoc.mockResolvedValue();
  deleteDoc.mockResolvedValue();
  onSnapshot.mockReturnValue(() => {});
});

afterEach(async () => {
  while (syncService.processing) await new Promise((resolve) => setTimeout(resolve, 5));
  syncService.stop();
  database.close();
  fs.rmSync(folder, { recursive: true, force: true });
  jest.restoreAllMocks();
});

const flush = async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
  while (syncService.processing) await new Promise((resolve) => setTimeout(resolve, 5));
  await syncService.processQueue();
};

const seed = async () => {
  await repositories.customers.insert({ id: "c1", name: "أحمد", phone: "010", orders: [] });
  await repositories.products.insert({ id: "p1", name: "شاحن", wholesalePrice: 60, sellingPrice: 100, stock: 10 });
};
const products = () => repositories.products.getAll();
const client = () => repositories.customers.getById("c1");
const stock = async () => (await repositories.products.getById("p1")).stock;
const ledger = () => repositories.ledger.getAll();
const form = (qty, paidAmount = 0, extra = {}) => ({
  items: [{ productId: "p1", name: "شاحن", qty, unitPrice: 100, price: 100 * qty, searchQuery: "x", showDropdown: true }],
  discountPercentage: 0, paidAmount, status: "NEW", date: "2026-12-01", notes: "", ...extra,
});

test("new order records cost, profit, stock and ledger together", async () => {
  await seed();
  await saveOrder({ clientId: "c1", form: form(2, 50, { discountPercentage: 10 }), products: await products() });
  const [order] = (await client()).orders;
  expect(order).toMatchObject({ total: "180.00", cost: 120, profit: 60, discount: 20 });
  expect(order.items[0]).not.toHaveProperty("searchQuery");
  expect(await stock()).toBe(8);
  expect(await ledger()).toEqual([expect.objectContaining({ id: order.ledgerId, amount: 50, type: "income", source: "order" })]);
});

test("editing quantity moves stock by the difference and deleting returns it", async () => {
  await seed();
  await saveOrder({ clientId: "c1", form: form(2, 50), products: await products() });
  let order = (await client()).orders[0];
  await saveOrder({ clientId: "c1", form: form(5, 70), products: await products(), editing: { order, index: 0 } });
  expect(await stock()).toBe(5);
  expect((await ledger()).map((e) => e.amount)).toEqual([70]);
  order = (await client()).orders[0];
  await removeOrder({ clientId: "c1", order, index: 0 });
  expect(await stock()).toBe(10);
  expect(await ledger()).toEqual([]);
  expect((await client()).orders).toEqual([]);
});

test("delivering collects the total, and undoing it brings the old payment back", async () => {
  await seed();
  await saveOrder({ clientId: "c1", form: form(2, 50), products: await products() });
  const act = async (status) => changeOrderStatus({ clientId: "c1", order: (await client()).orders[0], index: 0, status });
  await act("DELIVERED");
  expect((await ledger())[0].amount).toBe(200);
  await act("NEW");
  expect((await ledger())[0].amount).toBe(50);
  await flush();
  expect(database.getPendingQueue()).toEqual([]);
});

test("a stale batch changes nothing", async () => {
  await seed();
  expect(await commitLocal([
    { type: "update", tableName: "products", id: "p1", expectedVersion: (await repositories.products.getById("p1")).version, data: { stock: 1 } },
    { type: "update", tableName: "customers", id: "c1", expectedVersion: 999, data: { orders: [1] } },
  ])).toBe(false);
  expect(await stock()).toBe(10);
});

test("a failure in the middle of a batch rolls everything back", async () => {
  await seed();
  await expect(commitLocal([
    { type: "update", tableName: "products", id: "p1", data: { stock: 1 } },
    { type: "boom", tableName: "ledger", id: "x" },
  ])).rejects.toThrow("Unsupported batch operation");
  expect(await stock()).toBe(10);
});

test("adding goods writes the expense to the ledger", async () => {
  await addProduct({ name: "كابل", wholesalePrice: 20, sellingPrice: 40, stock: 5 });
  const [product] = await products();
  await addStockToProduct(product, { name: "كابل", wholesalePrice: 30, sellingPrice: 45, stock: 2 });
  expect((await products())[0]).toMatchObject({ stock: 7, wholesalePrice: 30 });
  expect((await ledger()).map((e) => [e.type, e.amount]).sort()).toEqual([["expense", 100], ["expense", 60]]);
});

test("deleting a ledger entry removes the document, as the website does", async () => {
  const entry = await repositories.ledger.insert({ title: "إيجار", type: "expense", amount: 10, source: "manual" });
  await flush();
  expect(setDoc).toHaveBeenCalledWith({ name: "ledger", id: entry.id }, expect.objectContaining({ amount: 10 }), { merge: true });
  setDoc.mockClear();
  await repositories.ledger.delete(entry.id);
  await flush();
  expect(deleteDoc).toHaveBeenCalledWith({ name: "ledger", id: entry.id });
  expect(setDoc).not.toHaveBeenCalled();
});

test("website ledger changes arrive even without version or updatedAt", async () => {
  const listeners = {};
  onSnapshot.mockImplementation((ref, callback) => { listeners[ref.name] = callback; return () => {}; });
  await syncService.start();
  const send = async (docs, changes, fromCache = false) => {
    const wrap = (d) => ({ id: d.id, data: () => { const { id, ...rest } = d; return rest; } });
    listeners.ledger({
      size: docs.length, metadata: { fromCache, hasPendingWrites: false }, docs: docs.map(wrap),
      docChanges: () => changes.map(([type, d]) => ({ type, doc: wrap(d) })),
    });
    await new Promise((resolve) => setTimeout(resolve, 10));
  };
  // حركة قديمة على الجهاز اتمسحت من الموقع والبرنامج مقفول
  database.upsertRemote("ledger", { id: "gone", title: "قديم", amount: 1, type: "expense", createdAt: "2026-01-01T00:00:00.000Z" });

  const manual = { id: "m1", title: "إيجار", type: "expense", amount: 5, createdAt: { toDate: () => new Date("2026-12-01T10:00:00Z") } };
  const paid = { id: "o1", title: "تحصيل طلبات", type: "income", amount: 50, createdAt: "2026-12-02T10:00:00.000Z" };
  await send([], [], true);
  expect((await ledger()).map((e) => e.id)).toEqual(["gone"]);
  await send([manual, paid], [["added", manual], ["added", paid]]);
  expect((await ledger()).map((e) => e.id).sort()).toEqual(["m1", "o1"]);
  expect((await repositories.ledger.getById("m1")).createdAt).toBe("2026-12-01T10:00:00.000Z");

  await send([manual, { ...paid, amount: 80 }], [["modified", { ...paid, amount: 80 }]]);
  expect((await repositories.ledger.getById("o1")).amount).toBe(80);
  await send([manual], [["removed", { ...paid, amount: 80 }]]);
  expect((await ledger()).map((e) => e.id)).toEqual(["m1"]);
  expect(database.getPendingQueue()).toEqual([]);
});

test("a change made while the previous one is uploading is uploaded too", async () => {
  await seed();
  await flush();
  let finishUpload;
  setDoc.mockImplementationOnce(() => new Promise((resolve) => { finishUpload = resolve; }));
  await repositories.products.update("p1", { stock: 9 });
  const uploading = syncService.processQueue();
  while (!finishUpload) await new Promise((resolve) => setTimeout(resolve, 1));
  await repositories.products.update("p1", { stock: 8 });
  finishUpload();
  await uploading;
  expect(database.getPendingQueue()).toHaveLength(1);
  await flush();
  expect(setDoc.mock.calls.at(-1)[1].stock).toBe(8);
  expect(database.getPendingQueue()).toEqual([]);
});

test("backup restores a deleted client with its ledger, and skips what exists", async () => {
  await seed();
  await saveOrder({ clientId: "c1", form: form(2, 50), products: await products() });
  const backup = { clients: await repositories.customers.getAll(), products: await products(), ledger: await ledger() };
  const { ledgerId } = backup.clients[0].orders[0];
  await repositories.customers.delete("c1");
  await repositories.ledger.delete(ledgerId);
  const result = await restoreBackup(backup);
  expect(result).toMatchObject({ clientsAdded: 1, productsAdded: 0, productsSkipped: 1, ledgerAdded: 1, failed: 0 });
  expect((await client()).orders).toHaveLength(1);
  expect((await ledger()).map((e) => [e.id, e.amount])).toEqual([[ledgerId, 50]]);
  expect(await restoreBackup(backup)).toMatchObject({ clientsAdded: 0, ledgerAdded: 0, failed: 0 });
});
