// Entradas inteligentes: leitor de código de barras em janela, leitura de fotos/documentos pela IA
// e o lançamento de receita ou despesa a partir de uma foto (com confirmação).
import AutoAwesomeRounded from "@mui/icons-material/AutoAwesomeRounded";
import PhotoCameraRounded from "@mui/icons-material/PhotoCameraRounded";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Typography from "@mui/material/Typography";
import { useEffect, useRef, useState } from "react";
import Scanner from "./Scanner";
import { api } from "./api";
import { useSession } from "./App";
import { formatDocument, moneyInput, parseDecimal } from "./shared";
import { DateField, MoneyField, shrink, useApi, useToast } from "./ui";

/** A IA está ligada? (ANTHROPIC_API_KEY na Vercel) */
export function useAiStatus() {
  const { data } = useApi("/api/ai?action=status");
  return data ? Boolean(data.configured) : null;
}

/** Envia foto/PDF (e opcionalmente texto) para uma leitura da IA. Fotos são reduzidas antes de subir. */
export async function aiRead(path, { file, text, name } = {}) {
  const form = new FormData();
  if (file) {
    const isImage = /^image\//.test(file.type) && !/svg/.test(file.type);
    const blob = isImage ? await shrink(file, 1600).catch(() => file) : file;
    if (blob.size > 4 * 1024 * 1024) throw new Error("Arquivo grande demais: até 4 MB.");
    form.set("file", blob instanceof File ? blob : new File([blob], (file.name || "foto").replace(/\.[^.]+$/, "") + ".webp", { type: blob.type || "image/webp" }));
  }
  if (text) form.set("text", text);
  if (name) form.set("name", name);
  return api(path, { form });
}

/** Janela com o leitor de código de barras pela câmera e a opção de digitar. */
export function BarcodeDialog({ open, onClose, onCode, title = "Ler código de barras" }) {
  const [manual, setManual] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setManual("");
      setBusy(false);
    }
  }, [open]);
  const send = async (code) => {
    const c = String(code ?? "").replace(/\s/g, "");
    if (!c || busy) return;
    setBusy(true);
    try {
      await onCode(c);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {open && <Scanner paused={busy} onCode={send} />}
          <Stack
            component="form"
            direction="row"
            spacing={1.5}
            onSubmit={(e) => {
              e.preventDefault();
              send(manual);
            }}
          >
            <TextField
              size="small"
              label="Ou digite o código"
              value={manual}
              onChange={(e) => setManual(e.target.value.replace(/[^\dA-Za-z-]/g, ""))}
              slotProps={{ htmlInput: { inputMode: "numeric" } }}
            />
            <Button type="submit" variant="contained" disabled={!manual || busy} sx={{ flexShrink: 0 }}>
              Usar
            </Button>
          </Stack>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Fechar</Button>
      </DialogActions>
    </Dialog>
  );
}

/** Janela de "lendo…" enquanto a IA trabalha. */
export function ReadingDialog({ open, text = "Lendo com a IA…" }) {
  return (
    <Dialog open={open} maxWidth="xs" fullWidth>
      <DialogContent>
        <Stack direction="row" spacing={2} sx={{ alignItems: "center", py: 1 }}>
          <CircularProgress size={28} />
          <Box>
            <Typography sx={{ fontWeight: 600 }}>{text}</Typography>
            <Typography variant="body2" color="text.secondary">
              Leva alguns segundos.
            </Typography>
          </Box>
        </Stack>
      </DialogContent>
    </Dialog>
  );
}

const CONFIDENCE = { alta: "com segurança", media: "com alguma dúvida", baixa: "com pouca certeza" };

/**
 * Botão "Lançar por foto": abre a câmera (ou um arquivo), a IA lê o documento e uma janela pede a confirmação
 * de receita ou despesa e dos dados principais. onConfirm({ kind, prefill, file }).
 */
export function PhotoEntryButton({ onConfirm, variant = "outlined", size, label = "Lançar por foto", sx }) {
  const toast = useToast();
  const { me } = useSession();
  const ai = useAiStatus();
  const input = useRef(null);
  const [reading, setReading] = useState(false);
  const [result, setResult] = useState(null);

  async function read(file) {
    setReading(true);
    try {
      const r = await aiRead("/api/ai?action=entry-read", { file });
      setResult({ ...r, file, preview: /^image\//.test(file.type) ? URL.createObjectURL(file) : null });
    } catch (e) {
      toast({ message: e.message, severity: "error" });
    } finally {
      setReading(false);
    }
  }

  return (
    <>
      <Button
        variant={variant}
        size={size}
        startIcon={<PhotoCameraRounded />}
        sx={sx}
        onClick={() => {
          if (ai === false) return toast({ message: "A leitura com IA ainda não foi ligada: falta configurar ANTHROPIC_API_KEY na Vercel.", severity: "warning" });
          input.current?.click();
        }}
      >
        {label}
      </Button>
      <input
        ref={input}
        type="file"
        hidden
        accept="image/*,application/pdf"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) read(f);
        }}
      />
      <ReadingDialog open={reading} text="Lendo o documento…" />
      {result && (
        <EntryConfirmDialog
          today={me.today}
          result={result}
          onClose={() => {
            if (result.preview) URL.revokeObjectURL(result.preview);
            setResult(null);
          }}
          onConfirm={(out) => {
            if (result.preview) URL.revokeObjectURL(result.preview);
            setResult(null);
            onConfirm(out);
          }}
        />
      )}
    </>
  );
}

