"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { Event } from "@/lib/validators/event";
import type { RatingSummary } from "@/lib/validators/review";
import { datePart } from "@/lib/event-design";
import { statusLabels } from "@/lib/status";
import Icon from "@/components/ui/Icon";
const PERIODS = [
  { value: "all", label: "Все даты" },
  { value: "upcoming", label: "Предстоящие" },
  { value: "week", label: "Ближайшие 7 дней" },
  { value: "month", label: "Этот месяц" },
  { value: "past", label: "Прошедшие" },
] as const;
type Period = (typeof PERIODS)[number]["value"];
const isPeriod = (value?: string): value is Period =>
  PERIODS.some((item) => item.value === value);

export type EventTableInitial = { q?: string; status?: string; period?: string };

function matchesPeriod(event: Event, period: Period, now: Date) {
  if (period === "all") return true;
  const start = new Date(event.startsAt);
  const end = new Date(event.endsAt);
  if (period === "past") return end < now;
  if (period === "upcoming") return end >= now;
  if (period === "week")
    return start >= now && start.getTime() < now.getTime() + 7 * 86400000;
  const month = (value: Date) =>
    datePart(value.toISOString(), { month: "numeric", year: "numeric" });
  return month(start) === month(now);
}

export default function EventTable({
  events,
  now,
  ratings = {},
  initial = {},
}: {
  events: Event[];
  now: string;
  ratings?: Record<string, RatingSummary>;
  initial?: EventTableInitial;
}) {
  const [query, setQuery] = useState(initial.q ?? "");
  const [status, setStatus] = useState(
    initial.status && initial.status in statusLabels ? initial.status : "all",
  );
  const [period, setPeriod] = useState<Period>(
    isPeriod(initial.period) ? initial.period : "all",
  );
  const nowDate = new Date(now);
  const filtered = events.filter(
    (e) =>
      (status === "all" || e.status === status) &&
      matchesPeriod(e, period, nowDate) &&
      e.title.toLowerCase().includes(query.trim().toLowerCase()),
  );
  useEffect(() => {
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (status !== "all") params.set("status", status);
    if (period !== "all") params.set("period", period);
    const qs = params.toString();
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`,
    );
  }, [query, status, period]);
  return (
    <section className="workspace-panel">
      <div className="table-filters">
        <label className="workspace-search">
          <Icon name="search" size={17} />
          <input
            aria-label="Поиск моих событий"
            placeholder="Найти своё событие"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <select
          aria-label="Статус события"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="all">Все статусы</option>
          {Object.entries(statusLabels)
            .filter(([key]) => !["CONFIRMED", "WAITLIST"].includes(key))
            .map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
        </select>
        <select
          aria-label="Период"
          value={period}
          onChange={(e) => setPeriod(e.target.value as Period)}
        >
          {PERIODS.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </div>
      <div className="workspace-table-wrap">
        <table className="workspace-table">
          <thead>
            <tr>
              <th>Событие</th>
              <th>Дата и время</th>
              <th>Участники</th>
              <th>Статус</th>
              <th>Оценка</th>
              <th>
                <span className="sr-only">Открыть</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((event) => (
              <tr key={event.id}>
                <td data-label="Событие">
                  <Link className="table-title" href={`/organizer/${event.id}`}>
                    {event.title}
                  </Link>
                  <small>{event.location}</small>
                </td>
                <td data-label="Дата и время">
                  {datePart(event.startsAt, {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}
                  <small>
                    {datePart(event.startsAt, {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}{" "}
                    · Астана
                  </small>
                </td>
                <td data-label="Участники">
                  <strong>{event.registeredCount}</strong> / {event.capacity}
                  <span className="capacity-meter">
                    <span
                      style={{
                        width: `${Math.min(100, (event.registeredCount / event.capacity) * 100)}%`,
                      }}
                    />
                  </span>
                </td>
                <td data-label="Статус">
                  <span
                    className={`status-tag status-${event.status.toLowerCase()}`}
                  >
                    {statusLabels[event.status]}
                  </span>
                </td>
                <td data-label="Оценка">
                  {new Date(event.endsAt) < nowDate &&
                  ratings[event.id]?.average != null
                    ? `${ratings[event.id].average!.toFixed(1)} ★ (${ratings[event.id].count})`
                    : "—"}
                </td>
                <td>
                  <Link
                    className="table-open"
                    href={`/organizer/${event.id}`}
                    aria-label={`Управлять: ${event.title}`}
                  >
                    <Icon name="arrow" size={18} />
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!filtered.length && (
        <div className="workspace-empty compact">
          <h2>Событий с такими условиями нет</h2>
          <p>Измените фильтр или создайте своё первое событие.</p>
          <Link href="/organizer/new" className="workspace-button">
            Создать событие
          </Link>
        </div>
      )}
    </section>
  );
}
