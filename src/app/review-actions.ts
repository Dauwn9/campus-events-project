"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { ServiceError } from "@/lib/services/errors";
import { deleteReviewForUser, saveReviewForUser } from "@/lib/services/reviews";
import type { ActionState } from "@/app/campus-actions";

function reviewErrorState(error: unknown): ActionState {
  if (error instanceof z.ZodError) {
    return { error: error.issues.map((issue) => issue.message).slice(0, 2).join(" · ") };
  }
  if (error instanceof ServiceError) return { error: error.message };
  throw error;
}

/**
 * Форма оценки на странице события: поля rating (1–5) и text.
 * Использование: <ActionForm action={saveReviewAction.bind(null, event.id)}>.
 */
export async function saveReviewAction(
  eventId: string,
  _state: ActionState,
  form: FormData,
): Promise<ActionState> {
  try {
    const actor = await getCurrentUser();
    if (!actor.id || actor.role === "GUEST") return { error: "Войдите, чтобы оценить событие." };
    await saveReviewForUser(actor, {
      eventId,
      rating: form.get("rating"),
      text: form.get("text"),
    });
  } catch (error) {
    return reviewErrorState(error);
  }
  revalidatePath(`/events/${eventId}`);
  return { message: "Спасибо! Оценка сохранена." };
}

/** Удаление отзыва автором или администратором. */
export async function deleteReviewAction(
  id: string,
  _state: ActionState,
  _form: FormData,
): Promise<ActionState> {
  let eventId: string;
  try {
    const actor = await getCurrentUser();
    if (!actor.id || actor.role === "GUEST") return { error: "Войдите в аккаунт." };
    eventId = await deleteReviewForUser(actor, id);
  } catch (error) {
    return reviewErrorState(error);
  }
  revalidatePath(`/events/${eventId}`);
  revalidatePath("/admin/reviews");
  return { message: "Отзыв удалён." };
}
