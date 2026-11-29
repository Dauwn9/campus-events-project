// Справочник учебных групп и высших школ.
//
// Временный список в коде: по плану справочник групп и школ добавляет
// Даурен в seed и базу. Когда он появится, достаточно заменить
// источник данных в getStudentGroups() — формы и проверки менять не нужно.
// Сейчас здесь только группы, которые уже есть в демо-данных (prisma/seed.ts).

export type StudentGroupOption = {
  group: string;
  school: string;
};

const SCHOOLS: { school: string; groups: string[] }[] = [
  {
    school: "Высшая школа информационных технологий",
    groups: ["IT-23-1", "IT-23-2", "IT-24-1"],
  },
];

export function getStudentGroups(): StudentGroupOption[] {
  return SCHOOLS.flatMap(({ school, groups }) =>
    groups.map((group) => ({ group, school })),
  );
}

/** Высшая школа по группе. Если группы нет в справочнике — undefined. */
export function schoolForGroup(group: string): string | undefined {
  const value = group.trim();
  return getStudentGroups().find((option) => option.group === value)?.school;
}
