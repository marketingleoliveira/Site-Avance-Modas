import type {
  MarketingRequestRecord
} from "@/lib/marketing-request-pdf";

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

const marketing = "/api/admin/marketing-requests";
const guides = "/api/admin/guides";

export const marketingApi = {
  list: () =>
    request<Record<string, unknown>[]>(marketing),

  create: (body: unknown) =>
    request<MarketingRequestRecord>(
      marketing, "POST", body
    ),

  update: (id: string, body: unknown) =>
    request<unknown>(
      `${marketing}/${encodeURIComponent(id)}`,
      "PATCH",
      body
    ),

  remove: (id: string) =>
    request<unknown>(
      `${marketing}/${encodeURIComponent(id)}`,
      "DELETE"
    )
};

export const guidesApi = {
  listPublic: () =>
    request<unknown[]>("/api/public/guides"),

  findPublic: (slug: string) =>
    request<unknown>(
      `/api/public/guides/${encodeURIComponent(slug)}`
    ),

  listAdmin: () =>
    request<unknown[]>(guides),

  create: (body: unknown) =>
    request<unknown>(guides, "POST", body),

  update: (id: string, body: unknown) =>
    request<unknown>(
      `${guides}/${encodeURIComponent(id)}`,
      "PATCH",
      body
    ),

  remove: (id: string) =>
    request<unknown>(
      `${guides}/${encodeURIComponent(id)}`,
      "DELETE"
    )
};
