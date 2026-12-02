export interface LocalCoupon {
  id: string;
  code: string;
  description: string | null;
  discount_percent: number;
  applies_to: "varejo" | "atacado" | "all";
  product_handles: string[];
  is_active: boolean;
  created_at: string;
}

interface ApiError {
  message: string;
  code?: string;
}

async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<{ data: T | null; error: ApiError | null }> {
  try {
    const response = await fetch(path, {
      ...options,
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        ...options.headers
      }
    });

    const result = await response.json();

    if (!response.ok) {
      return {
        data: null,
        error: {
          message: result.error || "Erro na consulta",
          code: result.code
        }
      };
    }

    return {
      data: (result.data ?? null) as T | null,
      error: null
    };
  } catch {
    return {
      data: null,
      error: {
        message: "Servico de cupons indisponivel"
      }
    };
  }
}

export const couponsApi = {
  listActive: () =>
    request<LocalCoupon[]>("/api/public/coupons"),

  findActive: (code: string) =>
    request<LocalCoupon>(
      "/api/public/coupons/" + encodeURIComponent(code)
    ),

  listAdmin: () =>
    request<LocalCoupon[]>("/api/admin/coupons"),

  create: (body: unknown) =>
    request<unknown>("/api/admin/coupons", {
      method: "POST",
      body: JSON.stringify(body)
    }),

  update: (id: string, body: unknown) =>
    request<unknown>(
      "/api/admin/coupons/" + encodeURIComponent(id),
      {
        method: "PATCH",
        body: JSON.stringify(body)
      }
    ),

  remove: (id: string) =>
    request<unknown>(
      "/api/admin/coupons/" + encodeURIComponent(id),
      { method: "DELETE" }
    )
};
