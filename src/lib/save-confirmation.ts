import "server-only";
import { cookies } from "next/headers";

export async function confirmSaved(message: string) {
  (await cookies()).set("save-confirmation", JSON.stringify({ id: crypto.randomUUID(), message }), {
    path: "/",
    maxAge: 30,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
}
