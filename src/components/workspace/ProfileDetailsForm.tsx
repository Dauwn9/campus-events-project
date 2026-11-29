"use client";

import { useActionState, useState } from "react";
import {
  updateProfileDetailsAction,
  type ProfileDetailsState,
} from "@/app/profile-actions";
import { PROFILE_INTERESTS } from "@/lib/validators/profile";

export default function ProfileDetailsForm({
  initialAbout,
  initialInterests,
}: {
  initialAbout: string;
  initialInterests: string[];
}) {
  const [about, setAbout] = useState(initialAbout);
  const [interests, setInterests] = useState<string[]>(initialInterests);
  const [state, action, pending] = useActionState<ProfileDetailsState, FormData>(
    updateProfileDetailsAction,
    {},
  );
  const toggle = (item: string) =>
    setInterests((current) =>
      current.includes(item)
        ? current.filter((value) => value !== item)
        : [...current, item],
    );

  return (
    <form action={action} className="action-form profile-form">
      <fieldset disabled={pending}>
        <div className="profile-field">
          <label htmlFor="profile-about">О себе</label>
          <textarea
            id="profile-about"
            name="about"
            rows={5}
            maxLength={500}
            value={about}
            placeholder="Расскажите, чем увлекаетесь и какие события ищете"
            aria-invalid={Boolean(state.fieldErrors?.about)}
            onChange={(event) => setAbout(event.target.value)}
          />
          <small>{about.length} / 500</small>
          {state.fieldErrors?.about && (
            <p className="field-error" role="alert">
              {state.fieldErrors.about}
            </p>
          )}
        </div>
        <div className="profile-field">
          <span id="profile-interests-label">Интересы</span>
          <div
            role="group"
            aria-labelledby="profile-interests-label"
            className="category-filters"
          >
            {PROFILE_INTERESTS.map((item) => (
              <label key={item} style={{ display: "inline-flex", gap: 6, margin: 0 }}>
                <input
                  type="checkbox"
                  name="interests"
                  value={item}
                  checked={interests.includes(item)}
                  onChange={() => toggle(item)}
                />
                <span>{item}</span>
              </label>
            ))}
          </div>
          {state.fieldErrors?.interests && (
            <p className="field-error" role="alert">
              {state.fieldErrors.interests}
            </p>
          )}
        </div>
        <button className="workspace-button">Сохранить</button>
      </fieldset>
      {pending && (
        <p className="form-pending" role="status">
          Сохраняем…
        </p>
      )}
      {state.error && (
        <p className="form-error" role="alert">
          {state.error}
        </p>
      )}
      {state.message && !pending && (
        <p className="form-success" role="status">
          {state.message}
        </p>
      )}
    </form>
  );
}
