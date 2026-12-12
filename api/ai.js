// Inteligência artificial (Claude, da Anthropic): assistente com os dados da empresa e cotação mágica.
//   GET  /api/ai?action=status | catalogs | catalog&id=
//   POST /api/ai?action=chat | catalog-upload | catalog-delete | catalog-delete-all | compare | quote-orders
//        product-read (foto do produto) | registry-read (produtos e fornecedores de nota, planilha ou texto)
//        entry-read (receita ou despesa pela foto)
import { getContext } from "./_lib/auth.js";
import { assistantTools, runTool, systemPrompt } from "./_lib/assistant.js";
import { owned } from "./_lib/biz.js";
import { aiConfigured, aiModel, claude, textOf } from "./_lib/claude.js";
import { audit, one, query, tx } from "./_lib/db.js";
import { HttpError, isUuid, json, notFoundAction, readJson, requireUuid, route } from "./_lib/http.js";
import { compareList, extractCatalog } from "./_lib/quote.js";
import { extractRegistry, identifyProduct, readEntry } from "./_lib/readers.js";
import { addDays, isIsoDate, onlyDigits, round2, round4, UNITS } from "../src/shared.js";

const MAX_FILE = 4 * 1024 * 1024;

/** Fornecedor do catálogo: o cadastrado ou, sem cadastro, o nome lido pela IA. */
const CATALOG_KEY = "coalesce(supplier_id::text, 'n:' || lower(coalesce(supplier_name, '')))";

