import assert from "node:assert/strict";
import test from "node:test";
import { passwordSchema } from "./password";
import {
  deleteAccountInputSchema,
  passwordChangeInputSchema,
  profileInputSchema,
} from "./profile";

test("first and last names are trimmed and limited to 2–50 characters", () => {
  const valid = profileInputSchema.parse({
    firstName: "  Alex  ",
    lastName: " Doe ",
    currentPassword: "",
    password: "",
    passwordConfirmation: "",
  });
  assert.equal(valid.firstName, "Alex");
  assert.equal(valid.lastName, "Doe");

  assert.equal(
    profileInputSchema.safeParse({
      firstName: "A".repeat(51),
      lastName: "Doe",
      currentPassword: "",
      password: "",
      passwordConfirmation: "",
    }).success,
    false,
  );
});

test("password changes require the registration password rules and confirmation", () => {
  assert.equal(passwordSchema.safeParse("password1").success, true);
  assert.equal(passwordSchema.safeParse("password").success, false);
  assert.equal(passwordSchema.safeParse("12345678").success, false);
  assert.equal(
    passwordChangeInputSchema.safeParse({
      currentPassword: "oldPass1",
      password: "newPass2",
      passwordConfirmation: "newPass2",
    }).success,
    true,
  );
  assert.equal(
    passwordChangeInputSchema.safeParse({
      currentPassword: "samePass1",
      password: "samePass1",
      passwordConfirmation: "samePass1",
    }).success,
    false,
  );

  const result = profileInputSchema.safeParse({
    firstName: "Alex",
    lastName: "Doe",
    currentPassword: "oldPass1",
    password: "newPass2",
    passwordConfirmation: "different2",
  });
  assert.equal(result.success, false);

  const reusedPassword = profileInputSchema.safeParse({
    firstName: "Alex",
    lastName: "Doe",
    currentPassword: "samePass1",
    password: "samePass1",
    passwordConfirmation: "samePass1",
  });
  assert.equal(reusedPassword.success, false);
});

test("last name is required and only letters, spaces, hyphens are allowed", () => {
  const base = {
    firstName: "Дарья",
    currentPassword: "",
    password: "",
    passwordConfirmation: "",
  };
  assert.equal(
    profileInputSchema.safeParse({ ...base, lastName: "Нурланова-Ким" }).success,
    true,
  );
  assert.equal(profileInputSchema.safeParse({ ...base, lastName: "" }).success, false);
  assert.equal(
    profileInputSchema.safeParse({ ...base, lastName: "Ким123" }).success,
    false,
  );
});

test("account deletion requires the password", () => {
  assert.equal(deleteAccountInputSchema.safeParse({ password: "" }).success, false);
  assert.equal(
    deleteAccountInputSchema.safeParse({ password: "Campus2026!" }).success,
    true,
  );
});
