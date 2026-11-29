import AuthForm from "@/components/workspace/AuthForm";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const notice =
    params.deleted === "1"
      ? "Аккаунт удалён. В течение 30 дней его можно восстановить: просто войдите снова."
      : undefined;
  return <AuthForm notice={notice} />;
}
