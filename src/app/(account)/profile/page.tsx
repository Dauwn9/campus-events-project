import { requireAnyRole } from "@/lib/auth";
import {
  PageHeading,
  Stats,
  Panel,
  Empty,
} from "@/components/workspace/WorkspaceUI";
import Link from "next/link";
import ProfilePrivacy from "@/components/workspace/ProfilePrivacy";
import {
  getProfileDetails,
  getProfilePrivacy,
  getStudentAttendance,
} from "@/lib/services/users";
import StudentEventCard from "@/components/workspace/StudentEventCard";
import { logoutAction } from "@/app/campus-actions";
import { datePart } from "@/lib/event-design";

const roleLabels = {
  STUDENT: "Студент",
  ORGANIZER: "Организатор",
  ADMIN: "Администратор",
} as const;

export default async function ProfilePage() {
  const user = await requireAnyRole("STUDENT", "ORGANIZER", "ADMIN");
  const details = await getProfileDetails(user.id);
  const attendance =
    user.role === "STUDENT" ? await getStudentAttendance(user.id) : null;
  const visits = attendance?.progressVisits ?? 0;
  const isActive = attendance?.isActive ?? false;
  const history = attendance?.history ?? [];

  return (
    <>
      <PageHeading
        eyebrow="ЛИЧНЫЙ КАБИНЕТ / ПРОФИЛЬ"
        title={`Привет, ${user.name.split(" ")[0]}`}
        text="Ваши данные, интересы и посещения."
        action={
          <Link href="/profile/edit" className="workspace-button">
            Редактировать профиль
          </Link>
        }
      />
      {attendance && (
        <Stats
          items={[
            { label: "Посещено событий", value: attendance.visits },
            {
              label: "Статус участника",
              value: isActive ? "Активный" : "Стандартный",
              note: isActive
                ? "Доступна приоритетная запись"
                : "Активный статус — после 3 посещений",
            },
            {
              label: "Ваши регистрации",
              value: attendance.activeRegistrations,
            },
          ]}
        />
      )}
      <div className="workspace-columns">
        <Panel title="Личные данные">
          <dl className="profile-details">
            <div>
              <dt>Имя и фамилия</dt>
              <dd>{user.name}</dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd>{user.email}</dd>
            </div>
            <div>
              <dt>Учебная группа</dt>
              <dd>{user.group || "Не указана"}</dd>
            </div>
            <div>
              <dt>Высшая школа</dt>
              <dd>{user.school || "Не указана"}</dd>
            </div>
            <div>
              <dt>О себе</dt>
              <dd>{details.about || "Пока ничего не рассказано."}</dd>
            </div>
            <div>
              <dt>Интересы</dt>
              <dd>
                {details.interests.length ? (
                  <span className="category-filters">
                    {details.interests.map((item) => (
                      <span key={item} className="status-tag">
                        {item}
                      </span>
                    ))}
                  </span>
                ) : (
                  "Не выбраны"
                )}
              </dd>
            </div>
          </dl>
        </Panel>
        <aside className="workspace-panel profile-side">
          <span className="profile-avatar">
            {user.name
              .split(" ")
              .slice(0, 2)
              .map((namePart) => namePart[0])
              .join("")}
          </span>
          <h2>{user.name}</h2>
          <p>{roleLabels[user.role]}</p>
          {attendance && (
            <>
              <span className={`status-tag ${isActive ? "status-active" : ""}`}>
                {isActive ? "Активный" : "Стандартный"}
              </span>
              <div className="priority-progress">
                <span
                  style={{
                    width: `${isActive ? 100 : Math.min(100, (visits / 3) * 100)}%`,
                  }}
                />
              </div>
              <p>
                {isActive
                  ? "Вы активно участвуете в жизни кампуса. Продолжайте открывать новое!"
                  : `До активного статуса осталось ${Math.max(0, 3 - visits)} подтверждённых посещения.`}
              </p>
              {attendance.noShowCount > 0 && (
                <p className="form-error" role="note">
                  Есть пропуск без отмены записи. После второй неявки статус
                  и прогресс сбросятся.
                </p>
              )}
            </>
          )}
          <ProfilePrivacy
            userId={user.id}
            canBePrivate={user.role !== "ORGANIZER"}
            initialPrivate={await getProfilePrivacy(user.id)}
          />
          <form action={logoutAction}>
            <button className="workspace-button secondary">
              Выйти из аккаунта
            </button>
          </form>
        </aside>
      </div>
      {attendance && (
        <Panel title="История посещений">
          {history.length ? (
            <div className="student-events-list">
              {history.map((item) => (
                <StudentEventCard key={item.event.id} event={item.event}>
                  <div className="registration-status">
                    <span className="status-tag status-confirmed">Посещено</span>
                    <span className="attendance-yes">
                      {datePart(item.checkedInAt, {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </span>
                  </div>
                </StudentEventCard>
              ))}
            </div>
          ) : (
            <Empty
              title="У вас пока нет подтверждённых посещений"
              text="После первого отмеченного входа мероприятия появятся здесь."
              href="/"
              label="Посмотреть афишу"
            />
          )}
        </Panel>
      )}
    </>
  );
}
