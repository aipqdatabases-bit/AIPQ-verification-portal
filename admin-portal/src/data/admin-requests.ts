import toast from "react-hot-toast";
import { notifyResult, redirectWithNotice } from "@/components/admin-feedback";

const manageFeedback: Record<string, string> = {
  edit: "Changes saved.", create: "Record added.", delete: "Record deleted.",
  status: "Status updated.", level: "Membership level added.", "level-edit": "Membership level updated.",
};

export async function adminMutation<T>(resource: "manage" | "import" | "users" | "roles", data: unknown, method = "POST"): Promise<T> {
  const response = await fetch(`/api/admin/${resource}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (response.status === 401) redirectWithNotice("/login", "Your session expired. Sign in to try again.", false);
  const result = await response.json() as T & { error?: string };
  if (!response.ok) throw new Error(result.error ?? "The request could not be completed.");
  if (resource === "manage" && data && typeof data === "object" && "action" in data && typeof data.action === "string"
    && Object.hasOwn(manageFeedback, data.action)) {
    const message = manageFeedback[data.action];
    if (data.action === "status" || data.action === "level") notifyResult(message, true, data.action === "level");
    else toast.success(message);
  }
  return result;
}
