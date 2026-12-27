import { useEffect, useMemo } from "react";
import { localDatabaseApi } from "../api/localDatabaseApi";

function isDesktop() {
  return Boolean(window.electronAPI && window.electronAPI.localDatabase);
}

export function useLocalDatabaseChange(tableNames, callback) {
  const tableKey = Array.isArray(tableNames) ? tableNames.join(",") : tableNames;
  const tables = useMemo(() => tableKey.split(","), [tableKey]);

  useEffect(() => {
    if (!isDesktop()) {
      return undefined;
    }

    return localDatabaseApi.onChanged(({ tableName }) => {
      if (tables.includes(tableName)) {
        console.info("[ui] sqlite change received", { tableName });
        callback(tableName);
      }
    });
  }, [tables, callback]);
}
