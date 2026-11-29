import { APIError } from "better-auth/api";
import { auth } from "@/lib/better-auth";
import { ServiceError } from "@/lib/services/errors";
import { getPrisma } from "@/lib/prisma";
import { joinFullName } from "@/lib/account-status";

export async function updateProfileName(
  headers: Headers,
  input: { firstName: string; lastName: string },
) {
  const session = await auth.api.getSession({ headers });
  if (!session) {
    throw new ServiceError("UNAUTHORIZED", "Войдите в аккаунт.");
  }
  const name = joinFullName(input.firstName, input.lastName);
  await getPrisma().user.update({
    where: { id: session.user.id },
    data: { firstName: input.firstName, lastName: input.lastName, name },
  });
  return { id: session.user.id, name, ...input };
}

export async function changeProfilePassword(
  headers: Headers,
  currentPassword: string,
  newPassword: string,
) {
  try {
    return await auth.api.changePassword({
      body: {
        currentPassword,
        newPassword,
        revokeOtherSessions: true,
      },
      headers,
    });
  } catch (error) {
    if (error instanceof APIError && error.body?.code === "INVALID_PASSWORD") {
      throw new ServiceError("UNAUTHORIZED", "Текущий пароль неверен.");
    }
    throw error;
  }
}
