import { Suspense } from "react";
import { AuthScreen } from "@/components/auth/auth-screen";

export const metadata = { title: "Forgot password", robots: { index: false } };

export default function ForgotPasswordPage() {
  return (
    <Suspense fallback={null}>
      <AuthScreen mode="forgot" />
    </Suspense>
  );
}
