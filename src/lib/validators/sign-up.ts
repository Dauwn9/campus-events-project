import { z } from "zod";
import { passwordSchema } from "@/lib/validators/password";
import { firstNameSchema, lastNameSchema } from "@/lib/validators/person-name";
import { schoolForGroup } from "@/lib/student-groups";

export const GENDERS = ["MALE", "FEMALE"] as const;
export type Gender = (typeof GENDERS)[number];
export const genderLabels: Record<Gender, string> = {
  MALE: "Мужской",
  FEMALE: "Женский",
};

/**
 * Регистрация студента. Высшую школу клиент не присылает:
 * она определяется по группе на сервере.
 */
export const signUpInputSchema = z
  .object({
    firstName: firstNameSchema,
    lastName: lastNameSchema,
    email: z
      .email("Введите корректный email.")
      .max(150, "Email: не более 150 символов.")
      .transform((email) => email.toLowerCase()),
    gender: z.enum(GENDERS, "Выберите пол."),
    group: z
      .string()
      .trim()
      .toUpperCase()
      .min(1, "Выберите учебную группу.")
      .refine((group) => Boolean(schoolForGroup(group)), "Выберите группу из списка."),
    password: passwordSchema,
    confirmPassword: z.string().max(128, "Пароль: не более 128 символов."),
  })
  .superRefine((input, context) => {
    if (input.password !== input.confirmPassword) {
      context.addIssue({
        code: "custom",
        path: ["confirmPassword"],
        message: "Пароли не совпадают.",
      });
    }
  })
  .transform(({ confirmPassword: _confirm, ...input }) => ({
    ...input,
    school: schoolForGroup(input.group)!,
  }));

export type SignUpInput = z.infer<typeof signUpInputSchema>;
