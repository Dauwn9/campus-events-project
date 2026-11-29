"use client";

import { useActionState, useState } from "react";
import { deleteAccountAction, type ActionState } from "@/app/campus-actions";
import PasswordInput from "@/components/ui/PasswordInput";

/** Блок «Удалить аккаунт» в профиле. Нужен пароль и подтверждение. */
export default function DeleteAccountSection() {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    deleteAccountAction,
    {},
  );
  const passwordError = state.fieldErrors?.password;

  return (
    <section className="form-section account-delete" aria-labelledby="delete-account-title">
      <h3 id="delete-account-title">Удалить аккаунт</h3>
      <p>
        Аккаунт сразу станет недоступен. 30 дней его можно восстановить —
        достаточно снова войти. Потом все данные, записи и комментарии будут
        стёрты окончательно.
      </p>
      {!open ? (
        <button
          type="button"
          className="workspace-button secondary danger"
          onClick={() => setOpen(true)}
        >
          Удалить аккаунт
        </button>
      ) : (
        <form
          action={formAction}
          noValidate
          onReset={(event) => event.preventDefault()}
          onSubmit={(event) => {
            if (!window.confirm("Удалить аккаунт? Восстановить его можно в течение 30 дней.")) {
              event.preventDefault();
            }
          }}
        >
          <fieldset disabled={pending}>
            <div className="profile-field">
              <label htmlFor="delete-account-password">
                Введите пароль для подтверждения
              </label>
              <PasswordInput
                id="delete-account-password"
                name="password"
                autoComplete="current-password"
                required
                maxLength={128}
                aria-invalid={Boolean(passwordError)}
                aria-describedby={
                  passwordError ? "delete-account-password-error" : undefined
                }
              />
              {passwordError && (
                <p
                  id="delete-account-password-error"
                  className="field-error"
                  role="alert"
                >
                  {passwordError}
                </p>
              )}
            </div>
            <div className="account-delete-actions">
              <button className="workspace-button danger">
                Подтвердить удаление
              </button>
              <button
                type="button"
                className="workspace-button secondary"
                onClick={() => setOpen(false)}
              >
                Отмена
              </button>
            </div>
          </fieldset>
          {pending && (
            <p className="form-pending" role="status">
              Удаляем…
            </p>
          )}
          {state.error && (
            <p className="form-error" role="alert">
              {state.error}
            </p>
          )}
        </form>
      )}
    </section>
  );
}
