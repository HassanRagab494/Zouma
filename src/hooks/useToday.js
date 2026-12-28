import { useEffect, useState } from "react";
import { localDate } from "../utils/localDate";

// بيتغير لوحده بعد نص الليل لو الصفحة مفتوحة
export function useToday() {
  const [today, setToday] = useState(() => localDate());
  useEffect(() => {
    const timer = setInterval(() => setToday(localDate()), 60000);
    return () => clearInterval(timer);
  }, []);
  return today;
}
