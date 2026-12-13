// Produtos: lista, cadastro (códigos de barras, fornecedores, unidades) e página do produto.
import AddRounded from "@mui/icons-material/AddRounded";
import AutoAwesomeRounded from "@mui/icons-material/AutoAwesomeRounded";
import FileUploadOutlined from "@mui/icons-material/FileUploadOutlined";
import PhotoCameraRounded from "@mui/icons-material/PhotoCameraRounded";
import QrCodeScannerRounded from "@mui/icons-material/QrCodeScannerRounded";
import CallMadeRounded from "@mui/icons-material/CallMadeRounded";
import CallReceivedRounded from "@mui/icons-material/CallReceivedRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import EditRounded from "@mui/icons-material/EditRounded";
import Inventory2Rounded from "@mui/icons-material/Inventory2Rounded";
import QrCode2Rounded from "@mui/icons-material/QrCode2Rounded";
import SearchRounded from "@mui/icons-material/SearchRounded";
import Alert from "@mui/material/Alert";
import Avatar from "@mui/material/Avatar";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import Chip from "@mui/material/Chip";
import FormControlLabel from "@mui/material/FormControlLabel";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useEffect, useRef, useState } from "react";
import { Link, Route, Routes, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { aiRead, BarcodeDialog, ReadingDialog, useAiStatus } from "./AiRead";
import { Labels } from "./Labels";
import { RegistryImport } from "./RegistryImport";
import { NotesPanel } from "./Notes";
import { api } from "./api";
import { useSession } from "./App";
import { can, formatDate, formatDateTime, formatMoney, formatNcm, formatNumber, moneyInput, MOVEMENT_TYPES, PRODUCT_TYPES, UNITS } from "./shared";
import { MovementDialog, ReverseMovementDialog } from "./Stock";
import {
  categoryOptions,
  DataTable,
  DemoFill,
  demoInt,
  demoMoney,
  demoPick,
  EmptyState,
  FieldGrid,
  FormSection,
  ImageUpload,
  InfoGrid,
  Loading,
  MobileRow,
  Money,
  MoneyField,
  NoAccess,
  PageHeader,
  QtyField,
  qtyInput,
  reloadOptions,
  Section,
  shrink,
  Stat,
  StatGrid,
  SubmitButton,
  useApi,
  useOptions,
  useTab,
  useToast,
} from "./ui";

export function StockFlags({ p }) {
  return (
    <Stack direction="row" spacing={0.5} sx={{ flexWrap: "wrap", gap: 0.5 }}>
      {p.out && <Chip size="small" color="error" label="Sem estoque" />}
      {!p.out && p.low && <Chip size="small" color="warning" label="Abaixo do mínimo" />}
      {p.expiring && <Chip size="small" color="secondary" label="Vence em breve" />}
    </Stack>
  );
}

function ProductList() {
  const { me } = useSession();
  const navigate = useNavigate();
  const options = useOptions();
  const [params] = useSearchParams();
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [type, setType] = useState("");
  const [alert, setAlert] = useState(params.get("alerta") ?? "");
  const [status, setStatus] = useState("ativo");
  const { data, error } = useApi(`/api/catalog?action=products&${new URLSearchParams({ q, categoria: category, tipo: type, alerta: alert, status })}`);
  const canEdit = can(me.role, "produtos", "write");
  const [scan, setScan] = useState(false);
  const toast = useToast();
  // Código lido: abre o produto se já existe; senão, vai para o cadastro com o código e a busca nas bases públicas.
  async function onCode(code) {
    try {
      const g = await api(`/api/catalog?action=gtin&code=${encodeURIComponent(code)}`);
      setScan(false);
      if (g.source === "cadastro") return navigate(`/produtos/${g.productId}`);
      if (!canEdit) return toast({ message: `O código ${code} não está cadastrado.`, severity: "info" });
      navigate(`/produtos/novo?${new URLSearchParams({ codigo: code, ...(g.found ? { nome: g.name ?? "", marca: g.brand ?? "" } : {}) })}`);
    } catch (e) {
      toast({ message: e.message, severity: "error" });
    }
  }
  return (
    <>
      <BarcodeDialog open={scan} onClose={() => setScan(false)} onCode={onCode} title="Ler código do produto" />
      <PageHeader
        title="Produtos"
        subtitle="Produtos de revenda, insumos e materiais de consumo, com códigos, fornecedores e custos."
        actions={
          <>
            <Button variant="outlined" startIcon={<QrCode2Rounded />} component={Link} to="/produtos/etiquetas">
              Etiquetas
            </Button>
            {canEdit && (
              <Button variant="outlined" startIcon={<FileUploadOutlined />} component={Link} to="/produtos/importar">
                Importar
              </Button>
            )}
            <Button variant="outlined" startIcon={<QrCodeScannerRounded />} onClick={() => setScan(true)}>
              Ler código
            </Button>
            {canEdit && (
              <Button variant="contained" startIcon={<AddRounded />} component={Link} to="/produtos/novo">
                Novo produto
              </Button>
            )}
          </>
        }
      />
      <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} sx={{ mb: 2 }}>
        <TextField
          size="small"
          placeholder="Nome, SKU, marca ou código de barras"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRounded /></InputAdornment> } }}
        />
        <TextField select size="small" label="Categoria" value={category} onChange={(e) => setCategory(e.target.value)} sx={{ minWidth: 200 }}>
          <MenuItem value="">Todas</MenuItem>
          {categoryOptions(options, "produto").map((c) => (
            <MenuItem key={c.id} value={c.id} sx={{ pl: 2 + c.depth * 2 }}>
              {c.label}
            </MenuItem>
          ))}
        </TextField>
        <TextField select size="small" label="Tipo" value={type} onChange={(e) => setType(e.target.value)} sx={{ minWidth: 170 }}>
          <MenuItem value="">Todos</MenuItem>
          {Object.entries(PRODUCT_TYPES).map(([k, l]) => (
            <MenuItem key={k} value={k}>
              {l}
            </MenuItem>
          ))}
        </TextField>
        <TextField select size="small" label="Alerta" value={alert} onChange={(e) => setAlert(e.target.value)} sx={{ minWidth: 170 }}>
          <MenuItem value="">Todos</MenuItem>
          <MenuItem value="minimo">Abaixo do mínimo</MenuItem>
          <MenuItem value="sem">Sem estoque</MenuItem>
          <MenuItem value="validade">Vencendo em 7 dias</MenuItem>
        </TextField>
        <TextField select size="small" label="Situação" value={status} onChange={(e) => setStatus(e.target.value)} sx={{ minWidth: 130 }}>
          <MenuItem value="ativo">Ativos</MenuItem>
          <MenuItem value="inativo">Inativos</MenuItem>
        </TextField>
      </Stack>
      {error && <Alert severity="error">{error.message}</Alert>}
      {!data ? (
        <Loading />
      ) : (
        <DataTable
          rows={data.products}
          onRowClick={(r) => navigate(`/produtos/${r.id}`)}
          empty={
            <EmptyState
              icon={<Inventory2Rounded />}
              title="Nenhum produto"
              description={q || alert || category ? "Nada encontrado com estes filtros." : "Cadastre o que você compra e vende. O saldo vem das entradas e saídas."}
              action={
                canEdit && (
                  <Button variant="contained" component={Link} to="/produtos/novo">
                    Cadastrar produto
                  </Button>
                )
              }
            />
          }
          columns={[
            {
              key: "name",
              label: "Produto",
              render: (r) => (
                <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
                  <Avatar variant="rounded" src={r.imageUrl ?? undefined} sx={{ width: 36, height: 36, bgcolor: "action.hover", color: "text.secondary" }}>
                    <Inventory2Rounded fontSize="small" />
                  </Avatar>
                  <Box>
                    <Typography sx={{ fontWeight: 600 }}>{r.name}</Typography>
                    <Typography variant="body2" color="text.secondary">
                      {[r.category_name, r.sku].filter(Boolean).join(" · ") || PRODUCT_TYPES[r.type]}
                    </Typography>
                  </Box>
                </Stack>
              ),
            },
            { key: "qty", label: "Saldo", align: "right", render: (r) => <Typography sx={{ fontWeight: 650, color: r.out ? "error.main" : r.low ? "warning.main" : undefined }}>{formatNumber(r.qty)} {r.unit}</Typography> },
            { key: "min_qty", label: "Mínimo", align: "right", render: (r) => (r.min_qty !== null ? `${formatNumber(r.min_qty)} ${r.unit}` : "—") },
            { key: "avg_cost", label: "Custo médio", align: "right", render: (r) => formatMoney(r.avg_cost) },
            { key: "value", label: "Valor em estoque", align: "right", render: (r) => <Money value={r.value} /> },
            { key: "flags", label: "", render: (r) => <StockFlags p={r} /> },
          ]}
          mobile={(r) => (
            <MobileRow
              title={r.name}
              subtitle={r.category_name ?? PRODUCT_TYPES[r.type]}
              right={<Typography sx={{ fontWeight: 700, color: r.out ? "error.main" : r.low ? "warning.main" : undefined }}>{formatNumber(r.qty)} {r.unit}</Typography>}
              below={(r.out || r.low || r.expiring) && <Box sx={{ mt: 0.5 }}><StockFlags p={r} /></Box>}
            />
          )}
        />
      )}
    </>
  );
}