function EntryConfirmDialog({ result, today, onClose, onConfirm }) {
  const e = result.entry;
  const [kind, setKind] = useState(e.kind);
  const [description, setDescription] = useState(e.description ?? "");
  const [amount, setAmount] = useState(e.amount ? moneyInput(e.amount) : "");
  const [dueDate, setDueDate] = useState(e.dueDate ?? today);
  const [paid, setPaid] = useState(e.paid);
  const changed = kind !== e.kind;
  const party = result.supplier?.name ?? e.counterparty;
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
        <AutoAwesomeRounded color="primary" />
        Confirmar lançamento
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2.5} sx={{ pt: 0.5 }}>
          <Stack direction="row" spacing={2} sx={{ alignItems: "flex-start" }}>
            {result.preview && (
              <Box component="img" src={result.preview} alt="Documento lido" sx={{ width: { xs: 64, sm: 88 }, height: { xs: 80, sm: 112 }, objectFit: "cover", borderRadius: "8px", border: 1, borderColor: "divider", flexShrink: 0 }} />
            )}
            <Box sx={{ minWidth: 0 }}>
              <Typography sx={{ fontWeight: 600 }}>{e.documentType ? `Lido pela IA: ${e.documentType}` : "Documento lido pela IA"}</Typography>
              <Typography variant="body2" sx={{ mt: 0.5 }}>
                Sugestão: <b>{e.kind === "receita" ? "receita" : "despesa"}</b> ({CONFIDENCE[e.confidence]}).{e.reason ? ` ${e.reason}` : ""}
              </Typography>
              {party && (
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
                  {e.kind === "receita" ? "Pagador" : "Emitente"}: {party}
                  {e.counterpartyDocument ? ` · ${formatDocument(e.counterpartyDocument)}` : ""}
                  {result.supplier ? " (fornecedor cadastrado)" : ""}
                </Typography>
              )}
            </Box>
          </Stack>

          <Box>
            <Typography variant="subtitle2" sx={{ mb: 1 }}>
              É receita ou despesa?
            </Typography>
            <ToggleButtonGroup exclusive fullWidth value={kind} onChange={(_, v) => v && setKind(v)} sx={{ gap: 1.5 }}>
              <ToggleButton value="despesa">Despesa</ToggleButton>
              <ToggleButton value="receita">Receita</ToggleButton>
            </ToggleButtonGroup>
            {changed && (
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                Você mudou a sugestão da IA. A categoria sugerida será descartada.
              </Typography>
            )}
          </Box>

          <TextField label="Descrição" value={description} onChange={(ev) => setDescription(ev.target.value)} />
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
            <MoneyField label="Valor" value={amount} onChange={setAmount} />
            <DateField label={paid ? "Data do pagamento" : "Vencimento"} value={dueDate} onChange={setDueDate} />
          </Stack>
          <FormControlLabel control={<Switch checked={paid} onChange={(ev) => setPaid(ev.target.checked)} />} label={kind === "receita" ? "Já foi recebido" : "Já foi pago"} />
          {!e.amount && <Alert severity="warning">A IA não encontrou o valor. Preencha antes de continuar.</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancelar</Button>
        <Button
          variant="contained"
          disabled={!(parseDecimal(amount) > 0) || !description.trim()}
          onClick={() =>
            onConfirm({
              kind,
              file: result.file,
              prefill: {
                kind,
                description: description.trim(),
                amount,
                dueDate,
                competenceDate: e.competenceDate && e.competenceDate <= dueDate ? e.competenceDate : dueDate,
                paidNow: paid,
                paidAt: paid ? (dueDate > today ? today : dueDate) : today,
                supplierId: kind === "despesa" ? (result.supplier?.id ?? "") : "",
                categoryId: changed ? "" : (e.categoryId ?? ""),
                paymentMethod: e.paymentMethod ?? "",
                documentNumber: e.documentNumber ?? "",
                notes: [e.documentType ? `Lido pela IA de: ${e.documentType}.` : "Lido pela IA a partir da foto.", !result.supplier && e.counterparty ? `${kind === "receita" ? "Pagador" : "Emitente"}: ${e.counterparty}${e.counterpartyDocument ? ` (${formatDocument(e.counterpartyDocument)})` : ""}.` : ""]
                  .filter(Boolean)
                  .join(" "),
              },
            })
          }
        >
          Revisar e salvar
        </Button>
      </DialogActions>
    </Dialog>
  );
}
