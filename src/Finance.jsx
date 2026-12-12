// Financeiro: contas a pagar e receber, baixas, recorrências, faturamento diário, fluxo de caixa e contas.
import AddRounded from "@mui/icons-material/AddRounded";
import EditRounded from "@mui/icons-material/EditRounded";
import EventRepeatRounded from "@mui/icons-material/EventRepeatRounded";
import PaymentsRounded from "@mui/icons-material/PaymentsRounded";
import PointOfSaleRounded from "@mui/icons-material/PointOfSaleRounded";
import ReceiptLongRounded from "@mui/icons-material/ReceiptLongRounded";
import SearchRounded from "@mui/icons-material/SearchRounded";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Divider from "@mui/material/Divider";
import FormControlLabel from "@mui/material/FormControlLabel";
import InputAdornment from "@mui/material/InputAdornment";
import MenuItem from "@mui/material/MenuItem";
import Radio from "@mui/material/Radio";
import RadioGroup from "@mui/material/RadioGroup";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import TextField from "@mui/material/TextField";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Typography from "@mui/material/Typography";
import { useMemo, useState } from "react";
import { Link, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { PhotoEntryButton } from "./AiRead";
import { NotesPanel, SpecialStar } from "./Notes";
import { TaskButton } from "./Tasks";
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "./api";
import { useSession } from "./App";
import {
  ACCOUNT_KINDS,
  can,
  ENTRY_STATUS,
  formatDate,
  formatDateTime,
  formatMoney,
  moneyInput,
  parseDecimal,
  PAYMENT_METHODS,
  RECURRENCE_FREQUENCIES,
  round2,
} from "./shared";
import {
  Attachments,
  categoryOptions,
  ConfirmDialog,
  DataTable,
  DateField,
  demoDate,
  DemoFill,
  demoInt,
  demoMoney,
  demoPick,
  EmptyState,
  FieldGrid,
  FormSection,
  InfoGrid,
  Loading,
  MobileRow,
  Money,
  MoneyField,
  newKey,
  NoAccess,
  PageHeader,
  PeriodFilter,
  periodPreset,
  reloadOptions,
  Section,
  Stat,
  StatGrid,
  StatusChip,
  SubmitButton,
  useAction,
  useApi,
  useOptions,
  useTab,
  useToast,
} from "./ui";

const kindLabel = (k) => (k === "despesa" ? "Despesa" : "Receita");

/* ================================================================== */
/* Lista                                                               */
/* ================================================================== */

function EntriesTab({ today, canEdit }) {
  const navigate = useNavigate();
  const options = useOptions();
  const [params] = useSearchParams();
  const [period, setPeriod] = useState({ preset: "mes", ...periodPreset("mes", today) });
  const [kind, setKind] = useState(params.get("tipo") ?? "");
  const [status, setStatus] = useState(params.get("status") ?? "");
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [account, setAccount] = useState("");
  const [dateField, setDateField] = useState("vencimento");
  const qs = new URLSearchParams({ de: period.from, ate: period.to, tipo: kind, status, q, categoria: category, conta: account, data: dateField }).toString();
  const { data, error } = useApi(`/api/finance?action=entries&${qs}`);

  return (
    <Stack spacing={2}>
      <Card sx={{ p: 2 }}>
        <Stack spacing={1.5}>
          <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} sx={{ alignItems: { md: "center" } }}>
            <PeriodFilter value={period} onChange={setPeriod} today={today} />
            <TextField select size="small" label="Data" value={dateField} onChange={(e) => setDateField(e.target.value)} sx={{ width: { md: 170 } }}>
              <MenuItem value="vencimento">Vencimento</MenuItem>
              <MenuItem value="competencia">Competência</MenuItem>
            </TextField>
          </Stack>
          <Stack direction={{ xs: "column", md: "row" }} spacing={1.5}>
            <ToggleButtonGroup exclusive size="small" value={kind} onChange={(_, v) => v !== null && setKind(v)} sx={{ flexShrink: 0 }}>
              <ToggleButton value="">Tudo</ToggleButton>
              <ToggleButton value="despesa">A pagar</ToggleButton>
              <ToggleButton value="receita">A receber</ToggleButton>
            </ToggleButtonGroup>
            <TextField select size="small" label="Situação" value={status} onChange={(e) => setStatus(e.target.value)} sx={{ minWidth: 190 }}>
              <MenuItem value="">Todas (sem canceladas)</MenuItem>
              <MenuItem value="abertos">Em aberto (inclui atrasadas)</MenuItem>
              {Object.entries(ENTRY_STATUS).map(([k, s]) => (
                <MenuItem key={k} value={k}>
                  {s.label}
                </MenuItem>
              ))}
            </TextField>
            <TextField select size="small" label="Categoria" value={category} onChange={(e) => setCategory(e.target.value)} sx={{ minWidth: 200 }}>
              <MenuItem value="">Todas</MenuItem>
              {[...categoryOptions(options, "despesa"), ...categoryOptions(options, "receita")].map((c) => (
                <MenuItem key={c.id} value={c.id} sx={{ pl: 2 + c.depth * 2 }}>
                  {c.label}
                </MenuItem>
              ))}
            </TextField>
            <TextField select size="small" label="Conta" value={account} onChange={(e) => setAccount(e.target.value)} sx={{ minWidth: 160 }}>
              <MenuItem value="">Todas</MenuItem>
              {(options?.accounts ?? []).map((a) => (
                <MenuItem key={a.id} value={a.id}>
                  {a.name}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              size="small"
              placeholder="Buscar descrição, fornecedor ou documento"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRounded /></InputAdornment> } }}
            />
          </Stack>
        </Stack>
      </Card>
      {error && <Alert severity="error">{error.message}</Alert>}
      {!data ? (
        <Loading />
      ) : (
        <>
          <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1 }}>
            <Chip label={`A pagar no período: ${formatMoney(data.totals.aPagar)}`} />
            <Chip label={`A receber: ${formatMoney(data.totals.aReceber)}`} />
            {data.totals.atrasado > 0 && <Chip color="error" label={`Atrasado: ${formatMoney(data.totals.atrasado)}`} />}
          </Stack>
          <DataTable
            rows={data.entries}
            onRowClick={(r) => navigate(`/financeiro/${r.id}`)}
            empty={
              <EmptyState
                icon={<ReceiptLongRounded />}
                title="Nenhum lançamento"
                description="Registre despesas, receitas e o faturamento do dia. Contas de compras aparecem aqui sozinhas."
                action={
                  canEdit && (
                    <Button variant="contained" component={Link} to="/financeiro/novo?tipo=despesa">
                      Lançar despesa
                    </Button>
                  )
                }
              />
            }
            columns={[
              { key: "dueDate", label: "Vencimento", render: (r) => formatDate(r.dueDate) },
              {
                key: "description",
                label: "Descrição",
                wrap: true,
                render: (r) => (
                  <Box>
                    <Typography sx={{ fontWeight: 600 }}>
                      {r.description}
                      {r.installmentCount ? ` (${r.installmentNumber}/${r.installmentCount})` : ""}
                      {r.recurrenceId && <EventRepeatRounded fontSize="inherit" sx={{ ml: 0.75, verticalAlign: "-2px", color: "text.secondary" }} />}
                      <SpecialStar show={r.special} />
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      {[r.supplierName, r.categoryName ?? (r.purchaseId ? "Compra de mercadoria" : null)].filter(Boolean).join(" · ")}
                    </Typography>
                  </Box>
                ),
              },
              { key: "kind", label: "Tipo", render: (r) => kindLabel(r.kind) },
              { key: "amount", label: "Valor", align: "right", render: (r) => <Money value={r.amount} color={r.kind === "receita" ? "success.main" : undefined} /> },
              { key: "remaining", label: "Em aberto", align: "right", render: (r) => <Money value={r.remaining} /> },
              { key: "status", label: "Situação", render: (r) => <StatusChip status={r.status} map={ENTRY_STATUS} /> },
            ]}
            mobile={(r) => (
              <MobileRow
                title={<>{`${r.description}${r.installmentCount ? ` (${r.installmentNumber}/${r.installmentCount})` : ""}`}<SpecialStar show={r.special} /></>}
                subtitle={`${formatDate(r.dueDate)}${r.supplierName ? ` · ${r.supplierName}` : ""}`}
                right={<Money value={r.kind === "receita" ? r.amount : -r.amount} strong color={r.kind === "receita" ? "success.main" : undefined} />}
                chip={<StatusChip status={r.status} map={ENTRY_STATUS} />}
              />
            )}
          />
        </>
      )}
    </Stack>
  );
}

