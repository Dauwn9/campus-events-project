import Link from "next/link";
import type { AttendanceStats as Stats } from "@/lib/admin-stats";

const weekFormatter = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "short",
  timeZone: "Asia/Almaty",
});
const dayFormatter = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "long",
  timeZone: "Asia/Almaty",
});

function plural(n: number, one: string, few: string, many: string) {
  const rule = new Intl.PluralRules("ru").select(n);
  return rule === "one" ? one : rule === "few" ? few : many;
}

/** Блок «Посещаемость» на обзоре админки. Все графики — одна серия, поэтому без легенды. */
export default function AttendanceStats({ stats }: { stats: Stats }) {
  const { attendance } = stats;
  const tiles = [
    {
      label: "Посещаемость",
      value: attendance.rate === null ? "—" : `${attendance.rate}%`,
      note: `${attendance.attended} из ${attendance.confirmed} записавшихся пришли`,
    },
    {
      label: "Неявки",
      value: attendance.noShows.toLocaleString("ru-RU"),
      note: "Записались, но не пришли",
    },
    {
      label: "Завершено событий",
      value: attendance.finishedEvents.toLocaleString("ru-RU"),
      note: "Опубликованных и прошедших",
    },
    {
      label: "Активные студенты",
      value: stats.activeStudents.toLocaleString("ru-RU"),
      note: "Статус «Активный»: 3 посещения",
    },
  ];
  const maxWeek = Math.max(1, ...stats.weeks.map((week) => week.count));
  const maxCategory = Math.max(1, ...stats.categories.map((c) => c.registrations));
  const weeksTotal = stats.weeks.reduce((sum, week) => sum + week.count, 0);

  return (
    <section className="admin-attendance" aria-labelledby="admin-attendance-title">
      <div className="admin-attendance-heading">
        <span className="admin-card-kicker">ПОСЕЩАЕМОСТЬ</span>
        <h2 id="admin-attendance-title">Кто приходит на события</h2>
      </div>

      <div className="admin-metrics" aria-label="Показатели посещаемости">
        {tiles.map((tile) => (
          <article className="admin-metric-card" key={tile.label}>
            <p>{tile.label}</p>
            <strong>{tile.value}</strong>
            <span className="admin-attendance-note">{tile.note}</span>
          </article>
        ))}
      </div>

      <div className="admin-attendance-grid">
        <article className="admin-dashboard-card">
          <span className="admin-card-kicker">ЗАПИСИ</span>
          <h3 className="admin-attendance-card-title">Записи по неделям</h3>
          <p className="admin-card-description">
            {weeksTotal} {plural(weeksTotal, "запись", "записи", "записей")} за 8 недель,
            включая отменённые и лист ожидания.
          </p>
          <div className="admin-week-chart" aria-hidden="true">
            {stats.weeks.map((week) => {
              const label = weekFormatter.format(new Date(week.start));
              return (
                <div
                  key={week.start}
                  className="admin-week-column"
                  title={`Неделя с ${label}: ${week.count}`}
                >
                  <span className="admin-week-value">{week.count || ""}</span>
                  <span className="admin-week-track">
                    <span
                      className="admin-week-bar"
                      style={{ height: `${(week.count / maxWeek) * 100}%` }}
                    />
                  </span>
                  <span className="admin-week-label">{label}</span>
                </div>
              );
            })}
          </div>
          <table className="sr-only">
            <caption>Записи по неделям</caption>
            <tbody>
              {stats.weeks.map((week) => (
                <tr key={week.start}>
                  <th scope="row">Неделя с {weekFormatter.format(new Date(week.start))}</th>
                  <td>{week.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </article>

        <article className="admin-dashboard-card">
          <span className="admin-card-kicker">КАТЕГОРИИ</span>
          <h3 className="admin-attendance-card-title">Популярные категории</h3>
          <p className="admin-card-description">Подтверждённые записи по категориям.</p>
          {stats.categories.length === 0 ? (
            <p className="admin-chart-empty">Пока нет записей</p>
          ) : (
            <ul className="admin-hbar-list">
              {stats.categories.map((category) => (
                <li key={category.id} title={`${category.name}: ${category.registrations}`}>
                  <span className="admin-hbar-heading">
                    <span>{category.name}</span>
                    <strong>{category.registrations}</strong>
                  </span>
                  <span className="admin-popular-track" aria-hidden="true">
                    <span
                      className="admin-popular-bar"
                      style={{ width: `${(category.registrations / maxCategory) * 100}%` }}
                    />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </article>

        <article className="admin-dashboard-card admin-attendance-events">
          <span className="admin-card-kicker">ПРОШЕДШИЕ СОБЫТИЯ</span>
          <h3 className="admin-attendance-card-title">Пришли из записавшихся</h3>
          {stats.recentEvents.length === 0 ? (
            <p className="admin-chart-empty">Завершённых событий с записями пока нет</p>
          ) : (
            <ul className="admin-hbar-list">
              {stats.recentEvents.map((event) => (
                <li
                  key={event.id}
                  title={`${event.title}: пришли ${event.attended} из ${event.confirmed}`}
                >
                  <span className="admin-hbar-heading">
                    <Link href={`/events/${event.id}`}>{event.title}</Link>
                    <strong>
                      {event.rate === null ? "—" : `${event.rate}%`}
                      <small>
                        {event.attended}/{event.confirmed}
                      </small>
                    </strong>
                  </span>
                  <span className="admin-popular-track" aria-hidden="true">
                    <span
                      className="admin-popular-bar"
                      style={{ width: `${event.rate ?? 0}%` }}
                    />
                  </span>
                  <small className="admin-hbar-date">
                    {dayFormatter.format(new Date(event.endsAt))}
                  </small>
                </li>
              ))}
            </ul>
          )}
        </article>
      </div>
    </section>
  );
}
