// Учебные группы и высшие школы для форм регистрации и профиля.
//
// Сам справочник — в src/lib/academic-groups.ts (его же использует
// админка и seed). Здесь только удобная форма для выпадающих списков.

import {
  ACADEMIC_GROUPS,
  groupsBySchool,
  schoolForGroup as schoolForAcademicGroup,
} from "@/lib/academic-groups";

export type StudentGroupOption = {
  group: string;
  school: string;
};

export function getStudentGroups(): StudentGroupOption[] {
  return ACADEMIC_GROUPS.map(({ code, schoolName }) => ({
    group: code,
    school: schoolName,
  }));
}

/** Группы, разложенные по высшим школам, — для <optgroup>. */
export function getStudentGroupsBySchool() {
  return groupsBySchool();
}

/** Высшая школа по группе. Если группы нет в справочнике — undefined. */
export function schoolForGroup(group: string): string | undefined {
  return schoolForAcademicGroup(group) ?? undefined;
}
