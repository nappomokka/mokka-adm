/**
 * Regras compartilhadas entre as telas (src) e o servidor (api):
 * papéis e permissões, validações, formatação pt-BR e categorias padrão.
 */
import { z } from "zod";

/* ------------------------------------------------------------------ */
/* Papéis e permissões                                                 */
/* ------------------------------------------------------------------ */

export const ROLES = ["proprietario", "gerente", "financeiro", "estoque"];

export const ROLE_LABELS = {
  proprietario: "Administrador",
  gerente: "Gerente",
  financeiro: "Financeiro",
  estoque: "Estoque",
};

export const ROLE_DESCRIPTIONS = {
  proprietario: "Controle total: contas, categorias, fornecedores, configurações, especiais e comentários.",
  gerente: "Operação e financeiro completos, sem administrar usuários e dados da empresa.",
  financeiro: "Financeiro, compras, fornecedores e relatórios. Estoque só para consulta.",
  estoque: "Produtos e estoque. Fornecedores e compras só para consulta, sem financeiro.",
};

export const MODULES = [
  "painel_financeiro",
  "fornecedores",
  "financeiro",
  "calendario",
  "compras",
  "produtos",
  "estoque",
  "relatorios",
  "categorias",
  "empresa",
  "usuarios",
  "tarefas",
  "assistente",
  "cotacao",
  "admin",
];

const ALL_WRITE = Object.fromEntries(MODULES.map((m) => [m, "write"]));

/** Fonte única de permissões: menu, telas e servidor usam esta tabela. */
export const PERMISSIONS = {
  proprietario: ALL_WRITE,
  gerente: { ...ALL_WRITE, empresa: "read", usuarios: "none", admin: "none" },
  financeiro: {
    painel_financeiro: "write",
    fornecedores: "write",
    financeiro: "write",
    calendario: "write",
    compras: "write",
    produtos: "read",
    estoque: "read",
    relatorios: "write",
    categorias: "read",
    empresa: "read",
    usuarios: "none",
    tarefas: "write",
    assistente: "write",
    cotacao: "write",
    admin: "none",
  },
  estoque: {
    painel_financeiro: "none",
    fornecedores: "read",
    financeiro: "none",
    calendario: "read",
    compras: "read",
    produtos: "write",
    estoque: "write",
    relatorios: "none",
    categorias: "read",
    empresa: "read",
    usuarios: "none",
    tarefas: "write",
    assistente: "write",
    cotacao: "read",
    admin: "none",
  },
};

export function can(role, module, level = "read") {
  if (!role) return false;
  const granted = PERMISSIONS[role]?.[module] ?? "none";
  if (level === "read") return granted === "read" || granted === "write";
  return granted === "write";
}

export const isRole = (value) => ROLES.includes(value);

/* ------------------------------------------------------------------ */
/* Formatação (datas sempre dd/mm/aaaa)                                */
/* ------------------------------------------------------------------ */

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

// O sinal usa o "menos" tipográfico, que nunca fica sozinho no fim da linha.
export const formatMoney = (value) => brl.format(Number(value ?? 0)).replace("-", "\u2212");

export function formatDate(value, timeZone = "America/Sao_Paulo") {
  if (!value) return "";
  // Data pura (aaaa-mm-dd) não tem fuso: formata direto, sem converter.
  const m = typeof value === "string" && value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone }).format(new Date(value));
}

export function formatDateTime(value, timeZone = "America/Sao_Paulo") {
  if (!value) return "";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(new Date(value));
}

export const onlyDigits = (value) => String(value ?? "").replace(/\D/g, "");

export function formatDocument(value) {
  const d = onlyDigits(value);
  if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
  if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
  return value ?? "";
}

export function formatPhone(value) {
  const d = onlyDigits(value);
  if (d.length === 11) return d.replace(/(\d{2})(\d{5})(\d{4})/, "($1) $2-$3");
  if (d.length === 10) return d.replace(/(\d{2})(\d{4})(\d{4})/, "($1) $2-$3");
  return value ?? "";
}

export function formatPostalCode(value) {
  const d = onlyDigits(value);
  return d.length === 8 ? d.replace(/(\d{5})(\d{3})/, "$1-$2") : (value ?? "");
}

