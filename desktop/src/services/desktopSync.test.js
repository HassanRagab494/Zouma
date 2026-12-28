/* eslint-disable testing-library/no-node-access */
import { deleteDoc, getDoc, onSnapshot, runTransaction, setDoc } from "firebase/firestore";
import { repositories } from "../repositories";
import { saveOrder, removeOrder, changeOrderStatus, returnOrderItems, cancelOrderReturn } from "./orderService";
import { addProduct, addStockToProduct, updateProduct } from "./productService";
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
  getDoc: jest.fn(),
  runTransaction: jest.fn(),
}));

let database;
let cloud; // Firestore وهمي في الذاكرة
const key = (ref) => `${ref.name}/${ref.id}`;
const read = (ref) => {
  const data = cloud.get(key(ref));
  return { ref, exists: () => data !== undefined, data: () => (data ? JSON.parse(JSON.stringify(data)) : undefined) };
};
const write = (ref, data, options) => cloud.set(key(ref), { ...(options?.merge ? cloud.get(key(ref)) : {}), ...data });
const cloudDoc = (name, id) => cloud.get(`${name}/${id}`);
const editCloud = (name, id, changes, updatedAt = new Date().toISOString()) =>
  write({ name, id }, { ...changes, updatedAt, version: (cloudDoc(name, id)?.version || 0) + 1 }, { merge: true });
let folder;

beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), "zouma-test-"));
  database = new Database({ app: { getPath: () => folder }, logger: { info() {}, error() {}, log() {} } });
  database.initialize();
  const names = ["getAll", "getById", "insert", "update", "delete", "restore", "upsertRemote", "applyBatch",
    "removeMissingRemote", "completeQueueItem", "beginUpload", "completeUpload", "getPendingQueue", "getTableSyncState", "markQueueProcessed",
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
  cloud = new Map();
  setDoc.mockImplementation(async (...args) => write(...args));
  deleteDoc.mockImplementation(async (ref) => { cloud.delete(key(ref)); });
  getDoc.mockImplementation(async (ref) => read(ref));
  runTransaction.mockImplementation(async (_db, run) => {
    const writes = [];
    const result = await run({
      get: async (ref) => {
        if (writes.length) throw new Error("reads must come before writes");
        return read(ref);
      },
      set: (...args) => writes.push(() => write(...args)),
      update: (ref, data) => writes.push(() => write(ref, data, { merge: true })),
      delete: (ref) => writes.push(() => cloud.delete(key(ref))),
    });
    writes.forEach((apply) => apply());
    return result;
  });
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

const returnItems = async (qty, refund, order) => returnOrderItems({
  clientId: "c1", order: order || (await client()).orders[0], index: 0, lines: [{ index: 0, qty }], refund, products: await products(),
});

test("a return puts goods back, records the refund, and cancelling it restores everything", async () => {
  await seed();
  await saveOrder({ clientId: "c1", form: form(3, 300), products: await products() });
  await returnItems(1, 100);
  const [order] = (await client()).orders;
  expect(order).toMatchObject({ total: "200.00", paidAmount: 200, cost: 120, profit: 80 });
  expect(order.payments.map((p) => p.amount)).toEqual([300, -100]);
  expect(await stock()).toBe(8);
  expect((await ledger())[0]).toMatchObject({ amount: 200, payments: order.payments });

  await cancelOrderReturn({ clientId: "c1", order, index: 0, returnId: order.returns[0].id });
  expect((await client()).orders[0]).toMatchObject({ total: "300.00", paidAmount: 300, cost: 180, returns: [] });
  expect(await stock()).toBe(7);
  expect((await ledger())[0]).toMatchObject({ amount: 300, payments: [{ amount: 300 }] });
});

test("returning a whole order keeps its payment and refund in the ledger and the cloud", async () => {
  await seed();
  await saveOrder({ clientId: "c1", form: form(2, 200), products: await products() });
  await returnItems(2, 200);
  await flush();
  const [order] = (await client()).orders;
  expect(order).toMatchObject({ items: [], total: "0.00", paidAmount: 0 });
  expect(cloudDoc("ledger", order.ledgerId)).toMatchObject({ amount: 0, payments: [{ amount: 200 }, { amount: -200 }] });
  expect(cloudDoc("products", "p1").stock).toBe(10);
});

test("a return or an edit made from an outdated copy of the order is refused", async () => {
  await seed();
  await saveOrder({ clientId: "c1", form: form(3, 300), products: await products() });
  const [stale] = (await client()).orders;
  await returnItems(1, 100);
  await expect(returnItems(1, 100, stale)).rejects.toThrow();
  await expect(saveOrder({
    clientId: "c1", form: { ...stale, notes: "x" }, products: await products(), editing: { order: stale, index: 0 },
  })).rejects.toThrow();
  expect(await stock()).toBe(8);
});

test("undoing a delivery after a refund does not bring back money that left", async () => {
  await seed();
  await saveOrder({ clientId: "c1", form: form(4, 300), products: await products() });
  const act = async (status) => changeOrderStatus({ clientId: "c1", order: (await client()).orders[0], index: 0, status });
  await act("DELIVERED");
  await returnItems(3, 300);
  await act("NEW");
  expect((await client()).orders[0]).toMatchObject({ total: "100.00", paidAmount: 100 });
});

test("a second payment is added with its own date and the first one stays", async () => {
  await seed();
  await saveOrder({ clientId: "c1", form: form(5, 100), products: await products() });
  const [first] = (await client()).orders;
  await saveOrder({ clientId: "c1", form: { ...form(5, 300), payments: [] }, products: await products(), editing: { order: first, index: 0 } });
  const [order] = (await client()).orders;
  expect(order.payments.map((p) => p.amount)).toEqual([100, 200]);
  expect(order.payments[0]).toEqual(first.payments[0]);
  expect((await ledger())[0]).toMatchObject({ amount: 300, payments: order.payments });
});

test("selling more than the stock saves nothing", async () => {
  await seed();
  await expect(saveOrder({ clientId: "c1", form: form(11, 50), products: await products() })).rejects.toThrow("شاحن (ناقص 1)");
  expect((await client()).orders).toEqual([]);
  expect(await stock()).toBe(10);
  expect(await ledger()).toEqual([]);
});

test("changing a price keeps a sale made while the window was open", async () => {
  await seed();
  const { stock: openedStock } = await repositories.products.getById("p1");
  await saveOrder({ clientId: "c1", form: form(3), products: await products() });
  await updateProduct("p1", { name: "شاحن", sellingPrice: 120, stock: openedStock }, openedStock);
  expect(await repositories.products.getById("p1")).toMatchObject({ sellingPrice: 120, stock: 7 });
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
  await addStockToProduct(product.id, { name: "كابل", wholesalePrice: 30, sellingPrice: 45, stock: 2 });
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
  const realTransaction = runTransaction.getMockImplementation();
  runTransaction.mockImplementationOnce(async (...args) => {
    const result = await realTransaction(...args);
    await new Promise((resolve) => { finishUpload = resolve; });
    return result;
  });
  await repositories.products.update("p1", { stock: 9 });
  const uploading = syncService.processQueue();
  while (!finishUpload) await new Promise((resolve) => setTimeout(resolve, 1));
  await repositories.products.update("p1", { stock: 8 });
  finishUpload();
  await uploading;
  expect(database.getPendingQueue()).toHaveLength(1);
  await flush();
  expect(cloudDoc("products", "p1").stock).toBe(8);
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

describe("the same client changed on the website while this device was offline", () => {
  const LATER = "2099-01-01T00:00:00.000Z";
  const EARLIER = "2000-01-01T00:00:00.000Z";
  const order = async (index = 0) => (await client()).orders[index];
  const saveHere = async (index, ...args) => saveOrder({
    clientId: "c1", form: form(...args), products: await products(),
    editing: index === null ? null : { order: await order(index), index },
  });
  const webOrder = (ledgerId, qty, paidAmount) => ({
    ...form(qty, paidAmount), items: [{ productId: "p1", name: "شاحن", qty, price: 100 * qty }], total: `${100 * qty}.00`, ledgerId,
  });
  const goOffline = () => jest.spyOn(syncService, "processQueue").mockResolvedValue();
  const goOnline = async () => { syncService.processQueue.mockRestore(); await syncService.processQueue(); };

  // عميل عليه أوردر واحد (2 قطعة، مدفوع 50) متزامن على الناحيتين، والمخزون 8
  beforeEach(async () => {
    await seed();
    await saveHere(null, 2, 50);
    await flush();
    expect(cloudDoc("products", "p1").stock).toBe(8);
    goOffline();
  });

  test("orders added on both sides are all kept and both sales leave the stock", async () => {
    await saveHere(null, 1, 10);
    editCloud("clients", "c1", { phone: "011", orders: [...cloudDoc("clients", "c1").orders, webOrder("web1", 3, 0)] });
    editCloud("products", "p1", { stock: 5 });
    await goOnline();
    for (const saved of [cloudDoc("clients", "c1"), await client()]) {
      expect(saved.orders.map((o) => o.items[0].qty).sort()).toEqual([1, 2, 3]);
      expect(saved.phone).toBe("011");
    }
    expect(cloudDoc("products", "p1").stock).toBe(4);
    expect(await stock()).toBe(4);
    expect(database.getPendingQueue()).toEqual([]);
  });

  test("a website change that arrives before the upload does not drop the local order", async () => {
    await saveHere(null, 1, 10);
    editCloud("clients", "c1", { orders: [...cloudDoc("clients", "c1").orders, webOrder("web1", 3, 0)] }, LATER);
    database.upsertRemote("customers", { id: "c1", ...cloudDoc("clients", "c1") });
    await goOnline();
    expect(cloudDoc("clients", "c1").orders).toHaveLength(3);
  });

  test("deleting one order here keeps the one added there", async () => {
    await removeOrder({ clientId: "c1", order: await order(), index: 0 });
    editCloud("clients", "c1", { orders: [...cloudDoc("clients", "c1").orders, webOrder("web1", 3, 0)] });
    await goOnline();
    expect(cloudDoc("clients", "c1").orders.map((o) => o.ledgerId)).toEqual(["web1"]);
  });

  test.each([
    ["the website edit is newer", LATER, 5, 90, 5],
    ["the local edit is newer", EARLIER, 3, 70, 7],
  ])("same order edited on both sides, %s: order, stock and ledger agree", async (_name, when, qty, paid, left) => {
    const { ledgerId } = await order();
    await saveHere(0, 3, 70);
    editCloud("clients", "c1", { orders: [webOrder(ledgerId, 5, 90)] }, when);
    editCloud("products", "p1", { stock: 5 });
    editCloud("ledger", ledgerId, { amount: 90 });
    await goOnline();
    expect(cloudDoc("clients", "c1").orders).toHaveLength(1);
    expect(cloudDoc("clients", "c1").orders[0].items[0].qty).toBe(qty);
    expect(cloudDoc("ledger", ledgerId).amount).toBe(paid);
    expect((await repositories.ledger.getById(ledgerId)).amount).toBe(paid);
    expect(cloudDoc("products", "p1").stock).toBe(left);
  });

  test("the same item returned here and on the website goes back to stock once", async () => {
    const { ledgerId } = await order();
    await returnOrderItems({ clientId: "c1", order: await order(), index: 0, lines: [{ index: 0, qty: 1 }], refund: 0, products: await products() });
    editCloud("clients", "c1", { orders: [{ ...webOrder(ledgerId, 1, 50), returns: [{ id: "web", total: 100, refund: 0, items: [] }] }] }, LATER);
    editCloud("products", "p1", { stock: 9 });
    await goOnline();
    expect(cloudDoc("clients", "c1").orders[0].returns.map((r) => r.id)).toEqual(["web"]);
    expect(cloudDoc("products", "p1").stock).toBe(9);
    expect(cloudDoc("ledger", ledgerId).amount).toBe(50);
  });

  test("an order deleted there but edited here survives with the right stock and ledger", async () => {
    const { ledgerId } = await order();
    await saveHere(0, 3, 70);
    editCloud("clients", "c1", { orders: [] }, LATER);
    editCloud("products", "p1", { stock: 10 });
    cloud.delete(`ledger/${ledgerId}`);
    await goOnline();
    expect(cloudDoc("clients", "c1").orders).toHaveLength(1);
    expect(cloudDoc("products", "p1").stock).toBe(7);
    expect(cloudDoc("ledger", ledgerId).amount).toBe(70);
  });

  test("a client deleted there but given an order here is kept", async () => {
    await saveHere(null, 1, 0);
    editCloud("clients", "c1", { isDeleted: true, deletedAt: LATER }, LATER);
    await goOnline();
    expect(cloudDoc("clients", "c1")).toMatchObject({ isDeleted: false, deletedAt: null });
  });

  test("a client deleted here with no change there stays deleted", async () => {
    await repositories.customers.delete("c1");
    await goOnline();
    expect(cloudDoc("clients", "c1").isDeleted).toBe(true);
  });

  test("closing the app right after an upload does not count the sale twice", async () => {
    await saveHere(null, 1, 0);
    jest.spyOn(window.electronAPI.localDatabase, "completeUpload").mockRejectedValue(new Error("closed"));
    jest.spyOn(console, "error").mockImplementation(() => {});
    await goOnline();
    expect(cloudDoc("products", "p1").stock).toBe(7);
    window.electronAPI.localDatabase.completeUpload.mockRestore();
    goOffline();
    await saveHere(null, 2, 0);
    await goOnline();
    expect(cloudDoc("products", "p1").stock).toBe(5);
    expect(cloudDoc("clients", "c1").orders).toHaveLength(3);
    expect(database.getPendingQueue()).toEqual([]);
  });

  test("an order saved during an upload is added on top of the merge", async () => {
    await saveHere(null, 1, 0);
    editCloud("clients", "c1", { orders: [...cloudDoc("clients", "c1").orders, webOrder("web1", 3, 0)] });
    editCloud("products", "p1", { stock: 5 });
    const realTransaction = runTransaction.getMockImplementation();
    runTransaction.mockImplementationOnce(async (...args) => {
      const result = await realTransaction(...args);
      await saveHere(null, 2, 0);
      return result;
    });
    await goOnline();
    await syncService.processQueue();
    expect(cloudDoc("clients", "c1").orders).toHaveLength(4);
    expect(cloudDoc("products", "p1").stock).toBe(2);
    expect(await stock()).toBe(2);
  });
});
