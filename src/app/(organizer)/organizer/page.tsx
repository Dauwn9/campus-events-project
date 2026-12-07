import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { getEvents } from "@/lib/services/events";
import { getOrganizerCheckInCount } from "@/lib/services/organizer";
import { getEventRatings } from "@/lib/services/reviews";
import { PageHeading, Stats } from "@/components/workspace/WorkspaceUI";
import EventTable from "@/components/workspace/EventTable";
import Icon from "@/components/ui/Icon";
export default async function OrganizerPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; period?: string }>;
}) {
  const params = await searchParams;
  const user = await requireRole("ORGANIZER");
  const events = await getEvents({ organizerId: user.id });
  const [visits, ratings] = await Promise.all([
    getOrganizerCheckInCount(user.id),
    getEventRatings(events.map((e) => e.id)),
  ]);
  return (
    <>
      <PageHeading
        eyebrow="КАБИНЕТ ОРГАНИЗАТОРА"
        title="Мои события"
        text="Всё для вашей следующей встречи: от идеи до последнего гостя."
        action={
          <Link href="/organizer/new" className="workspace-button">
            Создать событие <Icon name="arrow" size={17} />
          </Link>
        }
      />
      <Stats
        items={[
          { label: "Ваши события", value: events.length },
          {
            label: "Опубликовано",
            value: events.filter((e) => e.status === "PUBLISHED").length,
          },
          {
            label: "На модерации",
            value: events.filter((e) => e.status === "PENDING").length,
          },
          { label: "Подтверждённых входов", value: visits },
        ]}
      />
      <EventTable
        events={events}
        ratings={Object.fromEntries(ratings)}
        now={new Date().toISOString()}
        initial={{ q: params.q, status: params.status, period: params.period }}
      />
      <div className="workspace-tip">
        <Icon name="spark" size={22} />
        <div>
          <strong>Следующий шаг — ваше событие</strong>
          <p>
            Сохраните идею как черновик или отправьте готовое событие на
            модерацию. Участники и вход по QR доступны в карточке управления.
          </p>
        </div>
        <Link href="/organizer/scanner">Открыть сканер →</Link>
      </div>
    </>
  );
}
