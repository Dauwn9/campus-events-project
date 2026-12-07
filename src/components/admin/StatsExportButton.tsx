"use client";

import Icon from "@/components/ui/Icon";
import { statsEventsCsv, type StatsEventRow } from "@/lib/admin-detailed-stats";

/** Выгрузка таблицы событий в CSV прямо из браузера: те же строки, что на экране. */
export default function StatsExportButton({
  rows,
  fileName,
}: {
  rows: StatsEventRow[];
  fileName: string;
}) {
  const download = () => {
    const blob = new Blob([statsEventsCsv(rows)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <button
      type="button"
      className="workspace-button secondary stats-export"
      onClick={download}
      disabled={rows.length === 0}
    >
      <Icon name="download" size={15} />
      Скачать CSV
    </button>
  );
}
