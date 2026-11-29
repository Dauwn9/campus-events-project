import { purgeExpiredDeletedUsers } from "@/lib/account-access";

// Раз в сутки Vercel Cron вызывает этот адрес (см. vercel.json)
// и окончательно стирает аккаунты, удалённые больше 30 дней назад.
// Vercel сам передаёт заголовок Authorization: Bearer <CRON_SECRET>.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Нет доступа" }, { status: 401 });
  }
  const purged = await purgeExpiredDeletedUsers();
  return Response.json({ purged });
}
