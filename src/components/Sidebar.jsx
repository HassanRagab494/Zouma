// Sidebar.js
import React, { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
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

// على الموبايل القائمة بتفتح فوق الصفحة من زرار الشريط العلوي، ومن مقاس md ثابتة على الجنب
function Sidebar({ open, onClose }) {
  const location = useLocation();

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const userData = JSON.parse(localStorage.getItem("userData")) || {};
  const isAdmin = userData?.role === "super_admin";
  const permissions = userData?.permissions || [];

  const allLinks = [
    { to: "/dashboard", key: "dashboard", icon: <FaHome size={18} />, label: "الرئيسية" },
    { to: "/clients", key: "clients", icon: <FaUsers size={18} />, label: "العملاء" },
    { to: "/clients-phonebook", key: "clients", icon: <FaAddressBook size={18} />, label: "دفتر الأرقام" },
    { to: "/profits", key: "profits", icon: <FaChartLine size={18} />, label: "الأرباح" },
    { to: "/orders", key: "orders", icon: <FaClipboardList size={18} />, label: "الطلبات" },
    { to: "/products", key: "products", icon: <FaBoxOpen size={18} />, label: "المخزون" },
    { to: "/ledger", key: "ledger", icon: <FaBook size={18} />, label: "الدفتر" },
  ];

  const allowedLinks = isAdmin
    ? allLinks
    : allLinks.filter(link => permissions.includes(link.key));

  return (
    <>
    {open && (
      <div
        data-testid="menu-backdrop"
        className="md:hidden fixed inset-x-0 bottom-0 top-[57px] z-[1035] bg-black/50"
        onClick={onClose}
      />
    )}
    <aside
      id="main-menu"
      className={`
        fixed top-[57px] bottom-0 left-0 w-[260px] md:w-[220px]
        bg-[#f5f5dc] dark:bg-gray-900 text-black dark:text-gray-200 
        shadow-md dark:shadow-none dark:border-r dark:border-gray-800
        transition-all duration-300 z-[1040]
        ${open ? "" : "max-md:invisible max-md:-translate-x-full"}
      `}
      dir="rtl"
    >
      <div className="flex flex-col h-full py-4 overflow-y-auto">

        {/* Header */}
        <h3 className="px-4 mb-6 font-black text-gray-800 dark:text-white tracking-wide">
          لوحة التحكم
        </h3>

        {/* Links */}
        <ul className="flex flex-col px-3 gap-1">
          {allowedLinks.map((item, idx) => {
            const isActive =
              location.pathname === item.to ||
              (item.to === "/dashboard" && location.pathname === "/");
            return (
              <li key={idx}>
                <Link
                  onClick={onClose}
                  to={item.to}
                  className={`
                    flex items-center gap-3 px-3 py-3 rounded-xl transition-all font-bold text-sm
                    ${isActive
                      ? "bg-blue-600 text-white shadow-md dark:shadow-none"
                      : "hover:bg-black/5 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-400 dark:hover:text-white"
                    }
                  `}
                >
                  <span className={`${isActive ? "text-white" : "text-gray-500 dark:text-gray-400"}`}>
                    {item.icon}
                  </span>
                  <span>
                    {item.label}
                  </span>
                </Link>
              </li>
            );
          })}

          {/* للأدمن فقط */}
          {isAdmin && (
            <>
              <li className="mt-4 pt-4 border-t border-gray-300 dark:border-gray-800">
                <Link
                  onClick={onClose}
                  to="/users-admin"
                  className={`
                    flex items-center gap-3 px-3 py-3 rounded-xl transition-all font-bold text-sm
                    ${location.pathname === "/users-admin"
                      ? "bg-purple-600 text-white shadow-md"
                      : "hover:bg-black/5 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-400 dark:hover:text-white"
                    }
                  `}
                >
                  <span className={`${location.pathname === "/users-admin" ? "text-white" : "text-purple-500"}`}>
                    <FaUserShield size={18} />
                  </span>
                  <span>
                    إدارة المستخدمين
                  </span>
                </Link>
              </li>

              <li>
                <Link
                  onClick={onClose}
                  to="/restore"
                  className={`
                    flex items-center gap-3 px-3 py-3 rounded-xl transition-all font-bold text-sm
                    ${location.pathname === "/restore"
                      ? "bg-amber-500 text-white shadow-md"
                      : "hover:bg-black/5 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-400 dark:hover:text-white"
                    }
                  `}
                >
                  <span className={`${location.pathname === "/restore" ? "text-white" : "text-amber-500"}`}>
                    <FaCloudDownloadAlt size={18} />
                  </span>
                  <span>
                    استرجاع البيانات
                  </span>
                </Link>
              </li>
            </>
          )}
        </ul>
      </div>
    </aside>
    </>
  );
}

export default Sidebar;
