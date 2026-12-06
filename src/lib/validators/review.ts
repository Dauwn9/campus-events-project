import { z } from "zod";

export const reviewSchema = z.object({
  id: z.string().min(1),
  eventId: z.string().min(1),
  userId: z.string().min(1),
  userName: z.string().min(1),
  rating: z.number().int().min(1).max(5),
  text: z.string().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const saveReviewInputSchema = z.object({
  eventId: z.string().min(1),
  rating: z.coerce
    .number()
    .int("Оценка — целое число")
    .min(1, "Оценка от 1 до 5")
    .max(5, "Оценка от 1 до 5"),
  // Пустой текст хранится как null: оценка без отзыва — нормальный случай.
  text: z
    .string()
    .trim()
    .max(1000, "Отзыв — не длиннее 1000 символов")
    .optional()
    .nullable()
    .transform((value) => (value ? value : null)),
});

export type Review = z.infer<typeof reviewSchema>;
export type SaveReviewInput = z.infer<typeof saveReviewInputSchema>;

/** Средняя оценка и число отзывов. average = null, пока отзывов нет. */
export type RatingSummary = { average: number | null; count: number };
