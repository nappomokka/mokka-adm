// Fornecedores: lista, cadastro e página individual.
import AddRounded from "@mui/icons-material/AddRounded";
import FileUploadOutlined from "@mui/icons-material/FileUploadOutlined";
import EditRounded from "@mui/icons-material/EditRounded";
import LocalShippingRounded from "@mui/icons-material/LocalShippingRounded";
import SearchRounded from "@mui/icons-material/SearchRounded";
import ShoppingCartRounded from "@mui/icons-material/ShoppingCartRounded";
import WhatsApp from "@mui/icons-material/WhatsApp";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import Chip from "@mui/material/Chip";
import InputAdornment from "@mui/material/InputAdornment";
import MenuItem from "@mui/material/MenuItem";
import Rating from "@mui/material/Rating";
import Stack from "@mui/material/Stack";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useState } from "react";
import { Link, Route, Routes, useNavigate, useParams } from "react-router-dom";
import { NotesPanel } from "./Notes";
import { api } from "./api";
import { useSession } from "./App";
import {
  BR_STATES,
  can,
  ENTRY_STATUS,
  entryStatus,
  formatDate,
  formatDocument,
  formatMoney,
  formatPhone,
  mask,
  onlyDigits,
  PAYMENT_METHODS,
  PURCHASE_STATUS,
  SUPPLIER_STATUS,
  WEEKDAYS,
  WEEKDAYS_LONG,
} from "./shared";
import {
  Attachments,
  categoryOptions,
  DataTable,
  demoCnpj,
  DemoFill,
  demoInt,
  demoPhone,
  demoPick,
  EmptyState,
  FieldGrid,
  FormSection,
  InfoGrid,
  Loading,
  MobileRow,
  Money,
  NoAccess,
  PageHeader,
  reloadOptions,
  Section,
  Stat,
  StatGrid,
  StatusChip,
  SubmitButton,
  useApi,
  useOptions,
  useTab,
  useToast,
} from "./ui";

const SUPPLIER_STATUS_CHIP = {
  ativo: { label: "Ativo", color: "success" },
  inativo: { label: "Inativo", color: "default" },
  bloqueado: { label: "Bloqueado", color: "error" },
};

const daysLabel = (days) => (days?.length ? days.map((d) => WEEKDAYS[d]).join(", ") : "—");

