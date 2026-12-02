export interface LocalAdminUser {
  id: string;
  user_id: string;
  email: string;
  role: string;
  active: boolean;
  created_at: string;
}

async function request(
  path: string,
  options: RequestInit = {}
) {
  const response = await fetch(path, {
    ...options,
    credentials: "same-origin",
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      ...options.headers
    }
  });

  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      result.error || "Erro na operação administrativa"
    );
  }

  return result;
}

export const adminUsersApi = {
  async list(): Promise<LocalAdminUser[]> {
    const result = await request("/api/admin/users");

    if (!Array.isArray(result.data)) {
      throw new Error("Resposta inválida do servidor");
    }

    return result.data;
  },

  create(email: string, password: string) {
    return request("/api/admin/users", {
      method: "POST",
      body: JSON.stringify({
        email,
        password
      })
    });
  },

  changePassword(password: string) {
    return request("/api/admin/password", {
      method: "POST",
      body: JSON.stringify({
        password
      })
    });
  }
};
