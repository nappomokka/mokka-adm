// Importar produtos e fornecedores: nota fiscal (XML, PDF ou foto), planilha (Excel/CSV) ou texto colado.
// XML é lido no navegador (sem IA); o resto passa pela IA. Tudo aparece numa lista para conferir antes de cadastrar.
import CloudUploadOutlined from "@mui/icons-material/CloudUploadOutlined";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Typography from "@mui/material/Typography";
import { useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { aiRead, ReadingDialog, useAiStatus } from "./AiRead";
import { parseNfe } from "./NfeImport";
import { api } from "./api";
import { useSession } from "./App";
import { can, formatDocument, formatMoney, formatNcm, isValidGtin, PRODUCT_TYPES, round2, round4, UNITS, unitFromInvoice } from "./shared";
import { FormSection, PageHeader, reloadOptions, Section, useToast } from "./ui";
import { xlsxToText } from "./xlsx";

const num = (v) => {
  const n = Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};
const titleCase = (s) => (s === s.toUpperCase() ? s.toLowerCase().replace(/(^|\s)(\p{L})/gu, (m, a, b) => a + b.toUpperCase()) : s);

/** NF-e em XML → mesma estrutura da leitura pela IA. */
function fromXml(note) {
  const s = note.supplier;
  return {
    suppliers: [{ ref: "f1", name: s.tradeName || s.legalName || "Fornecedor da nota", legalName: s.legalName || null, document: (s.document || "").replace(/\D/g, "") || null, phone: s.phone || null, city: s.city || null, state: s.state || null }],
    products: note.items.map((it) => {
      const qCom = num(it.qCom);
      const qTrib = num(it.qTrib) || qCom;
      const factor = qCom > 0 ? round4(qTrib / qCom) : 1;
      const unit = unitFromInvoice(factor > 1 ? it.uTrib : it.uCom);
      const purchaseUnit = factor > 1 ? unitFromInvoice(it.uCom) : null;
      const code = [it.eanTrib, it.ean].map((c) => String(c ?? "").replace(/\D/g, "")).find((c) => c && isValidGtin(c)) ?? null;
      return {
        name: titleCase(String(it.name ?? "").trim()).slice(0, 160),
        brand: null,
        type: "insumo",
        unit,
        purchaseUnit: purchaseUnit && purchaseUnit !== unit ? purchaseUnit : null,
        conversionFactor: purchaseUnit && purchaseUnit !== unit ? factor : 1,
        barcode: code,
        supplierCode: it.code || null,
        ncm: /^\d{8}$/.test(String(it.ncm ?? "")) ? it.ncm : null,
        supplierRef: "f1",
        purchasePrice: num(it.vUnCom) > 0 ? round2(num(it.vUnCom)) : null,
        salePrice: null,
        categoryId: null,
      };
    }),
  };
}

/** Lê o texto de um CSV/TXT respeitando acentos (UTF-8 ou Windows-1252). */
async function readText(file) {
  const buf = await file.arrayBuffer();
  const utf = new TextDecoder("utf-8").decode(buf);
  return utf.includes("�") ? new TextDecoder("windows-1252").decode(buf) : utf;
}

let seq = 0;

export function RegistryImport() {
  const { me } = useSession();
  const navigate = useNavigate();
  const toast = useToast();
  const ai = useAiStatus();
  const [params] = useSearchParams();
  const [mode, setMode] = useState("arquivo");
  const [text, setText] = useState("");
  const [drag, setDrag] = useState(false);
  const [reading, setReading] = useState(null);
  const [errors, setErrors] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);
  const [saving, setSaving] = useState(false);
  const input = useRef(null);
  const canSuppliers = can(me.role, "fornecedores", "write");

  /** Junta uma leitura à lista (refs dos fornecedores ficam únicas por leitura). */
  function append(data) {
    const n = ++seq;
    const sup = data.suppliers.map((s) => ({ ...s, uid: `s${n}-${s.ref}`, ref: `r${n}:${s.ref}`, include: Boolean(s.existingId) || canSuppliers }));
    const prod = data.products.map((p, i) => ({
      ...p,
      uid: `p${n}-${i}`,
      supplierRef: p.supplierRef ? `r${n}:${p.supplierRef}` : null,
      include: !p.existingId || Boolean(p.barcode || p.supplierRef),
    }));
    // Mesmo fornecedor lido duas vezes (mesmo CNPJ ou cadastro): usa a primeira linha.
    setSuppliers((cur) => {
      const out = [...cur];
      for (const s of sup) {
        const dup = out.find((x) => (s.document && x.document === s.document) || (s.existingId && x.existingId === s.existingId));
        if (dup) {
          prod.forEach((p) => p.supplierRef === s.ref && (p.supplierRef = dup.ref));
          continue;
        }
        out.push(s);
      }
      return out;
    });
    // Mesmo produto lido de novo (mesmo código de barras, mesmo cadastro ou mesmo nome): fica só a primeira linha.
    const key = (p) => p.barcode || (p.existingId ? `id:${p.existingId}` : `n:${p.name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim()}`);
    let added = 0;
    setProducts((cur) => {
      const seen = new Set(cur.map(key));
      const fresh = prod.filter((p) => !seen.has(key(p)) && seen.add(key(p)));
      added = fresh.length;
      return [...cur, ...fresh];
    });
    return { s: sup.length, p: prod.length, added };
  }

  async function readFiles(files) {
    const errs = [];
    for (const f of files) {
      setReading(`Lendo ${f.name}…`);
      try {
        const name = f.name.toLowerCase();
        let data;
        if (name.endsWith(".xml") || f.type.includes("xml")) {
          data = await api("/api/ai?action=registry-match", { body: fromXml(parseNfe(await f.text())) });
        } else {
          if (ai === false) throw new Error("A leitura com IA ainda não foi ligada (ANTHROPIC_API_KEY na Vercel). Sem ela, só o XML da nota funciona.");
          if (name.endsWith(".xlsx")) data = await aiRead("/api/ai?action=registry-read", { text: await xlsxToText(f), name: f.name });
          else if (name.endsWith(".xls")) throw new Error("Planilha .xls antiga: salve como .xlsx ou .csv e envie de novo.");
          else if (name.endsWith(".csv") || name.endsWith(".txt") || f.type.startsWith("text/")) data = await aiRead("/api/ai?action=registry-read", { text: await readText(f), name: f.name });
          else data = await aiRead("/api/ai?action=registry-read", { file: f, name: f.name });
        }
        const c = append(data);
        toast({ message: `${f.name}: ${c.p} ${c.p === 1 ? "produto" : "produtos"} e ${c.s} ${c.s === 1 ? "fornecedor" : "fornecedores"}.` });
      } catch (e) {
        errs.push(`${f.name}: ${e.message}`);
      }
    }
    setReading(null);
    setErrors(errs);
  }

  async function readPasted() {
    if (!text.trim()) return;
    if (ai === false) return setErrors(["A leitura com IA ainda não foi ligada: falta configurar ANTHROPIC_API_KEY na Vercel."]);
    setReading("Lendo o texto…");
    try {
      const c = append(await aiRead("/api/ai?action=registry-read", { text, name: "Texto colado" }));
      setText("");
      setErrors([]);
      toast({ message: `Encontrei ${c.p} ${c.p === 1 ? "produto" : "produtos"} e ${c.s} ${c.s === 1 ? "fornecedor" : "fornecedores"}.` });
    } catch (e) {
      setErrors([e.message]);
    } finally {
      setReading(null);
    }
  }

  const supName = (ref) => {
    const s = suppliers.find((x) => x.ref === ref);
    return s ? (s.existingName ?? s.name) : null;
  };
  const upS = (uid, patch) => setSuppliers((x) => x.map((s) => (s.uid === uid ? { ...s, ...patch } : s)));
  const upP = (uid, patch) => setProducts((x) => x.map((p) => (p.uid === uid ? { ...p, ...patch } : p)));
  const chosenS = suppliers.filter((s) => s.include);
  const chosenP = products.filter((p) => p.include && p.name?.trim());
  const newS = chosenS.filter((s) => !s.existingId).length;
  const newP = chosenP.filter((p) => !p.existingId).length;
  const updP = chosenP.length - newP;

  async function save() {
    setSaving(true);
    try {
      const res = await api("/api/catalog?action=bulk-import", {
        body: {
          suppliers: suppliers.map((s) => ({ ...s, action: !s.include ? "ignorar" : s.existingId ? "existente" : "novo" })),
          products: products.map((p) => ({ ...p, action: !p.include ? "ignorar" : p.existingId ? "vincular" : "novo" })),
        },
      });
      toast({ message: res.message });
      reloadOptions();
      navigate(params.get("voltar")?.startsWith("/") ? params.get("voltar") : "/produtos");
    } catch (e) {
      toast({ message: e.message, severity: "error" });
      setSaving(false);
    }
  }

  const hasResults = suppliers.length > 0 || products.length > 0;

  return (
    <>
      <PageHeader
        title="Importar produtos e fornecedores"
        subtitle="Nota fiscal (XML, PDF ou foto), planilha (Excel ou CSV) ou uma lista colada. Você confere tudo antes de cadastrar."
      />
      <Stack spacing={2}>
        {ai === false && <Alert severity="warning">A leitura com IA ainda não foi ligada (ANTHROPIC_API_KEY na Vercel). Enquanto isso, só o XML da nota fiscal funciona.</Alert>}
        <Card sx={{ p: { xs: 2.25, sm: 3 } }}>
          <ToggleButtonGroup exclusive value={mode} onChange={(_, v) => v && setMode(v)} sx={{ gap: 1.5, mb: 2 }}>
            <ToggleButton value="arquivo">Arquivo ou foto</ToggleButton>
            <ToggleButton value="texto">Colar texto</ToggleButton>
          </ToggleButtonGroup>
          {mode === "arquivo" ? (
            <Box
              component="label"
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                readFiles([...e.dataTransfer.files]);
              }}
              sx={{
                display: "block",
                p: { xs: 3, md: 4 },
                textAlign: "center",
                cursor: "pointer",
                border: 2,
                borderStyle: "dashed",
                borderRadius: "12px",
                borderColor: drag ? "primary.main" : "divider",
                bgcolor: drag ? "action.hover" : "transparent",
              }}
            >
              <input
                ref={input}
                hidden
                type="file"
                multiple
                accept=".xml,.pdf,.csv,.txt,.xlsx,.xls,image/*,text/xml,application/xml,application/pdf,text/csv"
                onChange={(e) => {
                  const files = [...e.target.files];
                  e.target.value = "";
                  readFiles(files);
                }}
              />
              <CloudUploadOutlined sx={{ fontSize: 40, color: "text.secondary" }} />
              <Typography variant="h3" sx={{ mt: 1 }}>
                Escolher arquivos
              </Typography>
              <Typography color="text.secondary" variant="body2" sx={{ mt: 0.5 }}>
                XML ou PDF da nota, foto da nota ou de uma lista, Excel (.xlsx) ou CSV. Pode enviar vários de uma vez.
              </Typography>
            </Box>
          ) : (
            <Stack spacing={1.5}>
              <TextField
                multiline
                minRows={7}
                label="Lista de produtos ou fornecedores"
                placeholder={"Ex.:\nCoca-Cola lata 350 ml – fardo 12 – R$ 32,90 – Distribuidora Litoral\nLimão taiti kg R$ 6,50\nAtacado Santista, CNPJ 48.261.937/0001-63, (13) 3222-1100"}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
              <Box>
                <Button variant="contained" disabled={!text.trim() || Boolean(reading)} onClick={readPasted}>
                  Ler lista
                </Button>
              </Box>
            </Stack>
          )}
        </Card>

        {errors.map((e) => (
          <Alert key={e} severity="error">
            {e}
          </Alert>
        ))}

        {suppliers.length > 0 && (
          <Section
            title={`Fornecedores (${suppliers.length})`}
            action={
              <Stack direction="row" spacing={1.5}>
                <Button size="small" onClick={() => setSuppliers((x) => x.map((s) => ({ ...s, include: s.existingId ? true : canSuppliers })))}>
                  Marcar todos
                </Button>
                <Button size="small" color="inherit" onClick={() => setSuppliers((x) => x.map((s) => ({ ...s, include: false })))}>
                  Desmarcar
                </Button>
              </Stack>
            }
          >
            <Stack spacing={1}>
              {!canSuppliers && <Alert severity="info">Seu perfil não cadastra fornecedores: só dá para ligar produtos a fornecedores que já existem.</Alert>}
              {suppliers.map((s) => (
                <Row key={s.uid} checked={s.include} disabled={!s.existingId && !canSuppliers} onCheck={(v) => upS(s.uid, { include: v })}>
                  <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} sx={{ alignItems: { md: "center" }, minWidth: 0, flex: 1 }}>
                    {s.existingId ? (
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography sx={{ fontWeight: 600 }}>{s.existingName}</Typography>
                        {s.name && s.existingName && s.name.toLowerCase() !== s.existingName.toLowerCase() && (
                          <Typography variant="body2" color="text.secondary">
                            Lido como: {s.name}
                          </Typography>
                        )}
                      </Box>
                    ) : (
                      <TextField size="small" label="Nome" value={s.name} onChange={(e) => upS(s.uid, { name: e.target.value })} sx={{ flex: 1, minWidth: 0 }} />
                    )}
                    <Typography variant="body2" color="text.secondary" sx={{ flex: 1, minWidth: 0 }}>
                      {[s.document && formatDocument(s.document), [s.city, s.state].filter(Boolean).join("/"), s.phone, s.email].filter(Boolean).join(" · ") || "Sem CNPJ nem contato"}
                    </Typography>
                    <Chip size="small" color={s.existingId ? "default" : "success"} label={s.existingId ? "Já cadastrado" : "Novo"} sx={{ alignSelf: { xs: "flex-start", md: "center" } }} />
                  </Stack>
                </Row>
              ))}
            </Stack>
          </Section>
        )}

        {products.length > 0 && (
          <Section
            title={`Produtos (${products.length})`}
            action={
              <Stack direction="row" spacing={1.5}>
                <Button size="small" onClick={() => setProducts((x) => x.map((p) => ({ ...p, include: true })))}>
                  Marcar todos
                </Button>
                <Button size="small" color="inherit" onClick={() => setProducts((x) => x.map((p) => ({ ...p, include: false })))}>
                  Desmarcar
                </Button>
              </Stack>
            }
          >
            <Stack spacing={1}>
              {products.map((p) => (
                <Row key={p.uid} checked={p.include} onCheck={(v) => upP(p.uid, { include: v })}>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    {p.existingId ? (
                      <Box>
                        <Typography sx={{ fontWeight: 600 }}>{p.existingName}</Typography>
                        {p.name && p.existingName && p.name.toLowerCase() !== p.existingName.toLowerCase() && (
                          <Typography variant="body2" color="text.secondary">
                            Lido como: {p.name}
                          </Typography>
                        )}
                      </Box>
                    ) : (
                      <Box sx={{ display: "grid", gap: 1.5, gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "minmax(0, 1fr) minmax(0, 1fr)", md: "minmax(0, 2.4fr) minmax(0, 1.2fr) minmax(0, 0.8fr)" } }}>
                        <TextField size="small" label="Nome" value={p.name} onChange={(e) => upP(p.uid, { name: e.target.value })} sx={{ gridColumn: { xs: "1 / -1", md: "auto" } }} />
                        <TextField select size="small" label="Tipo" value={p.type} onChange={(e) => upP(p.uid, { type: e.target.value })}>
                          {Object.entries(PRODUCT_TYPES).map(([k, l]) => (
                            <MenuItem key={k} value={k}>
                              {l}
                            </MenuItem>
                          ))}
                        </TextField>
                        <TextField select size="small" label="Unidade" value={p.unit} onChange={(e) => upP(p.uid, { unit: e.target.value })}>
                          {Object.entries(UNITS).map(([k, l]) => (
                            <MenuItem key={k} value={k}>
                              {l} ({k})
                            </MenuItem>
                          ))}
                        </TextField>
                      </Box>
                    )}
                    <Stack direction="row" spacing={1.5} sx={{ mt: 1, alignItems: "center", flexWrap: "wrap", rowGap: 0.75 }}>
                      <Chip
                        size="small"
                        color={p.existingId ? "default" : "success"}
                        label={!p.existingId ? "Novo" : p.barcode || p.supplierRef ? "Atualiza o cadastro" : "Já cadastrado"}
                      />
                      <Typography variant="body2" color="text.secondary">
                        {[
                          p.brand,
                          p.purchaseUnit ? `${UNITS[p.purchaseUnit] ?? p.purchaseUnit} com ${String(p.conversionFactor).replace(".", ",")} ${p.unit}` : null,
                          p.barcode ? `EAN ${p.barcode}` : null,
                          p.ncm ? `NCM ${formatNcm(p.ncm)}` : null,
                          p.supplierRef && supName(p.supplierRef),
                          p.purchasePrice ? `compra ${formatMoney(p.purchasePrice)}` : null,
                          p.salePrice ? `venda ${formatMoney(p.salePrice)}` : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </Typography>
                    </Stack>
                  </Box>
                </Row>
              ))}
            </Stack>
          </Section>
        )}

        {hasResults && (
          <FormSection
            title="Cadastrar"
            description={`${newP} ${newP === 1 ? "produto novo" : "produtos novos"}${updP ? `, ${updP} ${updP === 1 ? "atualizado" : "atualizados"}` : ""} e ${newS} ${newS === 1 ? "fornecedor novo" : "fornecedores novos"}. Nada entra no estoque: o saldo vem das compras e entradas.`}
            footer={
              <>
                <Button
                  color="inherit"
                  disabled={saving}
                  onClick={() => {
                    setSuppliers([]);
                    setProducts([]);
                    setErrors([]);
                  }}
                >
                  Limpar
                </Button>
                <Button variant="contained" disabled={saving || (!chosenP.length && !newS)} onClick={save}>
                  {saving ? "Cadastrando…" : "Cadastrar"}
                </Button>
              </>
            }
          />
        )}
      </Stack>
      <ReadingDialog open={Boolean(reading)} text={reading ?? ""} />
    </>
  );
}

function Row({ checked, disabled, onCheck, children }) {
  return (
    <Stack
      direction="row"
      spacing={1.5}
      sx={{ alignItems: "flex-start", p: 1.5, borderRadius: "10px", border: 1, borderColor: "divider", opacity: checked ? 1 : 0.6, bgcolor: "background.paper" }}
    >
      <Checkbox checked={checked} disabled={disabled} onChange={(e) => onCheck(e.target.checked)} sx={{ mt: -0.25, ml: -0.5 }} slotProps={{ input: { "aria-label": "Incluir" } }} />
      {children}
    </Stack>
  );
}
