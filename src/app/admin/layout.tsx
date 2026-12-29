// src/app/admin/layout.tsx
import { redirect } from "next/navigation";
import { verifyAdminSession } from "@/lib/auth/verify-admin";

export const metadata = { robots: { index: false, follow: false } };

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  try {
    await verifyAdminSession();
  } catch {
    redirect("/admin/login");
  }
  return <div className="admin-shell">{children}</div>;
}