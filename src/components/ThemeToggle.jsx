import { useState } from "react";
import { Moon, Sun } from "lucide-react";
import "./dark.css";

// Alterna o tema escuro. A classe "dark" fica no <html> e a escolha é salva em
// localStorage ("theme"), que o App.jsx já lê ao iniciar.
export default function ThemeToggle() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));

  const toggle = () => {
    const next = !dark;
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("theme", next ? "dark" : "light");
    } catch {
      /* sem armazenamento: só vale nesta sessão */
    }
    setDark(next);
  };

  return (
    <button
      onClick={toggle}
      title={dark ? "Tema claro" : "Tema escuro"}
      className="flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-medium shadow-sm transition hover:shadow-md"
    >
      {dark ? <Sun size={16} /> : <Moon size={16} />}
      {dark ? "Claro" : "Escuro"}
    </button>
  );
}