/* ---------- Formulário ---------- */

const DEMO_PRODUCTS = [
  { name: "Camarão cinza limpo", ncm: "03061719", brand: "Pescados do Porto", unit: "kg", purchaseUnit: "cx", factor: 2, cost: [69, 89], sale: null, type: "insumo" },
  { name: "Azeite extra virgem 500 ml", ncm: "15092000", brand: "Gallo", unit: "gf", purchaseUnit: "cx", factor: 6, cost: [28, 36], sale: null, type: "insumo" },
  { name: "Cerveja IPA long neck 355 ml", ncm: "22030000", brand: "Praya", unit: "un", purchaseUnit: "cx", factor: 24, cost: [7, 9], sale: [18, 24], type: "revenda" },
  { name: "Queijo parmesão ralado", ncm: "04062000", brand: "Tirolez", unit: "kg", purchaseUnit: "pct", factor: 1, cost: [62, 78], sale: null, type: "insumo" },
  { name: "Água tônica lata 350 ml", ncm: "22021000", brand: "Schweppes", unit: "un", purchaseUnit: "pct", factor: 12, cost: [3, 4.5], sale: [8, 10], type: "revenda" },
  { name: "Arroz arbóreo 1 kg", ncm: "10063021", brand: "Paganini", unit: "kg", purchaseUnit: "cx", factor: 10, cost: [24, 32], sale: null, type: "insumo" },
  { name: "Guardanapo de papel 24x24", ncm: "48183000", brand: "Snob", unit: "pct", purchaseUnit: "cx", factor: 20, cost: [4, 6], sale: null, type: "consumo" },
];

