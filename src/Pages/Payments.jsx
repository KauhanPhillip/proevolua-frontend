import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import api from "../services/api";
import { ResponsiveContainer, BarChart, Bar, XAxis, Tooltip, Cell } from "recharts";
import {
  ArrowLeft,
  Home,
  LogOut,
  Search,
  Wallet,
  AlertTriangle,
  Clock,
  CheckCircle2,
  Settings2,
  Plus,
  Pencil,
  Trash2,
  FileDown,
  X,
  ChevronDown,
  ChevronUp,
  Undo2,
} from "lucide-react";
import { generateReceiptPdf } from "../utils/pdfReports";

// Quantos dias antes do vencimento o aluno aparece como "a vencer"
const SOON_DAYS = 7;
const METHODS = ["Pix", "Dinheiro", "Cartão de débito", "Cartão de crédito", "Transferência"];

const inputClass =
  "w-full rounded-2xl bg-neutral-100 px-4 py-3 text-base outline-none ring-2 ring-transparent transition focus:ring-[#7c6cf0]";
const labelClass = "mb-1.5 block text-sm font-medium text-neutral-600";

// ---------------------------------------------------------------------------
// Datas "só dia" (AAAA-MM-DD) tratadas sem fuso, para não errar por um dia
// ---------------------------------------------------------------------------
const pad = (n) => String(n).padStart(2, "0");
const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const toUTC = (s) => {
  const [y, m, d] = String(s).slice(0, 10).split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const diffDays = (a, b) => Math.round((toUTC(a) - toUTC(b)) / 86400000);
const addDays = (s, n) => {
  const t = new Date(toUTC(s) + n * 86400000);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
};
const fmtDay = (s) => (s ? String(s).slice(0, 10).split("-").reverse().join("/") : "-");
const money = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

const initials = (name = "") =>
  name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("");

const downloadFile = (file) => {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
};

// ---------------------------------------------------------------------------
// Status da mensalidade (vencida só a partir do dia seguinte ao vencimento)
// ---------------------------------------------------------------------------
function getStatus(sub, payments, today) {
  if (!sub) return { key: "none", label: "Sem mensalidade", detail: "Defina um plano" };
  if (!sub.active) return { key: "paused", label: "Pausada", detail: "Cobrança pausada" };

  const d = diffDays(sub.due_date, today);
  if (d < 0) {
    return { key: "overdue", label: "Vencida", detail: `Venceu há ${plural(-d, "dia", "dias")}`, days: d };
  }
  if (d === 0) return { key: "soon", label: "A vencer", detail: "Vence hoje", days: d };
  if (d <= SOON_DAYS) {
    return { key: "soon", label: "A vencer", detail: `Vence em ${plural(d, "dia", "dias")}`, days: d };
  }

  const due = String(sub.due_date).slice(0, 10);
  const paid = payments.some((p) => String(p.due_after).slice(0, 10) === due);
  return { key: "ok", label: paid ? "Pago" : "Em dia", detail: `Vence em ${plural(d, "dia", "dias")}`, days: d };
}

const CHIP = {
  overdue: "bg-red-100 text-red-700",
  soon: "bg-amber-100 text-amber-700",
  ok: "bg-emerald-100 text-emerald-700",
  paused: "bg-neutral-200 text-neutral-600",
  none: "bg-neutral-100 text-neutral-500",
};

const ORDER = { overdue: 0, soon: 1, ok: 2, paused: 3, none: 4 };

// ---------------------------------------------------------------------------
// Modal genérico
// ---------------------------------------------------------------------------
function Modal({ title, subtitle, onClose, children, wide = false }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className={`max-h-[90vh] w-full overflow-y-auto rounded-3xl bg-white p-6 shadow-xl ${
          wide ? "max-w-2xl" : "max-w-md"
        }`}
      >
        <div className="mb-5 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-xl font-semibold leading-tight">{title}</h3>
            {subtitle && <p className="mt-0.5 text-sm text-neutral-500">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-neutral-500 transition hover:bg-neutral-200"
          >
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Modal: planos
// ---------------------------------------------------------------------------
function PlansModal({ professorId, plans, onClose, onChanged }) {
  const empty = { id: null, name: "", price: "", duration_days: "30", active: true };
  const [form, setForm] = useState(empty);
  const [saving, setSaving] = useState(false);

  const save = async (e) => {
    e.preventDefault();
    const price = parseFloat(form.price);
    const days = parseInt(form.duration_days);
    if (!form.name.trim()) return alert("Dê um nome ao plano.");
    if (isNaN(price) || price < 0) return alert("Informe um valor válido.");
    if (isNaN(days) || days < 1) return alert("A duração precisa ser de pelo menos 1 dia.");

    setSaving(true);
    try {
      const body = { name: form.name.trim(), price, duration_days: days, active: form.active };
      if (form.id) await api.put(`/plans/${form.id}`, body);
      else await api.post(`/professors/${professorId}/plans`, body);
      setForm(empty);
      await onChanged();
    } catch (err) {
      console.error(err);
      alert("Erro ao salvar o plano.");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (plan) => {
    if (!window.confirm(`Excluir o plano "${plan.name}"? Os alunos que já usam esse plano não são afetados.`)) return;
    try {
      await api.delete(`/plans/${plan.id}`);
      if (form.id === plan.id) setForm(empty);
      await onChanged();
    } catch (err) {
      console.error(err);
      alert("Erro ao excluir o plano.");
    }
  };

  return (
    <Modal title="Meus planos" subtitle="Valor e duração de cada plano" onClose={onClose} wide>
      <div className="mb-5 space-y-2">
        {plans.length === 0 && (
          <p className="rounded-2xl bg-neutral-50 p-4 text-center text-sm text-neutral-400">
            Nenhum plano ainda. Crie o primeiro abaixo.
          </p>
        )}
        {plans.map((p) => (
          <div key={p.id} className="flex items-center justify-between gap-3 rounded-2xl bg-neutral-50 px-4 py-3">
            <div className="min-w-0">
              <p className="truncate font-semibold">
                {p.name}
                {!p.active && (
                  <span className="ml-2 rounded-full bg-neutral-200 px-2 py-0.5 text-xs font-medium text-neutral-500">
                    inativo
                  </span>
                )}
              </p>
              <p className="text-sm text-neutral-500">
                {money(p.price)} · {plural(p.duration_days, "dia", "dias")}
              </p>
            </div>
            <div className="flex gap-1.5">
              <button
                onClick={() =>
                  setForm({
                    id: p.id,
                    name: p.name,
                    price: String(p.price),
                    duration_days: String(p.duration_days),
                    active: p.active,
                  })
                }
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-neutral-600 shadow-sm transition hover:bg-[#e9e6ff] hover:text-[#5b4de0]"
              >
                <Pencil size={15} />
              </button>
              <button
                onClick={() => remove(p)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-red-500 shadow-sm transition hover:bg-red-50"
              >
                <Trash2 size={15} />
              </button>
            </div>
          </div>
        ))}
      </div>

      <form onSubmit={save} className="rounded-2xl border border-neutral-200 p-4">
        <p className="mb-3 text-sm font-semibold">{form.id ? "Editar plano" : "Novo plano"}</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="sm:col-span-3">
            <label className={labelClass}>Nome</label>
            <input
              className={inputClass}
              placeholder="Ex: Mensal, Trimestral..."
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div className="sm:col-span-2">
            <label className={labelClass}>Valor (R$)</label>
            <input
              type="number"
              step="0.01"
              min="0"
              className={inputClass}
              placeholder="150,00"
              value={form.price}
              onChange={(e) => setForm({ ...form, price: e.target.value })}
            />
          </div>
          <div>
            <label className={labelClass}>Duração (dias)</label>
            <input
              type="number"
              min="1"
              className={inputClass}
              value={form.duration_days}
              onChange={(e) => setForm({ ...form, duration_days: e.target.value })}
            />
          </div>
        </div>

        <label className="mt-3 flex items-center gap-2 text-sm text-neutral-600">
          <input
            type="checkbox"
            checked={form.active}
            onChange={(e) => setForm({ ...form, active: e.target.checked })}
            className="h-4 w-4 accent-[#7c6cf0]"
          />
          Plano ativo (aparece na hora de escolher o plano do aluno)
        </label>

        <div className="mt-4 flex gap-2">
          <button
            type="submit"
            disabled={saving}
            className="flex items-center gap-2 rounded-2xl bg-[#7c6cf0] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#6a59e6] disabled:opacity-60"
          >
            <Plus size={16} /> {form.id ? "Salvar plano" : "Adicionar plano"}
          </button>
          {form.id && (
            <button
              type="button"
              onClick={() => setForm(empty)}
              className="rounded-2xl bg-neutral-100 px-5 py-3 text-sm font-semibold text-neutral-600 transition hover:bg-neutral-200"
            >
              Cancelar edição
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Modal: mensalidade do aluno (plano, valor e vencimento)
// ---------------------------------------------------------------------------
function SubscriptionModal({ student, sub, plans, onClose, onSaved }) {
  const activePlans = plans.filter((p) => p.active || p.id === sub?.plan_id);
  const first = !sub && activePlans[0];

  const [planId, setPlanId] = useState(sub ? sub.plan_id || "" : first ? first.id : "");
  const [name, setName] = useState(sub ? sub.plan_name : first ? first.name : "");
  const [price, setPrice] = useState(sub ? String(sub.price) : first ? String(first.price) : "");
  const [days, setDays] = useState(sub ? String(sub.duration_days) : first ? String(first.duration_days) : "30");
  const [due, setDue] = useState(sub ? String(sub.due_date).slice(0, 10) : todayStr());
  const [active, setActive] = useState(sub ? sub.active : true);
  const [saving, setSaving] = useState(false);

  const pickPlan = (id) => {
    setPlanId(id);
    const p = plans.find((x) => x.id === id);
    if (p) {
      setName(p.name);
      setPrice(String(p.price));
      setDays(String(p.duration_days));
    }
  };

  const save = async (e) => {
    e.preventDefault();
    const priceN = parseFloat(price);
    const daysN = parseInt(days);
    if (!name.trim()) return alert("Informe o nome do plano.");
    if (isNaN(priceN) || priceN < 0) return alert("Informe um valor válido.");
    if (isNaN(daysN) || daysN < 1) return alert("A duração precisa ser de pelo menos 1 dia.");
    if (!due) return alert("Escolha a data de vencimento.");

    setSaving(true);
    try {
      await api.put(`/students/${student.id}/subscription`, {
        plan_id: planId || null,
        plan_name: name.trim(),
        price: priceN,
        duration_days: daysN,
        due_date: due,
        active,
      });
      await onSaved();
      onClose();
    } catch (err) {
      console.error(err);
      alert("Erro ao salvar a mensalidade.");
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(`Remover a mensalidade de ${student.name}? O histórico de pagamentos também é apagado.`)) return;
    try {
      await api.delete(`/students/${student.id}/subscription`);
      await onSaved();
      onClose();
    } catch (err) {
      console.error(err);
      alert("Erro ao remover a mensalidade.");
    }
  };

  return (
    <Modal title="Mensalidade" subtitle={student.name} onClose={onClose}>
      <form onSubmit={save} className="space-y-4">
        <div>
          <label className={labelClass}>Plano</label>
          <select className={inputClass} value={planId} onChange={(e) => pickPlan(e.target.value)}>
            {activePlans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} — {money(p.price)} / {p.duration_days} dias
              </option>
            ))}
            <option value="">Personalizado</option>
          </select>
        </div>

        {!planId && (
          <div>
            <label className={labelClass}>Nome do plano</label>
            <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex: Combinado" />
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelClass}>Valor (R$)</label>
            <input
              type="number"
              step="0.01"
              min="0"
              className={inputClass}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </div>
          <div>
            <label className={labelClass}>Duração (dias)</label>
            <input type="number" min="1" className={inputClass} value={days} onChange={(e) => setDays(e.target.value)} />
          </div>
        </div>

        <div>
          <label className={labelClass}>Próximo vencimento</label>
          <input type="date" className={inputClass} value={due} onChange={(e) => setDue(e.target.value)} />
          <p className="mt-1.5 text-xs text-neutral-400">
            Fica "vencida" a partir do dia seguinte. Ao registrar o pagamento, o vencimento avança {days || "—"} dias.
          </p>
        </div>

        <label className="flex items-center gap-2 text-sm text-neutral-600">
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
            className="h-4 w-4 accent-[#7c6cf0]"
          />
          Cobrança ativa (desmarque para pausar este aluno)
        </label>

        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="submit"
            disabled={saving}
            className="rounded-2xl bg-[#7c6cf0] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#6a59e6] disabled:opacity-60"
          >
            Salvar
          </button>
          {sub && (
            <button
              type="button"
              onClick={remove}
              className="rounded-2xl bg-red-50 px-5 py-3 text-sm font-semibold text-red-600 transition hover:bg-red-100"
            >
              Remover mensalidade
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Modal: registrar pagamento (valor inteiro) + recibo
// ---------------------------------------------------------------------------
function PayModal({ student, sub, professor, onClose, onSaved }) {
  const [amount, setAmount] = useState(String(sub.price));
  const [paidAt, setPaidAt] = useState(todayStr());
  const [method, setMethod] = useState("Pix");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(null);

  const newDue = addDays(String(sub.due_date).slice(0, 10), Number(sub.duration_days));

  const save = async (e) => {
    e.preventDefault();
    const value = parseFloat(amount);
    if (isNaN(value) || value <= 0) return alert("Informe o valor pago.");
    if (!paidAt) return alert("Informe a data do pagamento.");

    setSaving(true);
    try {
      const res = await api.post(`/students/${student.id}/payments`, {
        amount: value,
        paid_at: paidAt,
        method,
        notes: notes.trim() || null,
      });
      setDone(res.data?.data?.[0] || { amount: value, paid_at: paidAt, method, notes });
      await onSaved();
    } catch (err) {
      console.error(err);
      alert(err.response?.data?.detail || "Erro ao registrar o pagamento.");
    } finally {
      setSaving(false);
    }
  };

  if (done) {
    return (
      <Modal title="Pagamento registrado" subtitle={student.name} onClose={onClose}>
        <div className="mb-5 flex items-center gap-4 rounded-2xl bg-emerald-50 p-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white">
            <CheckCircle2 size={24} />
          </span>
          <div>
            <p className="text-lg font-semibold">{money(done.amount)}</p>
            <p className="text-sm text-neutral-600">Novo vencimento: {fmtDay(done.due_after || newDue)}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => downloadFile(generateReceiptPdf(student, done, professor))}
            className="flex items-center gap-2 rounded-2xl bg-neutral-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-neutral-700"
          >
            <FileDown size={16} /> Baixar recibo
          </button>
          <button
            onClick={onClose}
            className="rounded-2xl bg-neutral-100 px-5 py-3 text-sm font-semibold text-neutral-600 transition hover:bg-neutral-200"
          >
            Fechar
          </button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title="Registrar pagamento" subtitle={`${student.name} · ${sub.plan_name}`} onClose={onClose}>
      <form onSubmit={save} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelClass}>Valor pago (R$)</label>
            <input
              type="number"
              step="0.01"
              min="0"
              className={inputClass}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </div>
          <div>
            <label className={labelClass}>Data do pagamento</label>
            <input type="date" className={inputClass} value={paidAt} onChange={(e) => setPaidAt(e.target.value)} />
          </div>
        </div>

        <div>
          <label className={labelClass}>Forma de pagamento</label>
          <select className={inputClass} value={method} onChange={(e) => setMethod(e.target.value)}>
            {METHODS.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </div>

        <div>
          <label className={labelClass}>Observação (opcional)</label>
          <input className={inputClass} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>

        <div className="rounded-2xl bg-[#e9e6ff] px-4 py-3 text-sm text-[#5b4de0]">
          Vencimento atual <strong>{fmtDay(sub.due_date)}</strong> → novo vencimento <strong>{fmtDay(newDue)}</strong>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full rounded-2xl bg-[#7c6cf0] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#6a59e6] disabled:opacity-60"
        >
          {saving ? "Registrando..." : "Confirmar pagamento"}
        </button>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Página
// ---------------------------------------------------------------------------
export default function Payments() {
  const navigate = useNavigate();
  const professorId = localStorage.getItem("professor_id");

  const [students, setStudents] = useState([]);
  const [plans, setPlans] = useState([]);
  const [subs, setSubs] = useState([]);
  const [payments, setPayments] = useState([]);
  const [professor, setProfessor] = useState(null);
  const [loading, setLoading] = useState(true);

  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState(null);

  const [plansOpen, setPlansOpen] = useState(false);
  const [subModal, setSubModal] = useState(null); // aluno
  const [payModal, setPayModal] = useState(null); // aluno

  const today = todayStr();

  useEffect(() => {
    if (professorId) {
      loadAll();
      api.get(`/professors/${professorId}`).then((r) => setProfessor(r.data)).catch(() => {});
    }
  }, []);

  const loadPlans = async () => {
    try {
      const res = await api.get(`/professors/${professorId}/plans`);
      setPlans(res.data || []);
    } catch (err) {
      console.error("Erro ao carregar planos:", err);
    }
  };

  const loadBilling = async () => {
    try {
      const res = await api.get(`/professors/${professorId}/billing`);
      setSubs(res.data.subscriptions || []);
      setPayments(res.data.payments || []);
    } catch (err) {
      console.error("Erro ao carregar mensalidades:", err);
    }
  };

  const loadAll = async () => {
    try {
      const res = await api.get(`/professors/${professorId}/students`);
      setStudents(res.data || []);
    } catch (err) {
      console.error("Erro ao carregar alunos:", err);
    }
    await Promise.all([loadPlans(), loadBilling()]);
    setLoading(false);
  };

  const handleLogout = () => {
    localStorage.clear();
    navigate("/auth/login");
  };

  const undoPayment = async (p) => {
    if (!window.confirm(`Desfazer o pagamento de ${money(p.amount)} em ${fmtDay(p.paid_at)}? O vencimento volta ao que era.`))
      return;
    try {
      await api.delete(`/payments/${p.id}`);
      await loadBilling();
    } catch (err) {
      console.error(err);
      alert("Erro ao desfazer o pagamento.");
    }
  };

  // ---------- Linhas: aluno + mensalidade + status ----------
  const rows = useMemo(() => {
    const subByStudent = {};
    subs.forEach((s) => (subByStudent[s.student_id] = s));
    const payByStudent = {};
    payments.forEach((p) => (payByStudent[p.student_id] = [...(payByStudent[p.student_id] || []), p]));

    return students
      .map((student) => {
        const sub = subByStudent[student.id] || null;
        const pays = payByStudent[student.id] || [];
        return { student, sub, pays, status: getStatus(sub, pays, today) };
      })
      .sort((a, b) => {
        const o = ORDER[a.status.key] - ORDER[b.status.key];
        if (o !== 0) return o;
        if (a.sub && b.sub) return toUTC(a.sub.due_date) - toUTC(b.sub.due_date);
        return (a.student.name || "").localeCompare(b.student.name || "");
      });
  }, [students, subs, payments, today]);

  const counts = useMemo(() => {
    const c = { all: rows.length, overdue: 0, soon: 0, ok: 0, none: 0, paused: 0 };
    rows.forEach((r) => (c[r.status.key] += 1));
    return c;
  }, [rows]);

  const sumPrice = (key) =>
    rows.filter((r) => r.status.key === key).reduce((acc, r) => acc + Number(r.sub?.price || 0), 0);

  const monthPrefix = today.slice(0, 7);
  const receivedMonth = payments
    .filter((p) => String(p.paid_at).startsWith(monthPrefix))
    .reduce((acc, p) => acc + Number(p.amount || 0), 0);
  const paymentsMonth = payments.filter((p) => String(p.paid_at).startsWith(monthPrefix)).length;

  const chart = useMemo(() => {
    const names = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
    const [y, m] = today.split("-").map(Number);
    const out = [];
    for (let i = 5; i >= 0; i--) {
      const dt = new Date(y, m - 1 - i, 1);
      const key = `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}`;
      const total = payments
        .filter((p) => String(p.paid_at).startsWith(key))
        .reduce((acc, p) => acc + Number(p.amount || 0), 0);
      out.push({ name: names[dt.getMonth()], total, current: i === 0 });
    }
    return out;
  }, [payments, today]);

  const visible = rows.filter((r) => {
    if (filter !== "all" && r.status.key !== filter) return false;
    if (search.trim() && !(r.student.name || "").toLowerCase().includes(search.trim().toLowerCase())) return false;
    return true;
  });

  const FILTERS = [
    ["all", "Todos"],
    ["overdue", "Vencidas"],
    ["soon", "A vencer"],
    ["ok", "Em dia"],
    ["none", "Sem plano"],
  ];

  if (!professorId) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#ececec] p-4 font-sans">
        <div className="rounded-3xl bg-white p-8 text-center shadow-sm">
          <p className="mb-4 text-neutral-600">Sessão não encontrada. Entre novamente.</p>
          <button
            onClick={() => navigate("/auth/login")}
            className="rounded-2xl bg-[#7c6cf0] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#6a59e6]"
          >
            Ir para o login
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#ececec] p-4 font-sans text-neutral-900 md:p-8">
      <div className="mx-auto max-w-6xl">
        {/* Barra superior */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-2">
            <button
              onClick={() => navigate(-1)}
              className="flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-medium shadow-sm transition hover:shadow-md"
            >
              <ArrowLeft size={16} /> Voltar
            </button>
            <button
              onClick={() => navigate("/dashboard")}
              className="flex items-center gap-2 rounded-full bg-neutral-900 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-neutral-700"
            >
              <Home size={16} /> Início
            </button>
          </div>
          <button
            onClick={handleLogout}
            className="flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-medium text-red-600 shadow-sm transition hover:bg-red-50"
          >
            <LogOut size={16} /> Sair
          </button>
        </div>

        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">Mensalidades</h1>
            <p className="text-sm text-neutral-500">Quem está em dia, quem vence logo e quem está atrasado</p>
          </div>
          <button
            onClick={() => setPlansOpen(true)}
            className="flex items-center gap-2 rounded-full bg-[#7c6cf0] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#6a59e6]"
          >
            <Settings2 size={16} /> Gerenciar planos
          </button>
        </div>

        {/* Cards de resumo */}
        <div className="mb-5 grid grid-cols-1 gap-5 md:grid-cols-4">
          <div className="flex flex-col justify-between rounded-3xl bg-neutral-900 p-6 text-white shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-sm text-neutral-400">Recebido no mês</p>
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10">
                <Wallet size={18} />
              </span>
            </div>
            <div className="mt-6">
              <p className="text-4xl font-semibold tracking-tight">{money(receivedMonth)}</p>
              <p className="mt-1 text-sm text-neutral-400">{plural(paymentsMonth, "pagamento", "pagamentos")}</p>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-3xl bg-[#ff4d00] p-6 text-white shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-sm text-orange-100">Vencidas</p>
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/20">
                <AlertTriangle size={18} />
              </span>
            </div>
            <div className="mt-6">
              <p className="text-5xl font-semibold tracking-tight">{counts.overdue}</p>
              <p className="mt-1 text-sm text-orange-100">{money(sumPrice("overdue"))} em atraso</p>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-3xl bg-[#fdf1c7] p-6 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-sm text-amber-800">A vencer ({SOON_DAYS} dias)</p>
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/60 text-amber-700">
                <Clock size={18} />
              </span>
            </div>
            <div className="mt-6">
              <p className="text-5xl font-semibold tracking-tight text-amber-900">{counts.soon}</p>
              <p className="mt-1 text-sm text-amber-800">{money(sumPrice("soon"))} previstos</p>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-3xl bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-sm text-neutral-500">Em dia</p>
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                <CheckCircle2 size={18} />
              </span>
            </div>
            <div className="mt-6">
              <p className="text-5xl font-semibold tracking-tight">{counts.ok}</p>
              <p className="mt-1 text-sm text-neutral-400">
                {counts.none > 0 ? `${plural(counts.none, "aluno sem plano", "alunos sem plano")}` : "todos com plano"}
              </p>
            </div>
          </div>
        </div>

        {/* Gráfico */}
        <div className="mb-5 rounded-3xl bg-white p-6 shadow-sm">
          <h4 className="text-lg font-semibold">Recebimentos dos últimos 6 meses</h4>
          <div className="mt-3 h-40">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chart} margin={{ top: 5, right: 0, left: 0, bottom: 0 }}>
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: "#a3a3a3" }} />
                <Tooltip
                  cursor={{ fill: "rgba(0,0,0,0.04)" }}
                  formatter={(v) => [money(v), "Recebido"]}
                  contentStyle={{ borderRadius: 16, border: "none", boxShadow: "0 4px 20px rgba(0,0,0,0.1)" }}
                />
                <Bar dataKey="total" radius={[10, 10, 10, 10]}>
                  {chart.map((c, i) => (
                    <Cell key={i} fill={c.current ? "#7c6cf0" : "#e9e6ff"} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Filtros + busca */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {FILTERS.map(([key, label]) => (
              <button
                key={key}
                onClick={() => setFilter(key)}
                className={`rounded-full px-4 py-2 text-sm font-medium transition ${
                  filter === key ? "bg-neutral-900 text-white" : "bg-white text-neutral-600 shadow-sm hover:shadow-md"
                }`}
              >
                {label} <span className="opacity-60">{counts[key]}</span>
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-64">
            <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar aluno"
              className="w-full rounded-full bg-white py-2.5 pl-10 pr-4 text-sm shadow-sm outline-none ring-2 ring-transparent transition focus:ring-[#7c6cf0]"
            />
          </div>
        </div>

        {/* Lista */}
        {loading ? (
          <div className="rounded-3xl bg-white p-10 text-center text-neutral-400 shadow-sm">Carregando...</div>
        ) : visible.length === 0 ? (
          <div className="rounded-3xl bg-white p-10 text-center text-neutral-400 shadow-sm">
            {students.length === 0 ? "Cadastre alunos para controlar as mensalidades." : "Nenhum aluno neste filtro."}
          </div>
        ) : (
          <div className="space-y-3">
            {visible.map(({ student, sub, pays, status }) => {
              const expanded = openId === student.id;
              return (
                <div key={student.id} className="rounded-3xl bg-white p-4 shadow-sm md:p-5">
                  <div className="flex flex-wrap items-center gap-4">
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#e9e6ff] font-semibold text-[#5b4de0]">
                      {initials(student.name)}
                    </span>

                    <div className="min-w-0 flex-1 basis-48">
                      <p className="truncate text-lg font-semibold leading-tight">{student.name}</p>
                      <p className="text-sm text-neutral-500">
                        {sub ? `${sub.plan_name} · ${money(sub.price)} / ${sub.duration_days} dias` : "Sem mensalidade"}
                      </p>
                    </div>

                    <div className="text-left sm:text-right">
                      <span className={`inline-block rounded-full px-3 py-1 text-xs font-semibold ${CHIP[status.key]}`}>
                        {status.label}
                      </span>
                      <p className="mt-1 text-sm text-neutral-500">
                        {sub ? `${fmtDay(sub.due_date)} · ${status.detail}` : status.detail}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {sub ? (
                        <>
                          <button
                            onClick={() => setPayModal(student)}
                            className="rounded-full bg-[#7c6cf0] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#6a59e6]"
                          >
                            Registrar pagamento
                          </button>
                          <button
                            onClick={() => setSubModal(student)}
                            title="Editar mensalidade"
                            className="flex h-9 w-9 items-center justify-center rounded-full bg-neutral-100 text-neutral-600 transition hover:bg-[#e9e6ff] hover:text-[#5b4de0]"
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            onClick={() => setOpenId(expanded ? null : student.id)}
                            title="Histórico de pagamentos"
                            className="flex h-9 items-center gap-1 rounded-full bg-neutral-100 px-3 text-sm text-neutral-600 transition hover:bg-neutral-200"
                          >
                            {pays.length} {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                          </button>
                        </>
                      ) : (
                        <button
                          onClick={() => setSubModal(student)}
                          className="rounded-full bg-neutral-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-neutral-700"
                        >
                          Definir mensalidade
                        </button>
                      )}
                    </div>
                  </div>

                  {expanded && (
                    <div className="mt-4 space-y-2 border-t border-neutral-100 pt-4">
                      {pays.length === 0 ? (
                        <p className="text-sm text-neutral-400">Nenhum pagamento registrado ainda.</p>
                      ) : (
                        pays.map((p) => (
                          <div
                            key={p.id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-neutral-50 px-4 py-3"
                          >
                            <div>
                              <p className="font-semibold">
                                {money(p.amount)} <span className="font-normal text-neutral-400">· {fmtDay(p.paid_at)}</span>
                              </p>
                              <p className="text-sm text-neutral-500">
                                {[p.plan_name, p.method, p.notes].filter(Boolean).join(" · ")}
                              </p>
                            </div>
                            <div className="flex gap-2">
                              <button
                                onClick={() => downloadFile(generateReceiptPdf(student, p, professor))}
                                className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-sm font-medium shadow-sm transition hover:bg-[#e9e6ff] hover:text-[#5b4de0]"
                              >
                                <FileDown size={14} /> Recibo
                              </button>
                              <button
                                onClick={() => undoPayment(p)}
                                className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-sm font-medium text-red-600 shadow-sm transition hover:bg-red-50"
                              >
                                <Undo2 size={14} /> Desfazer
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {plansOpen && (
        <PlansModal professorId={professorId} plans={plans} onClose={() => setPlansOpen(false)} onChanged={loadPlans} />
      )}

      {subModal && (
        <SubscriptionModal
          student={subModal}
          sub={subs.find((s) => s.student_id === subModal.id) || null}
          plans={plans}
          onClose={() => setSubModal(null)}
          onSaved={loadBilling}
        />
      )}

      {payModal && (
        <PayModal
          student={payModal}
          sub={subs.find((s) => s.student_id === payModal.id)}
          professor={professor}
          onClose={() => setPayModal(null)}
          onSaved={loadBilling}
        />
      )}
    </div>
  );
}