/* ================================================================== */
/* Formulário                                                          */
/* ================================================================== */

const DEMO_EXPENSES = ["Manutenção da câmara fria", "Conta de energia", "Gás GLP (2 botijões P45)", "Material de limpeza", "Conserto da chapa", "Lavanderia das toalhas", "Dedetização mensal", "Honorários do contador"];
const DEMO_INCOMES = ["Evento corporativo (sinal)", "Aluguel do salão para aniversário", "Venda de vale-presente", "Repasse iFood da semana", "Coffee break para empresa"];

function EntryForm({ initial }) {
  const { me } = useSession();
  const navigate = useNavigate();
  const toast = useToast();
  const options = useOptions();
  const [params] = useSearchParams();
  const location = useLocation();
  const editing = Boolean(initial?.id);
  const today = me.today;
  // Vindo de "Lançar por foto": dados lidos pela IA e a foto, que vira anexo ao salvar.
  const [photo, setPhoto] = useState(() => (!editing && location.state?.prefill ? { prefill: location.state.prefill, file: location.state.file ?? null } : null));
  const [v, setV] = useState(() => ({
    kind: initial?.kind ?? (params.get("tipo") === "receita" ? "receita" : "despesa"),
    description: initial?.description ?? "",
    supplierId: initial?.supplierId ?? params.get("fornecedor") ?? "",
    categoryId: initial?.categoryId ?? "",
    accountId: initial?.accountId ?? "",
    paymentMethod: initial?.paymentMethod ?? "",
    amount: initial ? moneyInput(initial.amount) : "",
    competenceDate: initial?.competenceDate ?? today,
    dueDate: initial?.dueDate ?? today,
    scheduled: initial?.scheduled ?? false,
    documentNumber: initial?.documentNumber ?? "",
    notes: initial?.notes ?? "",
    mode: "unica",
    installments: "2",
    frequency: "mensal",
    intervalDays: "30",
    endDate: "",
    maxOccurrences: "",
    variableAmount: false,
    paidNow: false,
    paidAt: today,
    ...(photo?.prefill ?? {}),
  }));
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);
  const [scopeOpen, setScopeOpen] = useState(false);
  const [requestKey] = useState(newKey);
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e?.target ? (e.target.type === "checkbox" ? e.target.checked : e.target.value) : e }));
  const err = (k) => ({ error: Boolean(errors[k]), helperText: errors[k] });
  const cats = categoryOptions(options, v.kind);
  const fillDemo = () => {
    const kind = v.kind;
    const cat = demoPick(categoryOptions(options, kind));
    const acc = demoPick((options?.accounts ?? []).filter((a) => a.isActive));
    const sup = kind === "despesa" ? demoPick(options?.suppliers ?? []) : null;
    setV((x) => ({
      ...x,
      description: demoPick(kind === "despesa" ? DEMO_EXPENSES : DEMO_INCOMES),
      amount: kind === "despesa" ? demoMoney(120, 2400) : demoMoney(800, 6000),
      categoryId: cat?.id ?? "",
      accountId: acc?.id ?? "",
      supplierId: sup?.id ?? "",
      paymentMethod: demoPick(["pix", "boleto", "transferencia"]),
      competenceDate: today,
      dueDate: demoDate(demoInt(2, 20)),
      documentNumber: String(demoInt(1000, 99999)),
      notes: "Lançamento de teste da conta de demonstração.",
    }));
    setErrors({});
  };
  const installmentPreview = useMemo(() => {
    const total = parseDecimal(v.amount);
    const n = Number(v.installments);
    if (!total || !(n >= 2)) return null;
    return `${n}× de ${formatMoney(total / n)}`;
  }, [v.amount, v.installments]);

  async function save(scope) {
    setPending(true);
    setError(null);
    try {
      const body = { ...v, id: initial?.id, scope, requestKey, endDate: v.endDate || null, competenceDate: v.competenceDate || v.dueDate };
      const res = await api(`/api/finance?action=${editing ? "entry-update" : "entry-save"}`, { body });
      toast({ message: res.message });
      if (!editing && photo?.file && res.id) {
        try {
          const form = new FormData();
          form.set("file", photo.file);
          await api(`/api/file?action=attach&entity=entry&id=${res.id}`, { form });
        } catch (e) {
          toast({ message: `Lançamento salvo, mas a foto não foi anexada: ${e.message}`, severity: "warning" });
        }
      }
      navigate(editing ? `/financeiro/${initial.id}` : `/financeiro/${res.id}`, { replace: true });
    } catch (e) {
      setError(e.message);
      setErrors(e.fields ?? {});
      setPending(false);
    }
  }

  function submit(e) {
    e.preventDefault();
    if (editing && initial.recurrenceId) setScopeOpen(true);
    else save("this");
  }

  return (
    <form onSubmit={submit} noValidate>
      <PageHeader title={editing ? `Editar ${kindLabel(v.kind).toLowerCase()}` : `Nova ${kindLabel(v.kind).toLowerCase()}`} />
      <Stack spacing={2}>
        {error && <Alert severity="error">{error}</Alert>}
        {!editing && <DemoFill onFill={fillDemo} />}
        {!editing && (
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ alignItems: { sm: "center" } }}>
            <PhotoEntryButton
              label={photo ? "Ler outra foto" : "Preencher pela foto"}
              onConfirm={({ prefill, file }) => {
                setPhoto({ prefill, file });
                setV((x) => ({ ...x, ...prefill }));
                setErrors({});
              }}
            />
            <Typography variant="body2" color="text.secondary">
              Nota, cupom, boleto, recibo ou comprovante: a IA lê e preenche o formulário.
            </Typography>
          </Stack>
        )}
        {photo && (
          <Alert severity="info">
            Preenchido pela leitura da foto. Confira os dados antes de salvar{photo.file ? ": a foto fica anexada ao lançamento" : ""}.
          </Alert>
        )}
        {initial?.purchaseId && <Alert severity="info">Esta conta veio da compra #{initial.purchaseNumber}. O valor só muda pelo pedido.</Alert>}
        <FormSection title="Lançamento">
          <Stack spacing={2}>
            {!editing && (
              <ToggleButtonGroup exclusive value={v.kind} onChange={(_, k) => k && setV((x) => ({ ...x, kind: k, categoryId: "" }))} fullWidth sx={{ maxWidth: 360 }}>
                <ToggleButton value="despesa">Despesa (a pagar)</ToggleButton>
                <ToggleButton value="receita">Receita (a receber)</ToggleButton>
              </ToggleButtonGroup>
            )}
            <FieldGrid columns={3}>
              <TextField label="Descrição" required autoFocus value={v.description} onChange={set("description")} {...err("description")} />
              <MoneyField label={v.mode === "parcelada" ? "Valor total" : "Valor"} required value={v.amount} onChange={set("amount")} disabled={Boolean(initial?.purchaseId)} error={errors.amount} />
              <TextField select label="Categoria" value={v.categoryId} onChange={set("categoryId")} {...err("categoryId")} helperText={errors.categoryId ?? "Define a linha da DRE"}>
                <MenuItem value="">
                  <em>Sem categoria</em>
                </MenuItem>
                {cats.map((c) => (
                  <MenuItem key={c.id} value={c.id} sx={{ pl: 2 + c.depth * 2 }}>
                    {c.label}
                  </MenuItem>
                ))}
              </TextField>
              <TextField select label="Fornecedor" value={v.supplierId} onChange={set("supplierId")} {...err("supplierId")}>
                <MenuItem value="">
                  <em>Nenhum</em>
                </MenuItem>
                {(options?.suppliers ?? []).filter((s) => s.status !== "inativo" || s.id === v.supplierId).map((s) => (
                  <MenuItem key={s.id} value={s.id}>
                    {s.name}
                  </MenuItem>
                ))}
              </TextField>
              <DateField label={v.mode === "parcelada" ? "1º vencimento" : v.mode === "recorrente" ? "Primeiro vencimento" : "Vencimento"} required value={v.dueDate} onChange={set("dueDate")} error={errors.dueDate} />
              <DateField label="Competência" value={v.competenceDate} onChange={set("competenceDate")} error={errors.competenceDate} helperText="Mês em que entra na DRE" />
              <TextField select label="Conta" value={v.accountId} onChange={set("accountId")}>
                <MenuItem value="">
                  <em>Definir no pagamento</em>
                </MenuItem>
                {(options?.accounts ?? []).filter((a) => a.isActive).map((a) => (
                  <MenuItem key={a.id} value={a.id}>
                    {a.name}
                  </MenuItem>
                ))}
              </TextField>
              <TextField select label="Forma de pagamento" value={v.paymentMethod} onChange={set("paymentMethod")}>
                <MenuItem value="">
                  <em>—</em>
                </MenuItem>
                {Object.entries(PAYMENT_METHODS).map(([k, l]) => (
                  <MenuItem key={k} value={k}>
                    {l}
                  </MenuItem>
                ))}
              </TextField>
              <TextField label="Nº do documento (NF, boleto)" value={v.documentNumber} onChange={set("documentNumber")} />
            </FieldGrid>
            <TextField label="Observações" multiline minRows={2} value={v.notes} onChange={set("notes")} />
            {v.kind === "despesa" && (
              <FormControlLabel control={<Switch checked={v.scheduled} onChange={set("scheduled")} />} label="Já agendado no banco" />
            )}
          </Stack>
        </FormSection>

        {!editing && (
          <FormSection title="Repetição">
            <Stack spacing={2}>
              <RadioGroup row value={v.mode} onChange={set("mode")}>
                <FormControlLabel value="unica" control={<Radio />} label="Única" />
                <FormControlLabel value="parcelada" control={<Radio />} label="Parcelada" />
                <FormControlLabel value="recorrente" control={<Radio />} label="Recorrente" />
              </RadioGroup>
              {v.mode === "parcelada" && (
                <FieldGrid columns={3}>
                  <TextField label="Número de parcelas" value={v.installments} onChange={(e) => setV((x) => ({ ...x, installments: e.target.value.replace(/\D/g, "").slice(0, 3) }))} {...err("installments")} helperText={errors.installments ?? installmentPreview ?? "Mensais, a partir do 1º vencimento"} slotProps={{ htmlInput: { inputMode: "numeric" } }} />
                </FieldGrid>
              )}
              {v.mode === "recorrente" && (
                <>
                  <FieldGrid columns={3}>
                    <TextField select label="Frequência" value={v.frequency} onChange={set("frequency")}>
                      {Object.entries(RECURRENCE_FREQUENCIES).map(([k, l]) => (
                        <MenuItem key={k} value={k}>
                          {l}
                        </MenuItem>
                      ))}
                    </TextField>
                    {v.frequency === "dias" && (
                      <TextField label="A cada quantos dias" value={v.intervalDays} onChange={(e) => setV((x) => ({ ...x, intervalDays: e.target.value.replace(/\D/g, "") }))} {...err("intervalDays")} slotProps={{ htmlInput: { inputMode: "numeric" } }} />
                    )}
                    <DateField label="Término (opcional)" value={v.endDate} onChange={set("endDate")} error={errors.endDate} />
                    <TextField label="Ou número de repetições" value={v.maxOccurrences} onChange={(e) => setV((x) => ({ ...x, maxOccurrences: e.target.value.replace(/\D/g, "") }))} slotProps={{ htmlInput: { inputMode: "numeric" } }} {...err("maxOccurrences")} />
                  </FieldGrid>
                  <FormControlLabel control={<Switch checked={v.variableAmount} onChange={set("variableAmount")} />} label="Valor variável (ajusto o valor a cada mês, ex.: energia)" />
                  <Typography variant="body2" color="text.secondary">
                    Os próximos lançamentos são criados automaticamente (até 60 dias à frente), sempre em aberto. Dia 29, 30 ou 31 cai no último dia dos meses mais curtos.
                  </Typography>
                </>
              )}
            </Stack>
          </FormSection>
        )}

        {!editing && (
          <FormSection
            title={v.kind === "despesa" ? "Pagamento" : "Recebimento"}
            footer={
              <>
                <Button onClick={() => navigate(-1)}>Cancelar</Button>
                <SubmitButton loading={pending}>Salvar</SubmitButton>
              </>
            }
          >
            <Stack spacing={2}>
              <FormControlLabel control={<Switch checked={v.paidNow} onChange={set("paidNow")} />} label={v.kind === "despesa" ? "Já foi pago" : "Já foi recebido"} />
              {v.paidNow && (
                <FieldGrid columns={3}>
                  <DateField label="Data" required value={v.paidAt} onChange={set("paidAt")} error={errors.paidAt} />
                </FieldGrid>
              )}
            </Stack>
          </FormSection>
        )}
        {editing && (
          <Stack direction="row" spacing={1.5} sx={{ justifyContent: "flex-end" }}>
            <Button onClick={() => navigate(-1)}>Cancelar</Button>
            <SubmitButton loading={pending}>Salvar alterações</SubmitButton>
          </Stack>
        )}
      </Stack>
      <Dialog open={scopeOpen} onClose={() => setScopeOpen(false)}>
        <DialogTitle>Lançamento recorrente</DialogTitle>
        <DialogContent>
          <Typography color="text.secondary">Aplicar a alteração só neste lançamento ou também nos próximos em aberto?</Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button
            onClick={() => {
              setScopeOpen(false);
              save("this");
            }}
          >
            Só este
          </Button>
          <Button
            variant="contained"
            onClick={() => {
              setScopeOpen(false);
              save("future");
            }}
          >
            Este e os próximos
          </Button>
        </DialogActions>
      </Dialog>
    </form>
  );
}

