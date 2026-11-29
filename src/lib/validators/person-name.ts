import { z } from "zod";

const NAME_PATTERN = /^\p{L}[\p{L}\s'’-]*$/u;

function personNamePart(label: string) {
  return z
    .string()
    .trim()
    .min(2, `${label} должно содержать не менее 2 символов.`)
    .max(50, `${label} должно содержать не более 50 символов.`)
    .regex(NAME_PATTERN, `${label}: только буквы, пробел, дефис или апостроф.`);
}

export const firstNameSchema = personNamePart("Имя");
export const lastNameSchema = z
  .string()
  .trim()
  .min(2, "Фамилия должна содержать не менее 2 символов.")
  .max(50, "Фамилия должна содержать не более 50 символов.")
  .regex(NAME_PATTERN, "Фамилия: только буквы, пробел, дефис или апостроф.");
