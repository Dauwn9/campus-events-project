import assert from "node:assert/strict";
import test from "node:test";
import { signUpInputSchema } from "./sign-up";
import { getStudentGroups, schoolForGroup } from "@/lib/student-groups";

const valid = {
  firstName: "Дарья",
  lastName: "Ким",
  email: "Dasha@Example.com",
  gender: "FEMALE",
  group: "IT-23-1",
  password: "Campus2026!",
  confirmPassword: "Campus2026!",
};

test("регистрация: школа определяется по группе, email в нижнем регистре", () => {
  const data = signUpInputSchema.parse(valid);
  assert.equal(data.school, "Высшая школа информационных технологий");
  assert.equal(data.email, "dasha@example.com");
  assert.equal("confirmPassword" in data, false);
});

test("регистрация: школу с клиента подменить нельзя", () => {
  const data = signUpInputSchema.parse({ ...valid, school: "Чужая школа" });
  assert.equal(data.school, schoolForGroup("IT-23-1"));
});

test("регистрация: группа только из списка", () => {
  assert.equal(signUpInputSchema.safeParse({ ...valid, group: "IT-99-9" }).success, false);
  assert.equal(signUpInputSchema.safeParse({ ...valid, group: "" }).success, false);
});

test("регистрация: фамилия и пол обязательны", () => {
  assert.equal(signUpInputSchema.safeParse({ ...valid, lastName: "" }).success, false);
  assert.equal(signUpInputSchema.safeParse({ ...valid, gender: "" }).success, false);
  assert.equal(signUpInputSchema.safeParse({ ...valid, gender: "OTHER" }).success, false);
});

test("регистрация: пароли должны совпадать", () => {
  const result = signUpInputSchema.safeParse({ ...valid, confirmPassword: "Campus2027!" });
  assert.equal(result.success, false);
  assert.equal(!result.success && result.error.issues[0].path[0], "confirmPassword");
});

test("у каждой группы в справочнике есть высшая школа", () => {
  const groups = getStudentGroups();
  assert.ok(groups.length > 0);
  for (const option of groups) assert.equal(schoolForGroup(option.group), option.school);
  assert.equal(new Set(groups.map((option) => option.group)).size, groups.length);
});
