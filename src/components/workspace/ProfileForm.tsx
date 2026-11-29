"use client";

import { useActionState, useState, type FormEvent } from "react";
import {
  isProfileField,
  passwordChangeInputSchema,
  profileNameInputSchema,
  type ProfileField,
} from "@/lib/validators/profile";
import {
  changeProfilePasswordAction,
  updateProfileNameAction,
  type ProfileActionState,
} from "@/app/campus-actions";
import PasswordInput from "@/components/ui/PasswordInput";
import DeleteAccountSection from "./DeleteAccountSection";

type PasswordValues = {
  currentPassword: string;
  password: string;
  passwordConfirmation: string;
};

const emptyPasswords: PasswordValues = {
  currentPassword: "",
  password: "",
  passwordConfirmation: "",
};

export default function ProfileForm({
  initialValues,
  email,
  group,
  school,
}: {
  initialValues: { firstName: string; lastName: string };
  email: string;
  group: string;
  school: string;
}) {
  const [names, setNames] = useState(initialValues);
  const [passwords, setPasswords] = useState(emptyPasswords);
  const [nameErrors, setNameErrors] = useState<
    Partial<Record<ProfileField, string>>
  >({});
  const [passwordErrors, setPasswordErrors] = useState<
    Partial<Record<ProfileField, string>>
  >({});
  const [editedName, setEditedName] = useState(false);
  const [editedPasswords, setEditedPasswords] = useState<
    Partial<Record<ProfileField, boolean>>
  >({});

  const [nameState, nameAction, namePending] = useActionState(
    async (previousState: ProfileActionState, formData: FormData) => {
      const result = await updateProfileNameAction(previousState, formData);
      if (result.message) {
        setNames({
          firstName: String(formData.get("firstName") ?? "").trim(),
          lastName: String(formData.get("lastName") ?? "").trim(),
        });
      }
      return result;
    },
    {},
  );
  const [passwordState, passwordAction, passwordPending] = useActionState(
    async (previousState: ProfileActionState, formData: FormData) => {
      const result = await changeProfilePasswordAction(
        previousState,
        formData,
      );
      if (result.message) {
        setPasswords(emptyPasswords);
        setEditedPasswords({});
      }
      return result;
    },
    {},
  );

  function validateName(event: FormEvent<HTMLFormElement>) {
    const formData = new FormData(event.currentTarget);
    const parsed = profileNameInputSchema.safeParse({
      firstName: formData.get("firstName"),
      lastName: formData.get("lastName"),
    });
    if (parsed.success) {
      setNameErrors({});
      setEditedName(false);
      return;
    }

    event.preventDefault();
    const errors: Partial<Record<ProfileField, string>> = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0];
      if (isProfileField(field) && !errors[field]) errors[field] = issue.message;
    }
    setNameErrors(errors);
  }

  function validatePassword(event: FormEvent<HTMLFormElement>) {
    const formData = new FormData(event.currentTarget);
    const parsed = passwordChangeInputSchema.safeParse({
      currentPassword: formData.get("currentPassword"),
      password: formData.get("password"),
      passwordConfirmation: formData.get("passwordConfirmation"),
    });
    if (parsed.success) {
      setPasswordErrors({});
      setEditedPasswords({});
      return;
    }

    event.preventDefault();
    const errors: Partial<Record<ProfileField, string>> = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0];
      if (isProfileField(field) && !errors[field]) {
        errors[field] = issue.message;
      }
    }
    setPasswordErrors(errors);
  }

  function fieldError(
    field: ProfileField,
    errors: Partial<Record<ProfileField, string>>,
    state: ProfileActionState,
    edited: boolean,
  ) {
    return errors[field] ?? (edited ? undefined : state.fieldErrors?.[field]);
  }

  function updatePassword(field: keyof PasswordValues, value: string) {
    setPasswords((current) => ({ ...current, [field]: value }));
    setEditedPasswords((current) => ({ ...current, [field]: true }));
    setPasswordErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  const firstNameError = fieldError(
    "firstName",
    nameErrors,
    nameState,
    editedName,
  );
  const lastNameError = fieldError("lastName", nameErrors, nameState, editedName);

  function updateName(field: "firstName" | "lastName", value: string) {
    setNames((current) => ({ ...current, [field]: value }));
    setEditedName(true);
    setNameErrors({});
  }
  const currentPasswordError = fieldError(
    "currentPassword",
    passwordErrors,
    passwordState,
    Boolean(editedPasswords.currentPassword),
  );
  const newPasswordError = fieldError(
    "password",
    passwordErrors,
    passwordState,
    Boolean(editedPasswords.password),
  );
  const confirmationError = fieldError(
    "passwordConfirmation",
    passwordErrors,
    passwordState,
    Boolean(editedPasswords.passwordConfirmation),
  );

  return (
    <div className="action-form profile-form">
      <form action={nameAction} noValidate onSubmit={validateName}>
        <fieldset disabled={namePending}>
          <div className="profile-field">
            <label htmlFor="profile-first-name">Имя</label>
            <input
              id="profile-first-name"
              name="firstName"
              value={names.firstName}
              required
              minLength={2}
              maxLength={50}
              autoComplete="given-name"
              aria-invalid={Boolean(firstNameError)}
              aria-describedby={
                firstNameError ? "profile-first-name-error" : undefined
              }
              onChange={(event) => updateName("firstName", event.target.value)}
            />
            {firstNameError && (
              <p
                id="profile-first-name-error"
                className="field-error"
                role="alert"
              >
                {firstNameError}
              </p>
            )}
          </div>
          <div className="profile-field">
            <label htmlFor="profile-last-name">Фамилия</label>
            <input
              id="profile-last-name"
              name="lastName"
              value={names.lastName}
              required
              minLength={2}
              maxLength={50}
              autoComplete="family-name"
              aria-invalid={Boolean(lastNameError)}
              aria-describedby={
                lastNameError ? "profile-last-name-error" : undefined
              }
              onChange={(event) => updateName("lastName", event.target.value)}
            />
            {lastNameError && (
              <p
                id="profile-last-name-error"
                className="field-error"
                role="alert"
              >
                {lastNameError}
              </p>
            )}
          </div>
          <button className="workspace-button">Сохранить имя и фамилию</button>
        </fieldset>
        {namePending && (
          <p className="form-pending" role="status">
            Сохраняем…
          </p>
        )}
        {nameState.error && (
          <p className="form-error" role="alert">
            {nameState.error}
          </p>
        )}
        {nameState.message && (
          <p className="form-success" role="status">
            {nameState.message}
          </p>
        )}
      </form>

      <div className="profile-field">
        <label htmlFor="profile-email">Email</label>
        <input id="profile-email" value={email} disabled readOnly />
      </div>
      <div className="profile-field">
        <label htmlFor="profile-group">Учебная группа</label>
        <input
          id="profile-group"
          value={group || "Не указана — обратитесь к администратору"}
          disabled
          readOnly
        />
      </div>
      <div className="profile-field">
        <label htmlFor="profile-school">Высшая школа</label>
        <input id="profile-school" value={school} disabled readOnly />
      </div>

      <form action={passwordAction} noValidate onSubmit={validatePassword}>
        <fieldset disabled={passwordPending}>
          <div className="form-section">
            <h3>Изменить пароль</h3>
            <p>
              Новый пароль: 8–128 символов, минимум одна буква и одна цифра.
            </p>
          </div>
          <div className="profile-field">
            <label htmlFor="profile-current-password">Текущий пароль</label>
            <PasswordInput
              id="profile-current-password"
              name="currentPassword"
              autoComplete="current-password"
              required
              maxLength={128}
              value={passwords.currentPassword}
              aria-invalid={Boolean(currentPasswordError)}
              aria-describedby={
                currentPasswordError
                  ? "profile-current-password-error"
                  : undefined
              }
              onChange={(event) =>
                updatePassword("currentPassword", event.target.value)
              }
            />
            {currentPasswordError && (
              <p
                id="profile-current-password-error"
                className="field-error"
                role="alert"
              >
                {currentPasswordError}
              </p>
            )}
          </div>
          <div className="profile-field">
            <label htmlFor="profile-new-password">Новый пароль</label>
            <PasswordInput
              id="profile-new-password"
              name="password"
              autoComplete="new-password"
              required
              minLength={8}
              maxLength={128}
              value={passwords.password}
              aria-invalid={Boolean(newPasswordError)}
              aria-describedby={
                newPasswordError ? "profile-password-error" : undefined
              }
              onChange={(event) =>
                updatePassword("password", event.target.value)
              }
            />
            {newPasswordError && (
              <p id="profile-password-error" className="field-error" role="alert">
                {newPasswordError}
              </p>
            )}
          </div>
          <div className="profile-field">
            <label htmlFor="profile-password-confirmation">
              Повторите новый пароль
            </label>
            <PasswordInput
              id="profile-password-confirmation"
              name="passwordConfirmation"
              autoComplete="new-password"
              required
              maxLength={128}
              value={passwords.passwordConfirmation}
              aria-invalid={Boolean(confirmationError)}
              aria-describedby={
                confirmationError
                  ? "profile-password-confirmation-error"
                  : undefined
              }
              onChange={(event) =>
                updatePassword("passwordConfirmation", event.target.value)
              }
            />
            {confirmationError && (
              <p
                id="profile-password-confirmation-error"
                className="field-error"
                role="alert"
              >
                {confirmationError}
              </p>
            )}
          </div>
          <button className="workspace-button">Сменить пароль</button>
        </fieldset>
        {passwordPending && (
          <p className="form-pending" role="status">
            Сохраняем…
          </p>
        )}
        {passwordState.error && (
          <p className="form-error" role="alert">
            {passwordState.error}
          </p>
        )}
        {passwordState.message && (
          <p className="form-success" role="status">
            {passwordState.message}
          </p>
        )}
      </form>

      <DeleteAccountSection />
    </div>
  );
}
