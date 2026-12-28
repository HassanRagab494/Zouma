import React from "react";
import { Link, useLocation } from "react-router-dom";
import { getMenuLinks, isActiveLink } from "../constants/menuLinks";

// القائمة الجانبية من مقاس md، وبتتصغر لأيقونات. على الموبايل بيظهر BottomNav بدلها
function Sidebar({ collapsed }) {
  const { pathname } = useLocation();
  const { links, adminLinks } = getMenuLinks();

  const renderLink = ({ to, Icon, label }) => {
    const isActive = isActiveLink(to, pathname);
    return (
      <li key={to}>
        <Link
          to={to}
          title={collapsed ? label : undefined}
          aria-current={isActive ? "page" : undefined}
          className={`flex items-center gap-3 h-11 px-3.5 rounded-xl font-bold text-sm whitespace-nowrap overflow-hidden transition-colors ${
            isActive
              ? "bg-blue-600 text-white"
              : "text-gray-700 dark:text-gray-300 hover:bg-black/5 dark:hover:bg-gray-800 hover:text-black dark:hover:text-white"
          }`}
        >
          <Icon size={18} className="shrink-0" aria-hidden="true" />
          <span className={collapsed ? "sr-only" : ""}>{label}</span>
        </Link>
      </li>
    );
  };

  return (
    <aside
      id="main-menu"
      dir="rtl"
      className={`max-md:hidden fixed top-[57px] bottom-0 right-0 z-[1028] ${collapsed ? "w-[70px]" : "w-[220px]"}
        bg-[#f5f5dc] dark:bg-gray-900 border-l border-[#e3e3c3] dark:border-gray-800
        transition-[width] duration-200 motion-reduce:transition-none`}
    >
      <nav aria-label="القائمة الرئيسية" className="h-full overflow-y-auto overflow-x-hidden px-3 py-4">
        <ul className="flex flex-col gap-1">{links.map(renderLink)}</ul>
        {adminLinks.length > 0 && (
          <ul className="flex flex-col gap-1 mt-4 pt-4 border-t border-[#e3e3c3] dark:border-gray-800">{adminLinks.map(renderLink)}</ul>
        )}
      </nav>
    </aside>
  );
}

export default Sidebar;
