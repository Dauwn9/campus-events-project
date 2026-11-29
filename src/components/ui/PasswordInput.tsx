"use client";

import { useState, type InputHTMLAttributes } from "react";
import Icon from "@/components/ui/Icon";

/**
 * Поле пароля с «глазиком». Принимает все обычные атрибуты <input>,
 * поэтому подходит и для форм входа/регистрации, и для профиля.
 */
export default function PasswordInput(
  props: Omit<InputHTMLAttributes<HTMLInputElement>, "type">,
) {
  const [visible, setVisible] = useState(false);

  return (
    <span className="auth-password-field">
      <input {...props} type={visible ? "text" : "password"} />
      <button
        type="button"
        className="auth-password-toggle"
        aria-label={visible ? "Скрыть пароль" : "Показать пароль"}
        aria-pressed={visible}
        onClick={() => setVisible((current) => !current)}
      >
        <Icon name={visible ? "eyeOff" : "eye"} size={18} />
      </button>
    </span>
  );
}
