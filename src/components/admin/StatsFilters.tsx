"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Icon from "@/components/ui/Icon";
import HistoryDatePicker from "@/components/admin/HistoryDatePicker";
import HistoryFilterSelect from "@/components/admin/HistoryFilterSelect";
import type { DetailedStatsFilters } from "@/lib/admin-detailed-stats";

type Options = {
  categories: { id: string; name: string }[];
  organizers: { id: string; name: string }[];
  schools: string[];
};

function eventsLabel(count: number) {
  const rule = new Intl.PluralRules("ru").select(count);
  return rule === "one" ? "событие" : rule === "few" ? "события" : "событий";
}

/** Фильтры вкладки «Статистика»: пишут выбор в адрес, страница пересчитывается на сервере. */
export default function StatsFilters({
  initialFilters,
  options,
  totalCount,
  now,
}: {
  initialFilters: DetailedStatsFilters;
  options: Options;
  totalCount: number;
  now: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [filters, setFilters] = useState<DetailedStatsFilters>(initialFilters);
  const firstRender = useRef(true);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => {
      if (value) params.set(key, value);
    });
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [filters, pathname, router]);

  const select = (key: keyof DetailedStatsFilters, value: string) =>
    setFilters((current) => ({ ...current, [key]: value === "all" ? undefined : value }));

  return (
    <section
      className="workspace-panel history-filter-panel stats-filter-panel"
      aria-label="Фильтры статистики"
    >
      <div className="history-filter-heading">
        <div className="history-filter-title">
          <span className="history-filter-icon">
            <Icon name="spark" size={17} />
          </span>
          <div>
            <span className="history-filter-eyebrow">ФИЛЬТРЫ</span>
            <h2>Период и срез</h2>
          </div>
        </div>
        <span className="history-result-count" role="status" aria-live="polite">
          <strong>{totalCount}</strong> {eventsLabel(totalCount)}
        </span>
      </div>

      <div className="stats-filter-controls">
        <HistoryFilterSelect
          label="Категория"
          value={filters.category ?? "all"}
          options={[
            { value: "all", label: "Все категории" },
            ...options.categories.map((category) => ({
              value: category.id,
              label: category.name,
            })),
          ]}
          onChange={(value) => select("category", value)}
        />
        <HistoryFilterSelect
          label="Высшая школа студентов"
          value={filters.school ?? "all"}
          options={[
            { value: "all", label: "Все школы" },
            ...options.schools.map((school) => ({ value: school, label: school })),
          ]}
          onChange={(value) => select("school", value)}
        />
        <HistoryFilterSelect
          label="Организатор"
          value={filters.organizer ?? "all"}
          options={[
            { value: "all", label: "Все организаторы" },
            ...options.organizers.map((organizer) => ({
              value: organizer.id,
              label: organizer.name,
            })),
          ]}
          onChange={(value) => select("organizer", value)}
        />
      </div>

      <div className="history-filter-row">
        <HistoryDatePicker
          from={filters.from}
          to={filters.to}
          now={now}
          onRangeChange={(from, to) =>
            setFilters((current) => ({
              ...current,
              from: from || undefined,
              to: to || undefined,
            }))
          }
        />
        <button
          type="button"
          className="workspace-button secondary history-reset"
          onClick={() => setFilters({})}
        >
          Сбросить фильтры
        </button>
      </div>
      <p className="stats-filter-hint">
        Период — по дате начала события. Школа — по студентам: считаются только их записи.
      </p>
    </section>
  );
}
