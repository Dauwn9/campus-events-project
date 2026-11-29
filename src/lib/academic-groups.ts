/**
 * Справочник учебных групп и высших школ.
 * Группа выбирается из списка, высшая школа определяется по группе сама.
 * Список общий для регистрации, профиля, админки и seed — менять только здесь.
 *
 * Код группы: <направление>-<год поступления>-<номер>, например IT-23-1.
 */

export type School = {
  id: string;
  name: string;
  /** Направления (префиксы групп) этой школы. */
  programs: { code: string; name: string }[];
};

export const SCHOOLS: readonly School[] = [
  {
    id: "it",
    name: "Высшая школа информационных технологий",
    programs: [
      { code: "IT", name: "Информационные технологии" },
      { code: "SE", name: "Программная инженерия" },
      { code: "CS", name: "Кибербезопасность" },
    ],
  },
  {
    id: "business",
    name: "Высшая школа бизнеса",
    programs: [
      { code: "BA", name: "Бизнес-администрирование" },
      { code: "FIN", name: "Финансы" },
      { code: "MKT", name: "Маркетинг" },
    ],
  },
  {
    id: "law",
    name: "Высшая школа права",
    programs: [{ code: "LAW", name: "Юриспруденция" }],
  },
  {
    id: "humanities",
    name: "Высшая школа гуманитарных наук",
    programs: [
      { code: "PSY", name: "Психология" },
      { code: "JRN", name: "Журналистика" },
      { code: "TR", name: "Переводческое дело" },
    ],
  },
];

/** Годы поступления, для которых открыты группы. */
export const INTAKE_YEARS = [22, 23, 24, 25] as const;
/** Сколько групп набирается на направление в год. */
export const GROUPS_PER_PROGRAM = 2;

export type AcademicGroup = { code: string; schoolId: string; schoolName: string };

export const ACADEMIC_GROUPS: readonly AcademicGroup[] = SCHOOLS.flatMap((school) =>
  school.programs.flatMap((program) =>
    INTAKE_YEARS.flatMap((year) =>
      Array.from({ length: GROUPS_PER_PROGRAM }, (_, index) => ({
        code: `${program.code}-${year}-${index + 1}`,
        schoolId: school.id,
        schoolName: school.name,
      })),
    ),
  ),
);

const groupByCode = new Map(ACADEMIC_GROUPS.map((group) => [group.code, group]));

export function isKnownGroup(code: string) {
  return groupByCode.has(code.trim().toUpperCase());
}

/** Высшая школа по коду группы; null — группы нет в справочнике. */
export function schoolForGroup(code: string): string | null {
  return groupByCode.get(code.trim().toUpperCase())?.schoolName ?? null;
}

/** Группы, разложенные по школам, — для <select> с <optgroup>. */
export function groupsBySchool() {
  return SCHOOLS.map((school) => ({
    school: school.name,
    groups: ACADEMIC_GROUPS.filter((group) => group.schoolId === school.id).map(
      (group) => group.code,
    ),
  }));
}