function ProductForm({ initial }) {
  const navigate = useNavigate();
  const toast = useToast();
  const options = useOptions();
  const [params] = useSearchParams();
  const [v, setV] = useState(() => ({
    name: initial?.name ?? params.get("nome") ?? "",
    type: initial?.type ?? "insumo",
    sku: initial?.sku ?? "",
    categoryId: initial?.categoryId ?? "",
    brand: initial?.brand ?? params.get("marca") ?? "",
    ncm: initial?.ncm ? formatNcm(initial.ncm) : "",
    description: initial?.description ?? "",
    status: initial?.status ?? "ativo",
    unit: initial?.unit ?? "un",
    purchaseUnit: initial?.purchaseUnit ?? "",
    conversionFactor: qtyInput(initial?.conversionFactor ?? 1),
    salePrice: initial?.salePrice !== null && initial?.salePrice !== undefined ? moneyInput(initial.salePrice) : "",
    minQty: qtyInput(initial?.minQty),
    idealQty: qtyInput(initial?.idealQty),
    defaultLocationId: initial?.defaultLocationId ?? "",
    trackBatches: initial?.trackBatches ?? false,
    barcodes: initial?.barcodes?.map((b) => ({ code: b.code, factor: qtyInput(b.factor), label: b.label ?? "" })) ?? (params.get("codigo") ? [{ code: params.get("codigo"), factor: "1", label: "" }] : []),
    suppliers: initial?.suppliers?.map((s) => ({ ...s, lastPrice: s.lastPrice !== null ? moneyInput(s.lastPrice) : "" })) ?? [],
  }));
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);
  const [scan, setScan] = useState(false);
  const [reading, setReading] = useState(false);
  const [photo, setPhoto] = useState(null); // { file, url } da foto lida pela IA: vira a foto do produto ao salvar
  const [aiNote, setAiNote] = useState(null);
  const [existing, setExisting] = useState(null);
  const photoInput = useRef(null);
  const ai = useAiStatus();
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e?.target ? (e.target.type === "checkbox" ? e.target.checked : e.target.value) : e }));
  const err = (k) => ({ error: Boolean(errors[k]), helperText: errors[k] });
  const hasPurchaseUnit = v.purchaseUnit && v.purchaseUnit !== v.unit;

  const fillDemo = () => {
    const d = demoPick(DEMO_PRODUCTS);
    const cats = categoryOptions(options, "produto");
    const locs = (options?.locations ?? []).filter((l) => l.isActive);
    const min = demoInt(2, 10);
    setV((x) => ({
      ...x,
      name: d.name,
      brand: d.brand,
      ncm: formatNcm(d.ncm),
      type: d.type,
      sku: `DEMO-${demoInt(1000, 9999)}`,
      categoryId: demoPick(cats)?.id ?? "",
      description: "Produto de teste criado na conta de demonstração.",
      status: "ativo",
      unit: d.unit,
      purchaseUnit: d.factor > 1 ? d.purchaseUnit : "",
      conversionFactor: String(d.factor),
      salePrice: d.sale ? demoMoney(...d.sale) : "",
      minQty: String(min),
      idealQty: String(min * 3),
      defaultLocationId: demoPick(locs)?.id ?? "",
      trackBatches: d.type === "insumo" && d.unit === "kg",
    }));
    setErrors({});
  };

  async function generate() {
    try {
      const r = await api("/api/catalog?action=barcode-generate", { body: {} });
      setV((x) => ({ ...x, barcodes: [...x.barcodes, { code: r.code, factor: "1", label: "Interno" }] }));
    } catch (e) {
      toast({ message: e.message, severity: "error" });
    }
  }

  async function fillFromCode(code) {
    try {
      const g = await api(`/api/catalog?action=gtin&code=${encodeURIComponent(code)}`);
      if (!g.found) return toast({ message: "Não encontrei este código nas bases públicas. Preencha à mão.", severity: "info" });
      if (g.source === "cadastro") {
        if (!initial?.id) setExisting({ id: g.productId, name: g.name });
        return toast({ message: `Este código já é do produto ${g.name}.`, severity: "warning" });
      }
      setV((x) => ({ ...x, name: x.name || g.name, brand: x.brand || g.brand || "", ncm: x.ncm || (g.ncm ? formatNcm(g.ncm) : "") }));
      toast({ message: `Dados encontrados (${g.source}): ${g.name}` });
    } catch (e) {
      toast({ message: e.message, severity: "error" });
    }
  }

  const addBarcode = (code) =>
    setV((x) => (x.barcodes.some((b) => b.code === code) ? x : { ...x, barcodes: [...x.barcodes.filter((b) => b.code), { code, factor: "1", label: "Unidade" }] }));

  // Leitor de código: coloca o código no cadastro e busca nome e marca nas bases públicas.
  async function onScan(code) {
    setScan(false);
    addBarcode(code);
    if (/^\d{8,14}$/.test(code) && !code.startsWith("2")) await fillFromCode(code);
  }

  // Foto do produto: a IA identifica e preenche o formulário.
  async function readPhoto(file) {
    setReading(true);
    setExisting(null);
    try {
      const r = await aiRead("/api/ai?action=product-read", { file });
      const p = r.product;
      setV((x) => ({
        ...x,
        name: p.name ?? x.name,
        brand: p.brand ?? x.brand,
        ncm: p.ncm ? formatNcm(p.ncm) : x.ncm,
        type: p.type ?? x.type,
        unit: p.unit ?? x.unit,
        purchaseUnit: p.purchaseUnit ?? "",
        conversionFactor: qtyInput(p.conversionFactor ?? 1),
        categoryId: p.categoryId ?? x.categoryId,
        description: p.description ?? x.description,
        barcodes: p.barcode && !x.barcodes.some((b) => b.code === p.barcode) ? [...x.barcodes.filter((b) => b.code), { code: p.barcode, factor: "1", label: "Unidade" }] : x.barcodes,
      }));
      if (photo?.url) URL.revokeObjectURL(photo.url);
      setPhoto({ file, url: URL.createObjectURL(file) });
      setAiNote(
        p.confidence === "baixa"
          ? "A IA identificou o produto com pouca certeza. Confira nome, unidade e categoria."
          : "Preenchido pela IA a partir da foto. Confira antes de salvar; a foto vira a imagem do produto.",
      );
      if (r.existing) setExisting(r.existing);
      setErrors({});
    } catch (e) {
      toast({ message: e.message, severity: "error" });
    } finally {
      setReading(false);
    }
  }

  // Veio da lista com ?codigo=: busca os dados do código uma vez ao abrir.
  const autoLooked = useRef(false);
  useEffect(() => {
    const code = params.get("codigo");
    if (initial?.id || autoLooked.current || !code || params.get("nome")) return;
    autoLooked.current = true;
    if (/^\d{8,14}$/.test(code) && !code.startsWith("2")) fillFromCode(code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function submit(e) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const res = await api("/api/catalog?action=product-save", { body: { ...v, id: initial?.id } });
      toast({ message: res.message });
      if (photo?.file && res.id) {
        try {
          const form = new FormData();
          form.set("file", await shrink(photo.file, 512));
          await api(`/api/catalog?action=product-image&id=${res.id}`, { form });
        } catch {
          /* a foto é um extra: o produto já foi salvo */
        }
      }
      reloadOptions();
      const back = params.get("voltar");
      navigate(back && back.startsWith("/") ? back : `/produtos/${res.id}`, { replace: true });
    } catch (err2) {
      setError(err2.message);
      setErrors(err2.fields ?? {});
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <PageHeader title={initial?.id ? `Editar ${initial.name}` : "Novo produto"} subtitle="O saldo não é digitado aqui: vem das compras, entradas, saídas e inventários." />
      <Stack spacing={2}>
        {error && <Alert severity="error">{error}</Alert>}
        {!initial?.id && <DemoFill onFill={fillDemo} />}
        {!initial?.id && (
          <Card sx={{ p: { xs: 2.25, sm: 3 } }}>
            <Stack direction={{ xs: "column", md: "row" }} spacing={2} sx={{ alignItems: { md: "center" }, justifyContent: "space-between" }}>
              <Stack direction="row" spacing={2} sx={{ alignItems: "center", minWidth: 0 }}>
                {photo?.url ? (
                  <Box component="img" src={photo.url} alt="Foto lida" sx={{ width: 56, height: 56, objectFit: "cover", borderRadius: "10px", border: 1, borderColor: "divider", flexShrink: 0 }} />
                ) : (
                  <Avatar sx={{ width: 56, height: 56, bgcolor: "action.hover", color: "primary.main", flexShrink: 0 }}>
                    <AutoAwesomeRounded />
                  </Avatar>
                )}
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="h3" component="h2">
                    Cadastro rápido
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    Leia o código de barras ou tire uma foto do produto: a IA identifica e preenche o cadastro.
                  </Typography>
                </Box>
              </Stack>
              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "auto auto" }, gap: 1.5, flexShrink: 0 }}>
                <Button variant="outlined" startIcon={<QrCodeScannerRounded />} onClick={() => setScan(true)}>
                  Ler código de barras
                </Button>
                <Button
                  variant="contained"
                  startIcon={<PhotoCameraRounded />}
                  disabled={reading}
                  onClick={() => {
                    if (ai === false) return toast({ message: "A leitura com IA ainda não foi ligada: falta configurar ANTHROPIC_API_KEY na Vercel.", severity: "warning" });
                    photoInput.current?.click();
                  }}
                >
                  Foto do produto
                </Button>
              </Box>
            </Stack>
            <input
              ref={photoInput}
              type="file"
              hidden
              accept="image/*"
              capture="environment"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) readPhoto(f);
              }}
            />
          </Card>
        )}
        {existing && (
          <Alert
            severity="warning"
            action={
              <Button color="inherit" size="small" component={Link} to={`/produtos/${existing.id}`}>
                Abrir
              </Button>
            }
          >
            Parece que este produto já está cadastrado: {existing.name}.
          </Alert>
        )}
        {aiNote && <Alert severity="info">{aiNote}</Alert>}
        <BarcodeDialog open={scan} onClose={() => setScan(false)} onCode={onScan} />
        <ReadingDialog open={reading} text="Identificando o produto…" />
        <FormSection title="Identificação">
          <FieldGrid columns={3}>
            <TextField label="Nome" required autoFocus value={v.name} onChange={set("name")} {...err("name")} />
            <TextField select label="Tipo" value={v.type} onChange={set("type")}>
              {Object.entries(PRODUCT_TYPES).map(([k, l]) => (
                <MenuItem key={k} value={k}>
                  {l}
                </MenuItem>
              ))}
            </TextField>
            <TextField select label="Categoria" value={v.categoryId} onChange={set("categoryId")}>
              <MenuItem value="">
                <em>Sem categoria</em>
              </MenuItem>
              {categoryOptions(options, "produto").map((c) => (
                <MenuItem key={c.id} value={c.id} sx={{ pl: 2 + c.depth * 2 }}>
                  {c.label}
                </MenuItem>
              ))}
            </TextField>
            <TextField label="SKU / código interno" value={v.sku} onChange={set("sku")} {...err("sku")} />
            <TextField label="Marca" value={v.brand} onChange={set("brand")} />
            <TextField
              label="NCM"
              placeholder="0000.00.00"
              value={v.ncm}
              onChange={(e) => setV((x) => ({ ...x, ncm: formatNcm(e.target.value) }))}
              slotProps={{ htmlInput: { inputMode: "numeric" } }}
              error={Boolean(errors.ncm)}
              helperText={errors.ncm ?? "Classificação fiscal da nota, 8 números"}
            />
            <TextField select label="Situação" value={v.status} onChange={set("status")}>
              <MenuItem value="ativo">Ativo</MenuItem>
              <MenuItem value="inativo">Inativo</MenuItem>
            </TextField>
          </FieldGrid>
          <TextField label="Descrição" multiline minRows={2} value={v.description} onChange={set("description")} sx={{ mt: 2 }} />
        </FormSection>

        <FormSection title="Unidades" description="O estoque é controlado na unidade base. A compra pode vir em outra embalagem (ex.: 1 caixa = 12 unidades).">
          <FieldGrid columns={3}>
            <TextField select label="Unidade base (estoque)" required value={v.unit} onChange={set("unit")} {...err("unit")}>
              {Object.entries(UNITS).map(([k, l]) => (
                <MenuItem key={k} value={k}>
                  {l} ({k})
                </MenuItem>
              ))}
            </TextField>
            <TextField select label="Unidade de compra" value={v.purchaseUnit} onChange={set("purchaseUnit")}>
              <MenuItem value="">
                <em>Igual à base</em>
              </MenuItem>
              {Object.entries(UNITS).map(([k, l]) => (
                <MenuItem key={k} value={k}>
                  {l} ({k})
                </MenuItem>
              ))}
            </TextField>
            {hasPurchaseUnit && (
              <QtyField
                label={`1 ${v.purchaseUnit} tem quantos ${v.unit}?`}
                value={v.conversionFactor}
                onChange={set("conversionFactor")}
                unit={v.unit}
                {...err("conversionFactor")}
                error={errors.conversionFactor}
              />
            )}
          </FieldGrid>
        </FormSection>

        <FormSection title="Estoque e preço">
          <FieldGrid columns={3}>
            <QtyField label="Estoque mínimo" value={v.minQty} onChange={set("minQty")} unit={v.unit} error={errors.minQty} helperText="Abaixo disso, gera alerta" />
            <QtyField label="Estoque ideal" value={v.idealQty} onChange={set("idealQty")} unit={v.unit} error={errors.idealQty} helperText="Usado na sugestão de compra" />
            <TextField select label="Local padrão" value={v.defaultLocationId} onChange={set("defaultLocationId")}>
              <MenuItem value="">
                <em>—</em>
              </MenuItem>
              {(options?.locations ?? []).filter((l) => l.isActive).map((l) => (
                <MenuItem key={l.id} value={l.id}>
                  {l.name}
                </MenuItem>
              ))}
            </TextField>
            <MoneyField label="Preço de venda (opcional)" value={v.salePrice} onChange={set("salePrice")} error={errors.salePrice} />
          </FieldGrid>
          <FormControlLabel sx={{ mt: 1.5 }} control={<Switch checked={v.trackBatches} onChange={set("trackBatches")} />} label="Controlar lote e validade" />
        </FormSection>

        <FormSection title="Códigos de barras" description="EAN/GTIN da embalagem. Uma caixa pode ter o próprio código e valer várias unidades.">
          <Stack spacing={1.5}>
            {errors.barcodes && <Alert severity="error">{errors.barcodes}</Alert>}
            {v.barcodes.map((b, i) => (
              <Stack key={i} direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ alignItems: { sm: "center" } }}>
                <TextField
                  size="small"
                  label="Código"
                  value={b.code}
                  onChange={(e) => setV((x) => ({ ...x, barcodes: x.barcodes.map((y, j) => (j === i ? { ...y, code: e.target.value.replace(/\s/g, "") } : y)) }))}
                  slotProps={{ htmlInput: { inputMode: "numeric" } }}
                />
                <QtyField size="small" label="Vale quantos" unit={v.unit} value={b.factor} onChange={(f) => setV((x) => ({ ...x, barcodes: x.barcodes.map((y, j) => (j === i ? { ...y, factor: f } : y)) }))} sx={{ maxWidth: { sm: 180 } }} />
                <TextField size="small" label="Rótulo" placeholder="Unidade, caixa…" value={b.label} onChange={(e) => setV((x) => ({ ...x, barcodes: x.barcodes.map((y, j) => (j === i ? { ...y, label: e.target.value } : y)) }))} sx={{ maxWidth: { sm: 200 } }} />
                {/^\d{8,14}$/.test(b.code) && !b.code.startsWith("2") && (
                  <Button size="small" onClick={() => fillFromCode(b.code)} sx={{ flexShrink: 0 }}>
                    Buscar dados
                  </Button>
                )}
                <IconButton aria-label="Remover código" onClick={() => setV((x) => ({ ...x, barcodes: x.barcodes.filter((_, j) => j !== i) }))}>
                  <CloseRounded />
                </IconButton>
              </Stack>
            ))}
            <Stack direction="row" spacing={1.5}>
              <Button size="small" variant="outlined" startIcon={<AddRounded />} onClick={() => setV((x) => ({ ...x, barcodes: [...x.barcodes, { code: "", factor: "1", label: "" }] }))}>
                Adicionar código
              </Button>
              <Button size="small" startIcon={<QrCode2Rounded />} onClick={generate}>
                Gerar código interno
              </Button>
            </Stack>
          </Stack>
        </FormSection>

        <FormSection
          title="Fornecedores"
          description="O mesmo produto pode vir de vários fornecedores, com código, embalagem e preço próprios."
          footer={
            <>
              <Button onClick={() => navigate(-1)}>Cancelar</Button>
              <SubmitButton loading={pending}>Salvar produto</SubmitButton>
            </>
          }
        >
          <Stack spacing={1.5}>
            {v.suppliers.map((s, i) => (
              <Stack key={i} direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ alignItems: { sm: "center" } }}>
                <TextField
                  select
                  size="small"
                  label="Fornecedor"
                  value={s.supplierId}
                  onChange={(e) => setV((x) => ({ ...x, suppliers: x.suppliers.map((y, j) => (j === i ? { ...y, supplierId: e.target.value } : y)) }))}
                >
                  {(options?.suppliers ?? []).map((o) => (
                    <MenuItem key={o.id} value={o.id} disabled={v.suppliers.some((y, j) => j !== i && y.supplierId === o.id)}>
                      {o.name}
                    </MenuItem>
                  ))}
                </TextField>
                <TextField size="small" label="Código no fornecedor" value={s.supplierCode ?? ""} onChange={(e) => setV((x) => ({ ...x, suppliers: x.suppliers.map((y, j) => (j === i ? { ...y, supplierCode: e.target.value } : y)) }))} />
                <TextField size="small" label="Embalagem" placeholder="Cx 12 un" value={s.packDescription ?? ""} onChange={(e) => setV((x) => ({ ...x, suppliers: x.suppliers.map((y, j) => (j === i ? { ...y, packDescription: e.target.value } : y)) }))} />
                <MoneyField size="small" label="Último preço" value={s.lastPrice ?? ""} onChange={(p) => setV((x) => ({ ...x, suppliers: x.suppliers.map((y, j) => (j === i ? { ...y, lastPrice: p } : y)) }))} />
                <IconButton aria-label="Remover fornecedor" onClick={() => setV((x) => ({ ...x, suppliers: x.suppliers.filter((_, j) => j !== i) }))}>
                  <CloseRounded />
                </IconButton>
              </Stack>
            ))}
            <Box>
              <Button size="small" variant="outlined" startIcon={<AddRounded />} onClick={() => setV((x) => ({ ...x, suppliers: [...x.suppliers, { supplierId: "", supplierCode: "", packDescription: "", lastPrice: "" }] }))}>
                Vincular fornecedor
              </Button>
            </Box>
          </Stack>
        </FormSection>
      </Stack>
    </form>
  );
}

