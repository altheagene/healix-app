import { ADMIN_ROLE_ID } from "./roles";

/** Whether this browser is in the demo (backend/demo_app.py). The server decides with its
 * own cookie; this only tells the pages what to show. */
export const inDemo = () => localStorage.getItem("demo") === "true";

/** After signing in: the server has set the session cookie, and this keeps what the pages show. */
export function rememberSignIn(user: Record<string, any>, demo = false) {
  localStorage.setItem("loggedIn", "true");
  localStorage.setItem("userid", String(user.staff_id));
  localStorage.setItem("admin", String(user.staff_category_id == ADMIN_ROLE_ID));
  localStorage.setItem("role", user.category_name);
  if (user.must_change_password) localStorage.setItem("mustChangePassword", "true");
  else localStorage.removeItem("mustChangePassword");
  if (demo) localStorage.setItem("demo", "true");
  else localStorage.removeItem("demo");
}