function EditEntry() {
  const { id } = useParams();
  const { data, error } = useApi(`/api/finance?action=entry&id=${id}`);
  if (error) return <Alert severity="error">{error.message}</Alert>;
  if (!data) return <Loading />;
  return <EntryForm initial={data.entry} />;
}

/* ================================================================== */
/* Baixa                                                               */
/* ================================================================== */

export function SettleDialog({ entry, onClose, onDone }) {
  const { me } = useSession();
  const options = useOptions();
  const toast = useToast();
  const [v, setV] = useState({
    paidAt: me.today,
    amount: moneyInput(entry.remaining),
    interest: "",
    fine: "",
    discount: "",
    accountId: entry.accountId ?? "",
    paymentMethod: entry.paymentMethod ?? "",
    notes: "",
  });
  const [errors, setErrors] = useState({});
  const [pending, setPending] = useState(false);
  const [requestKey] = useState(newKey);
  const cash = round2((parseDecimal(v.amount) ?? 0) + (parseDecimal(v.interest) ?? 0) + (parseDecimal(v.fine) ?? 0) - (parseDecimal(v.discount) ?? 0));
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));

  async function submit(e) {
    e.preventDefault();
    setPending(true);
    try {
      const res = await api("/api/finance?action=settle", { body: { ...v, entryId: entry.id, requestKey } });
      toast({ message: res.message });
      onDone();
    } catch (err) {
      setErrors(err.fields ?? {});
      toast({ message: err.message, severity: "error" });
      setPending(false);
    }
  }

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <form onSubmit={submit} noValidate>
        <DialogTitle>{entry.kind === "despesa" ? "Registrar pagamento" : "Registrar recebimento"}</DialogTitle>
        <DialogContent>
          <Typography color="text.secondary" sx={{ mb: 2 }}>
            {entry.description} · em aberto {formatMoney(entry.remaining)}
          </Typography>
          <FieldGrid>
            <DateField label="Data" required value={v.paidAt} onChange={set("paidAt")} error={errors.paidAt} />
            <MoneyField label="Valor baixado" required value={v.amount} onChange={set("amount")} error={errors.amount} helperText="Menor que o total = pagamento parcial" />
            <MoneyField label="Juros" value={v.interest} onChange={set("interest")} />
            <MoneyField label="Multa" value={v.fine} onChange={set("fine")} />
            <MoneyField label="Desconto" value={v.discount} onChange={set("discount")} />
            <TextField select label="Conta" value={v.accountId} onChange={set("accountId")}>
              <MenuItem value="">
                <em>Caixa (padrão)</em>
              </MenuItem>
              {(options?.accounts ?? []).filter((a) => a.isActive).map((a) => (
                <MenuItem key={a.id} value={a.id}>
                  {a.name}
                </MenuItem>
              ))}
            </TextField>
            <TextField select label="Forma" value={v.paymentMethod} onChange={set("paymentMethod")}>
              <MenuItem value="">
                <em>—</em>
              </MenuItem>
              {Object.entries(PAYMENT_METHODS).map(([k, l]) => (
                <MenuItem key={k} value={k}>
                  {l}
                </MenuItem>
              ))}
            </TextField>
            <TextField label="Observação" value={v.notes} onChange={set("notes")} />
          </FieldGrid>
          <Alert severity="info" sx={{ mt: 2 }}>
            {entry.kind === "despesa" ? "Sai da conta" : "Entra na conta"}: <strong>{formatMoney(cash)}</strong>. Juros, multa e desconto vão para o resultado financeiro da DRE.
          </Alert>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={onClose}>Cancelar</Button>
          <SubmitButton loading={pending}>Confirmar</SubmitButton>
        </DialogActions>
      </form>
    </Dialog>
  );
}