function SupplierList() {
  const { me } = useSession();
  const navigate = useNavigate();
  const options = useOptions();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("ativo");
  const [category, setCategory] = useState("");
  const [day, setDay] = useState("");
  const qs = new URLSearchParams({ q, status, categoria: category, dia: day }).toString();
  const { data, error } = useApi(`/api/catalog?action=suppliers&${qs}`);
  const canEdit = can(me.role, "fornecedores", "write");
  return (
    <>
      <PageHeader
        title="Fornecedores"
        subtitle="Cadastro, dias de pedido e entrega, condições e histórico de compras."
        actions={
          canEdit && (
            <>
              {can(me.role, "produtos", "write") && (
                <Button variant="outlined" startIcon={<FileUploadOutlined />} component={Link} to="/produtos/importar?voltar=/fornecedores">
                  Importar
                </Button>
              )}
              <Button variant="contained" startIcon={<AddRounded />} component={Link} to="/fornecedores/novo">
                Novo fornecedor
              </Button>
            </>
          )
        }
      />
      <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} sx={{ mb: 2 }}>
        <TextField
          size="small"
          placeholder="Buscar por nome, razão social ou CNPJ"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRounded /></InputAdornment> } }}
        />
        <TextField select size="small" label="Situação" value={status} onChange={(e) => setStatus(e.target.value)} sx={{ minWidth: 160 }}>
          <MenuItem value="">Todas</MenuItem>
          {Object.entries(SUPPLIER_STATUS).map(([k, v]) => (
            <MenuItem key={k} value={k}>
              {v}
            </MenuItem>
          ))}
        </TextField>
        <TextField select size="small" label="Categoria" value={category} onChange={(e) => setCategory(e.target.value)} sx={{ minWidth: 220 }}>
          <MenuItem value="">Todas</MenuItem>
          {categoryOptions(options, "fornecedor").map((c) => (
            <MenuItem key={c.id} value={c.id} sx={{ pl: 2 + c.depth * 2 }}>
              {c.label}
            </MenuItem>
          ))}
        </TextField>
        <TextField select size="small" label="Pedido ou entrega" value={day} onChange={(e) => setDay(e.target.value)} sx={{ minWidth: 180 }}>
          <MenuItem value="">Qualquer dia</MenuItem>
          {WEEKDAYS_LONG.map((d, i) => (
            <MenuItem key={d} value={String(i)}>
              {d}
            </MenuItem>
          ))}
        </TextField>
      </Stack>
      {error && <Alert severity="error">{error.message}</Alert>}
      {!data ? (
        <Loading />
      ) : (
        <DataTable
          rows={data.suppliers}
          onRowClick={(r) => navigate(`/fornecedores/${r.id}`)}
          empty={
            <EmptyState
              icon={<LocalShippingRounded />}
              title="Nenhum fornecedor"
              description={q || category || day ? "Nada encontrado com estes filtros." : "Cadastre quem entrega para você: dias de entrega, condições e contatos ficam num lugar só."}
              action={
                canEdit && (
                  <Button variant="contained" component={Link} to="/fornecedores/novo">
                    Cadastrar fornecedor
                  </Button>
                )
              }
            />
          }
          columns={[
            {
              key: "trade_name",
              label: "Fornecedor",
              render: (r) => (
                <Box>
                  <Typography sx={{ fontWeight: 600 }}>{r.trade_name}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {r.document ? formatDocument(r.document) : r.legal_name ?? ""}
                  </Typography>
                </Box>
              ),
            },
            { key: "category_name", label: "Categoria", render: (r) => r.category_name ?? "—" },
            { key: "contact", label: "Contato", render: (r) => r.contact_name || formatPhone(r.whatsapp || r.phone) || "—" },
            { key: "order_days", label: "Pedido", render: (r) => daysLabel(r.order_days) },
            { key: "delivery_days", label: "Entrega", render: (r) => daysLabel(r.delivery_days) },
            { key: "last_purchase", label: "Última compra", render: (r) => (r.last_purchase ? formatDate(r.last_purchase) : "—") },
            { key: "status", label: "Situação", render: (r) => <StatusChip status={r.status} map={SUPPLIER_STATUS_CHIP} /> },
          ]}
          mobile={(r) => (
            <MobileRow
              title={r.trade_name}
              subtitle={[r.category_name, r.delivery_days?.length ? `Entrega: ${daysLabel(r.delivery_days)}` : null].filter(Boolean).join(" · ") || "—"}
              chip={r.status !== "ativo" && <StatusChip status={r.status} map={SUPPLIER_STATUS_CHIP} />}
            />
          )}
        />
      )}
    </>
  );
}

/* ---------- Formulário ---------- */

const EMPTY = {
  tradeName: "",
  legalName: "",
  document: "",
  stateRegistration: "",
  categoryId: "",
  status: "ativo",
  contactName: "",
  phone: "",
  whatsapp: "",
  email: "",
  website: "",
  postalCode: "",
  street: "",
  number: "",
  complement: "",
  district: "",
  city: "",
  state: "",
  orderDays: [],
  deliveryDays: [],
  deliveryWindow: "",
  orderCutoff: "",
  leadTimeDays: "",
  minOrder: "",
  freight: "",
  paymentMethods: [],
  paymentTerms: "",
  bankName: "",
  bankAgency: "",
  bankAccount: "",
  pixKey: "",
  ratingQuality: null,
  ratingPrice: null,
  ratingPunctuality: null,
  notes: "",
};

