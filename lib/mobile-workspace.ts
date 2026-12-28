import { MENU } from "./operations-menu";
import { getCurrentUserFromStorage } from "@/lib/current-user";
const paths = MENU.flatMap((x) => x.children || [x])
  .map((x) => x.href)
  .filter((x): x is string => !!x);
const key = "ops.mobile.workspace.v1";
// This flag only chooses the navigation shell. Access is checked by AdminShell and the API.
export function enterWorkspace() {
  try {
    const id = getCurrentUserFromStorage()?.id;
    if (id) sessionStorage.setItem(key, String(id));
  } catch {}
}
export function leaveWorkspace() {
  try {
    sessionStorage.removeItem(key);
  } catch {}
}
export function inAppWorkspace(path: string) {
  if (
    typeof window === "undefined" ||
    !path ||
    !paths.some((p) => p === path || path.startsWith(p + "/"))
  )
    return false;
  try {
    const id = getCurrentUserFromStorage()?.id;
    return !!id && sessionStorage.getItem(key) === String(id);
  } catch {
    return false;
  }
}
