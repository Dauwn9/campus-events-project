"use client";

import { useState } from "react";
import { getStudentGroups, schoolForGroup } from "@/lib/student-groups";

/**
 * Выбор учебной группы из списка. Высшая школа подставляется сама
 * и только показывается — на сервере она тоже вычисляется по группе.
 */
export default function GroupSchoolSelect() {
  const [group, setGroup] = useState("");
  const school = schoolForGroup(group) ?? "";

  return (
    <>
      <label>
        Учебная группа
        <select
          name="group"
          required
          value={group}
          onChange={(event) => setGroup(event.target.value)}
        >
          <option value="" disabled>
            Выберите группу
          </option>
          {getStudentGroups().map((option) => (
            <option key={option.group} value={option.group}>
              {option.group}
            </option>
          ))}
        </select>
      </label>
      <label>
        Высшая школа
        <input
          value={school}
          placeholder="Определится по группе"
          readOnly
          tabIndex={-1}
          aria-readonly="true"
          className="auth-readonly"
        />
      </label>
    </>
  );
}