const fold = (t) =>
  String(t ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Ofertas atuais: último catálogo de cada fornecedor + preço da última compra de cada produto. */
async function currentOffers(ctx) {
  const cat = await query(
    `select ci.id, ci.name, ci.brand, ci.pack, ci.unit, ci.pack_qty, ci.price, ci.unit_price, s.id as supplier_id,
            coalesce(s.trade_name, sc.supplier_name, 'Fornecedor') as trade_name, sc.created_at
       from catalog_items ci join supplier_catalogs sc on sc.id = ci.catalog_id left join suppliers s on s.id = sc.supplier_id
      where ci.company_id = $1 and (s.id is null or s.status = 'ativo')
        and sc.id in (select distinct on (${CATALOG_KEY}) id from supplier_catalogs where company_id = $1 and status = 'pronto' order by ${CATALOG_KEY}, created_at desc)
        and (sc.valid_until is null or sc.valid_until >= $2)`,
    [ctx.companyId, ctx.today],
  );
  const own = await query(
    `select sp.id, p.id as product_id, p.name, p.unit, s.id as supplier_id, s.trade_name, sp.last_price, sp.pack_description,
            (select it.factor from purchase_items it join purchase_orders o on o.id = it.order_id
              where it.product_id = p.id and o.supplier_id = s.id and o.status not in ('rascunho','cancelado') order by o.order_date desc limit 1) as factor,
            (select o.order_date from purchase_items it join purchase_orders o on o.id = it.order_id
              where it.product_id = p.id and o.supplier_id = s.id and o.status not in ('rascunho','cancelado') order by o.order_date desc limit 1) as last_date
       from supplier_products sp join products p on p.id = sp.product_id join suppliers s on s.id = sp.supplier_id
      where sp.company_id = $1 and sp.last_price > 0 and p.status = 'ativo' and s.status = 'ativo'`,
    [ctx.companyId],
  );
  const fmt = (d) => (d ? (d instanceof Date ? new Date(d.getTime() - 3 * 3600_000).toISOString() : String(d)).slice(0, 10).split("-").reverse().join("/") : "");
  return [
    ...cat.rows.map((x) => ({
      id: `c${x.id.slice(0, 8)}${x.id.slice(-4)}`,
      rawId: x.id,
      source: "catalogo",
      supplierId: x.supplier_id ?? `n:${fold(x.trade_name)}`,
      supplierName: x.trade_name,
      name: x.name,
      brand: x.brand,
      pack: x.pack,
      unit: x.unit,
      packQty: Number(x.pack_qty) || 1,
      price: Number(x.price),
      unitPrice: x.unit_price === null ? null : Number(x.unit_price),
      date: fmt(x.created_at),
    })),
    ...own.rows.map((x) => {
      const factor = Number(x.factor) || 1;
      return {
        id: `p${x.id.slice(0, 8)}${x.id.slice(-4)}`,
        rawId: x.id,
        source: "compra",
        productId: x.product_id,
        supplierId: x.supplier_id,
        supplierName: x.trade_name,
        name: x.name,
        brand: null,
        pack: x.pack_description ?? (factor > 1 ? `${factor} ${x.unit}` : x.unit),
        unit: x.unit,
        packQty: factor,
        price: Number(x.last_price),
        unitPrice: round4(Number(x.last_price) / factor),
        date: fmt(x.last_date),
      };
    }),
  ];
}

/** Arquivo enviado (PDF ou imagem) e/ou texto colado → fonte para a IA. */
async function readUpload(form, { allowText = true } = {}) {
  const text = allowText ? String(form.get("text") ?? "").trim() : "";
  const file = form.get("file");
  let source = null;
  let stored = null;
  let fileName = null;
  if (file && typeof file !== "string" && file.size > 0) {
    if (file.size > MAX_FILE) throw new HttpError(400, "Arquivo grande demais: até 4 MB.");
    const data = Buffer.from(await file.arrayBuffer());
    fileName = String(file.name ?? "arquivo").slice(0, 120);
    const pdf = data.subarray(0, 5).toString("ascii") === "%PDF-";
    const png = data[0] === 0x89 && data[1] === 0x50;
    const jpg = data[0] === 0xff && data[1] === 0xd8;
    const webp = data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WEBP";
    const mimeType = pdf ? "application/pdf" : png ? "image/png" : jpg ? "image/jpeg" : webp ? "image/webp" : null;
    if (!mimeType) throw new HttpError(400, "Formato não suportado. Use foto (JPG, PNG), PDF, planilha (XLSX, CSV) ou cole o texto.");
    stored = { data, mimeType };
    source = pdf ? { pdf: data } : { image: { data, mimeType } };
    if (text) source.text = text;
  } else if (text) {
    source = { text };
  }
  if (source) source.fileName = String(form.get("name") ?? "").trim().slice(0, 120) || fileName;
  return { source, stored };
}

/** Confere o que já existe: fornecedor pelo CNPJ ou nome; produto pelo código de barras, código no fornecedor ou nome. */
async function matchRegistry(ctx, data) {
  const sups = await query("select id, trade_name, legal_name, document from suppliers where company_id = $1", [ctx.companyId]);
  const suppliers = data.suppliers.map((s, i) => {
    const doc = onlyDigits(s.document ?? "");
    const key = fold(s.name);
    const m =
      (doc && sups.rows.find((x) => onlyDigits(x.document ?? "") === doc)) ||
      (key.length >= 3 && sups.rows.find((x) => [x.trade_name, x.legal_name].some((n) => n && fold(n) === key))) ||
      null;
    return { ...s, ref: s.ref || `f${i + 1}`, existingId: m?.id ?? null, existingName: m?.trade_name ?? null };
  });
  const prods = await query("select id, name from products where company_id = $1", [ctx.companyId]);
  const byName = new Map(prods.rows.map((x) => [fold(x.name), x]));
  const codes = data.products.map((p) => p.barcode).filter(Boolean);
  const bc = codes.length
    ? await query("select b.code, p.id, p.name from product_barcodes b join products p on p.id = b.product_id where b.company_id = $1 and b.code = any($2::text[])", [ctx.companyId, codes])
    : { rows: [] };
  const byCode = new Map(bc.rows.map((x) => [x.code, x]));
  const supCodes = await query(
    "select sp.supplier_id, sp.supplier_code, p.id, p.name from supplier_products sp join products p on p.id = sp.product_id where sp.company_id = $1 and sp.supplier_code is not null",
    [ctx.companyId],
  );
  const products = data.products.map((p) => {
    const sup = suppliers.find((s) => s.ref && s.ref === p.supplierRef);
    const m =
      (p.barcode && byCode.get(p.barcode)) ||
      (sup?.existingId && p.supplierCode && supCodes.rows.find((x) => x.supplier_id === sup.existingId && x.supplier_code === p.supplierCode)) ||
      byName.get(fold(p.name)) ||
      null;
    return { ...p, existingId: m?.id ?? null, existingName: m?.name ?? null };
  });
  return { suppliers, products };
}

function requireAi() {
  if (!aiConfigured()) throw new HttpError(503, "A leitura com IA ainda não foi ligada: falta configurar ANTHROPIC_API_KEY na Vercel.");
}

async function productCategories(companyId) {
  const r = await query("select id, name from categories where company_id = $1 and kind = 'produto' and is_active order by sort_order, name", [companyId]);
  return r.rows;
}

export const { GET, POST } = route({
  async GET(request, { action, url }) {
    if (action === "status") {
      await getContext(request);
      return json({ configured: aiConfigured(), model: aiConfigured() ? aiModel() : null });
    }

    if (action === "catalogs") {
      const ctx = await getContext(request, "cotacao");
      const r = await query(
        `select sc.id, sc.title, sc.source, sc.file_id, sc.file_name, sc.valid_until, sc.status, sc.error, sc.item_count, sc.created_at,
                s.id as supplier_id, coalesce(s.trade_name, sc.supplier_name, 'Fornecedor') as trade_name, u.name as created_name,
                sc.id = (select x.id from supplier_catalogs x where x.company_id = sc.company_id and x.status = 'pronto'
                          and coalesce(x.supplier_id::text, 'n:' || lower(coalesce(x.supplier_name, ''))) = coalesce(sc.supplier_id::text, 'n:' || lower(coalesce(sc.supplier_name, '')))
                          order by x.created_at desc limit 1) as current
           from supplier_catalogs sc left join suppliers s on s.id = sc.supplier_id left join users u on u.id = sc.created_by
          where sc.company_id = $1 order by sc.created_at desc limit 200`,
        [ctx.companyId],
      );
      return json({ catalogs: r.rows, configured: aiConfigured(), today: ctx.today });
    }

    if (action === "catalog") {
      const ctx = await getContext(request, "cotacao");
      const id = requireUuid(url.searchParams.get("id"), "Catálogo");
      const c = await one("select sc.*, coalesce(s.trade_name, sc.supplier_name, 'Fornecedor') as trade_name from supplier_catalogs sc left join suppliers s on s.id = sc.supplier_id where sc.id = $1 and sc.company_id = $2", [id, ctx.companyId]);
      if (!c) throw new HttpError(404, "Catálogo não encontrado.");
      const items = await query("select name, brand, code, pack, unit, pack_qty, price, unit_price from catalog_items where catalog_id = $1 order by name limit 3000", [id]);
      return json({ catalog: c, items: items.rows });
    }

    return notFoundAction();
  },

  async POST(request, { action }) {
    if (action === "catalog-upload") {
      const ctx = await getContext(request, "cotacao", "write");
      const form = await request.formData();
      // Fornecedor é opcional: sem ele, a IA lê o nome no próprio catálogo.
      const supplierId = isUuid(String(form.get("supplierId") ?? "")) ? String(form.get("supplierId")) : null;
      const validUntil = isIsoDate(String(form.get("validUntil") ?? "")) ? String(form.get("validUntil")) : null;
      const text = String(form.get("text") ?? "").trim();
      const file = form.get("file");
      let source = null;
      let stored = null;
      let fileName = null;
      if (file && typeof file !== "string" && file.size > 0) {
        if (file.size > MAX_FILE) throw new HttpError(400, "Arquivo grande demais: até 4 MB. Divida o PDF ou envie como foto.");
        const data = Buffer.from(await file.arrayBuffer());
        fileName = String(file.name ?? "catalogo").slice(0, 120);
        const pdf = data.subarray(0, 5).toString("ascii") === "%PDF-";
        const png = data[0] === 0x89 && data[1] === 0x50;
        const jpg = data[0] === 0xff && data[1] === 0xd8;
        const webp = data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WEBP";
        const mimeType = pdf ? "application/pdf" : png ? "image/png" : jpg ? "image/jpeg" : webp ? "image/webp" : null;
        if (mimeType) {
          stored = { data, mimeType };
          source = pdf ? { pdf: data } : { image: { data, mimeType } };
        } else if (!text) {
          throw new HttpError(400, "Formato não suportado. Use PDF, foto (JPG/PNG), planilha (XLSX/CSV) ou cole o texto.");
        }
      }
      if (!source && text) source = { text };
      if (source?.pdf || source?.image) {
        if (text) source.text = text;
      }
      if (!source) throw new HttpError(400, "Envie o arquivo do catálogo ou cole o texto da lista de preços.");
      const title = String(form.get("title") ?? "").trim().slice(0, 120) || fileName || "Lista de preços";
      source.fileName = title;
      let supplier = null;
      if (supplierId) {
        supplier = await one("select id, trade_name from suppliers where id = $1 and company_id = $2", [supplierId, ctx.companyId]);
        if (!supplier) throw new HttpError(404, "Fornecedor não encontrado.");
      }
      const extracted = await extractCatalog(source, supplier?.trade_name ?? null);
      if (!supplier) {
        // Nome lido pela IA (ou o nome do arquivo); se bater com um fornecedor cadastrado, liga ao cadastro.
        const guess = extracted.supplier || title.replace(/\.[a-z0-9]{2,4}$/i, "").replace(/^(cat[aá]logo|tabela|lista)( de pre[cç]os)?[\s_-]*/i, "").trim() || "Fornecedor";
        const key = fold(guess);
        const all = await query("select id, trade_name, legal_name from suppliers where company_id = $1 and status = 'ativo'", [ctx.companyId]);
        const match = key.length >= 3 ? all.rows.find((x) => [x.trade_name, x.legal_name].some((n) => n && (fold(n) === key || fold(n).includes(key) || key.includes(fold(n))))) : null;
        supplier = match ? { id: match.id, trade_name: match.trade_name } : { id: null, trade_name: guess.slice(0, 120) };
      }
      const res = await tx(async (db) => {
        let fileId = null;
        if (stored) {
          const f = await db.one(
            "insert into files (company_id, owner_user_id, purpose, mime_type, size_bytes, data) values ($1,$2,'catalogo',$3,$4,$5) returning id",
            [ctx.companyId, ctx.userId, stored.mimeType, stored.data.length, stored.data],
          );
          fileId = f.id;
        }
        const c = await db.one(
          `insert into supplier_catalogs (company_id, supplier_id, supplier_name, title, source, file_id, file_name, valid_until, item_count, created_by)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`,
          [ctx.companyId, supplier.id, supplier.trade_name, title, stored ? "arquivo" : "texto", fileId, fileName, validUntil ?? extracted.validUntil, extracted.items.length, ctx.userId],
        );
        const it = extracted.items;
        await db.query(
          `insert into catalog_items (company_id, catalog_id, name, brand, code, pack, unit, pack_qty, price, unit_price)
           select $1, $2, * from unnest($3::text[], $4::text[], $5::text[], $6::text[], $7::text[], $8::numeric[], $9::numeric[], $10::numeric[])`,
          [ctx.companyId, c.id, it.map((x) => x.name), it.map((x) => x.brand), it.map((x) => x.code), it.map((x) => x.pack), it.map((x) => x.unit), it.map((x) => x.packQty), it.map((x) => x.price), it.map((x) => x.unitPrice)],
        );
        await audit(db, ctx, "create", "supplier_catalog", c.id, { supplier: supplier.trade_name, items: it.length });
        return c.id;
      });
      return json({ ok: true, id: res, count: extracted.items.length, supplier: supplier.trade_name, linked: Boolean(supplier.id), message: `Catálogo de ${supplier.trade_name} lido: ${extracted.items.length} produtos com preço.` });
    }

    if (action === "product-read") {
      const ctx = await getContext(request, "produtos", "write");
      requireAi();
      const { source } = await readUpload(await request.formData(), { allowText: false });
      if (!source?.image) throw new HttpError(400, "Envie uma foto (JPG, PNG ou WEBP) do produto.");
      const product = await identifyProduct(source.image, await productCategories(ctx.companyId));
      let existing = null;
      if (product.barcode) {
        existing = await one(
          "select p.id, p.name from product_barcodes b join products p on p.id = b.product_id where b.company_id = $1 and b.code = $2",
          [ctx.companyId, product.barcode],
        );
      }
      if (!existing) {
        const all = await query("select id, name from products where company_id = $1 and status = 'ativo'", [ctx.companyId]);
        const key = fold(product.name);
        existing = all.rows.find((x) => fold(x.name) === key) ?? null;
      }
      return json({ product, existing });
    }

    if (action === "registry-read") {
      const ctx = await getContext(request, "produtos", "write");
      requireAi();
      const { source } = await readUpload(await request.formData());
      if (!source) throw new HttpError(400, "Envie a nota, a planilha ou cole o texto com os produtos.");
      const data = await extractRegistry(source, await productCategories(ctx.companyId));
      return json(await matchRegistry(ctx, data));
    }

    if (action === "registry-match") {
      // Nota em XML (lida no navegador, sem IA): só confere o que já está cadastrado.
      const ctx = await getContext(request, "produtos", "write");
      const body = await readJson(request);
      const suppliers = (Array.isArray(body.suppliers) ? body.suppliers : []).slice(0, 300);
      const products = (Array.isArray(body.products) ? body.products : []).slice(0, 2000);
      return json(await matchRegistry(ctx, { suppliers, products }));
    }

    if (action === "entry-read") {
      const ctx = await getContext(request, "financeiro", "write");
      requireAi();
      const { source } = await readUpload(await request.formData(), { allowText: false });
      if (!source) throw new HttpError(400, "Envie a foto ou o PDF do documento.");
      const company = await one("select trade_name as name, document from companies where id = $1", [ctx.companyId]);
      const cats = await query("select id, name, kind from categories where company_id = $1 and kind in ('receita','despesa') and is_active order by sort_order, name", [ctx.companyId]);
      const entry = await readEntry(source, cats.rows, company ?? { name: "a empresa" });
      // Fornecedor (despesa): pelo CNPJ ou pelo nome.
      let supplier = null;
      if (entry.counterpartyDocument) {
        supplier = await one("select id, trade_name as name from suppliers where company_id = $1 and regexp_replace(coalesce(document, ''), '\\D', '', 'g') = $2 limit 1", [
          ctx.companyId,
          entry.counterpartyDocument,
        ]);
      }
      if (!supplier && entry.counterparty) {
        const key = fold(entry.counterparty);
        const all = await query("select id, trade_name, legal_name from suppliers where company_id = $1 and status <> 'bloqueado'", [ctx.companyId]);
        const m = key.length >= 3 ? all.rows.find((x) => [x.trade_name, x.legal_name].some((n) => n && (fold(n) === key || fold(n).includes(key) || key.includes(fold(n))))) : null;
        if (m) supplier = { id: m.id, name: m.trade_name };
      }
      return json({ entry, supplier });
    }

    const body = await readJson(request);

    if (action === "chat") {
      const ctx = await getContext(request, "assistente", "write");
      const history = (Array.isArray(body.messages) ? body.messages : [])
        .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
        .slice(-16)
        .map((m) => ({ role: m.role, content: m.content.slice(0, 6000) }));
      if (!history.length || history[history.length - 1].role !== "user") throw new HttpError(400, "Escreva sua pergunta.");
      while (history.length && history[0].role !== "user") history.shift();
      const company = await one("select trade_name from companies where id = $1", [ctx.companyId]);
      const tools = assistantTools(ctx.role);
      const system = systemPrompt(ctx, company?.trade_name ?? "restaurante");
      const messages = [...history];
      const used = [];
      for (let round = 0; round < 8; round++) {
        const result = await claude({ system, messages, tools, maxTokens: 8000 });
        const calls = (result.content ?? []).filter((b) => b.type === "tool_use");
        if (result.stop_reason !== "tool_use" || !calls.length) {
          const answer = textOf(result) || "Não consegui montar uma resposta. Tente perguntar de outro jeito.";
          return json({ answer, tools: [...new Set(used)] });
        }
        messages.push({ role: "assistant", content: result.content });
        const outputs = [];
        for (const call of calls) {
          used.push(call.name);
          const data = await runTool(ctx, call.name, call.input);
          let text = JSON.stringify(data);
          if (text.length > 60_000) text = `${text.slice(0, 60_000)}… (resultado cortado: refine o filtro)`;
          outputs.push({ type: "tool_result", tool_use_id: call.id, content: text });
        }
        messages.push({ role: "user", content: outputs });
      }
      return json({ answer: "A pergunta exigiu consultas demais. Tente algo mais específico (um período ou um produto).", tools: [...new Set(used)] });
    }

    if (action === "catalog-delete-all") {
      const ctx = await getContext(request, "cotacao", "write");
      const n = await tx(async (db) => {
        const files = await db.query("delete from supplier_catalogs where company_id = $1 returning file_id", [ctx.companyId]);
        const ids = files.rows.map((r) => r.file_id).filter(Boolean);
        if (ids.length) await db.query("delete from files where company_id = $1 and id = any($2::uuid[])", [ctx.companyId, ids]);
        await audit(db, ctx, "delete", "supplier_catalog", null, { all: true, count: files.rowCount });
        return files.rowCount;
      });
      return json({ ok: true, message: n ? `${n} catálogo(s) excluído(s).` : "Não havia catálogos." });
    }

    if (action === "catalog-delete") {
      const ctx = await getContext(request, "cotacao", "write");
      const id = requireUuid(body.id, "Catálogo");
      await tx(async (db) => {
        const c = await owned(db, "supplier_catalogs", id, ctx.companyId, "Catálogo");
        await db.query("delete from supplier_catalogs where id = $1", [id]);
        if (c.file_id) await db.query("delete from files where id = $1 and company_id = $2", [c.file_id, ctx.companyId]);
        await audit(db, ctx, "delete", "supplier_catalog", id);
      });
      return json({ ok: true, message: "Catálogo excluído." });
    }

    if (action === "compare") {
      const ctx = await getContext(request, "cotacao", "write");
      const list = (Array.isArray(body.list) ? body.list : [])
        .map((x) => ({
          text: String(x.text ?? "").trim().slice(0, 160),
          qty: Number(String(x.qty ?? "").replace(",", ".")) || null,
          unit: x.unit && UNITS[x.unit] ? x.unit : null,
          productId: isUuid(x.productId) ? x.productId : null,
        }))
        .filter((x) => x.text)
        .slice(0, 150);
      if (!list.length) throw new HttpError(400, "A lista de compras está vazia.");
      const offers = await currentOffers(ctx);
      if (!offers.length) throw new HttpError(409, "Ainda não há catálogos nem preços de compras para comparar. Envie pelo menos um catálogo.");
      const result = await compareList(list, offers);
      await audit({ query }, ctx, "compare", "quote", null, { items: list.length, offers: offers.length });
      const suppliersWithCatalog = new Set(offers.filter((o) => o.source === "catalogo").map((o) => o.supplierId)).size;
      return json({ ...result, offers: offers.length, suppliers: suppliersWithCatalog });
    }

    // Cria rascunhos de pedido (um por fornecedor) para os itens ligados a produtos do cadastro.
    if (action === "quote-orders") {
      const ctx = await getContext(request, "compras", "write");
      const orders = (Array.isArray(body.orders) ? body.orders : []).slice(0, 30);
      const created = await tx(async (db) => {
        const out = [];
        let skipped = 0;
        for (const o of orders) {
          if (!isUuid(o.supplierId)) continue;
          const supplier = await owned(db, "suppliers", o.supplierId, ctx.companyId, "Fornecedor");
          const lines = [];
          for (const l of Array.isArray(o.lines) ? o.lines : []) {
            if (!isUuid(l.productId)) {
              skipped += 1;
              continue;
            }
            const product = await owned(db, "products", l.productId, ctx.companyId, "Produto");
            const packs = Math.max(1, Math.ceil(Number(l.packs) || 1));
            const packQty = Number(l.packQty) || 1;
            const factor = l.unit === product.unit && packQty > 0 ? packQty : 1;
            lines.push({ product, qty: packs, factor, label: String(l.pack ?? (factor > 1 ? "emb." : product.unit)).slice(0, 30), price: round4(Number(l.price) || 0) });
          }
          if (!lines.length) continue;
          const n = await db.one("update companies set purchase_seq = purchase_seq + 1 where id = $1 returning purchase_seq", [ctx.companyId]);
          const order = await db.one(
            `insert into purchase_orders (company_id, number, supplier_id, status, order_date, expected_date, payment_terms, payment_method, notes, created_by)
             values ($1,$2,$3,'rascunho',$4,$5,$6,$7,'Criado pela cotação mágica.',$8) returning id, number`,
            [ctx.companyId, n.purchase_seq, supplier.id, ctx.today, addDays(ctx.today, supplier.lead_time_days ?? 1), supplier.payment_terms, supplier.payment_methods?.[0] ?? null, ctx.userId],
          );
          let i = 0;
          for (const l of lines) {
            await db.query(
              "insert into purchase_items (company_id, order_id, product_id, qty, factor, unit_label, unit_price, sort_order) values ($1,$2,$3,$4,$5,$6,$7,$8)",
              [ctx.companyId, order.id, l.product.id, l.qty, l.factor, l.label, l.price, i++],
            );
          }
          await audit(db, ctx, "create", "purchase", order.id, { number: order.number, from: "cotacao" });
          out.push({ id: order.id, number: order.number, supplier: supplier.trade_name, total: round2(lines.reduce((a, l) => a + l.qty * l.price, 0)) });
        }
        return { out, skipped };
      });
      if (!created.out.length) throw new HttpError(400, "Nenhum item da cotação está ligado a um produto do cadastro. Monte a lista pelo estoque ou ligue os itens a produtos.");
      return json({
        ok: true,
        orders: created.out,
        message: `${created.out.length} rascunho(s) de pedido criado(s)${created.skipped ? `; ${created.skipped} item(ns) sem produto ficaram de fora` : ""}.`,
      });
    }

    return notFoundAction();
  },
});