/* ================================================================== */
/* Detalhe                                                             */
/* ================================================================== */

const HISTORY_LABELS = {
  create: "Criado",
  update: "Editado",
  settle: "Baixa registrada",
  reverse_settlement: "Baixa estornada",
  cancel: "Cancelado",
  schedule: "Marcado como agendado",
  unschedule: "Agendamento removido",
  attach: "Documento anexado",
  detach: "Documento removido",
  daily_revenue: "Faturamento registrado",
};

function EntryDetail() {
  const { id } = useParams();
  const { me } = useSession();
  const navigate = useNavigate();
  const { data, error, reload } = useApi(`/api/finance?action=entry&id=${id}`);
  const { run, pending } = useAction();
  const [settle, setSettle] = useState(false);
  const [cancel, setCancel] = useState(false);
  const [cancelScope, setCancelScope] = useState("this");
  const [reverse, setReverse] = useState(null);
  const [reason, setReason] = useState("");
  if (error) return <Alert severity="error">{error.message}</Alert>;
  if (!data) return <Loading />;
  const e = data.entry;
  const canEdit = can(me.role, "financeiro", "write");
  const open = !["pago", "cancelado"].includes(e.status);

  return (
    <>
      <PageHeader
        title={`${e.description}${e.installmentCount ? ` (${e.installmentNumber}/${e.installmentCount})` : ""}`}
        subtitle={`${kindLabel(e.kind)} · ${[e.supplierName, e.categoryName].filter(Boolean).join(" · ") || "sem categoria"}`}
        actions={
          <>
          <TaskButton entity="entry" entityId={id} label={e.description} category="financeiro" />
          {canEdit &&
          e.status !== "cancelado" && (
            <>
              {open && (
                <Button variant="contained" startIcon={<PaymentsRounded />} onClick={() => setSettle(true)}>
                  {e.kind === "despesa" ? "Pagar" : "Receber"}
                </Button>
              )}
              <Button variant="outlined" startIcon={<EditRounded />} component={Link} to={`/financeiro/${id}/editar`}>
                Editar
              </Button>
            </>
          )}
          </>
        }
      />
      <Stack spacing={2}>
        <StatGrid>
          <Stat label="Valor" value={formatMoney(e.amount)} />
          <Stat label={e.kind === "despesa" ? "Pago" : "Recebido"} value={formatMoney(e.paid)} tone={e.paid > 0 ? "success" : undefined} />
          <Stat label="Em aberto" value={formatMoney(e.remaining)} tone={e.status === "atrasado" ? "error" : undefined} />
          <Card sx={{ p: 2.25, display: "flex", flexDirection: "column", gap: 1 }}>
            <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 600 }}>
              Situação
            </Typography>
            <Box>
              <StatusChip status={e.status} map={ENTRY_STATUS} />
            </Box>
          </Card>
        </StatGrid>
        <Section title="Dados">
          <InfoGrid
            items={[
              { label: "Vencimento", value: formatDate(e.dueDate) },
              { label: "Competência", value: formatDate(e.competenceDate) },
              { label: "Conta", value: e.accountName },
              { label: "Forma", value: PAYMENT_METHODS[e.paymentMethod] },
              { label: "Documento", value: e.documentNumber },
              { label: "Fornecedor", value: e.supplierId ? <Link to={`/fornecedores/${e.supplierId}`}>{e.supplierName}</Link> : null },
              { label: "Compra", value: e.purchaseId ? <Link to={`/compras/${e.purchaseId}`}>Pedido #{e.purchaseNumber}</Link> : null },
              { label: "Observações", value: e.notes, wide: true },
            ]}
          />
          {canEdit && e.kind === "despesa" && open && (
            <FormControlLabel
              sx={{ mt: 2 }}
              control={<Switch checked={e.scheduled} disabled={pending} onChange={(ev) => run("/api/finance?action=entry-schedule", { id, scheduled: ev.target.checked }, { onDone: reload })} />}
              label="Agendado no banco"
            />
          )}
        </Section>

        <Section title="Baixas">
          {data.settlements.length === 0 ? (
            <Typography color="text.secondary">Nenhum pagamento registrado.</Typography>
          ) : (
            <Stack divider={<Divider />}>
              {data.settlements.map((s) => (
                <Stack key={s.id} direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ py: 1.25, alignItems: { sm: "center" }, opacity: s.reversed_at ? 0.6 : 1 }}>
                  <Box sx={{ flex: 1 }}>
                    <Typography sx={{ fontWeight: 600, textDecoration: s.reversed_at ? "line-through" : undefined }}>
                      {formatDate(s.paid_at)} · {formatMoney(s.amount)}
                      {s.interest + s.fine > 0 ? ` + ${formatMoney(s.interest + s.fine)} juros/multa` : ""}
                      {s.discount > 0 ? ` − ${formatMoney(s.discount)} desconto` : ""}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      {[s.account_name, PAYMENT_METHODS[s.payment_method], s.user_name && `por ${s.user_name}`].filter(Boolean).join(" · ")}
                      {s.reversed_at && ` · estornada por ${s.reversed_by_name ?? "—"}: ${s.reverse_reason}`}
                    </Typography>
                  </Box>
                  {canEdit && !s.reversed_at && (
                    <Button size="small" color="error" onClick={() => setReverse(s)}>
                      Estornar
                    </Button>
                  )}
                </Stack>
              ))}
            </Stack>
          )}
        </Section>

        {data.installments.length > 1 && (
          <Section title={e.purchaseId ? "Parcelas da compra" : "Parcelas"} noPadding>
            <Stack divider={<Divider />}>
              {data.installments.map((p) => (
                <Stack
                  key={p.id}
                  component={Link}
                  to={`/financeiro/${p.id}`}
                  direction="row"
                  spacing={2}
                  sx={{ px: 2.5, py: 1.25, alignItems: "center", color: "inherit", textDecoration: "none", bgcolor: p.id === id ? "action.selected" : undefined }}
                >
                  <Typography sx={{ width: 48, fontWeight: 600 }}>
                    {p.installmentNumber}/{p.installmentCount}
                  </Typography>
                  <Typography sx={{ flex: 1 }}>{formatDate(p.dueDate)}</Typography>
                  <Money value={p.amount} />
                  <StatusChip status={p.status} map={ENTRY_STATUS} />
                </Stack>
              ))}
            </Stack>
          </Section>
        )}

        {data.recurrence && (
          <Section title="Recorrência">
            <Typography>
              {RECURRENCE_FREQUENCIES[data.recurrence.frequency]}
              {data.recurrence.frequency === "dias" ? ` (${data.recurrence.intervalDays} dias)` : ""} desde {formatDate(data.recurrence.startDate)}
              {data.recurrence.endDate ? ` até ${formatDate(data.recurrence.endDate)}` : ""}
              {data.recurrence.maxOccurrences ? ` · ${data.recurrence.maxOccurrences} vezes` : ""}
              {!data.recurrence.isActive && " · encerrada"}
            </Typography>
            {data.recurrence.variableAmount && (
              <Typography variant="body2" color="text.secondary">
                Valor variável: confira o valor de cada mês antes de pagar.
              </Typography>
            )}
          </Section>
        )}

        <Section title="Documentos">
          <Attachments entity="entry" entityId={id} items={data.attachments} onChange={reload} canEdit={canEdit} />
        </Section>

        <NotesPanel entity="entry" id={id} />

        <Section title="Histórico">
          <Stack spacing={1}>
            {data.history.map((h, i) => (
              <Typography key={i} variant="body2">
                <strong>{HISTORY_LABELS[h.action] ?? h.action}</strong> · {h.name ?? "sistema"} · {formatDateTime(h.created_at)}
              </Typography>
            ))}
          </Stack>
        </Section>

        {canEdit && e.status !== "cancelado" && e.paid === 0 && !e.purchaseId && (
          <Box>
            <Button color="error" onClick={() => setCancel(true)}>
              Cancelar lançamento
            </Button>
          </Box>
        )}
      </Stack>

      {settle && (
        <SettleDialog
          entry={e}
          onClose={() => setSettle(false)}
          onDone={() => {
            setSettle(false);
            reload();
          }}
        />
      )}
      <ConfirmDialog
        open={cancel}
        title="Cancelar lançamento?"
        description="O lançamento fica no histórico como cancelado e sai dos totais e da DRE."
        confirmLabel="Cancelar lançamento"
        color="error"
        loading={pending}
        onClose={() => setCancel(false)}
        onConfirm={() =>
          run("/api/finance?action=entry-cancel", { id, scope: cancelScope }, { onDone: () => { setCancel(false); reload(); } }).catch(() => {})
        }
      >
        {e.recurrenceId && (
          <RadioGroup value={cancelScope} onChange={(ev) => setCancelScope(ev.target.value)} sx={{ mt: 2 }}>
            <FormControlLabel value="this" control={<Radio />} label="Só este" />
            <FormControlLabel value="future" control={<Radio />} label="Este e os próximos (encerra a recorrência)" />
          </RadioGroup>
        )}
      </ConfirmDialog>
      <ConfirmDialog
        open={Boolean(reverse)}
        title="Estornar baixa?"
        description="A baixa continua no histórico marcada como estornada, e o valor volta a ficar em aberto."
        confirmLabel="Estornar"
        color="error"
        loading={pending}
        onClose={() => setReverse(null)}
        onConfirm={() =>
          run("/api/finance?action=settlement-reverse", { id: reverse.id, reason }, { onDone: () => { setReverse(null); setReason(""); reload(); } }).catch(() => {})
        }
      >
        <TextField label="Motivo" required value={reason} onChange={(ev) => setReason(ev.target.value)} sx={{ mt: 2 }} />
      </ConfirmDialog>
    </>
  );
}