function EditProduct() {
  const { id } = useParams();
  const { data, error } = useApi(`/api/catalog?action=product&id=${id}`);
  if (error) return <Alert severity="error">{error.message}</Alert>;
  if (!data) return <Loading />;
  return <ProductForm initial={data.product} />;
}

/* ---------- Página do produto ---------- */

export function MovementsTable({ rows, onReverse, showProduct }) {
  return (
    <DataTable
      dense
      rows={rows}
      empty={<EmptyState title="Sem movimentações" description="Compras recebidas, entradas, saídas e ajustes aparecem aqui." />}
      columns={[
        { key: "occurred_at", label: "Data", render: (r) => formatDateTime(r.occurred_at) },
        { key: "type", label: "Tipo", render: (r) => MOVEMENT_TYPES[r.type]?.label ?? r.type },
        ...(showProduct ? [{ key: "product", label: "Produto" }] : []),
        { key: "qty", label: "Quantidade", align: "right", render: (r) => <Typography sx={{ fontWeight: 650, color: r.qty > 0 ? "success.main" : "error.main" }}>{r.qty > 0 ? "+" : ""}{formatNumber(r.qty)} {r.unit ?? ""}</Typography> },
        { key: "location", label: "Local", render: (r) => `${r.location}${r.batch ? ` · lote ${r.batch}` : ""}` },
        { key: "total_cost", label: "Custo", align: "right", render: (r) => formatMoney(Math.abs(r.total_cost)) },
        { key: "reason", label: "Motivo / responsável", wrap: true, render: (r) => [r.reason, r.user_name].filter(Boolean).join(" · ") || "—" },
        {
          key: "actions",
          label: "",
          align: "right",
          render: (r) =>
            r.reversed ? (
              <Chip size="small" variant="outlined" label="Estornada" />
            ) : onReverse && !r.reversal_of && r.type !== "estorno" && !["receipt", "inventory"].includes(r.reference_type) ? (
              <Button size="small" color="error" onClick={(e) => { e.stopPropagation(); onReverse(r); }}>
                Estornar
              </Button>
            ) : null,
        },
      ]}
      mobile={(r) => (
        <MobileRow
          title={showProduct ? r.product : MOVEMENT_TYPES[r.type]?.label}
          subtitle={`${formatDateTime(r.occurred_at)} · ${r.location}${showProduct ? ` · ${MOVEMENT_TYPES[r.type]?.label}` : ""}`}
          right={<Typography sx={{ fontWeight: 700, color: r.qty > 0 ? "success.main" : "error.main" }}>{r.qty > 0 ? "+" : ""}{formatNumber(r.qty)}</Typography>}
          chip={r.reversed && <Chip size="small" variant="outlined" label="Estornada" />}
        />
      )}
    />
  );
}

