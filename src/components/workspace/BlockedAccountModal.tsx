"use client";

import { useEffect, useState } from "react";
import Modal from "@/components/ui/Modal";
import { formatCountdown } from "@/lib/account-status";

/**
 * Окно для заблокированного пользователя: сколько осталось до разблокировки.
 * until = null — блокировка бессрочная.
 */
export default function BlockedAccountModal({
  until,
  onClose,
}: {
  until: string | null;
  onClose: () => void;
}) {
  const untilMs = until ? new Date(until).getTime() : null;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (untilMs === null) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [untilMs]);

  const left = untilMs === null ? null : untilMs - now;
  const finished = left !== null && left <= 0;

  return (
    <Modal open onClose={onClose} title="Аккаунт заблокирован">
      <div className="blocked-modal">
        {untilMs === null ? (
          <p>
            Блокировка бессрочная. Если это ошибка, напишите администратору.
          </p>
        ) : finished ? (
          <p>Срок блокировки закончился. Можно войти снова.</p>
        ) : (
          <>
            <p>До разблокировки осталось:</p>
            <p className="blocked-timer" role="timer" aria-live="off">
              {formatCountdown(left!)}
            </p>
            <p className="blocked-until">
              Вход откроется{" "}
              {new Date(untilMs).toLocaleString("ru-RU", {
                timeZone: "Asia/Almaty",
                day: "numeric",
                month: "long",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </p>
          </>
        )}
        <button type="button" className="workspace-button" onClick={onClose}>
          Понятно
        </button>
      </div>
    </Modal>
  );
}