/* ================================================================== */
/* Faturamento do dia                                                  */
/* ================================================================== */

export function DailyRevenueDialog({ onClose, onDone }) {
  const { me } = useSession();
  const options = useOptions();
  const toast = useToast();
  const revenueCats = categoryOptions(options, "receita").filter((c) => c.dreLine === "receita_bruta");
  const feeCats = categoryOptions(options, "despesa");
  const [v, setV] = useState({
    date: me.today,
    amount: "",
    channel: "",
    categoryId: revenueCats[0]?.id ?? "",
    accountId: "",
    paymentMethod: "",
    fees: "",
    feeCategoryId: feeCats.find((c) => c.dreLine === "despesas_variaveis")?.id ?? "",
    received: true,
    dueDate: me.today,
  });
  const [errors, setErrors] = useState({});
  const [pending, setPending] = useState(false);
  const [requestKey] = useState(newKey);
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e?.target ? (e.target.type === "checkbox" ? e.target.checked : e.target.value) : e }));
  const fillDemo = () => {
    const card = Math.random() < 0.6;
    setV((x) => ({
      ...x,
      amount: demoMoney(2500, 9800),
      channel: demoPick(["Salão", "Delivery", "iFood", "Evento"]),
      accountId: demoPick((options?.accounts ?? []).filter((a) => a.isActive))?.id ?? x.accountId,
      paymentMethod: card ? "cartao_credito" : "pix",
      fees: card ? demoMoney(60, 280) : "",
    }));
    setErrors({});
  };
  async function submit(e) {
    e.preventDefault();
    setPending(true);
    try {
      const res = await api("/api/finance?action=daily-revenue", { body: { ...v, requestKey } });
      toast({ message: res.message });
      onDone();
    } catch (err) {
      setErrors(err.fields ?? {});
      toast({ message: err.message, severity: "error" });
      setPending(false);
    }
  }
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <form onSubmit={submit} noValidate>
        <DialogTitle>Faturamento do dia</DialogTitle>
        <DialogContent>
          <DemoFill onFill={fillDemo} sx={{ mb: 1 }} />
          <Typography color="text.secondary" sx={{ mb: 2 }}>
            Lance o total vendido no dia (ou por canal: salão, delivery). Taxas de cartão e plataformas entram como despesa variável.
          </Typography>
          <FieldGrid>
            <DateField label="Dia" required value={v.date} onChange={set("date")} error={errors.date} />
            <MoneyField label="Faturamento bruto" required autoFocus value={v.amount} onChange={set("amount")} error={errors.amount} />
            <TextField select label="Categoria" required value={v.categoryId} onChange={set("categoryId")} error={Boolean(errors.categoryId)} helperText={errors.categoryId}>
              {revenueCats.map((c) => (
                <MenuItem key={c.id} value={c.id} sx={{ pl: 2 + c.depth * 2 }}>
                  {c.label}
                </MenuItem>
              ))}
            </TextField>
            <TextField label="Canal (opcional)" placeholder="Salão, iFood, evento…" value={v.channel} onChange={set("channel")} />
            <MoneyField label="Taxas de cartão / plataformas" value={v.fees} onChange={set("fees")} />
            {parseDecimal(v.fees) > 0 && (
              <TextField select label="Categoria das taxas" value={v.feeCategoryId} onChange={set("feeCategoryId")} error={Boolean(errors.feeCategoryId)} helperText={errors.feeCategoryId}>
                {feeCats.map((c) => (
                  <MenuItem key={c.id} value={c.id} sx={{ pl: 2 + c.depth * 2 }}>
                    {c.label}
                  </MenuItem>
                ))}
              </TextField>
            )}
            <TextField select label="Conta" value={v.accountId} onChange={set("accountId")}>
              <MenuItem value="">
                <em>Caixa (padrão)</em>
              </MenuItem>
              {(options?.accounts ?? []).filter((a) => a.isActive).map((a) => (
                <MenuItem key={a.id} value={a.id}>
                  {a.name}
                </MenuItem>
              ))}
            </TextField>
          </FieldGrid>
          <FormControlLabel sx={{ mt: 1.5 }} control={<Switch checked={v.received} onChange={set("received")} />} label="Já recebido (dinheiro, PIX, débito)" />
          {!v.received && (
            <Box sx={{ mt: 1.5, maxWidth: 260 }}>
              <DateField label="Previsão de recebimento" value={v.dueDate} onChange={set("dueDate")} error={errors.dueDate} />
            </Box>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={onClose}>Cancelar</Button>
          <SubmitButton loading={pending}>Registrar</SubmitButton>
        </DialogActions>
      </form>
    </Dialog>
  );
}

