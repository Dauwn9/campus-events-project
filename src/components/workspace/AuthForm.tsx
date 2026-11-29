import Link from "next/link";
import ActionForm from "./ActionForm";
import { registerAccountAction } from "@/app/campus-actions";
import Icon from "@/components/ui/Icon";
import AuthPasswordInput from "./AuthPasswordInput";
import GroupSchoolSelect from "./GroupSchoolSelect";
import LoginForm from "./LoginForm";
import { GENDERS, genderLabels } from "@/lib/validators/sign-up";

export default function AuthForm({
  register = false,
  notice,
}: {
  register?: boolean;
  notice?: string;
}) {
  return (
    <div className="auth-card">
      <Link href="/" className="auth-back">
        ← Вернуться к афише
      </Link>
      <span className="section-kicker">ASTANA INTERNATIONAL UNIVERSITY</span>
      <h1>
        {register ? "Стань частью кампуса" : "Рады видеть снова"}
        <span>.</span>
      </h1>
      <p>
        {register
          ? "Создайте студенческий аккаунт, чтобы записываться на события и получать QR-билеты."
          : "Войдите, чтобы продолжить свою историю в AIU."}
      </p>
      {register ? (
        <ActionForm action={registerAccountAction}>
          <div className="auth-name-row">
            <label>
              Имя
              <input
                name="firstName"
                required
                minLength={2}
                maxLength={50}
                autoComplete="given-name"
                placeholder="Имя"
              />
            </label>
            <label>
              Фамилия
              <input
                name="lastName"
                required
                minLength={2}
                maxLength={50}
                autoComplete="family-name"
                placeholder="Фамилия"
              />
            </label>
          </div>
          <fieldset className="auth-gender">
            <legend>Пол</legend>
            {GENDERS.map((gender) => (
              <label key={gender} className="auth-radio">
                <input type="radio" name="gender" value={gender} required />
                {genderLabels[gender]}
              </label>
            ))}
          </fieldset>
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
          <GroupSchoolSelect />
          <AuthPasswordInput
            label="Пароль"
            name="password"
            minLength={8}
            maxLength={128}
            autoComplete="new-password"
          />
          <AuthPasswordInput
            label="Повторите пароль"
            name="confirmPassword"
            minLength={8}
            maxLength={128}
            autoComplete="new-password"
          />
          <button className="workspace-button">
            Создать аккаунт
            <Icon name="right" size={17} />
          </button>
        </ActionForm>
      ) : (
        <LoginForm notice={notice} />
      )}
      <p className="auth-switch">
        {register ? "Уже есть аккаунт?" : "Ещё нет аккаунта?"}{" "}
        <Link href={register ? "/login" : "/register"}>
          {register ? "Войти" : "Зарегистрироваться"}
        </Link>
      </p>
      <details className="demo-credentials">
        <summary>Демонстрационные аккаунты</summary>
        <p>Локальное демо. Используйте тестовые данные.</p>
        <dl>
          <dt>Студент</dt>
          <dd>student1@campus.kz</dd>
          <dt>Организатор</dt>
          <dd>organizer1@campus.kz</dd>
          <dt>Администратор</dt>
          <dd>admin@campus.kz</dd>
          <dt>Общий пароль</dt>
          <dd>Campus2026!</dd>
        </dl>
      </details>
    </div>
  );
}
