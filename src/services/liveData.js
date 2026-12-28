import { collection, onSnapshot, query, where } from "firebase/firestore";
import { db } from "../firebaseConfig";

// كل الصفحات بتستخدم نفس الاستعلام بالظبط (من غير orderBy): Firestore بيشارك الاستماع
// بين المتشابه، فالبيانات بتتقرا مرة واحدة وبعدها التغييرات بس. الترتيب بيتعمل في الصفحة.
const listenTo = (name) => (onData, onError = () => {}) => onSnapshot(
  collection(db, name),
  (snapshot) => onData(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })).filter((item) => !item.isDeleted)),
  (error) => {
    console.error(`Error listening to ${name}:`, error);
    onError(error);
  }
);

export const listenToClients = listenTo("clients");
export const listenToProducts = listenTo("products");

// الحركات اليدوية تاريخها Timestamp من السيرفر، وبيكون فاضي لحظة التسجيل من غير estimate
export const listenToExpenses = (onData) => onSnapshot(
  query(collection(db, "ledger"), where("type", "==", "expense")),
  (snapshot) => onData(snapshot.docs.map((d) => d.data({ serverTimestamps: "estimate" }))),
  (error) => console.error("Error listening to expenses:", error)
);

const createdTime = (item) => (item.createdAt?.toDate ? item.createdAt.toDate() : new Date(item.createdAt)).getTime() || 0;
export const newestFirst = (items) =>
  items.filter((item) => item.createdAt !== undefined).sort((a, b) => createdTime(b) - createdTime(a));