function DayPicker({ label, value, onChange }) {
  return (
    <Box>
      <Typography variant="subtitle2" sx={{ mb: 1 }}>
        {label}
      </Typography>
      <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1.5 }}>
        {WEEKDAYS.map((d, i) => {
          const on = value.includes(i);
          return (
            <Chip
              key={d}
              label={d}
              color={on ? "primary" : "default"}
              variant={on ? "filled" : "outlined"}
              onClick={() => onChange(on ? value.filter((x) => x !== i) : [...value, i].sort())}
              aria-pressed={on}
              sx={{ minWidth: 52 }}
            />
          );
        })}
      </Stack>
    </Box>
  );
}

const DEMO_SUPPLIERS = [
  ["Distribuidora Maré Alta", "Maré Alta Distribuidora de Alimentos Ltda", "Bruno Siqueira"],
  ["Hortifruti Bom Jardim", "Bom Jardim Comércio de Hortifrutigranjeiros Ltda", "Dona Cida"],
  ["Pescados do Porto", "Porto Pescados e Frutos do Mar Ltda", "Rogério Lima"],
  ["Laticínios Serra Verde", "Serra Verde Indústria de Laticínios Ltda", "Fernanda Alves"],
  ["Bebidas Litoral Sul", "Litoral Sul Distribuidora de Bebidas Ltda", "Marcos Paulo"],
  ["Embalagens Santos", "Santos Comércio de Embalagens Ltda", "Juliana Prado"],
];
const DEMO_STREETS = [
  ["Av. Ana Costa", "Gonzaga", "11060-001"],
  ["Rua Amador Bueno", "Centro", "11013-151"],
  ["Av. Conselheiro Nébias", "Boqueirão", "11045-002"],
  ["Rua Comendador Martins", "Vila Mathias", "11015-530"],
];

