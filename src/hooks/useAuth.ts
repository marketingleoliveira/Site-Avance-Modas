import {
  useState,
  useEffect,
  useCallback
} from "react";

interface LocalUser {
  id: string;
  email: string;
  role: string;
}

interface LocalSession {
  user: LocalUser;
}

function normalizeUser(data: any): LocalUser | null {
  if (
    !data ||
    data.id == null ||
    typeof data.email !== "string" ||
    data.role !== "admin"
  ) {
    return null;
  }

  return {
    id: String(data.id),
    email: data.email,
    role: data.role
  };
}

export function useAuth() {
  const [user, setUser] = useState<LocalUser | null>(null);

  const [session, setSession] =
    useState<LocalSession | null>(null);

  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);

  const applyUser = useCallback(
    (nextUser: LocalUser | null) => {
      setUser(nextUser);

      setSession(
        nextUser
          ? { user: nextUser }
          : null
      );

      setIsAdmin(
        nextUser?.role === "admin"
      );
    },
    []
  );

  useEffect(() => {
    let mounted = true;
    let generation = 0;

    const refreshSession = async () => {
      const current = ++generation;

      try {
        const response = await fetch(
          "/api/admin/session",
          {
            credentials: "same-origin",
            cache: "no-store"
          }
        );

        const data = response.ok
          ? await response.json()
          : null;

        if (
          !mounted ||
          current !== generation
        ) return;

        applyUser(
          normalizeUser(data?.user)
        );

      } catch {
        if (
          mounted &&
          current === generation
        ) {
          applyUser(null);
        }
      } finally {
        if (
          mounted &&
          current === generation
        ) {
          setLoading(false);
        }
      }
    };

    void refreshSession();

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void refreshSession();
      }
    };

    const onAuthChange = () => {
      void refreshSession();
    };

    window.addEventListener(
      "focus",
      onAuthChange
    );

    window.addEventListener(
      "avance:admin-auth-change",
      onAuthChange
    );

    document.addEventListener(
      "visibilitychange",
      onVisibility
    );

    return () => {
      mounted = false;

      window.removeEventListener(
        "focus",
        onAuthChange
      );

      window.removeEventListener(
        "avance:admin-auth-change",
        onAuthChange
      );

      document.removeEventListener(
        "visibilitychange",
        onVisibility
      );
    };
  }, [applyUser]);

  const signIn = async (
    email: string,
    password: string
  ) => {
    setLoading(true);

    try {
      const response = await fetch(
        "/api/admin/login",
        {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            email: email.trim().toLowerCase(),
            password
          })
        }
      );

      const data = await response.json();

      if (!response.ok || !data.ok) {
        return {
          error: new Error(
            data.error || "Falha na autenticação"
          )
        };
      }

      const nextUser = normalizeUser(data.user);

      if (!nextUser) {
        return {
          error: new Error("Sessão inválida")
        };
      }

      applyUser(nextUser);

      window.dispatchEvent(
        new Event("avance:admin-auth-change")
      );

      return { error: null };

    } catch (error) {
      return {
        error: error instanceof Error
          ? error
          : new Error("Falha na autenticação")
      };
    } finally {
      setLoading(false);
    }
  };

  const signOut = async () => {
    setLoading(true);

    try {
      const response = await fetch(
        "/api/admin/logout",
        {
          method: "POST",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json"
          },
          body: "{}"
        }
      );

      if (!response.ok) {
        throw new Error(
          "Não foi possível encerrar a sessão"
        );
      }

      applyUser(null);

      window.dispatchEvent(
        new Event("avance:admin-auth-change")
      );
    } finally {
      setLoading(false);
    }
  };

  return {
    user,
    session,
    loading,
    isAdmin,
    signIn,
    signOut
  };
}
