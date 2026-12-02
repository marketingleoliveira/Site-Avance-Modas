interface NewsletterSubscriber {
  id: string;
  email: string | null;
  whatsapp: string | null;
  subscribed_at: string;
  source: string;
  is_active: boolean;
}

interface SubscriptionResult {
  success: boolean;
  alreadySubscribed: boolean;
  shopifyStatus?: string;
}

interface NotificationCounts {
  sacCount: number;
  subscriberCount: number;
  supportCount: number;
  wholesaleCount: number;
}

async function request<T>(
  path: string,
  method = "GET",
  body?: unknown,
  direct = false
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
      data: (
        direct
          ? result
          : result.data ?? null
      ) as T | null,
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

export const newsletterApi = {
  subscribe: (body: unknown) =>
    request<SubscriptionResult>(
      "/api/public/newsletter/subscribe",
      "POST",
      body,
      true
    ),

  list: () =>
    request<NewsletterSubscriber[]>(
      "/api/admin/newsletter"
    ),

  update: (id: string, body: unknown) =>
    request<unknown>(
      `/api/admin/newsletter/${encodeURIComponent(id)}`,
      "PATCH",
      body
    )
};

export const wholesaleApi = {
  create: (body: unknown) =>
    request<{ id: string }>(
      "/api/public/wholesale-orders",
      "POST",
      body
    ),

  list: (status: string) =>
    request<unknown[]>(
      "/api/admin/wholesale-orders?status=" +
        encodeURIComponent(status)
    ),

  update: (id: string, body: unknown) =>
    request<unknown>(
      `/api/admin/wholesale-orders/${encodeURIComponent(id)}`,
      "PATCH",
      body
    )
};

export const commercialApi = {
  notificationCounts: (supportEnabled: boolean) =>
    request<NotificationCounts>(
      "/api/admin/notification-counts?support=" +
        (supportEnabled ? "1" : "0")
    )
};