/* ================================================================== */
/* Fluxo de caixa                                                      */
/* ================================================================== */

const axisMoney = (v) => (Math.abs(v) >= 1000 ? `${Math.round(v / 1000)}k` : String(Math.round(v)));

function CashflowTab({ today }) {
  const options = useOptions();
  const [period, setPeriod] = useState({ preset: "mes", ...periodPreset("mes", today) });
  const [account, setAccount] = useState("");
  const { data, error } = useApi(`/api/finance?action=cashflow&de=${period.from}&ate=${period.to}&conta=${account}`);
  const chart = useMemo(
    () =>
      (data?.days ?? []).map((d) => ({
        label: `${d.date.slice(8, 10)}/${d.date.slice(5, 7)}`,
        Entradas: d.date <= today ? d.inflow : d.projIn,
        Saídas: -(d.date <= today ? d.outflow : d.projOut),
        Realizado: d.balance,
        Projetado: d.projBalance,
      })),
    [data, today],
  );
  return (
    <Stack spacing={2}>
      <Card sx={{ p: 2 }}>
        <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} sx={{ alignItems: { md: "center" } }}>
          <PeriodFilter value={period} onChange={setPeriod} today={today} />
          <TextField select size="small" label="Conta" value={account} onChange={(e) => setAccount(e.target.value)} sx={{ width: { xs: "100%", md: 240 } }}>
            <MenuItem value="">Todas as contas</MenuItem>
            {(options?.accounts ?? []).map((a) => (
              <MenuItem key={a.id} value={a.id}>
                {a.name}
              </MenuItem>
            ))}
          </TextField>
        </Stack>
      </Card>
      {error && <Alert severity="error">{error.message}</Alert>}
      {!data ? (
        <Loading />
      ) : (
        <>
          <StatGrid>
            <Stat label="Saldo inicial" value={formatMoney(data.opening)} hint={formatDate(data.from)} />
            <Stat label="Entradas realizadas" value={formatMoney(data.totals.inflow)} tone="success" />
            <Stat label="Saídas realizadas" value={formatMoney(data.totals.outflow)} tone="error" />
            <Stat label="Saldo realizado" value={formatMoney(data.closingRealized)} hint={`até ${formatDate(data.to < today ? data.to : today)}`} />
            {data.closingProjected !== null && <Stat label="Saldo projetado" value={formatMoney(data.closingProjected)} hint={`em ${formatDate(data.to)}, com o que vence`} tone={data.closingProjected < 0 ? "error" : undefined} />}
          </StatGrid>
          <Card sx={{ p: { xs: 1, sm: 2 }, height: 340 }}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chart} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--mui-palette-divider)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} interval="preserveStartEnd" minTickGap={16} />
                <YAxis tickFormatter={axisMoney} tick={{ fontSize: 11 }} width={44} />
                <Tooltip formatter={(v) => (v === null || v === undefined ? "—" : formatMoney(Math.abs(v)))} />
                <Legend />
                <Bar dataKey="Entradas" fill="#2e7d5b" radius={[3, 3, 0, 0]} maxBarSize={18} />
                <Bar dataKey="Saídas" fill="#c0504d" radius={[0, 0, 3, 3]} maxBarSize={18} />
                <Line dataKey="Realizado" stroke="var(--mui-palette-primary-main)" strokeWidth={2.5} dot={false} connectNulls={false} />
                <Line dataKey="Projetado" stroke="var(--mui-palette-primary-main)" strokeDasharray="6 4" strokeWidth={2} dot={false} connectNulls={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </Card>
          <Typography variant="body2" color="text.secondary">
            Realizado: pela data de pagamento/recebimento. Projetado: a partir de hoje, pelo vencimento do que está em aberto (o que está atrasado entra hoje).
          </Typography>
          <DataTable
            dense
            rows={data.days.filter((d) => d.inflow || d.outflow || d.projIn || d.projOut)}
            getKey={(r) => r.date}
            columns={[
              { key: "date", label: "Dia", render: (r) => formatDate(r.date) },
              { key: "inflow", label: "Entradas", align: "right", render: (r) => <Money value={r.date <= today ? r.inflow : r.projIn} color={r.date > today ? "text.secondary" : undefined} /> },
              { key: "outflow", label: "Saídas", align: "right", render: (r) => <Money value={r.date <= today ? r.outflow : r.projOut} color={r.date > today ? "text.secondary" : undefined} /> },
              { key: "balance", label: "Saldo", align: "right", render: (r) => <Money value={r.balance ?? r.projBalance} strong /> },
              { key: "kind", label: "", render: (r) => (r.date > today ? <Chip size="small" variant="outlined" label="Projetado" /> : r.date === today ? <Chip size="small" label="Hoje" /> : null) },
            ]}
            mobile={(r) => (
              <MobileRow
                title={formatDate(r.date)}
                subtitle={`+${formatMoney(r.date <= today ? r.inflow : r.projIn)} · −${formatMoney(r.date <= today ? r.outflow : r.projOut)}${r.date > today ? " · projetado" : ""}`}
                right={<Money value={r.balance ?? r.projBalance} strong />}
              />
            )}
            empty={<EmptyState title="Sem movimento no período" />}
          />
        </>
      )}
    </Stack>
  );
}

