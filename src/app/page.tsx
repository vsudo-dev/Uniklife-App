import { redirect } from "next/navigation";

// Login-first: the entry point is always the login page. Authenticated users
// are moved on to /home by the login screen.
export default function RootPage() {
  redirect("/login");
}
