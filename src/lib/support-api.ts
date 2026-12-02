async function request<T>(
  path: string,
  method = "GET",
  body?: unknown
): Promise<{
  data: T | null;
  error: Error | null;
}> {
  try {
    const response = await fetch(path, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json"
      },
      ...(body === undefined
        ? {}
        : { body: JSON.stringify(body) })
    });

    const result = await response.json();

    if (!response.ok) {
      return {
        data: null,
        error: new Error(
          result.error || "Erro na operação"
        )
      };
    }

    return {
      data: (result.data ?? null) as T | null,
      error: null
    };
  } catch {
    return {
      data: null,
      error: new Error(
        "Serviço temporariamente indisponível"
      )
    };
  }
}

const admin = "/api/admin/support-tickets";

export const supportApi = {
  create: (body: unknown) =>
    request<unknown>(
      "/api/public/support-tickets",
      "POST",
      body
    ),

  list: () =>
    request<any[]>(admin),

  update: (id: string, body: unknown) =>
    request<unknown>(
      `${admin}/${encodeURIComponent(id)}`,
      "PATCH",
      body
    ),

  remove: (id: string) =>
    request<unknown>(
      `${admin}/${encodeURIComponent(id)}`,
      "DELETE"
    ),

  notes: (id: string) =>
    request<any[]>(
      `${admin}/${encodeURIComponent(id)}/notes`
    ),

  addNote: (
    id: string,
    body: unknown
  ) =>
    request<unknown>(
      `${admin}/${encodeURIComponent(id)}/notes`,
      "POST",
      body
    ),

  dashboard: () =>
    request<{
      sacPending: number;
      sacResolved: number;
      sacInProgress: number;
      sacTotal: number;
      subscribersTotal: number;
      subscribersNew7Days: number;
      subscribersNew30Days: number;
    }>("/api/admin/dashboard-stats")
};
