import Link from "next/link";
import StatsFilters from "@/components/admin/StatsFilters";
import StatsExportButton from "@/components/admin/StatsExportButton";
import { getAdminDetailedStats } from "@/lib/services/admin";
import {
  localDateKey,
  parseStatsFilters,
  type StatsGroupRow,
  type TimelineGranularity,
} from "@/lib/admin-detailed-stats";

const ZONE = "Asia/Qyzylorda"; // UTC+5, как во всей админке

const dayFormatter = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: ZONE,
});
const bucketFormatters: Record<TimelineGranularity, Intl.DateTimeFormat> = {
  day: new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short", timeZone: ZONE }),
  week: new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short", timeZone: ZONE }),
  month: new Intl.DateTimeFormat("ru-RU", { month: "short", year: "2-digit", timeZone: ZONE }),
};
const granularityLabel: Record<TimelineGranularity, string> = {
  day: "по дням",
  week: "по неделям",
  month: "по месяцам",
};

const pct = (value: number | null) => (value === null ? "—" : `${value}%`);
const rating = (value: number | null) =>
  value === null ? "—" : value.toLocaleString("ru-RU", { minimumFractionDigits: 1 });
const num = (value: number) => value.toLocaleString("ru-RU");

function GroupTable({
  rows,
  nameLabel,
  link,
}: {
  rows: StatsGroupRow[];
  nameLabel: string;
  link?: (id: string) => string;
}) {
  if (!rows.length) return <p className="table-empty">Нет событий за выбранный срез.</p>;
  return (
    <div className="workspace-table-wrap stats-table-wrap">
      <table className="workspace-table stats-table">
        <thead>
          <tr>
            <th scope="col">{nameLabel}</th>
            <th scope="col">События</th>
            <th scope="col">Записи</th>
            <th scope="col">Пришли</th>
            <th scope="col">Посещаемость</th>
            <th scope="col">Оценка</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td>{link ? <Link href={link(row.id)}>{row.name}</Link> : row.name}</td>
              <td data-label="События">{num(row.events)}</td>
              <td data-label="Записи">{num(row.confirmed)}</td>
              <td data-label="Пришли">{num(row.attended)}</td>
              <td data-label="Посещаемость">{pct(row.rate)}</td>
              <td data-label="Оценка">
                {rating(row.avgRating)}
                {row.reviews > 0 && <small>{row.reviews} отз.</small>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function AdminStatsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const filters = parseStatsFilters(await searchParams);
  const stats = await getAdminDetailedStats(filters);
  const { totals, timeline } = stats;

  const tiles = [
    { label: "События", value: num(totals.events), note: `из них прошли: ${totals.finishedEvents}` },
    {
      label: "Подтверждённые записи",
      value: num(totals.confirmed),
      note: `лист ожидания ${totals.waitlist} · отмены ${totals.cancelled}`,
    },
    {
      label: "Заполненность",
      value: pct(totals.fillRate),
      note: `${num(totals.confirmed)} из ${num(totals.capacity)} мест`,
    },
    {
      label: "Посещаемость",
      value: pct(totals.attendanceRate),
      note: `пришли ${totals.attended}, не пришли ${totals.noShows}`,
    },
    {
      label: "Средняя оценка",
      value: rating(totals.avgRating),
      note: `${totals.reviews} отзывов`,
    },
  ];

  const maxBucket = Math.max(1, ...timeline.buckets.map((bucket) => bucket.count));
  const bucketsTotal = timeline.buckets.reduce((sum, bucket) => sum + bucket.count, 0);
  // Подписи не должны слипаться: на длинном графике показываем каждую n-ю.
  const labelStep = Math.ceil(timeline.buckets.length / 12);
  const maxSchool = Math.max(1, ...stats.schools.map((school) => school.confirmed));
  const periodLabel =
    filters.from || filters.to
      ? `${filters.from ? dayFormatter.format(new Date(`${filters.from}T12:00:00+05:00`)) : "…"} — ${
          filters.to ? dayFormatter.format(new Date(`${filters.to}T12:00:00+05:00`)) : "сегодня и далее"
        }`
      : "за всё время";
  const nowIso = new Date().toISOString();
  const today = localDateKey(nowIso);

  return (
    <div className="admin-dashboard stats-page">
      <div className="admin-dashboard-heading">
        <div>
          <p className="admin-eyebrow">
            <span className="admin-live-dot" />
            AIU CAMPUS EVENTS <span>/</span> СТАТИСТИКА
          </p>
          <h1>Подробная статистика</h1>
          <p>
            Записи, посещаемость и оценки по опубликованным и прошедшим событиям, включая
            архив. Период: {periodLabel}
          </p>
        </div>
      </div>

      <StatsFilters
        initialFilters={filters}
        options={stats.options}
        totalCount={totals.events}
        now={nowIso}
      />

      <section className="admin-metrics stats-metrics" aria-label="Итоги за выбранный срез">
        {tiles.map((tile) => (
          <article className="admin-metric-card" key={tile.label}>
            <p>{tile.label}</p>
            <strong>{tile.value}</strong>
            <span className="admin-attendance-note">{tile.note}</span>
          </article>
        ))}
      </section>

      <div className="admin-attendance-grid stats-grid">
        <article className="admin-dashboard-card">
          <span className="admin-card-kicker">ДИНАМИКА</span>
          <h2 className="admin-attendance-card-title">Записи {granularityLabel[timeline.granularity]}</h2>
          <p className="admin-card-description">
            {num(bucketsTotal)} — все записи на события среза, включая отменённые и лист
            ожидания, по дате записи.
          </p>
          <div
            className="admin-week-chart stats-chart"
            style={{ gridTemplateColumns: `repeat(${timeline.buckets.length}, minmax(0, 1fr))` }}
            aria-hidden="true"
          >
            {timeline.buckets.map((bucket, index) => {
              const label = bucketFormatters[timeline.granularity].format(new Date(bucket.start));
              return (
                <div key={bucket.start} className="admin-week-column" title={`${label}: ${bucket.count}`}>
                  <span className="admin-week-value">
                    {timeline.buckets.length <= 16 && bucket.count ? bucket.count : ""}
                  </span>
                  <span className="admin-week-track">
                    <span
                      className="admin-week-bar"
                      style={{ height: `${(bucket.count / maxBucket) * 100}%` }}
                    />
                  </span>
                  <span className="admin-week-label">{index % labelStep === 0 ? label : ""}</span>
                </div>
              );
            })}
          </div>
          <table className="sr-only">
            <caption>Записи {granularityLabel[timeline.granularity]}</caption>
            <tbody>
              {timeline.buckets.map((bucket) => (
                <tr key={bucket.start}>
                  <th scope="row">
                    {bucketFormatters[timeline.granularity].format(new Date(bucket.start))}
                  </th>
                  <td>{bucket.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </article>

        <article className="admin-dashboard-card">
          <span className="admin-card-kicker">ВЫСШИЕ ШКОЛЫ</span>
          <h2 className="admin-attendance-card-title">Кто записывается</h2>
          <p className="admin-card-description">
            Подтверждённые записи студентов и доля пришедших на прошедшие события.
          </p>
          {stats.schools.length === 0 ? (
            <p className="admin-chart-empty">Записей нет</p>
          ) : (
            <ul className="admin-hbar-list">
              {stats.schools.map((school) => (
                <li key={school.name}>
                  <span className="admin-hbar-heading">
                    <span title={school.name}>{school.name}</span>
                    <strong>
                      {school.confirmed}
                      <small>{pct(school.rate)}</small>
                    </strong>
                  </span>
                  <span className="admin-popular-track" aria-hidden="true">
                    <span
                      className="admin-popular-bar"
                      style={{ width: `${(school.confirmed / maxSchool) * 100}%` }}
                    />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </article>
      </div>

      <section className="admin-dashboard-card stats-section" aria-labelledby="stats-categories">
        <span className="admin-card-kicker">КАТЕГОРИИ</span>
        <h2 className="admin-attendance-card-title" id="stats-categories">
          По категориям
        </h2>
        <GroupTable rows={stats.categories} nameLabel="Категория" />
      </section>

      <section className="admin-dashboard-card stats-section" aria-labelledby="stats-organizers">
        <span className="admin-card-kicker">ОРГАНИЗАТОРЫ</span>
        <h2 className="admin-attendance-card-title" id="stats-organizers">
          По организаторам
        </h2>
        <GroupTable
          rows={stats.organizers}
          nameLabel="Организатор"
          link={(id) => `/users/${id}`}
        />
      </section>

      <section className="admin-dashboard-card stats-section" aria-labelledby="stats-events">
        <div className="admin-card-heading">
          <div>
            <span className="admin-card-kicker">СОБЫТИЯ</span>
            <h2 className="admin-attendance-card-title" id="stats-events">
              Все события среза
            </h2>
          </div>
          <StatsExportButton rows={stats.events} fileName={`statistika-${today}.csv`} />
        </div>
        {!stats.events.length ? (
          <p className="table-empty">Нет событий за выбранный срез.</p>
        ) : (
          <div className="workspace-table-wrap stats-table-wrap">
            <table className="workspace-table stats-table">
              <thead>
                <tr>
                  <th scope="col">Событие</th>
                  <th scope="col">Дата</th>
                  <th scope="col">Записано</th>
                  <th scope="col">Пришли</th>
                  <th scope="col">Посещаемость</th>
                  <th scope="col">Оценка</th>
                </tr>
              </thead>
              <tbody>
                {stats.events.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <Link href={`/events/${row.id}`}>{row.title}</Link>
                      <small>
                        {row.categoryName} · {row.organizerName}
                      </small>
                    </td>
                    <td data-label="Дата">{dayFormatter.format(new Date(row.startsAt))}</td>
                    <td data-label="Записано">
                      {row.confirmed} / {row.capacity}
                      {row.waitlist > 0 && <small>ожидают {row.waitlist}</small>}
                    </td>
                    <td data-label="Пришли">{row.finished ? row.attended : "—"}</td>
                    <td data-label="Посещаемость">
                      {row.finished ? pct(row.rate) : <small>ещё не прошло</small>}
                    </td>
                    <td data-label="Оценка">
                      {rating(row.avgRating)}
                      {row.reviews > 0 && <small>{row.reviews} отз.</small>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