function ProductDetail() {
  const { id } = useParams();
  const { me } = useSession();
  const navigate = useNavigate();
  const { data, error, reload } = useApi(`/api/catalog?action=product&id=${id}`);
  const [tab, setTab] = useTab("estoque");
  const [movement, setMovement] = useState(null);
  const [reverse, setReverse] = useState(null);
  if (error) return <Alert severity="error">{error.message}</Alert>;
  if (!data) return <Loading />;
  const p = data.product;
  const canEdit = can(me.role, "produtos", "write");
  const canStock = can(me.role, "estoque", "write");
  const low = p.minQty !== null && p.qty < p.minQty;
  return (
    <>
      <PageHeader
        title={p.name}
        subtitle={[PRODUCT_TYPES[p.type], p.categoryName, p.brand, p.sku && `SKU ${p.sku}`, p.ncm && `NCM ${formatNcm(p.ncm)}`].filter(Boolean).join(" · ")}
        actions={
          <>
            {canStock && p.status === "ativo" && (
              <>
                <Button variant="contained" startIcon={<CallReceivedRounded />} onClick={() => setMovement("entrada")}>
                  Entrada
                </Button>
                <Button variant="outlined" startIcon={<CallMadeRounded />} onClick={() => setMovement("saida")}>
                  Saída
                </Button>
              </>
            )}
            <Button variant="outlined" startIcon={<QrCode2Rounded />} component={Link} to={`/produtos/etiquetas?ids=${id}`}>
              Etiqueta
            </Button>
            {canEdit && (
              <Button variant="outlined" startIcon={<EditRounded />} component={Link} to={`/produtos/${id}/editar`}>
                Editar
              </Button>
            )}
          </>
        }
      />
      {p.status === "inativo" && (
        <Alert severity="info" sx={{ mb: 2 }}>
          Produto inativo: não aparece nas listas de compra e movimentação.
        </Alert>
      )}
      <Box sx={{ mb: 2 }}>
        <StatGrid>
          <Stat label="Saldo total" value={`${formatNumber(p.qty)} ${p.unit}`} tone={p.qty <= 0 ? "error" : low ? "warning" : undefined} hint={p.minQty !== null ? `mínimo ${formatNumber(p.minQty)} · ideal ${formatNumber(p.idealQty ?? p.minQty)}` : "sem mínimo definido"} />
          <Stat label="Custo médio" value={formatMoney(p.avgCost)} hint={`por ${p.unit}`} />
          <Stat label="Último custo" value={p.lastCost !== null ? formatMoney(p.lastCost) : "—"} hint={`por ${p.unit}`} />
          <Stat label="Valor em estoque" value={formatMoney(p.value)} />
          {p.salePrice !== null && <Stat label="Preço de venda" value={formatMoney(p.salePrice)} hint={p.avgCost > 0 ? `margem ${Math.round(((p.salePrice - p.avgCost) / p.salePrice) * 100)}% sobre o custo médio` : undefined} />}
        </StatGrid>
      </Box>
      <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" allowScrollButtonsMobile sx={{ mb: 2, borderBottom: 1, borderColor: "divider" }}>
        <Tab value="estoque" label="Estoque e lotes" />
        <Tab value="movimentacoes" label="Movimentações" />
        <Tab value="fornecedores" label={`Fornecedores (${p.suppliers.length})`} />
        <Tab value="precos" label="Histórico de preços" />
        <Tab value="cadastro" label="Cadastro" />
      </Tabs>

      {tab === "estoque" && (
        <Stack spacing={2}>
          <Section title="Por local" noPadding>
            {data.balances.length === 0 ? (
              <Typography color="text.secondary" sx={{ px: 2.5, pb: 2 }}>
                Sem saldo em nenhum local.
              </Typography>
            ) : (
              data.balances.map((b) => (
                <Stack key={b.id} direction="row" sx={{ px: 2.5, py: 1.25, borderTop: 1, borderColor: "divider", justifyContent: "space-between" }}>
                  <Typography>{b.name}</Typography>
                  <Typography sx={{ fontWeight: 650 }}>
                    {formatNumber(b.qty)} {p.unit}
                  </Typography>
                </Stack>
              ))
            )}
          </Section>
          {(p.trackBatches || data.batches.length > 0) && (
            <Section title="Lotes" noPadding>
              {data.batches.filter((b) => b.qty > 0).length === 0 ? (
                <Typography color="text.secondary" sx={{ px: 2.5, pb: 2 }}>
                  Nenhum lote com saldo.
                </Typography>
              ) : (
                data.batches
                  .filter((b) => b.qty > 0)
                  .map((b) => (
                    <Stack key={b.id} direction="row" spacing={2} sx={{ px: 2.5, py: 1.25, borderTop: 1, borderColor: "divider", alignItems: "center" }}>
                      <Typography sx={{ flex: 1, fontWeight: 600 }}>Lote {b.code}</Typography>
                      <Typography color={b.expires_on && b.expires_on < me.today ? "error" : "text.secondary"}>{b.expires_on ? `vence ${formatDate(b.expires_on)}` : "sem validade"}</Typography>
                      <Typography sx={{ fontWeight: 650 }}>
                        {formatNumber(b.qty)} {p.unit}
                      </Typography>
                    </Stack>
                  ))
              )}
            </Section>
          )}
        </Stack>
      )}

      {tab === "movimentacoes" && <MovementsTable rows={data.movements.map((m) => ({ ...m, unit: p.unit }))} onReverse={canStock ? setReverse : null} />}

      {tab === "fornecedores" && (
        <DataTable
          rows={p.suppliers}
          getKey={(r) => r.supplierId}
          onRowClick={(r) => navigate(`/fornecedores/${r.supplierId}`)}
          empty={<EmptyState title="Nenhum fornecedor vinculado" description="Edite o produto para vincular fornecedores, ou registre uma compra." />}
          columns={[
            { key: "supplierName", label: "Fornecedor" },
            { key: "supplierCode", label: "Código", render: (r) => r.supplierCode ?? "—" },
            { key: "packDescription", label: "Embalagem", render: (r) => r.packDescription ?? "—" },
            { key: "lastPrice", label: "Último preço", align: "right", render: (r) => (r.lastPrice !== null ? <Money value={r.lastPrice} /> : "—") },
          ]}
          mobile={(r) => <MobileRow title={r.supplierName} subtitle={r.packDescription} right={r.lastPrice !== null && <Money value={r.lastPrice} />} />}
        />
      )}

      {tab === "precos" && (
        <DataTable
          rows={data.prices}
          getKey={(r) => `${r.order_id}-${r.unit_price}`}
          onRowClick={(r) => navigate(`/compras/${r.order_id}`)}
          empty={<EmptyState title="Sem compras deste produto" />}
          columns={[
            { key: "date", label: "Data", render: (r) => formatDate(r.date) },
            { key: "supplier", label: "Fornecedor" },
            { key: "unit_price", label: "Preço pago", align: "right", render: (r) => `${formatMoney(r.unit_price)} / ${r.unit_label || p.unit}` },
            { key: "base_price", label: "Por unidade base", align: "right", render: (r) => `${formatMoney(r.base_price)} / ${p.unit}` },
            { key: "number", label: "Pedido", render: (r) => `#${r.number}` },
          ]}
          mobile={(r) => <MobileRow title={r.supplier} subtitle={formatDate(r.date)} right={<Money value={r.base_price} strong />} below={<Typography variant="caption" color="text.secondary">por {p.unit}</Typography>} />}
        />
      )}

      {tab === "cadastro" && (
        <Stack spacing={2}>
          <Section title="Dados">
            <InfoGrid
              items={[
                { label: "Unidade base", value: `${UNITS[p.unit]} (${p.unit})` },
                { label: "Unidade de compra", value: p.purchaseUnit ? `${UNITS[p.purchaseUnit]} = ${formatNumber(p.conversionFactor)} ${p.unit}` : "Igual à base" },
                { label: "Local padrão", value: p.locationName },
                { label: "Lote e validade", value: p.trackBatches ? "Controla" : "Não controla" },
                { label: "Códigos de barras", value: p.barcodes.map((b) => `${b.code}${Number(b.factor) !== 1 ? ` (= ${formatNumber(b.factor)} ${p.unit})` : ""}`).join(", "), wide: true },
                { label: "Descrição", value: p.description, wide: true },
              ]}
            />
          </Section>
          {canEdit && (
            <Section title="Foto">
              <ImageUpload src={p.imageUrl} fallback={<Inventory2Rounded />} label={p.name} uploadPath={`/api/catalog?action=product-image&id=${id}`} removePath={`/api/catalog?action=product-image&id=${id}&remove=1`} onDone={reload} variant="rounded" />
            </Section>
          )}
          <NotesPanel entity="product" id={id} />
        </Stack>
      )}

      {movement && (
        <MovementDialog
          product={{ ...p, id }}
          direction={movement}
          preferredLocationId={[...data.balances].sort((a, b) => b.qty - a.qty)[0]?.id}
          onClose={() => setMovement(null)}
          onDone={() => {
            setMovement(null);
            reload();
          }}
        />
      )}
      {reverse && (
        <ReverseMovementDialog
          movement={reverse}
          onClose={() => setReverse(null)}
          onDone={() => {
            setReverse(null);
            reload();
          }}
        />
      )}
    </>
  );
}

export function Products() {
  const { me } = useSession();
  if (!can(me.role, "produtos")) return <NoAccess />;
  const canEdit = can(me.role, "produtos", "write");
  return (
    <Routes>
      <Route index element={<ProductList />} />
      <Route path="novo" element={canEdit ? <ProductForm /> : <NoAccess />} />
      <Route path="etiquetas" element={<Labels />} />
      <Route path="importar" element={canEdit ? <RegistryImport /> : <NoAccess />} />
      <Route path=":id" element={<ProductDetail />} />
      <Route path=":id/editar" element={canEdit ? <EditProduct /> : <NoAccess />} />
    </Routes>
  );
}