/* ================================================================== */
/* Recorrências e contas                                               */
/* ================================================================== */

function RecurrencesTab({ canEdit }) {
  const { data, error, reload } = useApi("/api/finance?action=recurrences");
  const { run, pending } = useAction();
  const [stop, setStop] = useState(null);
  if (error) return <Alert severity="error">{error.message}</Alert>;
  if (!data) return <Loading />;
  return (
    <>
      <DataTable
        rows={data.recurrences}
        empty={<EmptyState icon={<EventRepeatRounded />} title="Nenhuma recorrência" description="Aluguel, folha, internet: lance uma vez como recorrente e o sistema cria os próximos." />}
        columns={[
          { key: "description", label: "Descrição", render: (r) => <Typography sx={{ fontWeight: 600 }}>{r.description}</Typography> },
          { key: "kind", label: "Tipo", render: (r) => kindLabel(r.kind) },
          { key: "frequency", label: "Frequência", render: (r) => (r.frequency === "dias" ? `A cada ${r.interval_days} dias` : RECURRENCE_FREQUENCIES[r.frequency]) },
          { key: "amount", label: "Valor", align: "right", render: (r) => <>{r.variable_amount ? "≈ " : ""}<Money value={r.amount} /></> },
          { key: "next_due", label: "Próximo em aberto", render: (r) => formatDate(r.next_due) || "—" },
          { key: "status", label: "", render: (r) => (r.is_active ? <Chip size="small" color="success" label="Ativa" /> : <Chip size="small" variant="outlined" label="Encerrada" />) },
          { key: "actions", label: "", align: "right", render: (r) => canEdit && r.is_active && <Button size="small" color="error" onClick={(e) => { e.stopPropagation(); setStop(r); }}>Encerrar</Button> },
        ]}
        mobile={(r) => (
          <MobileRow
            title={r.description}
            subtitle={`${r.frequency === "dias" ? `A cada ${r.interval_days} dias` : RECURRENCE_FREQUENCIES[r.frequency]} · próximo ${formatDate(r.next_due) || "—"}`}
            right={<Money value={r.amount} strong />}
            chip={!r.is_active && <Chip size="small" variant="outlined" label="Encerrada" />}
          />
        )}
      />
      <ConfirmDialog
        open={Boolean(stop)}
        title={`Encerrar "${stop?.description}"?`}
        description="Os lançamentos futuros que ainda estão em aberto serão cancelados. O que já foi pago fica como está."
        confirmLabel="Encerrar"
        color="error"
        loading={pending}
        onClose={() => setStop(null)}
        onConfirm={() => run("/api/finance?action=recurrence-stop", { id: stop.id }, { onDone: () => { setStop(null); reload(); } }).catch(() => {})}
      />
    </>
  );
}

