import { getConfiguredOAuthProviders } from "@/lib/auth";
import { LoginForm } from "@/components/login-form";

export const dynamic = "force-dynamic";

const ERROR_MESSAGES: Record<string, string> = {
  oauth_failed: "OAuth sign-in failed. Please try again.",
  oauth_not_configured: "That OAuth provider is not configured.",
  oauth_state_mismatch: "The OAuth sign-in session expired. Please try again.",
  admin_required: "Administrator access is required.",
};

type LoginPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const error = firstValue(params.error);
  return (
    <LoginForm
      providers={await getConfiguredOAuthProviders()}
      nextPath={firstValue(params.next)}
      initialError={error ? ERROR_MESSAGES[error] ?? "Unable to sign in" : undefined}
    />
  );
}
