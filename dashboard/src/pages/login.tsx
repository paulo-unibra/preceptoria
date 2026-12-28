import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  Eye,
  EyeOff,
  LoaderCircle,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function Login() {
  const { signIn } = useAuth();
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await signIn(String(form.get("email")), String(form.get("password")));
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Não foi possível entrar.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="grid min-h-svh place-items-center p-5 sm:p-10">
      <div className="w-full max-w-md space-y-5">
          <section className="rounded-2xl border bg-card p-6 sm:p-8">
            <Brand />
            <h1 className="mt-8 text-3xl font-semibold tracking-tight">Entrar no painel</h1>
            <p className="mt-3 text-sm leading-6 text-muted-foreground">
              Entre com a mesma conta do aplicativo Preceptoria.
            </p>
            <form onSubmit={submit} className="mt-8 space-y-5">
              <div className="space-y-2">
                <label htmlFor="email" className="text-sm font-medium">
                  E-mail
                </label>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  placeholder="seu.email@escola.com.br"
                  required
                  disabled={busy}
                />
              </div>
              <div className="space-y-2">
                <label htmlFor="password" className="text-sm font-medium">
                  Senha
                </label>
                <div className="relative">
                  <Input
                    id="password"
                    name="password"
                    type={visible ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="Sua senha de acesso"
                    className="pr-12"
                    required
                    disabled={busy}
                  />
                  <button
                    type="button"
                    aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
                    aria-pressed={visible}
                    onClick={() => setVisible(!visible)}
                    className="absolute top-0 right-0 flex size-11 items-center justify-center text-muted-foreground"
                  >
                    {visible ? (
                      <EyeOff className="size-4" />
                    ) : (
                      <Eye className="size-4" />
                    )}
                  </button>
                </div>
              </div>
              {error && (
                <p
                  role="alert"
                  className="rounded-lg bg-danger-surface p-3 text-sm text-destructive"
                >
                  {error}
                </p>
              )}
              <Button
                type="submit"
                disabled={busy}
                className="mt-2 h-12 w-full"
              >
                {busy ? (
                  <><LoaderCircle aria-hidden="true" className="animate-spin" /> Entrando…</>
                ) : (
                  <>
                     Entrar
                    <ArrowRight />
                  </>
                )}
              </Button>
            </form>
          </section>
        <footer className="text-center text-xs text-muted-foreground">
          Preceptoria · Secretaria de Educação de Itapissuma
        </footer>
      </div>
    </main>
  );
}
