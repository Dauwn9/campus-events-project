# CampusEvents — заметки для работы с проектом

Афиша студенческих мероприятий AIU. План и роли — `docs/PLAN.md`, текущее состояние — `docs/PROGRESS.md`.

## Стек
- Next.js 16 (App Router, `src/proxy.ts` вместо `middleware.ts`), React 19, TypeScript, Tailwind 4.
- Next.js этой версии отличается от привычного: перед кодом читать `node_modules/next/dist/docs/` (см. `AGENTS.md`, его пишет `next dev`, файл в `.gitignore`).
- Prisma 7: конфиг `prisma7.config.ts`, клиент генерируется в `src/generated/prisma` (не в git), доступ через `getPrisma()` из `src/lib/prisma.ts`.
- PostgreSQL в Neon, Better Auth (`src/lib/better-auth.ts`), Zod 4, QR — `qrcode` + `jsqr`.
- Деплой: Vercel, автодеплой из `main`.

## Команды
```bash
npm run dev                                          # локально, порт 3000
npm test                                             # node --test, список файлов прямо в package.json
npx tsc --noEmit && npm run lint && npm run build    # перед PR
npx prisma migrate deploy --config prisma7.config.ts # применить миграции
npm run db:backfill-qr                               # проставить QR-токены записям без них
ALLOW_REMOTE_SEED=true npx prisma db seed --config prisma7.config.ts  # ОЧИЩАЕТ базу
```
Новый тест нужно вписать в скрипт `test` в `package.json`, сам он не подхватится.

## Устройство
- Доступ к данным — только через `src/lib/services/*`. В каждой функции две ветки: `if (!USE_MOCKS)` — Prisma, иначе демо-хранилище `demo-store.ts` (JSON в `.data/`). Страницы не импортируют моки напрямую.
- `NEXT_PUBLIC_USE_MOCKS=false` — режим базы (так на Vercel). В режиме моков вход через Better Auth не совпадает с демо-пользователями, поэтому для работы нужен режим базы.
- Роли: `proxy.ts` проверяет только наличие cookie сессии; роль — в layout групп `(student)`, `(organizer)`, `(admin)` через `requireRole()`, в API — через `requireApiRole()` (гость 401, чужая роль 403). Отчёт по доступу — `docs/ACCESS-AUDIT.md`.
- Заблокированный пользователь считается гостем (`getCurrentUser`), вход блокирует хук Better Auth.
- QR-билет: `id записи.HMAC(QR_SECRET)` + короткий код из HMAC (`src/lib/services/tickets.ts`). Токен детерминированный.
- Запись на событие: транзакция с `SELECT … FOR UPDATE` строки события — защита от гонки за последнее место.

## База и окружения
- Neon, проект `campus-events-project`: ветка `production` — только Vercel; `dev` — общая для команды (локальный `.env` и Vercel Preview). Личные ветки — для экспериментов.
- Ветка `production` не защищена (бесплатный тариф): seed и `migrate dev` против неё не запускать.
- Новую миграцию применять к боевой базе ДО слияния кода: Better Auth читает все поля пользователя, и без колонки ломается вход.
- Переменные: `DATABASE_URL` (pooled), `DATABASE_URL_UNPOOLED` (direct), `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `QR_SECRET`, `NEXT_PUBLIC_USE_MOCKS`. На Preview `BETTER_AUTH_URL` не задан — адрес берётся из `VERCEL_BRANCH_URL`/`VERCEL_URL`.

## Правила команды
- Ветки `feature/…`, `fix/…`, `docs/…`, PR в `main`, коммиты `feat:/fix:/docs:/test:`.
- Каждый участник коммитит свою зону (раздел 9 плана); у каждого должен быть коммит по этапу.
- В коммитах и PR не упоминать ИИ.
- В конце этапа — метка `stage-N` на `main`.

## Подводные камни
- На машине Даурена открытый редактор уже несколько раз сохранял старые версии файлов поверх новых. Перед коммитом смотреть `git status` и `git diff`.
- React 19 сбрасывает `<form action>` после серверного действия: для переключателей без перезагрузки вызывать действие через `startTransition`, а не через форму.
- Git Bash подменяет путь `/` в аргументах (`vercel curl /`): ставить `MSYS_NO_PATHCONV=1`.
- `vercel curl` к защищённому preview сам создаёт секрет обхода защиты в проекте — после проверки отозвать в Settings → Deployment Protection.
- Боевая база Neon «засыпает»: первая команда может упасть с P1001, повтор проходит.
- Пароль из подсказки на странице входа копировать нельзя — цепляется невидимый пробел.
