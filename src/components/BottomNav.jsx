import React, { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { FaEllipsisH } from "react-icons/fa";
import { getMenuLinks, isActiveLink } from "../constants/menuLinks";

const MAX_TABS = 5;
const tabClass = (active) =>
  `flex-1 min-w-0 h-[60px] flex flex-col items-center justify-center gap-1 text-xs font-bold transition-colors ${
    active ? "text-blue-700 dark:text-blue-400" : "text-gray-600 dark:text-gray-400"
  }`;
const pillClass = (active) => `w-12 h-7 flex items-center justify-center rounded-full ${active ? "bg-blue-600 text-white" : ""}`;

// قائمة الموبايل: أهم الصفحات تحت، والباقي في لوحة "المزيد"
export default function BottomNav() {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const { links, adminLinks } = getMenuLinks();
  const all = [...links, ...adminLinks];
  const tabs = all.length <= MAX_TABS ? all : all.slice(0, MAX_TABS - 1);
  const more = all.slice(tabs.length);
  const moreActive = open || more.some(({ to }) => isActiveLink(to, pathname));

  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => { if (event.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <div className="md:hidden" dir="rtl">
      {open && <div data-testid="menu-backdrop" className="fixed inset-0 z-[1035] bg-black/50" onClick={() => setOpen(false)} />}
      <nav
        aria-label="القائمة الرئيسية"
        className="fixed bottom-0 inset-x-0 z-[1040] bg-[#f5f5dc] dark:bg-gray-900 border-t border-[#e3e3c3] dark:border-gray-800 pb-[env(safe-area-inset-bottom)]"
      >
        {open && (
          <ul id="more-menu" className="grid grid-cols-2 gap-2 p-4 border-b border-[#e3e3c3] dark:border-gray-800">
            {more.map(({ to, Icon, label }) => {
              const active = isActiveLink(to, pathname);
              return (
                <li key={to}>
                  <Link
                    to={to}
                    onClick={() => setOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={`flex items-center gap-3 h-12 px-4 rounded-xl text-sm font-bold ${
                      active ? "bg-blue-600 text-white" : "bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200"
                    }`}
                  >
                    <Icon size={18} className="shrink-0" aria-hidden="true" />
                    {label}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        <div className="flex px-1">
          {tabs.map(({ to, Icon, label }) => {
            const active = !open && isActiveLink(to, pathname);
            return (
              <Link key={to} to={to} onClick={() => setOpen(false)} aria-current={active ? "page" : undefined} className={tabClass(active)}>
                <span className={pillClass(active)}><Icon size={18} aria-hidden="true" /></span>
                {label}
              </Link>
            );
          })}
          {more.length > 0 && (
            <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="more-menu" className={tabClass(moreActive)}>
              <span className={pillClass(moreActive)}><FaEllipsisH size={18} aria-hidden="true" /></span>
              المزيد
            </button>
          )}
        </div>
      </nav>
    </div>
  );
}
