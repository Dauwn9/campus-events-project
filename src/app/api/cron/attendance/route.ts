import { timingSafeEqual } from "node:crypto";
import { processNoShows } from "@/lib/services/attendance";

/**
 * Подсчёт неявок по расписанию (vercel.json → crons).
 * Vercel Cron присылает заголовок Authorization: Bearer <CRON_SECRET>.
 * Без CRON_SECRET маршрут закрыт: неявки тогда считаются при открытии обзора админки.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const expected = Buffer.from(`Bearer ${secret ?? ""}`);
  const actual = Buffer.from(request.headers.get("authorization") ?? "");
  if (
    !secret ||
    expected.length !== actual.length ||
    !timingSafeEqual(expected, actual)
  )
    return Response.json({ error: "Нет доступа." }, { status: 401 });

  const result = await processNoShows();
  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}
