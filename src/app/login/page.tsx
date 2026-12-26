import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import LoginClient from "./LoginClient";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const session = await getSession();
  if (session) {
    redirect("/dashboard");
  }

  // Demo accounts use well-known credentials. The quick-login buttons are
  // rendered only when explicitly enabled on a non-production server.
  const demoEnabled =
    process.env.NODE_ENV !== "production" && process.env.ENABLE_DEMO_LOGIN === "true";

  return <LoginClient demoEnabled={demoEnabled} />;
}
