export async function adminMutation<T>(resource: "manage" | "import" | "users", data: unknown, method = "POST"): Promise<T> {
  const response = await fetch(`/api/admin/${resource}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (response.status === 401) window.location.replace("/login");
  const result = await response.json() as T & { error?: string };
  if (!response.ok) throw new Error(result.error ?? "The request could not be completed.");
  return result;
}