/** Máscaras enquanto digita. */
export const mask = {
  document(v) {
    const d = onlyDigits(v).slice(0, 14);
    if (d.length <= 11)
      return d.replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2");
    return d
      .replace(/(\d{2})(\d)/, "$1.$2")
      .replace(/(\d{3})(\d)/, "$1.$2")
      .replace(/(\d{3})(\d)/, "$1/$2")
      .replace(/(\d{4})(\d{1,2})$/, "$1-$2");
  },
  phone(v) {
    const d = onlyDigits(v).slice(0, 11);
    if (d.length <= 2) return d;
    if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
    if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
    return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  },
  postalCode(v) {
    const d = onlyDigits(v).slice(0, 8);
    return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
  },
};

export function initials(name) {
  const parts = String(name ?? "").trim().split(/\s+/).filter((w) => /^\p{L}/u.test(w));
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

/* ------------------------------------------------------------------ */
/* Validação                                                           */
/* ------------------------------------------------------------------ */

export function isValidCpf(value) {
  const d = onlyDigits(value);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const calc = (len) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(d[i]) * (len + 1 - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return calc(9) === Number(d[9]) && calc(10) === Number(d[10]);
}

export function isValidCnpj(value) {
  const d = onlyDigits(value);
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const calc = (len) => {
    const weights = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const sum = weights.reduce((acc, w, i) => acc + Number(d[i]) * w, 0);
    const r = sum % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return calc(12) === Number(d[12]) && calc(13) === Number(d[13]);
}

const optionalText = (max = 200) =>
  z
    .string()
    .trim()
    .max(max, `Máximo de ${max} caracteres`)
    .nullish()
    .transform((v) => (v ? v : null));

const optionalDigits = (min, max, message) =>
  z
    .string()
    .nullish()
    .transform((v) => onlyDigits(v))
    .refine((v) => v === "" || (v.length >= min && v.length <= max), message)
    .transform((v) => (v === "" ? null : v));

export const phoneSchema = optionalDigits(10, 11, "Telefone com DDD, 10 ou 11 dígitos");

export const SEGMENTS = [
  "Bar",
  "Restaurante",
  "Bar e restaurante",
  "Cafeteria",
  "Padaria e confeitaria",
  "Pizzaria",
  "Hamburgueria e lanchonete",
  "Delivery e dark kitchen",
  "Loja e varejo",
  "Outro",
];

export const TAX_REGIMES = ["Simples Nacional", "MEI", "Lucro Presumido", "Lucro Real"];

export const BR_STATES = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA",
  "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
];

export const companySchema = z.object({
  tradeName: z.string({ message: "Informe o nome fantasia" }).trim().min(2, "Informe o nome fantasia").max(120),
  legalName: optionalText(160),
  document: z
    .string()
    .nullish()
    .transform((v) => onlyDigits(v))
    .refine((v) => v === "" || isValidCnpj(v) || isValidCpf(v), "CNPJ ou CPF inválido")
    .transform((v) => (v === "" ? null : v)),
  stateRegistration: optionalText(30),
  segment: z.enum(SEGMENTS, { message: "Escolha o segmento" }),
  email: z
    .string()
    .trim()
    .nullish()
    .transform((v) => (v ? v.toLowerCase() : null))
    .refine((v) => v === null || z.email().safeParse(v).success, "E-mail inválido"),
  phone: phoneSchema,
  whatsapp: phoneSchema,
  postalCode: optionalDigits(8, 8, "CEP com 8 dígitos"),
  street: optionalText(160),
  number: optionalText(20),
  complement: optionalText(80),
  district: optionalText(80),
  city: optionalText(80),
  state: z
    .string()
    .nullish()
    .transform((v) => (v ? v : null))
    .refine((v) => v === null || BR_STATES.includes(v), "UF inválida"),
  taxRegime: z
    .string()
    .nullish()
    .transform((v) => (v ? v : null))
    .refine((v) => v === null || TAX_REGIMES.includes(v), "Regime inválido"),
});

export const CATEGORY_KINDS = ["despesa", "receita", "fornecedor", "produto"];

export const categorySchema = z.object({
  kind: z.enum(CATEGORY_KINDS, { message: "Tipo inválido" }),
  name: z.string({ message: "Informe o nome" }).trim().min(2, "Informe o nome").max(80),
  parentId: z
    .string()
    .nullish()
    .transform((v) => (v ? v : null))
    .refine((v) => v === null || /^[0-9a-f-]{36}$/i.test(v), "Categoria pai inválida"),
  dreLine: z
    .string()
    .nullish()
    .transform((v) => (v ? v : null)),
});

export const emailSchema = z.email("E-mail inválido").trim().toLowerCase();

export function fieldErrors(error) {
  const out = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* DRE e categorias sugeridas                                          */
/* ------------------------------------------------------------------ */

export const DRE_LINES = [
  { id: "receita_bruta", label: "Receita bruta", kind: "receita" },
  { id: "deducoes", label: "Deduções e tributos sobre vendas", kind: "despesa" },
  { id: "cmv", label: "CMV (custo das mercadorias vendidas)", kind: "despesa" },
  { id: "pessoal", label: "Despesas com pessoal", kind: "despesa" },
  { id: "custos_fixos", label: "Custos fixos operacionais", kind: "despesa" },
  { id: "despesas_variaveis", label: "Despesas variáveis", kind: "despesa" },
  { id: "marketing", label: "Marketing", kind: "despesa" },
  { id: "administrativo", label: "Administrativo", kind: "despesa" },
  { id: "depreciacao", label: "Depreciação e amortização", kind: "despesa" },
  { id: "resultado_financeiro", label: "Resultado financeiro", kind: "ambos" },
  { id: "tributos_lucro", label: "Tributos sobre o lucro", kind: "despesa" },
];

export const DRE_LINE_LABEL = Object.fromEntries(DRE_LINES.map((l) => [l.id, l.label]));

export function dreLinesFor(kind) {
  if (kind !== "despesa" && kind !== "receita") return [];
  return DRE_LINES.filter((l) => l.kind === kind || l.kind === "ambos");
}

export const CATEGORY_KIND_LABELS = {
  despesa: "Despesas",
  receita: "Receitas",
  fornecedor: "Fornecedores",
  produto: "Produtos",
};

/**
 * Categorias sugeridas no onboarding (editáveis depois).
 * Compra de mercadoria para estoque não é despesa: vira estoque e entra na DRE pelo CMV.
 */
export const DEFAULT_CATEGORIES = {
  despesa: [
    { name: "Impostos sobre vendas", dreLine: "deducoes" },
    { name: "Folha e encargos", dreLine: "pessoal", children: ["Salários", "Encargos e benefícios", "Freelancers e extras"] },
    { name: "Pró-labore", dreLine: "pessoal" },
    { name: "Aluguel e condomínio", dreLine: "custos_fixos" },
    { name: "Energia elétrica", dreLine: "custos_fixos" },
    { name: "Água e gás", dreLine: "custos_fixos" },
    { name: "Internet e telefone", dreLine: "custos_fixos" },
    { name: "Manutenção", dreLine: "custos_fixos" },
    { name: "Taxas de cartão e plataformas", dreLine: "despesas_variaveis" },
    { name: "Comissões e gorjetas", dreLine: "despesas_variaveis" },
    { name: "Embalagens e descartáveis", dreLine: "despesas_variaveis" },
    { name: "Marketing e publicidade", dreLine: "marketing" },
    { name: "Contabilidade", dreLine: "administrativo" },
    { name: "Sistemas e software", dreLine: "administrativo" },
    { name: "Material de escritório", dreLine: "administrativo" },
    { name: "Juros e tarifas bancárias", dreLine: "resultado_financeiro" },
    { name: "IRPJ e CSLL", dreLine: "tributos_lucro" },
  ],
  receita: [
    { name: "Vendas no salão", dreLine: "receita_bruta" },
    { name: "Delivery", dreLine: "receita_bruta" },
    { name: "Eventos", dreLine: "receita_bruta" },
    { name: "Outras receitas", dreLine: "receita_bruta" },
    { name: "Rendimentos financeiros", dreLine: "resultado_financeiro" },
  ],
  fornecedor: [
    { name: "Carnes e proteínas" },
    { name: "Peixes e frutos do mar" },
    { name: "Hortifruti" },
    { name: "Bebidas alcoólicas" },
    { name: "Bebidas não alcoólicas" },
    { name: "Ingredientes secos" },
    { name: "Laticínios" },
    { name: "Limpeza e higiene" },
    { name: "Embalagens" },
    { name: "Equipamentos" },
    { name: "Manutenção" },
    { name: "Marketing" },
    { name: "Tecnologia e software" },
    { name: "Serviços terceirizados" },
    { name: "Contabilidade" },
    { name: "Outros" },
  ],
  produto: [
    { name: "Bebidas alcoólicas", children: ["Destilados", "Vinhos", "Cervejas", "Licores e vermutes"] },
    { name: "Bebidas não alcoólicas" },
    { name: "Insumos de bar" },
    { name: "Insumos de cozinha" },
    { name: "Hortifruti" },
    { name: "Laticínios" },
    { name: "Limpeza e higiene" },
    { name: "Embalagens e descartáveis" },
    { name: "Material de consumo" },
  ],
};

/* ------------------------------------------------------------------ */
/* Navegação                                                           */
/* ------------------------------------------------------------------ */

export const NAV_ITEMS = [
  { key: "inicio", label: "Visão geral", short: "Início", href: "/inicio", phase: 1, description: "Indicadores e primeiros passos." },
  { key: "fornecedores", label: "Fornecedores", href: "/fornecedores", module: "fornecedores", phase: 2, description: "Cadastro, contatos, dias de entrega, condições comerciais e histórico de compras e preços." },
  { key: "financeiro", label: "Financeiro", href: "/financeiro", module: "financeiro", phase: 2, description: "Receitas, despesas, contas a pagar e receber, parcelas, recorrências e fluxo de caixa." },
  { key: "calendario", label: "Calendário", short: "Agenda", href: "/calendario", module: "calendario", phase: 2, description: "Vencimentos, recebimentos, entregas, pedidos e lembretes em visão diária, semanal e mensal." },
  { key: "compras", label: "Compras", href: "/compras", module: "compras", phase: 3, description: "Pedidos, recebimento total ou parcial, entrada no estoque e geração das contas a pagar." },
  { key: "produtos", label: "Produtos", href: "/produtos", module: "produtos", phase: 3, description: "Produtos, insumos, códigos de barras, fornecedores, unidades e custo médio." },
  { key: "estoque", label: "Estoque", href: "/estoque", module: "estoque", phase: 3, description: "Movimentações, inventário, lotes, validade, alertas de mínimo e leitor pela câmera." },
  { key: "tarefas", label: "Tarefas", href: "/tarefas", module: "tarefas", phase: 5, description: "Tarefas enviadas para a equipe, com prazo, responsável e comentários." },
  { key: "cotacao", label: "Cotação mágica", short: "Cotação", href: "/cotacao", module: "cotacao", phase: 5, description: "Catálogos dos fornecedores x lista de compras: o mais barato de cada item." },
  { key: "relatorios", label: "DRE e relatórios", short: "Relatórios", href: "/relatorios", module: "relatorios", phase: 4, description: "DRE gerencial, CMV, margens, fluxo de caixa e exportação em PDF e CSV." },
  { key: "admin", label: "Admin", href: "/admin", module: "admin", phase: 5, description: "Contas, fornecedores, categorias, especiais e registro de atividades." },
  { key: "configuracoes", label: "Configurações", href: "/configuracoes", phase: 1, description: "Empresa, usuários e categorias." },
];

export const PHASE_LABELS = {
  1: "Fundação",
  2: "Fornecedores e financeiro",
  3: "Produtos, compras e estoque",
  4: "DRE, painel e relatórios",
  5: "Qualidade e lançamento",
};

/* ================================================================== */
/* Fases 2 a 4: regras de negócio compartilhadas                       */
/* ================================================================== */

/* ---------- Datas (sempre aaaa-mm-dd no banco, dd/mm/aaaa na tela) ---------- */

const pad = (n) => String(n).padStart(2, "0");
export const isIsoDate = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

/** Hoje no fuso da empresa, como aaaa-mm-dd. */
export function todayISO(timeZone = "America/Sao_Paulo", now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const get = (t) => parts.find((p) => p.type === t).value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

const toUtc = (iso) => new Date(`${iso}T00:00:00Z`);
const fromUtc = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

export function addDays(iso, n) {
  const d = toUtc(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return fromUtc(d);
}

export const lastDayOfMonth = (year, month0) => new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();

/** Soma meses mantendo o dia original da regra (31 vira 28/29/30 quando o mês é menor). */
export function addMonthsKeepingDay(iso, months, anchorDay) {
  const d = toUtc(iso);
  const total = d.getUTCFullYear() * 12 + d.getUTCMonth() + months;
  const year = Math.floor(total / 12);
  const month0 = total % 12;
  const day = Math.min(anchorDay ?? d.getUTCDate(), lastDayOfMonth(year, month0));
  return `${year}-${pad(month0 + 1)}-${pad(day)}`;
}

export const diffDays = (a, b) => Math.round((toUtc(b) - toUtc(a)) / 86_400_000);
export const weekdayOf = (iso) => toUtc(iso).getUTCDay();
export const monthStart = (iso) => `${iso.slice(0, 7)}-01`;
export function monthEnd(iso) {
  const [y, m] = iso.split("-").map(Number);
  return `${y}-${pad(m)}-${pad(lastDayOfMonth(y, m - 1))}`;
}

/** "dd/mm/aaaa" → "aaaa-mm-dd" (ou null se inválida). */
export function brToIso(value) {
  const m = String(value ?? "").match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  if (!isIsoDate(iso)) return null;
  return fromUtc(toUtc(iso)) === iso ? iso : null;
}

export const isoToBr = (iso) => (isIsoDate(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "");

/** Máscara de data enquanto digita: 08122026 → 08/12/2026. */
export function maskDate(v) {
  const d = onlyDigits(v).slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
}

export const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
export const WEEKDAYS_LONG = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

/* ---------- Números (vírgula decimal) ---------- */

/** "1.234,56" ou "1234.56" → 1234.56; vazio → null. */
export function parseDecimal(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  let s = String(value).trim().replace(/\s|R\$/g, "");
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
export const round4 = (n) => Math.round((Number(n) + Number.EPSILON) * 10_000) / 10_000;

export function formatNumber(value, maxDecimals = 3) {
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: maxDecimals }).format(Number(value ?? 0));
}

export const formatPercent = (value) =>
  value === null || value === undefined || !Number.isFinite(value)
    ? "—"
    : new Intl.NumberFormat("pt-BR", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value);

/** Valor para campo de dinheiro: 1234.5 → "1.234,50". */
export const moneyInput = (n) =>
  n === null || n === undefined || n === "" ? "" : new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n));

/** Máscara de dinheiro: dígitos viram centavos. "123456" → "1.234,56". */
export function maskMoney(v) {
  const d = onlyDigits(v).replace(/^0+(?=\d)/, "").slice(0, 13);
  if (!d) return "";
  return moneyInput(Number(d) / 100);
}

/* ---------- Financeiro ---------- */

export const PAYMENT_METHODS = {
  pix: "PIX",
  boleto: "Boleto",
  cartao_credito: "Cartão de crédito",
  cartao_debito: "Cartão de débito",
  transferencia: "Transferência",
  dinheiro: "Dinheiro",
};

export const ACCOUNT_KINDS = { caixa: "Caixa", banco: "Conta bancária", cartao: "Cartão", outro: "Outra" };

export const ENTRY_STATUS = {
  agendado: { label: "Agendado", color: "info" },
  pendente: { label: "Pendente", color: "warning" },
  atrasado: { label: "Atrasado", color: "error" },
  parcial: { label: "Parcialmente pago", color: "secondary" },
  pago: { label: "Pago", color: "success" },
  cancelado: { label: "Cancelado", color: "default" },
};

/**
 * Situação derivada (nunca marca como pago sozinha):
 * cancelado > pago > atrasado (vencido com saldo) > parcial > agendado > pendente.
 */
export function entryStatus({ canceledAt, amount, paid, dueDate, scheduled }, today) {
  if (canceledAt) return "cancelado";
  const remaining = round2(Number(amount) - Number(paid || 0));
  if (remaining <= 0) return "pago";
  if (dueDate < today) return "atrasado";
  if (Number(paid) > 0) return "parcial";
  if (scheduled) return "agendado";
  return "pendente";
}

export const RECURRENCE_FREQUENCIES = {
  semanal: "Semanal",
  quinzenal: "Quinzenal",
  mensal: "Mensal",
  bimestral: "Bimestral",
  trimestral: "Trimestral",
  semestral: "Semestral",
  anual: "Anual",
  dias: "A cada X dias",
};

const MONTH_STEP = { mensal: 1, bimestral: 2, trimestral: 3, semestral: 6, anual: 12 };

/**
 * Datas de uma recorrência entre "from" e "to" (inclusive).
 * Meses curtos usam o último dia válido sem perder o dia original da regra.
 * Retorna [{ index, date }] com index começando em 1 a partir do início da regra.
 */
export function recurrenceDates(rule, from, to) {
  const { frequency, startDate, endDate, maxOccurrences, intervalDays } = rule;
  const anchorDay = Number(startDate.slice(8, 10));
  const out = [];
  for (let i = 0; i < 2000; i++) {
    let date;
    if (MONTH_STEP[frequency]) date = addMonthsKeepingDay(startDate, i * MONTH_STEP[frequency], anchorDay);
    else {
      const step = frequency === "semanal" ? 7 : frequency === "quinzenal" ? 14 : Math.max(1, Number(intervalDays) || 1);
      date = addDays(startDate, i * step);
    }
    if (maxOccurrences && i + 1 > maxOccurrences) break;
    if (endDate && date > endDate) break;
    if (date > to) break;
    if (date >= from) out.push({ index: i + 1, date });
  }
  return out;
}

/** "à vista", "30", "30/60/90", "0/30" → [0], [30], [30,60,90]… */
export function parseTerms(value) {
  const s = String(value ?? "").trim().toLowerCase();
  if (!s || s.includes("vista")) return [0];
  const days = s.split(/[\/,;+\s]+/).map((x) => Number(x)).filter((x) => Number.isInteger(x) && x >= 0 && x <= 720);
  return days.length ? days.slice(0, 24) : [0];
}

/** Divide um total em parcelas sem perder centavos (a diferença vai na última). */
export function splitAmount(total, count) {
  const base = Math.floor((round2(total) * 100) / count) / 100;
  const parts = Array.from({ length: count }, () => base);
  parts[count - 1] = round2(total - base * (count - 1));
  return parts;
}

/* ---------- Fornecedores ---------- */

export const SUPPLIER_STATUS = { ativo: "Ativo", inativo: "Inativo", bloqueado: "Bloqueado" };

/* ---------- Produtos e estoque ---------- */

export const UNITS = { un: "unidade", kg: "kg", g: "g", L: "litro", ml: "ml", cx: "caixa", pct: "pacote", gf: "garrafa", dz: "dúzia" };
export const PRODUCT_TYPES = { revenda: "Revenda", insumo: "Insumo / ingrediente", consumo: "Consumo interno" };

export const MOVEMENT_TYPES = {
  compra: { label: "Entrada por compra", sign: 1 },
  devolucao_cliente: { label: "Devolução de cliente", sign: 1 },
  ajuste_entrada: { label: "Ajuste de entrada", sign: 1 },
  transferencia_entrada: { label: "Transferência (entrada)", sign: 1 },
  venda: { label: "Venda", sign: -1 },
  consumo: { label: "Consumo interno", sign: -1 },
  perda: { label: "Perda", sign: -1 },
  desperdicio: { label: "Desperdício", sign: -1 },
  vencimento: { label: "Vencimento", sign: -1 },
  devolucao_fornecedor: { label: "Devolução ao fornecedor", sign: -1 },
  ajuste_saida: { label: "Ajuste de saída", sign: -1 },
  transferencia_saida: { label: "Transferência (saída)", sign: -1 },
  estorno: { label: "Estorno", sign: 0 },
};
/** Saídas que o usuário escolhe manualmente / pelo leitor. */
export const MANUAL_OUT = ["consumo", "venda", "perda", "desperdicio", "vencimento", "devolucao_fornecedor"];
export const MANUAL_IN = ["compra", "devolucao_cliente"];
export const LOSS_TYPES = ["perda", "desperdicio", "vencimento"];

/** Custo médio ponderado após uma entrada. */
export function nextAverageCost(onHand, currentAvg, qtyIn, unitCost) {
  const q = Number(onHand);
  if (q <= 0) return round4(unitCost);
  return round4((q * Number(currentAvg) + Number(qtyIn) * Number(unitCost)) / (q + Number(qtyIn)));
}

export const PURCHASE_STATUS = {
  rascunho: { label: "Rascunho", color: "default" },
  pedido: { label: "Pedido feito", color: "info" },
  parcial: { label: "Recebido em parte", color: "warning" },
  recebido: { label: "Recebido", color: "success" },
  cancelado: { label: "Cancelado", color: "default" },
};

/* ---------- DRE ---------- */

/**
 * Monta a DRE gerencial a partir dos totais por linha (valores positivos).
 * resultado_financeiro vem com sinal (receitas − despesas financeiras).
 */
export function computeDre(t) {
  const v = (k) => round2(Number(t[k] || 0));
  const receitaBruta = v("receita_bruta");
  const receitaLiquida = round2(receitaBruta - v("deducoes"));
  const lucroBruto = round2(receitaLiquida - v("cmv"));
  const despesasOperacionais = round2(v("pessoal") + v("custos_fixos") + v("despesas_variaveis") + v("marketing") + v("administrativo"));
  const ebitda = round2(lucroBruto - despesasOperacionais);
  const resultadoOperacional = round2(ebitda - v("depreciacao"));
  const antesTributos = round2(resultadoOperacional + v("resultado_financeiro"));
  const resultadoLiquido = round2(antesTributos - v("tributos_lucro"));
  const ratio = (x) => (receitaLiquida > 0 ? x / receitaLiquida : null);
  // Margem de contribuição: receita líquida − custos variáveis (CMV + despesas variáveis).
  const contribuicao = receitaLiquida - v("cmv") - v("despesas_variaveis");
  const mcPercent = ratio(contribuicao);
  const custosFixos = round2(v("pessoal") + v("custos_fixos") + v("marketing") + v("administrativo"));
  const rows = [
    { id: "receita_bruta", label: "Receita bruta", value: receitaBruta },
    { id: "deducoes", label: "(−) Deduções e tributos sobre vendas", value: -v("deducoes") },
    { id: "receita_liquida", label: "(=) Receita líquida", value: receitaLiquida, total: true },
    { id: "cmv", label: "(−) CMV", value: -v("cmv") },
    { id: "lucro_bruto", label: "(=) Lucro bruto", value: lucroBruto, total: true },
    { id: "pessoal", label: "(−) Despesas com pessoal", value: -v("pessoal") },
    { id: "custos_fixos", label: "(−) Custos fixos operacionais", value: -v("custos_fixos") },
    { id: "despesas_variaveis", label: "(−) Despesas variáveis", value: -v("despesas_variaveis") },
    { id: "marketing", label: "(−) Marketing", value: -v("marketing") },
    { id: "administrativo", label: "(−) Administrativo", value: -v("administrativo") },
    { id: "ebitda", label: "(=) EBITDA gerencial", value: ebitda, total: true },
    { id: "depreciacao", label: "(−) Depreciação e amortização", value: -v("depreciacao") },
    { id: "resultado_operacional", label: "(=) Resultado operacional", value: resultadoOperacional, total: true },
    { id: "resultado_financeiro", label: "(+/−) Resultado financeiro", value: v("resultado_financeiro") },
    { id: "tributos_lucro", label: "(−) Tributos sobre o lucro", value: -v("tributos_lucro") },
    { id: "resultado_liquido", label: "(=) Resultado líquido", value: resultadoLiquido, total: true, final: true },
  ];
  return {
    rows,
    receitaBruta,
    receitaLiquida,
    lucroBruto,
    ebitda,
    resultadoLiquido,
    custosFixos,
    indicators: {
      margemBruta: ratio(lucroBruto),
      margemLiquida: ratio(resultadoLiquido),
      margemEbitda: ratio(ebitda),
      cmvSobreReceita: ratio(v("cmv")),
      margemContribuicao: mcPercent,
      pontoEquilibrio: mcPercent && mcPercent > 0 ? round2(custosFixos / mcPercent) : null,
    },
  };
}

/* ---------- Exportação ---------- */

/** Célula de CSV segura: aspas e proteção contra fórmulas (=, +, -, @). */
export function csvCell(value) {
  if (value === null || value === undefined) return "";
  let s = typeof value === "number" ? String(value).replace(".", ",") : String(value);
  if (typeof value !== "number" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(columns, rows) {
  const head = columns.map((c) => csvCell(c.label)).join(";");
  const body = rows.map((r) => columns.map((c) => csvCell(r[c.key])).join(";"));
  return "﻿" + [head, ...body].join("\r\n");
}

/* ---------- Tarefas ---------- */

export const TASK_CATEGORIES = {
  compras: "Compras e pedidos",
  financeiro: "Financeiro e pagamentos",
  manutencao: "Manutenção e reparos",
  estoque: "Estoque e inventário",
  fornecedores: "Fornecedores",
  recebimento: "Recebimento de mercadoria",
  cozinha: "Cozinha e produção",
  bar: "Bar e bebidas",
  salao: "Salão e atendimento",
  delivery: "Delivery",
  limpeza: "Limpeza e higiene",
  eventos: "Eventos e reservas",
  equipe: "Equipe, escalas e RH",
  marketing: "Marketing e redes sociais",
  fiscal: "Fiscal, impostos e documentos",
  vistorias: "Vistorias, licenças e segurança",
  ti: "Sistemas, internet e equipamentos",
  administrativo: "Administrativo",
  outros: "Outros",
};

export const TASK_PRIORITIES = {
  baixa: { label: "Baixa", color: "default" },
  normal: { label: "Normal", color: "info" },
  alta: { label: "Alta", color: "warning" },
  urgente: { label: "Urgente", color: "error" },
};

export const TASK_STATUS = {
  aberta: { label: "A fazer", color: "info" },
  andamento: { label: "Em andamento", color: "warning" },
  concluida: { label: "Concluída", color: "success" },
  cancelada: { label: "Cancelada", color: "default" },
};

/** Registros que aceitam comentários, especiais e vínculo com tarefas. */
export const NOTE_ENTITIES = {
  entry: { label: "Lançamento", module: "financeiro", table: "financial_entries" },
  purchase: { label: "Compra", module: "compras", table: "purchase_orders" },
  supplier: { label: "Fornecedor", module: "fornecedores", table: "suppliers" },
  product: { label: "Produto", module: "produtos", table: "products" },
  task: { label: "Tarefa", module: "tarefas", table: "tasks" },
};

/* ---------- Códigos de barras ---------- */

/** Dígito verificador GTIN (EAN-8/12/13/14). */
export function gtinCheckDigit(body) {
  const digits = String(body).split("").reverse();
  const sum = digits.reduce((acc, d, i) => acc + Number(d) * (i % 2 === 0 ? 3 : 1), 0);
  return String((10 - (sum % 10)) % 10);
}
export const isValidGtin = (code) => /^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(String(code)) && gtinCheckDigit(String(code).slice(0, -1)) === String(code).slice(-1);

/** Unidade de nota fiscal (uCom/uTrib) → unidade do sistema. */
export function unitFromInvoice(u) {
  const s = String(u ?? "").trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (/^(KG|KILO|QUILO)/.test(s)) return "kg";
  if (/^(G|GR|GRAMA)/.test(s)) return "g";
  if (/^(ML)/.test(s)) return "ml";
  if (/^(L|LT|LTS|LITRO)/.test(s)) return "L";
  if (/^(CX|CAIXA)/.test(s)) return "cx";
  if (/^(PCT|PC|PT|PACOTE|FD|FARDO|SC|SACO)/.test(s)) return "pct";
  if (/^(GF|GARR)/.test(s)) return "gf";
  if (/^(DZ|DUZIA)/.test(s)) return "dz";
  return "un";
}

/** NCM com pontos: 22030000 → 2203.00.00 (aceita o que vier digitado). */
export function formatNcm(value) {
  const d = String(value ?? "").replace(/\D/g, "").slice(0, 8);
  if (d.length <= 4) return d;
  if (d.length <= 6) return `${d.slice(0, 4)}.${d.slice(4)}`;
  return `${d.slice(0, 4)}.${d.slice(4, 6)}.${d.slice(6)}`;
}
