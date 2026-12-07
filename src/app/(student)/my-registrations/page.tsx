import Link from "next/link";
import QRCode from "qrcode";
import { ticketQROptions } from "@/lib/qr";
import {
  filterMyRegistrations,
  getMyRegistrations,
} from "@/lib/services/registrations";
import { getMyReviewState } from "@/lib/services/reviews";
import { myRegistrationsFilterSchema } from "@/lib/validators/registration";
import { requireRole } from "@/lib/auth";
import {
  PageHeading,
  Stats,
  Status,
  Empty,
} from "@/components/workspace/WorkspaceUI";
import StudentEventCard from "@/components/workspace/StudentEventCard";
import ActionForm from "@/components/workspace/ActionForm";
import { cancelRegistrationAction } from "@/app/campus-actions";
import { datePart } from "@/lib/event-design";
export default async function MyRegistrationsPage({
  searchParams,
}: {
  searchParams: Promise<{ when?: string | string[] }>;
}) {
  const query = await searchParams;
  const filter = myRegistrationsFilterSchema.parse(
    typeof query.when === "string" ? query.when : undefined,
  );
  const [student, myRegistrations] = await Promise.all([
    requireRole("STUDENT"),
    getMyRegistrations(),
  ]);
  const all = [...myRegistrations];
  const now = new Date();
  const registrations = filterMyRegistrations(all, filter, now.getTime());
  const reviewStates = new Map<
    string,
    Awaited<ReturnType<typeof getMyReviewState>>
  >(
    filter === "past"
      ? await Promise.all(
          registrations
            .filter((registration) => registration.checkedInAt)
            .map(async (registration) => [
              registration.eventId,
              await getMyReviewState(student, registration.eventId),
            ] as const),
        )
      : [],
  );
  const emptyStates = {
    upcoming: {
      title: "Предстоящих записей пока нет",
      text: "Выберите событие в афише и запишитесь. Ваш билет появится здесь.",
      href: "/",
      label: "Посмотреть афишу",
    },
    past: {
      title: "Прошедших встреч пока нет",
      text: "После завершения события ваша запись появится здесь.",
    },
    waitlist: {
      title: "Вы не в листе ожидания",
      text: "Если свободных мест не будет, запись в очередь появится в этом разделе.",
      href: "/",
      label: "Посмотреть афишу",
    },
    cancelled: {
      title: "Отменённых записей нет",
      text: "Отменённые вами записи и отменённые события будут собраны здесь.",
    },
  } satisfies Record<
    typeof filter,
    { title: string; text: string; href?: string; label?: string }
  >;
  return (
    <>
      <PageHeading
        eyebrow="ЛИЧНЫЙ КАБИНЕТ / БИЛЕТЫ"
        title="Мои регистрации"
        text="Ваши планы, билеты на вход и история встреч в одном месте."
      />
      <Stats
        items={[
          {
            label: "Предстоящих встреч",
            value: filterMyRegistrations(all, "upcoming", now.getTime()).length,
          },
          {
            label: "В листе ожидания",
            value: all.filter((r) => r.status === "WAITLIST").length,
          },
          {
            label: "Подтверждённых посещений",
            value: all.filter((r) => r.checkedInAt).length,
          },
        ]}
      />
      <nav className="workspace-tabs" aria-label="Фильтр регистраций">
        {[
          { id: "upcoming", label: "Предстоящие" },
          { id: "past", label: "Прошедшие" },
          { id: "waitlist", label: "Лист ожидания" },
          { id: "cancelled", label: "Отменённые" },
        ].map((t) => (
          <Link
            key={t.id}
            className={filter === t.id ? "active" : ""}
            aria-current={filter === t.id ? "page" : undefined}
            href={`/my-registrations?when=${t.id}`}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {registrations.length ? (
        <div className="student-events-list">
          {await Promise.all(
            registrations.map(async (r) => {
              const reviewState = reviewStates.get(r.eventId);
              const active =
                r.status === "CONFIRMED" &&
                r.event.status === "PUBLISHED" &&
                Date.parse(r.event.endsAt) >= now.getTime();
              const qr =
                active && r.qrToken
                  ? await QRCode.toDataURL(r.qrToken, ticketQROptions)
                  : null;
              return (
                <StudentEventCard key={r.id} event={r.event}>
                  <div className="registration-status">
                    <Status value={r.status} />
                    {r.event.status === "CANCELLED" && (
                      <Status value={r.event.status} />
                    )}
                    {r.checkedInAt && (
                      <span className="attendance-yes">
                        Посещение подтверждено ·{" "}
                        {datePart(r.checkedInAt, {
                          day: "numeric",
                          month: "short",
                        })}
                      </span>
                    )}
                    {/* Свою оценку показываем всегда; изменить или поставить — пока открыт срок. */}
                    {reviewState?.review ? (
                      <span className="flex items-center gap-2 text-sm">
                        <span>
                          Ваша оценка: {"★".repeat(reviewState.review.rating)}
                          {"☆".repeat(5 - reviewState.review.rating)}
                        </span>
                        {reviewState.canReview && (
                          <Link
                            href={`/events/${r.eventId}#reviews`}
                            className="hover:underline"
                          >
                            Изменить
                          </Link>
                        )}
                      </span>
                    ) : (
                      reviewState?.canReview && (
                        <Link
                          href={`/events/${r.eventId}#reviews`}
                          className="workspace-button"
                        >
                          Оценить
                        </Link>
                      )
                    )}
                  </div>
                  {qr && (
                    <details className="ticket-details">
                      <summary>
                        Показать QR-билет <span>↗</span>
                      </summary>
                      <div className="ticket">
                        <div>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={qr}
                            alt={`QR-билет на ${r.event.title}`}
                            width={210}
                            height={210}
                          />
                        </div>
                        <div>
                          <span className="section-kicker">
                            КОД ДЛЯ РУЧНОГО ВВОДА
                          </span>
                          {r.shortCode && <strong>{r.shortCode}</strong>}
                          <p>
                            Покажите этот QR организатору на входе. Билет
                            действует один раз и только на это событие.
                          </p>
                          <a href={qr} download={`AIU-ticket-${r.id}.png`}>
                            Скачать QR
                          </a>
                        </div>
                      </div>
                    </details>
                  )}
                  {r.status === "WAITLIST" && (
                    <p className="form-info">
                      Вы в очереди. Если место освободится, запись автоматически
                      подтвердится и здесь появится QR.
                    </p>
                  )}
                  {r.event.status === "CANCELLED" && (
                    <p className="form-error">Организатор отменил событие.</p>
                  )}
                  {r.status !== "CANCELLED" &&
                    !r.checkedInAt &&
                    Date.parse(r.event.startsAt) > now.getTime() && (
                      <ActionForm
                        action={cancelRegistrationAction.bind(null, r.id)}
                        confirm="Отменить вашу запись на это событие?"
                      >
                        <button className="workspace-button secondary danger">
                          Отменить запись
                        </button>
                      </ActionForm>
                    )}
                </StudentEventCard>
              );
            }),
          )}
        </div>
      ) : (
        <Empty {...emptyStates[filter]} />
      )}
    </>
  );
}
