"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAnyRole } from "@/lib/auth";
import { ServiceError } from "@/lib/services/errors";
import { updateProfileDetails } from "@/lib/services/users";
import { profileDetailsInputSchema } from "@/lib/validators/profile";

export type ProfileDetailsState = {
  error?: string;
  message?: string;
  fieldErrors?: { about?: string; interests?: string };
};

export async function updateProfileDetailsAction(
  _state: ProfileDetailsState,
  form: FormData,
): Promise<ProfileDetailsState> {
  const user = await requireAnyRole("STUDENT", "ORGANIZER", "ADMIN");
  try {
    const parsed = profileDetailsInputSchema.parse({
      about: String(form.get("about") ?? ""),
      interests: form.getAll("interests").map(String),
    });
    await updateProfileDetails(user.id, parsed);
    revalidatePath("/profile", "layout");
    return { message: "Профиль сохранён." };
  } catch (error) {
    if (error instanceof z.ZodError) {
      const fieldErrors: ProfileDetailsState["fieldErrors"] = {};
      for (const issue of error.issues) {
        const key = issue.path[0];
        if ((key === "about" || key === "interests") && !fieldErrors[key])
          fieldErrors[key] = issue.message;
      }
      return { fieldErrors };
    }
    if (error instanceof ServiceError) return { error: error.message };
    console.error(
      "Profile details failed",
      error instanceof Error ? error.message : "unknown",
    );
    return { error: "Не удалось сохранить изменения. Попробуйте ещё раз." };
  }
}
