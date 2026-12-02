import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import RouteSEO from "@/components/seo/RouteSEO";
import logoAvance from "@/assets/logo-avance.png";

const AdminLogin = () => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const navigate = useNavigate();
  const destination=()=>{
    const encoded=new URLSearchParams(window.location.search).get("next");
    if(!encoded)return "/admin";
    try{
      const address=new URL(encoded,window.location.origin);
      if(address.origin!==window.location.origin||address.pathname!=="/admin")return "/admin";
      const view=address.searchParams.get("view");
      if(!["sac","trocas","dashboard-stats"].includes(view||""))return "/admin";
      const id=view==="sac"?address.searchParams.get("ticket"):address.searchParams.get("request");
      if(id&&!/^[0-9a-f-]{36}$/i.test(id))return "/admin";
      return "/admin"+address.search;
    }catch{return "/admin";}
  };

  useEffect(() => {
    let active = true;

    const checkExistingSession = async () => {
      try {
        const response = await fetch("/api/admin/session", {
          credentials: "same-origin",
          cache: "no-store"
        });

        if (active && response.ok) {
          const data = await response.json();

          if (data.ok && data.user?.role === "admin") {
            navigate(destination(), { replace: true });
          }
        }
      } catch (error) {
        console.error("Erro ao verificar sessao:", error);
      } finally {
        if (active) setCheckingSession(false);
      }
    };

    void checkExistingSession();

    return () => {
      active = false;
    };
  }, [navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (loading) return;

    setLoading(true);

    try {
      const response = await fetch("/api/admin/login", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password
        })
      });

      const data = await response.json();

      if (!response.ok || !data.ok || data.user?.role !== "admin") {
        toast.error("Erro ao fazer login", {
          description: data.error || "Não foi possível autenticar."
        });
        return;
      }

      setPassword("");
      toast.success("Login realizado com sucesso!");
      navigate(destination(), { replace: true });
    } catch (error) {
      console.error("Erro no login:", error);

      toast.error("Erro de conexão", {
        description: "Não foi possível acessar o servidor."
      });
    } finally {
      setLoading(false);
    }
  };

  if (checkingSession) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-secondary to-background flex items-center justify-center p-4">
      <RouteSEO title="Login Admin | Avance Modas" description="Acesso restrito ao painel administrativo." path="/admin/login" noindex />
      <div className="w-full max-w-md">
        <div className="bg-card rounded-2xl p-8 shadow-lg border border-border">
          <div className="text-center mb-8">
            <img 
              src={logoAvance} 
              alt="Avance Modas" 
              className="h-16 mx-auto mb-4 object-contain"
            />
            <h1 className="text-2xl font-bold text-foreground">
              Painel Administrativo
            </h1>
            <p className="text-muted-foreground mt-2">
              Acesse para gerenciar o design do site
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                placeholder="admin@avancemodas.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                disabled={loading}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">Senha</Label>
              <Input
                id="password"
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
                disabled={loading}
              />
            </div>

            <Button 
              type="submit" 
              className="w-full" 
              size="lg"
              disabled={loading}
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Entrando...
                </>
              ) : (
                "Entrar"
              )}
            </Button>
          </form>

          <div className="mt-6 text-center">
            <a href="/" className="text-sm text-muted-foreground hover:text-primary">
              ← Voltar para o site
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminLogin;