function SupplierForm({ initial }) {
  const { me } = useSession();
  const navigate = useNavigate();
  const toast = useToast();
  const options = useOptions();
  const [v, setV] = useState(() => ({
    ...EMPTY,
    ...initial,
    document: initial?.document ? formatDocument(initial.document) : "",
    phone: formatPhone(initial?.phone ?? ""),
    whatsapp: formatPhone(initial?.whatsapp ?? ""),
    postalCode: initial?.postalCode ? mask.postalCode(initial.postalCode) : "",
    leadTimeDays: initial?.leadTimeDays ?? "",
  }));
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);
  const finance = can(me.role, "financeiro");
  const set = (k, transform) => (e) => {
    const value = transform ? transform(e.target.value) : e.target.value;
    setV((x) => ({ ...x, [k]: value }));
    if (k === "postalCode" && onlyDigits(value).length === 8) {
      fetch(`https://viacep.com.br/ws/${onlyDigits(value)}/json/`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => d && !d.erro && setV((x) => ({ ...x, street: x.street || d.logradouro, district: x.district || d.bairro, city: x.city || d.localidade, state: x.state || d.uf })))
        .catch(() => {});
    }
  };
  const fillDemo = () => {
    const [tradeName, legalName, contactName] = demoPick(DEMO_SUPPLIERS);
    const [street, district, postalCode] = demoPick(DEMO_STREETS);
    const cats = categoryOptions(options, "fornecedor");
    const slug = tradeName.toLowerCase().normalize("NFD").replace(/[^a-z]+/g, "");
    const order = [demoInt(1, 3), demoInt(4, 5)];
    setV((x) => ({
      ...x,
      tradeName,
      legalName,
      document: demoCnpj(),
      stateRegistration: String(demoInt(100000000, 999999999)),
      categoryId: demoPick(cats)?.id ?? "",
      status: "ativo",
      contactName,
      phone: demoPhone(false),
      whatsapp: demoPhone(true),
      email: `pedidos@${slug}.com.br`,
      website: `www.${slug}.com.br`,
      postalCode,
      street,
      number: String(demoInt(10, 2000)),
      complement: "",
      district,
      city: "Santos",
      state: "SP",
      orderDays: order,
      deliveryDays: order.map((d) => d + 1),
      deliveryWindow: "7h às 11h",
      orderCutoff: "16:00",
      leadTimeDays: "1",
      minOrder: `R$ ${demoPick([200, 300, 400, 500])}`,
      freight: "Frete grátis acima do pedido mínimo",
      paymentMethods: ["boleto", "pix"],
      paymentTerms: demoPick(["14", "21", "28", "30/60"]),
      ...(finance ? { pixKey: `financeiro@${slug}.com.br`, bankName: demoPick(["Itaú", "Bradesco", "Santander", "Banco do Brasil"]), bankAgency: String(demoInt(1000, 9999)), bankAccount: `${demoInt(10000, 99999)}-${demoInt(0, 9)}` } : {}),
    }));
    setErrors({});
  };
  const f = (k, extra = {}) => ({ value: v[k] ?? "", onChange: set(k, extra.mask), error: Boolean(errors[k]), helperText: errors[k] ?? extra.helperText });

  async function submit(e) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const res = await api("/api/catalog?action=supplier-save", { body: { ...v, id: initial?.id } });
      toast({ message: res.message });
      reloadOptions();
      navigate(`/fornecedores/${res.id}`, { replace: true });
    } catch (err) {
      setError(err.message);
      setErrors(err.fields ?? {});
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <PageHeader title={initial?.id ? `Editar ${initial.tradeName}` : "Novo fornecedor"} subtitle="Só o nome fantasia é obrigatório. O resto pode ser completado depois." />
      <Stack spacing={2}>
        {error && <Alert severity="error">{error}</Alert>}
        {!initial?.id && <DemoFill onFill={fillDemo} />}
        <FormSection title="Identificação">
          <FieldGrid columns={3}>
            <TextField label="Nome fantasia" required autoFocus {...f("tradeName")} />
            <TextField label="Razão social" {...f("legalName")} />
            <TextField label="CNPJ ou CPF" slotProps={{ htmlInput: { inputMode: "numeric" } }} {...f("document", { mask: mask.document })} />
            <TextField label="Inscrição estadual" {...f("stateRegistration")} />
            <TextField select label="Categoria" {...f("categoryId")}>
              <MenuItem value="">
                <em>Sem categoria</em>
              </MenuItem>
              {categoryOptions(options, "fornecedor").map((c) => (
                <MenuItem key={c.id} value={c.id} sx={{ pl: 2 + c.depth * 2 }}>
                  {c.label}
                </MenuItem>
              ))}
            </TextField>
            <TextField select label="Situação" {...f("status")}>
              {Object.entries(SUPPLIER_STATUS).map(([k, label]) => (
                <MenuItem key={k} value={k}>
                  {label}
                </MenuItem>
              ))}
            </TextField>
          </FieldGrid>
        </FormSection>
        <FormSection title="Contato e endereço" description="Digite o CEP para preencher o endereço.">
          <FieldGrid columns={3}>
            <TextField label="Representante comercial" {...f("contactName")} />
            <TextField label="Telefone" slotProps={{ htmlInput: { inputMode: "tel" } }} {...f("phone", { mask: mask.phone })} />
            <TextField label="WhatsApp" slotProps={{ htmlInput: { inputMode: "tel" } }} {...f("whatsapp", { mask: mask.phone })} />
            <TextField label="E-mail" type="email" {...f("email")} />
            <TextField label="Site ou catálogo digital" {...f("website")} />
            <TextField label="CEP" slotProps={{ htmlInput: { inputMode: "numeric" } }} {...f("postalCode", { mask: mask.postalCode })} />
            <TextField label="Rua" {...f("street")} />
            <TextField label="Número" {...f("number")} />
            <TextField label="Complemento" {...f("complement")} />
            <TextField label="Bairro" {...f("district")} />
            <TextField label="Cidade" {...f("city")} />
            <TextField select label="UF" {...f("state")}>
              <MenuItem value="">—</MenuItem>
              {BR_STATES.map((s) => (
                <MenuItem key={s} value={s}>
                  {s}
                </MenuItem>
              ))}
            </TextField>
          </FieldGrid>
        </FormSection>
        <FormSection title="Pedidos e entregas" description="Esses dias aparecem no calendário e nos filtros.">
          <Stack spacing={2.5}>
            <FieldGrid>
              <DayPicker label="Dias de pedido" value={v.orderDays} onChange={(orderDays) => setV((x) => ({ ...x, orderDays }))} />
              <DayPicker label="Dias de entrega" value={v.deliveryDays} onChange={(deliveryDays) => setV((x) => ({ ...x, deliveryDays }))} />
            </FieldGrid>
            <FieldGrid columns={3}>
              <TextField label="Horário de entrega" placeholder="Ex.: 8h às 11h" {...f("deliveryWindow")} />
              <TextField label="Horário limite do pedido" placeholder="14:00" {...f("orderCutoff", { mask: (x) => x.replace(/[^\d]/g, "").slice(0, 4).replace(/(\d{2})(\d)/, "$1:$2") })} />
              <TextField label="Prazo médio de entrega (dias)" slotProps={{ htmlInput: { inputMode: "numeric" } }} {...f("leadTimeDays", { mask: (x) => x.replace(/\D/g, "").slice(0, 3) })} />
              <TextField label="Pedido mínimo" placeholder="Ex.: R$ 300 ou 2 caixas" {...f("minOrder")} />
              <TextField label="Frete e condições de entrega" {...f("freight")} />
            </FieldGrid>
          </Stack>
        </FormSection>
        <FormSection title="Pagamento" description={finance ? "Usados ao gerar contas a pagar das compras." : undefined}>
          <Stack spacing={2.5}>
            <Box>
              <Typography variant="subtitle2" sx={{ mb: 1 }}>
                Formas aceitas
              </Typography>
              <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1.5 }}>
                {Object.entries(PAYMENT_METHODS).map(([k, label]) => {
                  const on = v.paymentMethods.includes(k);
                  return (
                    <Chip
                      key={k}
                      label={label}
                      color={on ? "primary" : "default"}
                      variant={on ? "filled" : "outlined"}
                      aria-pressed={on}
                      onClick={() => setV((x) => ({ ...x, paymentMethods: on ? x.paymentMethods.filter((m) => m !== k) : [...x.paymentMethods, k] }))}
                    />
                  );
                })}
              </Stack>
            </Box>
            <FieldGrid columns={3}>
              <TextField label="Condição de pagamento" placeholder="à vista, 30, 30/60/90" helperText="Prazos em dias, separados por /" {...f("paymentTerms")} />
              {finance && (
                <>
                  <TextField label="Chave PIX" {...f("pixKey")} />
                  <TextField label="Banco" {...f("bankName")} />
                  <TextField label="Agência" {...f("bankAgency")} />
                  <TextField label="Conta" {...f("bankAccount")} />
                </>
              )}
            </FieldGrid>
          </Stack>
        </FormSection>
        <FormSection
          title="Avaliação interna e observações"
          footer={
            <>
              <Button onClick={() => navigate(-1)}>Cancelar</Button>
              <SubmitButton loading={pending}>Salvar fornecedor</SubmitButton>
            </>
          }
        >
          <Stack spacing={2}>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={{ xs: 1.5, sm: 4 }}>
              {[
                ["ratingQuality", "Qualidade"],
                ["ratingPrice", "Preço"],
                ["ratingPunctuality", "Pontualidade"],
              ].map(([k, label]) => (
                <Box key={k}>
                  <Typography variant="body2" color="text.secondary">
                    {label}
                  </Typography>
                  <Rating value={v[k] ?? null} onChange={(_, n) => setV((x) => ({ ...x, [k]: n }))} />
                </Box>
              ))}
            </Stack>
            <TextField label="Observações" multiline minRows={3} {...f("notes")} />
          </Stack>
        </FormSection>
      </Stack>
    </form>
  );
}

