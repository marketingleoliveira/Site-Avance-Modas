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

const legacySac = "/api/admin/legacy-sac";
const restock = "/api/admin/restock";

export const legacySacApi = {
  list: () =>
    request<any[]>(legacySac),

  update: (id: string, body: unknown) =>
    request<unknown>(
      `${legacySac}/${encodeURIComponent(id)}`,
      "PATCH",
      body
    ),

  remove: (id: string) =>
    request<unknown>(
      `${legacySac}/${encodeURIComponent(id)}`,
      "DELETE"
    )
};

export const restockApi = {
  exactInventory: () =>
    request<any>(
      `${restock}/exact-inventory`
    ),

  snapshots: () =>
    request<any[]>(
      `${restock}/snapshots`
    ),

  saveSnapshots: (body: unknown) =>
    request<unknown>(
      `${restock}/snapshots`,
      "POST",
      body
    ),

  events: () =>
    request<any[]>(
      `${restock}/events`
    ),

  insertEvents: (body: unknown) =>
    request<unknown>(
      `${restock}/events`,
      "POST",
      body
    ),

  clearEvents: () =>
    request<unknown>(
      `${restock}/events`,
      "DELETE"
    )
};
