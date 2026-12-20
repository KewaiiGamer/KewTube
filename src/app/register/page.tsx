import { RegisterForm } from "@/components/register-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Register" };

type RegisterPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function RegisterPage({ searchParams }: RegisterPageProps) {
  const params = await searchParams;
  return <RegisterForm nextPath={firstValue(params.next)} />;
}