function AccountDialog({ initial, onClose, onDone }) {
  const [v, setV] = useState({
    name: initial?.name ?? "",
    kind: initial?.kind ?? "banco",
    openingBalance: initial ? moneyInput(Math.abs(initial.opening_balance)) : "",
    negative: initial ? initial.opening_balance < 0 : false,
    openingDate: initial?.opening_date && initial.opening_date !== "2000-01-01" ? initial.opening_date : "",
    isActive: initial?.is_active ?? true,
  });
  const [errors, setErrors] = useState({});
  const { run, pending } = useAction();
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e?.target ? (e.target.type === "checkbox" ? e.target.checked : e.target.value) : e }));
  const fillDemo = () => {
    setV((x) => ({ ...x, name: demoPick(["Itaú empresa", "Caixa da loja", "Maquininha Stone", "Nubank PJ", "Cofre do bar"]), kind: demoPick(["banco", "caixa", "cartao"]), openingBalance: demoMoney(500, 15000), negative: false, openingDate: demoDate(-demoInt(5, 60)) }));
    setErrors({});
  };
  async function submit(e) {
    e.preventDefault();
    const amount = parseDecimal(v.openingBalance) ?? 0;
    try {
      await run(
        "/api/finance?action=account-save",
        { id: initial?.id, name: v.name, kind: v.kind, openingBalance: v.negative ? -amount : amount, openingDate: v.openingDate || "2000-01-01", isActive: v.isActive },
        { onDone },
      );
    } catch (err) {
      setErrors(err.fields ?? {});
    }
  }
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <form onSubmit={submit} noValidate>
        <DialogTitle>{initial ? "Editar conta" : "Nova conta"}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {!initial && <DemoFill onFill={fillDemo} sx={{ mt: -1 }} />}
            <TextField label="Nome" required autoFocus value={v.name} onChange={set("name")} error={Boolean(errors.name)} helperText={errors.name ?? "Ex.: Itaú, Caixa da loja, Maquininha"} />
            <TextField select label="Tipo" value={v.kind} onChange={set("kind")}>
              {Object.entries(ACCOUNT_KINDS).map(([k, l]) => (
                <MenuItem key={k} value={k}>
                  {l}
                </MenuItem>
              ))}
            </TextField>
            <MoneyField label="Saldo inicial" value={v.openingBalance} onChange={set("openingBalance")} />
            <FormControlLabel control={<Switch checked={v.negative} onChange={set("negative")} />} label="Saldo inicial negativo" />
            <DateField label="Data do saldo inicial" value={v.openingDate} onChange={set("openingDate")} helperText="Pagamentos a partir desta data entram no saldo" />
            {initial && <FormControlLabel control={<Switch checked={v.isActive} onChange={set("isActive")} />} label="Conta ativa" />}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={onClose}>Cancelar</Button>
          <SubmitButton loading={pending}>Salvar</SubmitButton>
        </DialogActions>
      </form>
    </Dialog>
  );
}

function AccountsTab({ canEdit }) {
  const { data, error, reload } = useApi("/api/finance?action=accounts");
  const [dialog, setDialog] = useState(null);
  if (error) return <Alert severity="error">{error.message}</Alert>;
  if (!data) return <Loading />;
  return (
    <Stack spacing={2}>
      {canEdit && (
        <Box>
          <Button variant="outlined" startIcon={<AddRounded />} onClick={() => setDialog({})}>
            Nova conta
          </Button>
        </Box>
      )}
      <DataTable
        rows={data.accounts}
        onRowClick={canEdit ? (r) => setDialog({ initial: r }) : undefined}
        columns={[
          { key: "name", label: "Conta", render: (r) => <Typography sx={{ fontWeight: 600 }}>{r.name}</Typography> },
          { key: "kind", label: "Tipo", render: (r) => ACCOUNT_KINDS[r.kind] },
          { key: "opening_balance", label: "Saldo inicial", align: "right", render: (r) => <Money value={r.opening_balance} /> },
          { key: "balance", label: "Saldo hoje", align: "right", render: (r) => <Money value={r.balance} strong color={r.balance < 0 ? "error.main" : undefined} /> },
          { key: "is_active", label: "", render: (r) => !r.is_active && <Chip size="small" variant="outlined" label="Inativa" /> },
        ]}
        mobile={(r) => <MobileRow title={r.name} subtitle={ACCOUNT_KINDS[r.kind]} right={<Money value={r.balance} strong />} />}
      />
      <Typography variant="body2" color="text.secondary">
        O saldo é calculado pelos pagamentos e recebimentos registrados. Nenhuma transferência ou PIX real é feito pelo sistema.
      </Typography>
      {dialog && (
        <AccountDialog
          initial={dialog.initial}
          onClose={() => setDialog(null)}
          onDone={() => {
            setDialog(null);
            reload();
            reloadOptions();
          }}
        />
      )}
    </Stack>
  );
}

/* ================================================================== */
/* Página                                                              */
/* ================================================================== */

function FinanceHome() {
  const { me } = useSession();
  const navigate = useNavigate();
  const [tab, setTab] = useTab("lancamentos");
  const [revenue, setRevenue] = useState(false);
  const [version, setVersion] = useState(0);
  const summary = useApi(`/api/finance?action=summary&v=${version}`);
  const canEdit = can(me.role, "financeiro", "write");
  const s = summary.data;
  return (
    <>
      <PageHeader
        title="Financeiro"
        subtitle="Contas a pagar e receber, faturamento, recorrências e fluxo de caixa."
        actions={
          canEdit && (
            <>
              <Button variant="contained" startIcon={<AddRounded />} component={Link} to="/financeiro/novo?tipo=despesa">
                Despesa
              </Button>
              <Button variant="outlined" startIcon={<AddRounded />} component={Link} to="/financeiro/novo?tipo=receita">
                Receita
              </Button>
              <PhotoEntryButton onConfirm={({ kind, prefill, file }) => navigate(`/financeiro/novo?tipo=${kind}`, { state: { prefill, file } })} />
              <Button variant="outlined" startIcon={<PointOfSaleRounded />} onClick={() => setRevenue(true)}>
                Faturamento do dia
              </Button>
            </>
          )
        }
      />
      {s && (
        <Box sx={{ mb: 2 }}>
          <StatGrid>
            <Stat label="Saldo em contas" value={formatMoney(s.saldo)} tone={s.saldo < 0 ? "error" : undefined} />
            <Stat label="A pagar (em aberto)" value={formatMoney(s.aPagar)} hint={`${formatMoney(s.semana)} nos próximos 7 dias`} />
            <Stat label="Atrasado" value={formatMoney(s.atrasado)} tone={s.atrasado > 0 ? "error" : undefined} />
            <Stat label="A receber" value={formatMoney(s.aReceber)} tone="success" />
          </StatGrid>
        </Box>
      )}
      <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" allowScrollButtonsMobile sx={{ mb: 2, borderBottom: 1, borderColor: "divider" }}>
        <Tab value="lancamentos" label="Lançamentos" />
        <Tab value="fluxo" label="Fluxo de caixa" />
        <Tab value="recorrencias" label="Recorrências" />
        <Tab value="contas" label="Contas" />
      </Tabs>
      {tab === "lancamentos" && <EntriesTab key={version} today={me.today} canEdit={canEdit} />}
      {tab === "fluxo" && <CashflowTab today={me.today} />}
      {tab === "recorrencias" && <RecurrencesTab canEdit={canEdit} />}
      {tab === "contas" && <AccountsTab canEdit={canEdit} />}
      {revenue && (
        <DailyRevenueDialog
          onClose={() => setRevenue(false)}
          onDone={() => {
            setRevenue(false);
            setVersion((x) => x + 1);
          }}
        />
      )}
    </>
  );
}

export function Finance() {
  const { me } = useSession();
  if (!can(me.role, "financeiro")) return <NoAccess />;
  const canEdit = can(me.role, "financeiro", "write");
  return (
    <Routes>
      <Route index element={<FinanceHome />} />
      <Route path="novo" element={canEdit ? <EntryForm /> : <NoAccess />} />
      <Route path=":id" element={<EntryDetail />} />
      <Route path=":id/editar" element={canEdit ? <EditEntry /> : <NoAccess />} />
    </Routes>
  );
}
