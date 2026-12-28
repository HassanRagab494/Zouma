import {
  FaHome,
  FaUsers,
  FaChartLine,
  FaClipboardList,
  FaBoxOpen,
  FaUserShield,
  FaAddressBook,
  FaCloudDownloadAlt,
  FaBook,
} from "react-icons/fa";

// الترتيب مهم: أول أربع صفحات مسموحة هي اللي بتظهر في الشريط السفلي على الموبايل
const LINKS = [
  { to: "/dashboard", key: "dashboard", Icon: FaHome, label: "الرئيسية" },
  { to: "/orders", key: "orders", Icon: FaClipboardList, label: "الطلبات" },
  { to: "/clients", key: "clients", Icon: FaUsers, label: "العملاء" },
  { to: "/products", key: "products", Icon: FaBoxOpen, label: "المخزون" },
  { to: "/clients-phonebook", key: "clients", Icon: FaAddressBook, label: "دفتر الأرقام" },
  { to: "/ledger", key: "ledger", Icon: FaBook, label: "الدفتر" },
  { to: "/profits", key: "profits", Icon: FaChartLine, label: "الأرباح" },
];
const ADMIN_LINKS = [
  { to: "/users-admin", Icon: FaUserShield, label: "إدارة المستخدمين" },
  { to: "/restore", Icon: FaCloudDownloadAlt, label: "استرجاع البيانات" },
];

export function getMenuLinks() {
  const user = JSON.parse(localStorage.getItem("userData")) || {};
  if (user.role === "super_admin") return { links: LINKS, adminLinks: ADMIN_LINKS };
  return { links: LINKS.filter((link) => (user.permissions || []).includes(link.key)), adminLinks: [] };
}

export const isActiveLink = (to, pathname) => pathname === to || (to === "/dashboard" && pathname === "/");
