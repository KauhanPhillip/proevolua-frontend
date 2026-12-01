import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { GoogleOAuthProvider, GoogleLogin } from "@react-oauth/google";
import api from "../services/api";
import { Mail, Lock, Eye, EyeOff, AlertCircle, Dumbbell, TrendingUp, ClipboardCheck } from "lucide-react";

// ID do cliente criado no Google Cloud (arquivo .env do frontend: VITE_GOOGLE_CLIENT_ID=...)
const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;

function LoginContent({ googleEnabled }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const navigate = useNavigate();

  // Já está logado (token salvo)? Vai direto para o painel, sem pedir a senha de novo.
  // Se o token estiver vencido, a primeira chamada à API devolve 401 e o api.js volta para cá limpando a sessão.
  useEffect(() => {
    const token = localStorage.getItem("token");
    if (token && token !== "logged-in") navigate("/dashboard", { replace: true });
  }, []);

  // Guarda os dados da sessão (usado pelo login normal e pelo login com Google)
  const saveSession = (data) => {
    localStorage.setItem("token", data.access_token ?? "logged-in");
    if (data.professor_id !== undefined && data.professor_id !== null) {
      localStorage.setItem("professor_id", String(data.professor_id));
    }
    // Foto do Google (só existe no login com Google)
    if (data.picture) localStorage.setItem("professor_picture", data.picture);
    else localStorage.removeItem("professor_picture");
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setError("");

    try {
      const response = await api.post("/auth/login", { email, password });
      saveSession(response.data);
      navigate("/dashboard");
    } catch (err) {
      console.error(err);
      setError(
        err.response?.status === 429 || err.response?.status === 403
          ? err.response.data.detail
          : "Email ou senha incorretos."
      );
    }
  };

  const handleGoogleSuccess = async (credentialResponse) => {
    setError("");

    try {
      const response = await api.post("/auth/google", {
        credential: credentialResponse.credential,
      });
      saveSession(response.data);
      navigate("/dashboard");
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.detail || "Não foi possível entrar com o Google.");
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#ececec] p-4 font-sans text-neutral-900">
      <div className="grid w-full max-w-4xl grid-cols-1 gap-5 md:grid-cols-5">
        {/* Card de destaque (some no celular) */}
        <div className="relative hidden flex-col justify-between overflow-hidden rounded-3xl bg-neutral-900 p-8 text-white shadow-sm md:col-span-2 md:flex">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#ff4d00]">
            <Dumbbell size={22} />
          </div>

          <div>
            <h1 className="text-4xl font-semibold leading-tight tracking-tight">
              Pro<span className="text-[#ff4d00]">Evolua</span>
            </h1>
            <p className="mt-2 text-sm text-neutral-400">
              Avaliações e treinos dos seus alunos em um só lugar.
            </p>

            <div className="mt-6 flex flex-col gap-3">
              <div className="flex items-center gap-3 rounded-2xl bg-white/10 px-4 py-3 text-sm">
                <TrendingUp size={18} className="text-[#4ade80]" />
                Acompanhe a evolução
              </div>
              <div className="flex items-center gap-3 rounded-2xl bg-white/10 px-4 py-3 text-sm">
                <ClipboardCheck size={18} className="text-[#facc15]" />
                Monte treinos e avaliações
              </div>
            </div>
          </div>

          {/* Círculo decorativo */}
          <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-[#ff4d00]/20" />
        </div>

        {/* Card do formulário */}
        <div className="flex flex-col justify-center rounded-3xl bg-white p-8 shadow-sm md:col-span-3 md:p-10">
          {/* Marca no celular */}
          <div className="mb-6 flex items-center gap-3 md:hidden">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#ff4d00] text-white">
              <Dumbbell size={18} />
            </div>
            <span className="text-2xl font-semibold tracking-tight">
              Pro<span className="text-[#ff4d00]">Evolua</span>
            </span>
          </div>

          <h2 className="text-3xl font-semibold leading-tight tracking-tight">
            Bem-vindo de volta
            <span className="block text-base font-normal text-neutral-400">
              Entre com a sua conta de professor
            </span>
          </h2>

          {error && (
            <div className="mt-6 flex items-center gap-2 rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-600">
              <AlertCircle size={18} className="shrink-0" />
              {error}
            </div>
          )}

          <form onSubmit={handleLogin} className="mt-6 flex flex-col gap-4">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-neutral-600">Email</label>
              <div className="relative">
                <Mail size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="voce@email.com"
                  required
                  className="w-full rounded-2xl bg-neutral-100 py-3 pl-11 pr-4 text-base outline-none ring-2 ring-transparent transition focus:ring-[#7c6cf0]"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-neutral-600">Senha</label>
              <div className="relative">
                <Lock size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400" />
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Sua senha"
                  required
                  className="w-full rounded-2xl bg-neutral-100 py-3 pl-11 pr-12 text-base outline-none ring-2 ring-transparent transition focus:ring-[#7c6cf0]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-neutral-400 transition hover:text-neutral-700"
                  aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="mt-2 rounded-2xl bg-[#7c6cf0] px-5 py-3.5 text-base font-semibold text-white transition hover:bg-[#6a59e6]"
            >
              Entrar
            </button>
          </form>

          <div className="my-6 flex items-center gap-3 text-xs text-neutral-400">
            <span className="h-px flex-1 bg-neutral-200" />
            ou
            <span className="h-px flex-1 bg-neutral-200" />
          </div>

          <div className="flex flex-col gap-3">
            {/* Aviso só em desenvolvimento: explica por que o botão do Google não aparece */}
            {!googleEnabled && import.meta.env.DEV && (
              <p className="rounded-2xl bg-amber-50 px-4 py-3 text-center text-xs text-amber-700">
                Login com Google desativado: o <strong>VITE_GOOGLE_CLIENT_ID</strong> não foi lido.
                Confira o arquivo <strong>.env</strong> do frontend e reinicie o <strong>npm run dev</strong>.
              </p>
            )}

            {/* Login com Google (só aparece se o VITE_GOOGLE_CLIENT_ID estiver configurado) */}
            {googleEnabled && (
              <div className="flex justify-center overflow-hidden">
                <GoogleLogin
                  onSuccess={handleGoogleSuccess}
                  onError={() => setError("Não foi possível entrar com o Google.")}
                  theme="outline"
                  size="large"
                  shape="pill"
                  text="continue_with"
                  locale="pt-BR"
                  width="300"
                />
              </div>
            )}

            <button
              type="button"
              onClick={() => navigate("/register")}
              className="rounded-2xl bg-neutral-100 px-5 py-3.5 text-base font-semibold text-neutral-800 transition hover:bg-neutral-200"
            >
              Criar cadastro de professor
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Login() {
  // Sem o ID do Google configurado, a tela funciona normalmente, só sem o botão
  if (!GOOGLE_CLIENT_ID) return <LoginContent googleEnabled={false} />;

  return (
    <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
      <LoginContent googleEnabled />
    </GoogleOAuthProvider>
  );
}