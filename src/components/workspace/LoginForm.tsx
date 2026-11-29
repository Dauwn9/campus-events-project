"use client";

import { useActionState, useState } from "react";
import { loginAction, type LoginState } from "@/app/campus-actions";
import Icon from "@/components/ui/Icon";
import AuthPasswordInput from "./AuthPasswordInput";
import BlockedAccountModal from "./BlockedAccountModal";

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("ru-RU", {
    timeZone: "Asia/Almaty",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export default function LoginForm({ notice }: { notice?: string }) {
  const [state, formAction, pending] = useActionState<LoginState, FormData>(
    loginAction,
    {},
  );
  // Каждый новый ответ «заблокирован» снова открывает окно:
  // запоминаем, какой именно ответ пользователь закрыл.
  const [closedState, setClosedState] = useState<LoginState | null>(null);
  const blockedOpen = closedState !== state;

  if (state.deleted) {
    return (
      <div className="action-form account-restore">
        <div className="account-restore-note" role="status">
          <h2>Аккаунт удалён</h2>
          <p>
            Его можно восстановить до {formatDate(state.deleted.purgeAt)}.
            После этой даты все данные будут стёрты окончательно.
          </p>
        </div>
        <form action={formAction}>
          <fieldset disabled={pending}>
            <input type="hidden" name="email" value={state.deleted.email} />
            <input type="hidden" name="restore" value="1" />
            <AuthPasswordInput
              label="Введите пароль ещё раз"
              name="password"
              minLength={1}
              maxLength={128}
              autoComplete="current-password"
            />
            <button className="workspace-button">
              Восстановить аккаунт
              <Icon name="right" size={17} />
            </button>
          </fieldset>
          {pending && (
            <p className="form-pending" role="status">
              Восстанавливаем…
            </p>
          )}
          {state.error && (
            <p className="form-error" role="alert">
              {state.error}
            </p>
          )}
        </form>
        <button
          type="button"
          className="workspace-button secondary"
          onClick={() => window.location.reload()}
        >
          Не восстанавливать
        </button>
      </div>
    );
  }

  return (
    <>
      {notice && (
        <p className="form-success" role="status">
          {notice}
        </p>
      )}
      <form
        action={formAction}
        className="action-form"
        onReset={(event) => event.preventDefault()}
      >
        <fieldset disabled={pending}>
          <label>
            Email
            <input
              name="email"
              type="email"
              required
              autoComplete="email"
              maxLength={150}
              placeholder="name@example.com"
            />
          </label>
          <AuthPasswordInput
            label="Пароль"
            name="password"
            minLength={1}
            maxLength={128}
            autoComplete="current-password"
          />
          <button className="workspace-button">
            Войти
            <Icon name="right" size={17} />
          </button>
        </fieldset>
        {pending && (
          <p className="form-pending" role="status">
            Входим…
          </p>
        )}
        {state.error && (
          <p className="form-error" role="alert">
            {state.error}
          </p>
        )}
      </form>
      {state.blocked && blockedOpen && (
        <BlockedAccountModal
          until={state.blocked.until}
          onClose={() => setClosedState(state)}
        />
      )}
    </>
  );
}
