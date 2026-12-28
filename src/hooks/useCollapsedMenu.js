import { useState } from "react";

const KEY = "menuCollapsed";

// اختيار تصغير القائمة بيفضل محفوظ على الجهاز
export function useCollapsedMenu() {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(KEY) === "true");
  const toggle = () => {
    localStorage.setItem(KEY, String(!collapsed));
    setCollapsed(!collapsed);
  };
  return [collapsed, toggle];
}