function EditSupplier() {
  const { id } = useParams();
  const { data, error } = useApi(`/api/catalog?action=supplier&id=${id}`);
  if (error) return <Alert severity="error">{error.message}</Alert>;
  if (!data) return <Loading />;
  return <SupplierForm initial={data.supplier} />;
}

/* ---------- Página do fornecedor ---------- */

function SupplierDetail() {
  const { id } = useParams();
  const { me } = useSession();
  const navigate = useNavigate();
  const toast = useToast();
  const { data, error, reload } = useApi(`/api/catalog?action=supplier&id=${id}`);
  const [tab, setTab] = useTab("cadastro");
  if (error) return <Alert severity="error">{error.message}</Alert>;
  if (!data) return <Loading />;
  const s = data.supplier;
  const canEdit = can(me.role, "fornecedores", "write");
  const finance = can(me.role, "financeiro");
  const today = me.today ?? new Date().toISOString().slice(0, 10);
  const pending = data.entries.filter((e) => !e.canceled_at && e.amount - e.paid > 0.004);
  const whats = onlyDigits(s.whatsapp || s.phone);

  async function changeStatus(status) {
    try {
      const res = await api("/api/catalog?action=supplier-status", { body: { id, status } });
      toast({ message: res.message });
      reload();
    } catch (e) {
      toast({ message: e.message, severity: "error" });
    }
  }

  return (
    <>
      <PageHeader
        title={s.tradeName}
        subtitle={[s.categoryName, s.document && formatDocument(s.document)].filter(Boolean).join(" · ") || "Fornecedor"}
        actions={
          <>
            {whats.length >= 10 && (
              <Button variant="outlined" startIcon={<WhatsApp />} href={`https://wa.me/55${whats}`} target="_blank" rel="noopener">
                WhatsApp
              </Button>
            )}
            {can(me.role, "compras", "write") && s.status !== "bloqueado" && (
              <Button variant="outlined" startIcon={<ShoppingCartRounded />} component={Link} to={`/compras/nova?fornecedor=${id}`}>
                Nova compra
              </Button>
            )}
            {canEdit && (
              <Button variant="contained" startIcon={<EditRounded />} component={Link} to={`/fornecedores/${id}/editar`}>
                Editar
              </Button>
            )}
          </>
        }
      />
      {s.status !== "ativo" && (
        <Alert severity={s.status === "bloqueado" ? "error" : "info"} sx={{ mb: 2 }} action={canEdit && <Button onClick={() => changeStatus("ativo")}>Reativar</Button>}>
          Fornecedor {SUPPLIER_STATUS[s.status].toLowerCase()}.
        </Alert>
      )}
      {finance && data.totals && (
        <Box sx={{ mb: 2 }}>
          <StatGrid>
            <Stat label="Pago no mês" value={formatMoney(data.totals.month)} />
            <Stat label="Últimos 90 dias" value={formatMoney(data.totals.quarter)} />
            <Stat label="Últimos 12 meses" value={formatMoney(data.totals.year)} />
            <Stat label="Em aberto" value={formatMoney(pending.reduce((a, e) => a + e.amount - e.paid, 0))} tone={pending.some((e) => e.due_date < today) ? "error" : undefined} />
          </StatGrid>
        </Box>
      )}
      <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" allowScrollButtonsMobile sx={{ mb: 2, borderBottom: 1, borderColor: "divider" }}>
        <Tab value="cadastro" label="Cadastro" />
        <Tab value="produtos" label={`Produtos (${data.products.length})`} />
        <Tab value="compras" label={`Compras (${data.purchases.length})`} />
        <Tab value="precos" label="Preços" />
        {finance && <Tab value="financeiro" label={`Pagamentos${pending.length ? ` (${pending.length})` : ""}`} />}
        <Tab value="documentos" label={`Documentos (${data.attachments.length})`} />
        <Tab value="comentarios" label="Comentários" />
      </Tabs>

      {tab === "cadastro" && (
        <Stack spacing={2}>
          <Section title="Contato">
            <InfoGrid
              items={[
                { label: "Representante", value: s.contactName },
                { label: "Telefone", value: formatPhone(s.phone) },
                { label: "WhatsApp", value: formatPhone(s.whatsapp) },
                { label: "E-mail", value: s.email },
                { label: "Site / catálogo", value: s.website },
                { label: "Endereço", value: [s.street, s.number, s.complement, s.district, s.city && `${s.city}/${s.state}`].filter(Boolean).join(", "), wide: true },
                { label: "Razão social", value: s.legalName },
                { label: "Inscrição estadual", value: s.stateRegistration },
              ]}
            />
          </Section>
          <Section title="Pedidos e entregas">
            <InfoGrid
              items={[
                { label: "Dias de pedido", value: daysLabel(s.orderDays) },
                { label: "Horário limite", value: s.orderCutoff },
                { label: "Dias de entrega", value: daysLabel(s.deliveryDays) },
                { label: "Horário de entrega", value: s.deliveryWindow },
                { label: "Prazo médio", value: s.leadTimeDays !== "" ? `${s.leadTimeDays} dias` : "" },
                { label: "Pedido mínimo", value: s.minOrder },
                { label: "Frete", value: s.freight, wide: true },
              ]}
            />
          </Section>
          <Section title="Pagamento e avaliação">
            <InfoGrid
              items={[
                { label: "Formas", value: s.paymentMethods.map((m) => PAYMENT_METHODS[m]).join(", ") },
                { label: "Condição", value: s.paymentTerms },
                ...(finance ? [{ label: "PIX", value: s.pixKey }, { label: "Banco", value: [s.bankName, s.bankAgency && `ag. ${s.bankAgency}`, s.bankAccount && `c/c ${s.bankAccount}`].filter(Boolean).join(" · ") }] : []),
                { label: "Qualidade", value: <Rating readOnly size="small" value={s.ratingQuality} /> },
                { label: "Preço", value: <Rating readOnly size="small" value={s.ratingPrice} /> },
                { label: "Pontualidade", value: <Rating readOnly size="small" value={s.ratingPunctuality} /> },
              ]}
            />
            {s.notes && (
              <Typography sx={{ mt: 2, whiteSpace: "pre-wrap" }} color="text.secondary">
                {s.notes}
              </Typography>
            )}
          </Section>
          {canEdit && (
            <Stack direction="row" spacing={1.5}>
              {s.status === "ativo" && (
                <>
                  <Button color="inherit" onClick={() => changeStatus("inativo")}>
                    Desativar
                  </Button>
                  <Button color="error" onClick={() => changeStatus("bloqueado")}>
                    Bloquear
                  </Button>
                </>
              )}
            </Stack>
          )}
        </Stack>
      )}

      {tab === "produtos" && (
        <DataTable
          rows={data.products}
          onRowClick={(r) => navigate(`/produtos/${r.product_id}`)}
          empty={<EmptyState title="Nenhum produto vinculado" description="Vincule produtos a este fornecedor no cadastro do produto ou ao registrar uma compra." />}
          columns={[
            { key: "name", label: "Produto" },
            { key: "supplier_code", label: "Código no fornecedor", render: (r) => r.supplier_code ?? "—" },
            { key: "pack_description", label: "Embalagem", render: (r) => r.pack_description ?? "—" },
            { key: "last_price", label: "Último preço", align: "right", render: (r) => (r.last_price !== null ? <Money value={r.last_price} /> : "—") },
          ]}
          mobile={(r) => <MobileRow title={r.name} subtitle={r.pack_description} right={r.last_price !== null && <Money value={r.last_price} />} />}
        />
      )}

      {tab === "compras" && (
        <DataTable
          rows={data.purchases}
          onRowClick={(r) => navigate(`/compras/${r.id}`)}
          empty={<EmptyState title="Nenhuma compra" description="As compras deste fornecedor aparecem aqui." />}
          columns={[
            { key: "number", label: "Pedido", render: (r) => `#${r.number}` },
            { key: "order_date", label: "Data", render: (r) => formatDate(r.order_date) },
            { key: "expected_date", label: "Entrega prevista", render: (r) => formatDate(r.expected_date) || "—" },
            { key: "total", label: "Total", align: "right", render: (r) => <Money value={r.total} /> },
            { key: "status", label: "Situação", render: (r) => <StatusChip status={r.status} map={PURCHASE_STATUS} /> },
          ]}
          mobile={(r) => <MobileRow title={`Pedido #${r.number}`} subtitle={formatDate(r.order_date)} right={<Money value={r.total} strong />} chip={<StatusChip status={r.status} map={PURCHASE_STATUS} />} />}
        />
      )}

      {tab === "precos" && (
        <DataTable
          rows={data.prices}
          getKey={(r) => `${r.order_id}-${r.product_id}-${r.unit_price}`}
          empty={<EmptyState title="Sem histórico de preços" description="Cada compra registra o preço pago por produto." />}
          columns={[
            { key: "date", label: "Data", render: (r) => formatDate(r.date) },
            { key: "name", label: "Produto" },
            { key: "unit_label", label: "Embalagem", render: (r) => r.unit_label || r.unit },
            { key: "unit_price", label: "Preço pago", align: "right", render: (r) => <Money value={r.unit_price} /> },
            { key: "base_price", label: "Por unidade base", align: "right", render: (r) => `${formatMoney(r.base_price)} / ${r.unit}` },
            { key: "number", label: "Pedido", render: (r) => `#${r.number}` },
          ]}
          mobile={(r) => <MobileRow title={r.name} subtitle={`${formatDate(r.date)} · #${r.number}`} right={<Money value={r.unit_price} />} below={<Typography variant="caption" color="text.secondary">{formatMoney(r.base_price)} / {r.unit}</Typography>} />}
        />
      )}

      {tab === "financeiro" && finance && (
        <DataTable
          rows={data.entries}
          onRowClick={(r) => navigate(`/financeiro/${r.id}`)}
          empty={<EmptyState title="Sem pagamentos" description="Contas deste fornecedor aparecem aqui." />}
          columns={[
            { key: "due_date", label: "Vencimento", render: (r) => formatDate(r.due_date) },
            { key: "description", label: "Descrição" },
            { key: "amount", label: "Valor", align: "right", render: (r) => <Money value={r.amount} /> },
            { key: "paid", label: "Pago", align: "right", render: (r) => <Money value={r.paid} /> },
            {
              key: "status",
              label: "Situação",
              render: (r) => <StatusChip status={entryStatus({ canceledAt: r.canceled_at, amount: r.amount, paid: r.paid, dueDate: r.due_date, scheduled: r.scheduled }, today)} map={ENTRY_STATUS} />,
            },
          ]}
          mobile={(r) => (
            <MobileRow
              title={r.description}
              subtitle={`Vence ${formatDate(r.due_date)}`}
              right={<Money value={r.amount} strong />}
              chip={<StatusChip status={entryStatus({ canceledAt: r.canceled_at, amount: r.amount, paid: r.paid, dueDate: r.due_date, scheduled: r.scheduled }, today)} map={ENTRY_STATUS} />}
            />
          )}
        />
      )}

      {tab === "documentos" && (
        <Card sx={{ p: 2.5 }}>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Contratos, certificados, tabelas de preço e notas fiscais.
          </Typography>
          <Attachments entity="supplier" entityId={id} items={data.attachments} onChange={reload} canEdit={canEdit} />
        </Card>
      )}
      {tab === "comentarios" && <NotesPanel entity="supplier" id={id} />}
    </>
  );
}

export function Suppliers() {
  const { me } = useSession();
  if (!can(me.role, "fornecedores")) return <NoAccess />;
  const canEdit = can(me.role, "fornecedores", "write");
  return (
    <Routes>
      <Route index element={<SupplierList />} />
      <Route path="novo" element={canEdit ? <SupplierForm /> : <NoAccess />} />
      <Route path=":id" element={<SupplierDetail />} />
      <Route path=":id/editar" element={canEdit ? <EditSupplier /> : <NoAccess />} />
    </Routes>
  );
}
