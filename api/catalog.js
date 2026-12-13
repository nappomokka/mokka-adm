// Cadastros: fornecedores, produtos, códigos de barras, busca global e listas para formulários.
//   GET  /api/catalog?action=options | suppliers | supplier | products | product | lookup | search | gtin | categories
//   POST /api/catalog?action=supplier-save | supplier-status | supplier-delete | product-save | product-status | product-image
//                            | barcode-generate | barcode-generate-missing | barcode-link | category-save | category-set-active
//                            | bulk-import (produtos e fornecedores lidos de nota, planilha, texto ou XML)
import { getContext } from "./_lib/auth.js";
import {
  addDays,
  can,
  categorySchema,
  dreLinesFor,
  fieldErrors,
  isValidCnpj,
  isValidCpf,
  isValidGtin,
  onlyDigits,
  PAYMENT_METHODS,
  PRODUCT_TYPES,
  SUPPLIER_STATUS,
  UNITS,
} from "../src/shared.js";
import { Fields, owned, ownedCategory, PAID_JOIN, requireWrite } from "./_lib/biz.js";
import { audit, one, query, tx } from "./_lib/db.js";
import { fileUrl, HttpError, json, notFoundAction, readImage, readJson, requireUuid, route } from "./_lib/http.js";

const PURCHASE_TOTAL = `(select coalesce(sum(i.qty * i.unit_price), 0) from purchase_items i where i.order_id = o.id) - o.discount + o.freight`;

const like = (q) => `%${String(q ?? "").trim().toLowerCase().replace(/[%_]/g, "")}%`;

/* ---------- Fornecedores ---------- */

const SUPPLIER_TEXT = {
  tradeName: ["trade_name", 120],
  legalName: ["legal_name", 160],
  stateRegistration: ["state_registration", 30],
  contactName: ["contact_name", 120],
  website: ["website", 200],
  street: ["street", 160],
  number: ["number", 20],
  complement: ["complement", 80],
  district: ["district", 80],
  city: ["city", 80],
  state: ["state", 2],
  deliveryWindow: ["delivery_window", 60],
  orderCutoff: ["order_cutoff", 10],
  minOrder: ["min_order", 80],
  freight: ["freight", 120],
  paymentTerms: ["payment_terms", 60],
  bankName: ["bank_name", 60],
  bankAgency: ["bank_agency", 20],
  bankAccount: ["bank_account", 30],
  pixKey: ["pix_key", 120],
  notes: ["notes", 2000],
};

function parseSupplier(body) {
  const f = new Fields(body);
  const out = {};
  for (const [key, [col, max]] of Object.entries(SUPPLIER_TEXT)) out[col] = f.text(key, { max, required: key === "tradeName", label: "o nome fantasia" });
  if (out.trade_name && out.trade_name.length < 2) f.fail("tradeName", "Informe o nome fantasia");
  const doc = onlyDigits(body.document);
  if (doc && !isValidCnpj(doc) && !isValidCpf(doc)) f.fail("document", "CNPJ ou CPF inválido");
  out.document = doc || null;
  for (const key of ["phone", "whatsapp"]) {
    const d = onlyDigits(body[key]);
    if (d && (d.length < 10 || d.length > 11)) f.fail(key, "Telefone com DDD");
    out[key] = d || null;
  }
  const pc = onlyDigits(body.postalCode);
  if (pc && pc.length !== 8) f.fail("postalCode", "CEP com 8 dígitos");
  out.postal_code = pc || null;
  const email = String(body.email ?? "").trim().toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) f.fail("email", "E-mail inválido");
  out.email = email || null;
  out.status = f.oneOf("status", Object.keys(SUPPLIER_STATUS), { fallback: "ativo", label: "Situação" });
  out.category_id = f.id("categoryId", { label: "Categoria" });
  const days = (v) => (Array.isArray(v) ? [...new Set(v.map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort() : []);
  out.order_days = days(body.orderDays);
  out.delivery_days = days(body.deliveryDays);
  out.payment_methods = Array.isArray(body.paymentMethods) ? body.paymentMethods.filter((m) => PAYMENT_METHODS[m]) : [];
  out.lead_time_days = f.int("leadTimeDays", { min: 0, max: 365, label: "Prazo de entrega" });
  if (out.order_cutoff && !/^\d{2}:\d{2}$/.test(out.order_cutoff)) f.fail("orderCutoff", "Use o formato 14:00");
  for (const [key, col] of [
    ["ratingQuality", "rating_quality"],
    ["ratingPrice", "rating_price"],
    ["ratingPunctuality", "rating_punctuality"],
  ]) {
    const n = body[key] ? Number(body[key]) : null;
    out[col] = n && n >= 1 && n <= 5 ? Math.round(n) : null;
  }
  f.check();
  return out;
}

const supplierToClient = (s) => ({
  id: s.id,
  tradeName: s.trade_name,
  legalName: s.legal_name ?? "",
  document: s.document ?? "",
  stateRegistration: s.state_registration ?? "",
  categoryId: s.category_id ?? "",
  categoryName: s.category_name ?? null,
  status: s.status,
  contactName: s.contact_name ?? "",
  phone: s.phone ?? "",
  whatsapp: s.whatsapp ?? "",
  email: s.email ?? "",
  website: s.website ?? "",
  postalCode: s.postal_code ?? "",
  street: s.street ?? "",
  number: s.number ?? "",
  complement: s.complement ?? "",
  district: s.district ?? "",
  city: s.city ?? "",
  state: s.state ?? "",
  orderDays: s.order_days ?? [],
  deliveryDays: s.delivery_days ?? [],
  deliveryWindow: s.delivery_window ?? "",
  orderCutoff: s.order_cutoff ?? "",
  leadTimeDays: s.lead_time_days ?? "",
  minOrder: s.min_order ?? "",
  freight: s.freight ?? "",
  paymentMethods: s.payment_methods ?? [],
  paymentTerms: s.payment_terms ?? "",
  bankName: s.bank_name ?? "",
  bankAgency: s.bank_agency ?? "",
  bankAccount: s.bank_account ?? "",
  pixKey: s.pix_key ?? "",
  ratingQuality: s.rating_quality ?? null,
  ratingPrice: s.rating_price ?? null,
  ratingPunctuality: s.rating_punctuality ?? null,
  notes: s.notes ?? "",
});

async function supplierDetail(ctx, id) {
  const s = await one(
    `select s.*, c.name as category_name from suppliers s left join categories c on c.id = s.category_id where s.id = $1 and s.company_id = $2`,
    [id, ctx.companyId],
  );
  if (!s) throw new HttpError(404, "Fornecedor não encontrado.");
  const supplier = supplierToClient(s);
  // Dados bancários só para quem mexe no financeiro.
  if (!can(ctx.role, "financeiro")) Object.assign(supplier, { bankName: "", bankAgency: "", bankAccount: "", pixKey: "" });
  const products = await query(
    `select sp.id, sp.product_id, p.name, p.unit, sp.supplier_code, sp.pack_description, sp.last_price
       from supplier_products sp join products p on p.id = sp.product_id
      where sp.supplier_id = $1 and sp.company_id = $2 order by p.name`,
    [id, ctx.companyId],
  );
  const purchases = await query(
    `select o.id, o.number, o.status, o.order_date, o.expected_date, ${PURCHASE_TOTAL} as total
       from purchase_orders o where o.supplier_id = $1 and o.company_id = $2 order by o.order_date desc, o.number desc limit 50`,
    [id, ctx.companyId],
  );
  const prices = await query(
    `select o.order_date as date, o.id as order_id, o.number, p.id as product_id, p.name, p.unit,
            i.unit_price, i.factor, i.unit_label, round(i.unit_price / i.factor, 4) as base_price
       from purchase_items i join purchase_orders o on o.id = i.order_id join products p on p.id = i.product_id
      where o.supplier_id = $1 and o.company_id = $2 and o.status <> 'cancelado' order by o.order_date desc limit 100`,
    [id, ctx.companyId],
  );
  let entries = { rows: [] };
  let totals = null;
  if (can(ctx.role, "financeiro")) {
    entries = await query(
      `select e.id, e.description, e.amount, e.due_date, e.competence_date, e.canceled_at, e.scheduled, coalesce(pay.paid, 0) as paid
         from financial_entries e ${PAID_JOIN}
        where e.supplier_id = $1 and e.company_id = $2 order by e.due_date desc limit 100`,
      [id, ctx.companyId],
    );
    totals = await one(
      `select
         coalesce(sum(st.amount + st.interest + st.fine - st.discount) filter (where st.paid_at >= $3), 0) as month,
         coalesce(sum(st.amount + st.interest + st.fine - st.discount) filter (where st.paid_at >= $4), 0) as quarter,
         coalesce(sum(st.amount + st.interest + st.fine - st.discount) filter (where st.paid_at >= $5), 0) as year
       from settlements st join financial_entries e on e.id = st.entry_id
      where e.supplier_id = $1 and st.company_id = $2 and st.reversed_at is null and e.kind = 'despesa'`,
      [id, ctx.companyId, `${ctx.today.slice(0, 7)}-01`, addDays(ctx.today, -90), addDays(ctx.today, -365)],
    );
  }
  const attachments = await query(
    "select id, name, file_id, created_at from attachments where company_id = $1 and entity = 'supplier' and entity_id = $2 order by created_at desc",
    [ctx.companyId, id],
  );
  return {
    supplier,
    products: products.rows,
    purchases: purchases.rows,
    prices: prices.rows,
    entries: entries.rows,
    totals,
    attachments: attachments.rows.map((a) => ({ ...a, url: fileUrl(a.file_id) })),
  };
}

/* ---------- Produtos ---------- */

function parseProduct(body) {
  const f = new Fields(body);
  const out = {
    name: f.text("name", { required: true, max: 120, min: 2, label: "o nome" }),
    type: f.oneOf("type", Object.keys(PRODUCT_TYPES), { fallback: "insumo", label: "Tipo" }),
    sku: f.text("sku", { max: 40 }),
    category_id: f.id("categoryId", { label: "Categoria" }),
    brand: f.text("brand", { max: 80 }),
    ncm: (() => {
      const d = String(body.ncm ?? "").replace(/\D/g, "");
      if (!d) return null;
      if (d.length !== 8) return f.fail("ncm", "O NCM tem 8 números");
      return d;
    })(),
    description: f.text("description", { max: 1000 }),
    status: f.oneOf("status", ["ativo", "inativo"], { fallback: "ativo" }),
    unit: f.oneOf("unit", Object.keys(UNITS), { required: true, label: "Unidade" }),
    purchase_unit: f.oneOf("purchaseUnit", Object.keys(UNITS), { label: "Unidade de compra" }),
    conversion_factor: f.number("conversionFactor", { positive: true, label: "Conversão" }) ?? 1,
    sale_price: f.number("salePrice", { min: 0, label: "Preço de venda" }),
    min_qty: f.number("minQty", { min: 0, label: "Estoque mínimo" }),
    ideal_qty: f.number("idealQty", { min: 0, label: "Estoque ideal" }),
    default_location_id: f.id("defaultLocationId", { label: "Local" }),
    track_batches: f.bool("trackBatches"),
  };
  if (!out.purchase_unit || out.purchase_unit === out.unit) out.conversion_factor = 1;
  const codes = Array.isArray(body.barcodes) ? body.barcodes : [];
  out.barcodes = [];
  const seen = new Set();
  for (const b of codes.slice(0, 20)) {
    const code = String(b.code ?? "").trim().replace(/\s/g, "").slice(0, 40);
    if (!code) continue;
    if (seen.has(code)) {
      f.fail("barcodes", `Código ${code} repetido`);
      continue;
    }
    seen.add(code);
    const factor = Number(String(b.factor ?? 1).replace(",", ".")) || 1;
    out.barcodes.push({ code, factor: factor > 0 ? factor : 1, label: String(b.label ?? "").slice(0, 40) || null });
  }
  out.suppliers = (Array.isArray(body.suppliers) ? body.suppliers : []).slice(0, 20).filter((s) => s.supplierId);
  f.check();
  return out;
}

const STOCK_SUM = `(select coalesce(sum(m.qty), 0) from stock_movements m where m.product_id = p.id)`;

async function productDetail(ctx, id) {
  const p = await one(
    `select p.*, c.name as category_name, l.name as location_name, ${STOCK_SUM} as qty
       from products p left join categories c on c.id = p.category_id left join stock_locations l on l.id = p.default_location_id
      where p.id = $1 and p.company_id = $2`,
    [id, ctx.companyId],
  );
  if (!p) throw new HttpError(404, "Produto não encontrado.");
  const [barcodes, suppliers, balances, batches, movements, prices] = await Promise.all([
    query("select id, code, factor, label from product_barcodes where product_id = $1 and company_id = $2 order by created_at", [id, ctx.companyId]),
    query(
      `select sp.supplier_id as "supplierId", s.trade_name as "supplierName", sp.supplier_code as "supplierCode",
              sp.pack_description as "packDescription", sp.last_price as "lastPrice"
         from supplier_products sp join suppliers s on s.id = sp.supplier_id where sp.product_id = $1 and sp.company_id = $2 order by s.trade_name`,
      [id, ctx.companyId],
    ),
    query(
      `select l.id, l.name, coalesce(sum(m.qty), 0) as qty from stock_locations l
         left join stock_movements m on m.location_id = l.id and m.product_id = $1
        where l.company_id = $2 group by l.id, l.name having coalesce(sum(m.qty), 0) <> 0 or l.id = $3 order by l.name`,
      [id, ctx.companyId, p.default_location_id],
    ),
    query(
      `select b.id, b.code, b.expires_on, b.manufactured_on, coalesce(sum(m.qty), 0) as qty from stock_batches b
         left join stock_movements m on m.batch_id = b.id where b.product_id = $1 and b.company_id = $2
        group by b.id order by b.expires_on nulls last`,
      [id, ctx.companyId],
    ),
    query(
      `select m.id, m.type, m.qty, m.unit_cost, m.total_cost, m.reason, m.occurred_at, m.reversal_of, l.name as location, u.name as user_name,
              b.code as batch, exists(select 1 from stock_movements r where r.reversal_of = m.id) as reversed
         from stock_movements m join stock_locations l on l.id = m.location_id left join users u on u.id = m.created_by
         left join stock_batches b on b.id = m.batch_id
        where m.product_id = $1 and m.company_id = $2 order by m.occurred_at desc, m.created_at desc limit 50`,
      [id, ctx.companyId],
    ),
    query(
      `select o.order_date as date, o.number, o.id as order_id, s.trade_name as supplier, i.unit_price, i.factor, i.unit_label,
              round(i.unit_price / i.factor, 4) as base_price
         from purchase_items i join purchase_orders o on o.id = i.order_id join suppliers s on s.id = o.supplier_id
        where i.product_id = $1 and o.company_id = $2 and o.status <> 'cancelado' order by o.order_date desc limit 50`,
      [id, ctx.companyId],
    ),
  ]);
  return {
    product: {
      id: p.id,
      name: p.name,
      type: p.type,
      sku: p.sku ?? "",
      categoryId: p.category_id ?? "",
      categoryName: p.category_name,
      brand: p.brand ?? "",
      ncm: p.ncm ?? "",
      description: p.description ?? "",
      status: p.status,
      unit: p.unit,
      purchaseUnit: p.purchase_unit ?? "",
      conversionFactor: p.conversion_factor,
      lastCost: p.last_cost,
      avgCost: p.avg_cost,
      salePrice: p.sale_price,
      minQty: p.min_qty,
      idealQty: p.ideal_qty,
      defaultLocationId: p.default_location_id ?? "",
      locationName: p.location_name,
      trackBatches: p.track_batches,
      imageUrl: fileUrl(p.image_file_id),
      qty: p.qty,
      value: Math.round(p.qty * p.avg_cost * 100) / 100,
      barcodes: barcodes.rows,
      suppliers: suppliers.rows,
    },
    balances: balances.rows,
    batches: batches.rows,
    movements: movements.rows,
    prices: prices.rows,
  };
}

/** Consulta bases externas de código de barras, com limite de tempo curto. */
async function lookupGtin(code) {
  const timeout = (ms) => AbortSignal.timeout(ms);
  if (process.env.COSMOS_TOKEN) {
    try {
      const r = await fetch(`https://api.cosmos.bluesoft.com.br/gtins/${code}.json`, {
        headers: { "X-Cosmos-Token": process.env.COSMOS_TOKEN, "User-Agent": "Cosmos-API-Request" },
        signal: timeout(6000),
      });
      if (r.ok) {
        const d = await r.json();
        if (d?.description) {
          return {
            source: "Cosmos",
            name: String(d.description).slice(0, 160),
            brand: d.brand?.name ?? null,
            ncm: d.ncm?.code ?? null,
            image: typeof d.thumbnail === "string" ? d.thumbnail : null,
          };
        }
      }
    } catch (error) {
      console.warn("[gtin] cosmos", error?.message);
    }
  }
  try {
    const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,product_name_pt,brands,quantity,categories`, {
      headers: { "User-Agent": "GestaoBares/1.0 (contato@gestao.app)" },
      signal: timeout(6000),
    });
    if (r.ok) {
      const d = await r.json();
      const p = d?.product;
      const name = p?.product_name_pt || p?.product_name;
      if (d?.status === 1 && name) {
        const qty = p.quantity && !name.toLowerCase().includes(String(p.quantity).toLowerCase()) ? ` ${p.quantity}` : "";
        return { source: "Open Food Facts", name: `${name}${qty}`.slice(0, 160), brand: String(p.brands ?? "").split(",")[0].trim() || null, ncm: null, image: null };
      }
    }
  } catch (error) {
    console.warn("[gtin] off", error?.message);
  }
  return null;
}

function ean13(base12) {
  const sum = base12.split("").reduce((acc, d, i) => acc + Number(d) * (i % 2 ? 3 : 1), 0);
  return base12 + ((10 - (sum % 10)) % 10);
}

/* ---------- Rotas ---------- */

export const { GET, POST } = route({
  async GET(request, { url, action }) {
    const p = (k) => url.searchParams.get(k) || "";

    if (action === "categories") {
      const ctx = await getContext(request, "categorias", "read");
      const r = await query(
        `select id, kind, name, parent_id as "parentId", dre_line as "dreLine", is_active as "isActive"
           from categories where company_id = $1 order by sort_order, name`,
        [ctx.companyId],
      );
      return json({ categories: r.rows });
    }

    // Dados de um código de barras: primeiro no cadastro, depois em bases externas (Cosmos, se configurado; Open Food Facts).
    if (action === "gtin") {
      const ctx = await getContext(request, "produtos");
      const code = onlyDigits(p("code")).slice(0, 14);
      if (!code) throw new HttpError(400, "Informe o código.");
      const local = await one(
        `select p.id, p.name from product_barcodes b join products p on p.id = b.product_id where b.company_id = $1 and b.code = $2`,
        [ctx.companyId, code],
      );
      if (local) return json({ found: true, source: "cadastro", productId: local.id, name: local.name });
      if (!isValidGtin(code) || code.startsWith("2")) return json({ found: false, reason: code.startsWith("2") ? "interno" : "invalido" });
      const info = await lookupGtin(code);
      return json(info ? { found: true, ...info } : { found: false });
    }

    if (action === "options") {
      const ctx = await getContext(request);
      const [categories, suppliers, products, locations, accounts] = await Promise.all([
        query(
          `select c.id, c.kind, c.name, c.parent_id as "parentId", coalesce(c.dre_line, pc.dre_line) as "dreLine", c.is_active as "isActive"
             from categories c left join categories pc on pc.id = c.parent_id where c.company_id = $1 order by c.sort_order, c.name`,
          [ctx.companyId],
        ),
        can(ctx.role, "fornecedores")
          ? query(
              `select id, trade_name as name, status, payment_terms as "paymentTerms", payment_methods as "paymentMethods"
                 from suppliers where company_id = $1 order by lower(trade_name)`,
              [ctx.companyId],
            )
          : { rows: [] },
        query(
          `select p.id, p.name, p.sku, p.sale_price as "salePrice", p.unit, p.purchase_unit as "purchaseUnit", p.conversion_factor as "conversionFactor", p.avg_cost as "avgCost",
                  p.last_cost as "lastCost", p.type, p.status, p.track_batches as "trackBatches", p.default_location_id as "defaultLocationId",
                  c.name as "categoryName", (select string_agg(b.code, ' ') from product_barcodes b where b.product_id = p.id) as codes
             from products p left join categories c on c.id = p.category_id
            where p.company_id = $1 order by lower(p.name)`,
          [ctx.companyId],
        ),
        query("select id, name, is_active as \"isActive\" from stock_locations where company_id = $1 order by name", [ctx.companyId]),
        can(ctx.role, "financeiro")
          ? query("select id, name, kind, is_active as \"isActive\" from financial_accounts where company_id = $1 order by name", [ctx.companyId])
          : { rows: [] },
      ]);
      return json({
        categories: categories.rows,
        suppliers: suppliers.rows,
        products: products.rows,
        locations: locations.rows,
        accounts: accounts.rows,
        today: ctx.today,
        settings: ctx.settings,
      });
    }

    if (action === "suppliers") {
      const ctx = await getContext(request, "fornecedores");
      const day = p("dia") === "" ? null : Number(p("dia"));
      const r = await query(
        `select s.id, s.trade_name, s.legal_name, s.document, s.status, s.phone, s.whatsapp, s.contact_name, s.order_days, s.delivery_days,
                c.name as category_name,
                (select max(o.order_date) from purchase_orders o where o.supplier_id = s.id and o.status <> 'cancelado') as last_purchase
           from suppliers s left join categories c on c.id = s.category_id
          where s.company_id = $1
            and ($2 = '%%' or lower(s.trade_name) like $2 or lower(coalesce(s.legal_name,'')) like $2 or coalesce(s.document,'') like $2)
            and ($3 = '' or s.status = $3)
            and ($4 = '' or s.category_id::text = $4 or c.parent_id::text = $4)
            and ($5::int is null or $5 = any(s.delivery_days) or $5 = any(s.order_days))
          order by lower(s.trade_name) limit 500`,
        [ctx.companyId, like(p("q")), p("status"), p("categoria"), Number.isInteger(day) ? day : null],
      );
      return json({ suppliers: r.rows });
    }

    if (action === "supplier") {
      const ctx = await getContext(request, "fornecedores");
      return json(await supplierDetail(ctx, requireUuid(p("id"), "Fornecedor")));
    }

    if (action === "products") {
      const ctx = await getContext(request, "produtos");
      const r = await query(
        `select p.id, p.name, p.type, p.sku, p.unit, p.status, p.min_qty, p.ideal_qty, p.avg_cost, p.last_cost, p.sale_price,
                p.image_file_id, c.name as category_name, ${STOCK_SUM} as qty,
                (select min(b.expires_on) from stock_batches b where b.product_id = p.id
                   and (select coalesce(sum(m.qty),0) from stock_movements m where m.batch_id = b.id) > 0) as next_expiry
           from products p left join categories c on c.id = p.category_id
          where p.company_id = $1
            and ($2 = '%%' or lower(p.name) like $2 or lower(coalesce(p.sku,'')) like $2 or lower(coalesce(p.brand,'')) like $2
                 or exists (select 1 from product_barcodes b where b.product_id = p.id and b.code like $2))
            and ($3 = '' or p.category_id::text = $3 or c.parent_id::text = $3)
            and ($4 = '' or p.type = $4)
            and ($5 = '' or p.status = $5)
          order by lower(p.name) limit 1000`,
        [ctx.companyId, like(p("q")), p("categoria"), p("tipo"), p("status") || "ativo"],
      );
      const soon = addDays(ctx.today, 7);
      let rows = r.rows.map((x) => ({
        ...x,
        imageUrl: fileUrl(x.image_file_id),
        value: Math.round(x.qty * x.avg_cost * 100) / 100,
        out: x.qty <= 0,
        low: x.min_qty !== null && x.qty < x.min_qty,
        expiring: Boolean(x.next_expiry && x.next_expiry <= soon),
      }));
      const alert = p("alerta");
      if (alert === "sem") rows = rows.filter((x) => x.out);
      if (alert === "minimo") rows = rows.filter((x) => x.low);
      if (alert === "validade") rows = rows.filter((x) => x.expiring);
      return json({ products: rows });
    }

    if (action === "product") {
      const ctx = await getContext(request, "produtos");
      return json(await productDetail(ctx, requireUuid(p("id"), "Produto")));
    }

    if (action === "lookup") {
      const ctx = await getContext(request, "estoque");
      const code = p("code").trim().replace(/\s/g, "");
      if (!code) throw new HttpError(400, "Informe o código.");
      const r = await one(
        `select b.factor, b.label, p.id from product_barcodes b join products p on p.id = b.product_id
          where b.company_id = $1 and b.code = $2`,
        [ctx.companyId, code],
      );
      const bySku = r ? null : await one("select id from products where company_id = $1 and lower(sku) = lower($2)", [ctx.companyId, code]);
      const id = r?.id ?? bySku?.id;
      if (!id) return json({ code, product: null });
      const d = await productDetail(ctx, id);
      return json({ code, factor: r?.factor ?? 1, packLabel: r?.label ?? null, ...d });
    }

    if (action === "search") {
      const ctx = await getContext(request);
      const q = like(p("q"));
      if (q.length < 4) return json({ results: [] });
      const tasks = [];
      if (can(ctx.role, "fornecedores"))
        tasks.push(
          query(
            `select id, trade_name as title, coalesce(legal_name, '') as hint from suppliers
              where company_id = $1 and (lower(trade_name) like $2 or lower(coalesce(legal_name,'')) like $2 or coalesce(document,'') like $2) limit 5`,
            [ctx.companyId, q],
          ).then((r) => r.rows.map((x) => ({ ...x, type: "Fornecedor", href: `/fornecedores/${x.id}` }))),
        );
      if (can(ctx.role, "produtos"))
        tasks.push(
          query(
            `select p.id, p.name as title, coalesce(p.sku, '') as hint from products p
              where p.company_id = $1 and (lower(p.name) like $2 or lower(coalesce(p.sku,'')) like $2
                or exists (select 1 from product_barcodes b where b.product_id = p.id and b.code like $2)) limit 5`,
            [ctx.companyId, q],
          ).then((r) => r.rows.map((x) => ({ ...x, type: "Produto", href: `/produtos/${x.id}` }))),
        );
      if (can(ctx.role, "financeiro"))
        tasks.push(
          query(
            `select id, description as title, to_char(due_date, 'DD/MM/YYYY') as hint, kind from financial_entries
              where company_id = $1 and lower(description) like $2 order by due_date desc limit 5`,
            [ctx.companyId, q],
          ).then((r) => r.rows.map((x) => ({ ...x, type: x.kind === "despesa" ? "Despesa" : "Receita", href: `/financeiro/${x.id}` }))),
        );
      if (can(ctx.role, "compras"))
        tasks.push(
          query(
            `select o.id, 'Pedido #' || o.number as title, s.trade_name as hint from purchase_orders o join suppliers s on s.id = o.supplier_id
              where o.company_id = $1 and (o.number::text = $3 or lower(s.trade_name) like $2) order by o.order_date desc limit 5`,
            [ctx.companyId, q, p("q").trim().replace("#", "")],
          ).then((r) => r.rows.map((x) => ({ ...x, type: "Compra", href: `/compras/${x.id}` }))),
        );
      return json({ results: (await Promise.all(tasks)).flat() });
    }

    return notFoundAction();
  },

  async POST(request, { action }) {
    if (action === "product-image") {
      const ctx = await getContext(request, "produtos", "write");
      const url = new URL(request.url);
      const id = requireUuid(url.searchParams.get("id"), "Produto");
      const remove = url.searchParams.get("remove") === "1";
      const image = remove ? null : await readImage(request);
      await tx(async (db) => {
        const prod = await owned(db, "products", id, ctx.companyId, "Produto");
        let fileId = null;
        if (image) {
          const f = await db.one(
            "insert into files (company_id, owner_user_id, purpose, mime_type, size_bytes, data) values ($1,$2,'product',$3,$4,$5) returning id",
            [ctx.companyId, ctx.userId, image.mimeType, image.data.length, image.data],
          );
          fileId = f.id;
        }
        await db.query("update products set image_file_id = $2, updated_at = now() where id = $1", [id, fileId]);
        if (prod.image_file_id) await db.query("delete from files where id = $1 and company_id = $2", [prod.image_file_id, ctx.companyId]);
      });
      return json({ ok: true, message: image ? "Foto atualizada." : "Foto removida." });
    }

    const body = await readJson(request);

    if (action === "bulk-import") {
      const ctx = await getContext(request, "produtos", "write");
      if (!can(ctx.role, "fornecedores", "write") && (body.suppliers ?? []).some((x) => x?.action === "novo")) {
        throw new HttpError(403, "Seu perfil não pode cadastrar fornecedores.");
      }
      const txt = (v, max) => (typeof v === "string" && v.trim() ? v.replace(/\s+/g, " ").trim().slice(0, max) : null);
      const num = (v) => {
        const n = typeof v === "number" ? v : Number(String(v ?? "").replace(/\./g, "").replace(",", "."));
        return Number.isFinite(n) && n > 0 ? n : null;
      };
      const supIn = (Array.isArray(body.suppliers) ? body.suppliers : []).slice(0, 300);
      const prodIn = (Array.isArray(body.products) ? body.products : []).slice(0, 2000);
      const result = await tx(async (db) => {
        const out = { fornecedores: 0, produtos: 0, vinculados: 0, codigos: 0, codigosRepetidos: 0 };
        const supByRef = new Map();
        for (const x of supIn) {
          if (!x || x.action === "ignorar") continue;
          if (x.action === "existente" && x.existingId) {
            await owned(db, "suppliers", requireUuid(x.existingId, "Fornecedor"), ctx.companyId, "Fornecedor");
            supByRef.set(String(x.ref), x.existingId);
            continue;
          }
          const name = txt(x.name, 120);
          if (!name) continue;
          const doc = onlyDigits(x.document ?? "");
          const document = (doc.length === 14 && isValidCnpj(doc)) || (doc.length === 11 && isValidCpf(doc)) ? doc : null;
          const dup = document ? await db.one("select id from suppliers where company_id = $1 and document = $2", [ctx.companyId, document]) : null;
          if (dup) {
            supByRef.set(String(x.ref), dup.id);
            continue;
          }
          const r = await db.one(
            `insert into suppliers (company_id, trade_name, legal_name, document, phone, email, contact_name, city, state, notes)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'Cadastrado pela importação de produtos e fornecedores.') returning id`,
            [ctx.companyId, name, txt(x.legalName, 160), document, txt(x.phone, 40), txt(x.email, 120)?.toLowerCase() ?? null, txt(x.contactName, 80), txt(x.city, 80), txt(x.state, 2)?.toUpperCase() ?? null],
          );
          supByRef.set(String(x.ref), r.id);
          out.fornecedores++;
        }
        const cats = new Set((await db.query("select id from categories where company_id = $1 and kind = 'produto'", [ctx.companyId])).rows.map((c) => c.id));
        for (const x of prodIn) {
          if (!x || x.action === "ignorar") continue;
          let productId = null;
          if (x.action === "vincular" && x.existingId) {
            productId = (await owned(db, "products", requireUuid(x.existingId, "Produto"), ctx.companyId, "Produto")).id;
            if (/^\d{8}$/.test(onlyDigits(x.ncm ?? ""))) await db.query("update products set ncm = coalesce(ncm, $2) where id = $1", [productId, onlyDigits(x.ncm)]);
            out.vinculados++;
          } else {
            const name = txt(x.name, 160);
            if (!name) continue;
            const unit = UNITS[x.unit] ? x.unit : "un";
            const purchaseUnit = UNITS[x.purchaseUnit] && x.purchaseUnit !== unit ? x.purchaseUnit : null;
            const r = await db.one(
              `insert into products (company_id, name, type, unit, purchase_unit, conversion_factor, brand, category_id, sale_price, last_cost, description, ncm)
               values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning id`,
              [
                ctx.companyId,
                name,
                PRODUCT_TYPES[x.type] ? x.type : "insumo",
                unit,
                purchaseUnit,
                purchaseUnit ? (num(x.conversionFactor) ?? 1) : 1,
                txt(x.brand, 80),
                cats.has(x.categoryId) ? x.categoryId : null,
                num(x.salePrice),
                num(x.purchasePrice) ? num(x.purchasePrice) / (purchaseUnit ? (num(x.conversionFactor) ?? 1) : 1) : null,
                "Cadastrado pela importação de produtos.",
                /^\d{8}$/.test(onlyDigits(x.ncm ?? "")) ? onlyDigits(x.ncm) : null,
              ],
            );
            productId = r.id;
            out.produtos++;
          }
          const code = onlyDigits(x.barcode ?? "");
          if ([8, 12, 13, 14].includes(code.length)) {
            const r = await db.query(
              "insert into product_barcodes (company_id, product_id, code, factor, label) values ($1,$2,$3,1,'Unidade') on conflict (company_id, code) do nothing",
              [ctx.companyId, productId, code],
            );
            if (r.rowCount) out.codigos++;
            else out.codigosRepetidos++;
          }
          const supplierId = x.supplierRef ? supByRef.get(String(x.supplierRef)) : null;
          if (supplierId) {
            await db.query(
              `insert into supplier_products (company_id, supplier_id, product_id, supplier_code, last_price)
               values ($1,$2,$3,$4,$5)
               on conflict (supplier_id, product_id) do update set supplier_code = coalesce(excluded.supplier_code, supplier_products.supplier_code),
                 last_price = coalesce(excluded.last_price, supplier_products.last_price)`,
              [ctx.companyId, supplierId, productId, txt(x.supplierCode, 40), num(x.purchasePrice)],
            );
          }
        }
        await audit(db, ctx, "import", "catalog", null, out);
        return out;
      });
      const parts = [];
      if (result.produtos) parts.push(`${result.produtos} ${result.produtos === 1 ? "produto cadastrado" : "produtos cadastrados"}`);
      if (result.vinculados) parts.push(`${result.vinculados} ${result.vinculados === 1 ? "produto atualizado" : "produtos atualizados"}`);
      if (result.fornecedores) parts.push(`${result.fornecedores} ${result.fornecedores === 1 ? "fornecedor cadastrado" : "fornecedores cadastrados"}`);
      if (result.codigosRepetidos) parts.push(`${result.codigosRepetidos} ${result.codigosRepetidos === 1 ? "código de barras já era" : "códigos de barras já eram"} de outro produto`);
      return json({ ok: true, ...result, message: parts.length ? `${parts.join(", ")}.` : "Nada foi importado." });
    }

    if (action === "supplier-save") {
      const ctx = await getContext(request, "fornecedores", "write");
      const data = parseSupplier(body);
      const id = body.id ? requireUuid(body.id, "Fornecedor") : null;
      const saved = await tx(async (db) => {
        if (data.category_id) await ownedCategory(db, data.category_id, ctx.companyId, "fornecedor");
        const cols = Object.keys(data);
        if (id) {
          await owned(db, "suppliers", id, ctx.companyId, "Fornecedor");
          await db.query(`update suppliers set ${cols.map((c, i) => `${c} = $${i + 3}`).join(", ")}, updated_at = now() where id = $1 and company_id = $2`, [
            id,
            ctx.companyId,
            ...cols.map((c) => data[c]),
          ]);
          await audit(db, ctx, "update", "supplier", id, { tradeName: data.trade_name });
          return id;
        }
        const r = await db.one(
          `insert into suppliers (company_id, ${cols.join(",")}) values ($1, ${cols.map((_, i) => `$${i + 2}`).join(",")}) returning id`,
          [ctx.companyId, ...cols.map((c) => data[c])],
        );
        await audit(db, ctx, "create", "supplier", r.id, { tradeName: data.trade_name });
        return r.id;
      });
      return json({ ok: true, id: saved, message: id ? "Fornecedor atualizado." : "Fornecedor cadastrado." });
    }

    if (action === "supplier-status") {
      const ctx = await getContext(request, "fornecedores", "write");
      const id = requireUuid(body.id, "Fornecedor");
      if (!SUPPLIER_STATUS[body.status]) throw new HttpError(400, "Situação inválida.");
      await tx(async (db) => {
        await owned(db, "suppliers", id, ctx.companyId, "Fornecedor");
        await db.query("update suppliers set status = $3, updated_at = now() where id = $1 and company_id = $2", [id, ctx.companyId, body.status]);
        await audit(db, ctx, "status", "supplier", id, { status: body.status });
      });
      return json({ ok: true, message: `Fornecedor ${SUPPLIER_STATUS[body.status].toLowerCase()}.` });
    }

    if (action === "product-save") {
      const ctx = await getContext(request, "produtos", "write");
      const data = parseProduct(body);
      const id = body.id ? requireUuid(body.id, "Produto") : null;
      const { barcodes, suppliers, ...cols } = data;
      const saved = await tx(async (db) => {
        if (cols.category_id) await ownedCategory(db, cols.category_id, ctx.companyId, "produto");
        if (cols.default_location_id) await owned(db, "stock_locations", cols.default_location_id, ctx.companyId, "Local");
        if (cols.sku) {
          const dup = await db.one("select id from products where company_id = $1 and lower(sku) = lower($2) and id <> coalesce($3::uuid, gen_random_uuid())", [
            ctx.companyId,
            cols.sku,
            id,
          ]);
          if (dup) throw new HttpError(400, "Revise os campos destacados.", { fields: { sku: "Já existe um produto com este SKU" } });
        }
        const keys = Object.keys(cols);
        let productId = id;
        if (id) {
          await owned(db, "products", id, ctx.companyId, "Produto");
          await db.query(`update products set ${keys.map((c, i) => `${c} = $${i + 3}`).join(", ")}, updated_at = now() where id = $1 and company_id = $2`, [
            id,
            ctx.companyId,
            ...keys.map((k) => cols[k]),
          ]);
        } else {
          const r = await db.one(
            `insert into products (company_id, ${keys.join(",")}) values ($1, ${keys.map((_, i) => `$${i + 2}`).join(",")}) returning id`,
            [ctx.companyId, ...keys.map((k) => cols[k])],
          );
          productId = r.id;
        }
        // Códigos: substitui o conjunto; código de outro produto da empresa é recusado.
        for (const b of barcodes) {
          const other = await db.one("select product_id from product_barcodes where company_id = $1 and code = $2", [ctx.companyId, b.code]);
          if (other && other.product_id !== productId) {
            throw new HttpError(400, "Revise os campos destacados.", { fields: { barcodes: `O código ${b.code} já pertence a outro produto` } });
          }
        }
        await db.query("delete from product_barcodes where product_id = $1 and company_id = $2 and not (code = any($3::text[]))", [
          productId,
          ctx.companyId,
          barcodes.map((b) => b.code),
        ]);
        for (const b of barcodes) {
          await db.query(
            `insert into product_barcodes (company_id, product_id, code, factor, label) values ($1,$2,$3,$4,$5)
             on conflict (company_id, code) do update set factor = excluded.factor, label = excluded.label`,
            [ctx.companyId, productId, b.code, b.factor, b.label],
          );
        }
        const keep = [];
        for (const s of suppliers) {
          await owned(db, "suppliers", s.supplierId, ctx.companyId, "Fornecedor");
          keep.push(s.supplierId);
          const price = s.lastPrice === "" || s.lastPrice === null || s.lastPrice === undefined ? null : Number(String(s.lastPrice).replace(/\./g, "").replace(",", "."));
          await db.query(
            `insert into supplier_products (company_id, supplier_id, product_id, supplier_code, pack_description, last_price)
             values ($1,$2,$3,$4,$5,$6)
             on conflict (supplier_id, product_id) do update set supplier_code = excluded.supplier_code,
               pack_description = excluded.pack_description, last_price = coalesce(excluded.last_price, supplier_products.last_price)`,
            [ctx.companyId, s.supplierId, productId, String(s.supplierCode ?? "").slice(0, 40) || null, String(s.packDescription ?? "").slice(0, 80) || null, Number.isFinite(price) ? price : null],
          );
        }
        await db.query("delete from supplier_products where product_id = $1 and company_id = $2 and not (supplier_id = any($3::uuid[]))", [
          productId,
          ctx.companyId,
          keep,
        ]);
        await audit(db, ctx, id ? "update" : "create", "product", productId, { name: cols.name });
        return productId;
      });
      return json({ ok: true, id: saved, message: id ? "Produto atualizado." : "Produto cadastrado." });
    }

    if (action === "product-status") {
      const ctx = await getContext(request, "produtos", "write");
      const id = requireUuid(body.id, "Produto");
      const status = body.status === "inativo" ? "inativo" : "ativo";
      await tx(async (db) => {
        await owned(db, "products", id, ctx.companyId, "Produto");
        await db.query("update products set status = $3, updated_at = now() where id = $1 and company_id = $2", [id, ctx.companyId, status]);
        await audit(db, ctx, "status", "product", id, { status });
      });
      return json({ ok: true, message: status === "ativo" ? "Produto reativado." : "Produto desativado." });
    }

    if (action === "barcode-generate") {
      const ctx = await getContext(request, "produtos", "write");
      for (let i = 0; i < 10; i++) {
        const base = "20" + String(Math.floor(Math.random() * 1e10)).padStart(10, "0");
        const code = ean13(base);
        const used = await one("select 1 from product_barcodes where company_id = $1 and code = $2", [ctx.companyId, code]);
        if (!used) return json({ code });
      }
      throw new HttpError(500, "Não foi possível gerar um código. Tente de novo.");
    }

    if (action === "barcode-generate-missing") {
      const ctx = await getContext(request, "produtos", "write");
      const ids = Array.isArray(body.productIds) ? body.productIds.filter((x) => typeof x === "string").slice(0, 500) : null;
      const created = await tx(async (db) => {
        const r = await db.query(
          `select p.id from products p where p.company_id = $1 and p.status = 'ativo'
             and not exists (select 1 from product_barcodes b where b.product_id = p.id)
             and ($2::uuid[] is null or p.id = any($2::uuid[]))`,
          [ctx.companyId, ids],
        );
        let n = 0;
        for (const row of r.rows) {
          for (let i = 0; i < 10; i++) {
            const code = ean13("20" + String(Math.floor(Math.random() * 1e10)).padStart(10, "0"));
            const ins = await db.query(
              "insert into product_barcodes (company_id, product_id, code, factor, label) values ($1,$2,$3,1,'Interno') on conflict (company_id, code) do nothing",
              [ctx.companyId, row.id, code],
            );
            if (ins.rowCount) {
              n += 1;
              break;
            }
          }
        }
        await audit(db, ctx, "generate_barcodes", "product", null, { count: n });
        return n;
      });
      return json({ ok: true, count: created, message: created ? `${created} código(s) interno(s) gerado(s).` : "Todos os produtos já têm código." });
    }

    if (action === "supplier-delete") {
      const ctx = await getContext(request, "admin", "write");
      const id = requireUuid(body.id, "Fornecedor");
      await tx(async (db) => {
        const sup = await owned(db, "suppliers", id, ctx.companyId, "Fornecedor");
        const used = await db.one("select count(*)::int as n from purchase_orders where supplier_id = $1", [id]);
        if (used.n > 0) throw new HttpError(409, `${sup.trade_name} tem ${used.n} compra(s) no histórico. Bloqueie em vez de excluir.`, { code: "IN_USE" });
        await db.query("delete from suppliers where id = $1 and company_id = $2", [id, ctx.companyId]);
        await audit(db, ctx, "delete", "supplier", id, { name: sup.trade_name });
      });
      return json({ ok: true, message: "Fornecedor excluído." });
    }

    if (action === "category-save") {
      const ctx = await getContext(request, "categorias", "write");
      const parsed = categorySchema.safeParse(body);
      if (!parsed.success) throw new HttpError(400, "Revise os campos.", { fields: fieldErrors(parsed.error) });
      const input = parsed.data;
      const id = body.id ? requireUuid(body.id, "Categoria") : null;
      const allowed = dreLinesFor(input.kind).map((l) => l.id);
      if (input.dreLine && !allowed.includes(input.dreLine)) throw new HttpError(400, "Linha da DRE inválida para este tipo.", { fields: { dreLine: "Linha inválida" } });
      if (allowed.length && !input.dreLine && !input.parentId) throw new HttpError(400, "Escolha a linha da DRE.", { fields: { dreLine: "Obrigatório para receitas e despesas" } });
      try {
        const message = await tx(async (db) => {
          let dreLine = input.dreLine;
          if (input.parentId) {
            const parent = await db.one("select * from categories where id = $1 and company_id = $2 and kind = $3 and parent_id is null", [input.parentId, ctx.companyId, input.kind]);
            if (!parent || parent.id === id) throw new HttpError(400, "Categoria pai inválida.", { fields: { parentId: "Inválida" } });
            dreLine = dreLine ?? parent.dre_line;
            if (id) {
              const child = await db.one("select 1 from categories where parent_id = $1 limit 1", [id]);
              if (child) throw new HttpError(400, "Esta categoria tem subcategorias e não pode virar subcategoria.");
            }
          }
          if (id) {
            const r = await db.query(
              "update categories set name = $3, parent_id = $4, dre_line = $5, updated_at = now() where id = $1 and company_id = $2 and kind = $6",
              [id, ctx.companyId, input.name, input.parentId, dreLine, input.kind],
            );
            if (!r.rowCount) throw new HttpError(404, "Categoria não encontrada.");
            await audit(db, ctx, "update", "category", id, { name: input.name });
            return "Categoria atualizada.";
          }
          const row = await db.one("insert into categories (company_id, kind, name, parent_id, dre_line) values ($1,$2,$3,$4,$5) returning id", [
            ctx.companyId,
            input.kind,
            input.name,
            input.parentId,
            dreLine,
          ]);
          await audit(db, ctx, "create", "category", row.id, { name: input.name, kind: input.kind });
          return "Categoria criada.";
        });
        return json({ ok: true, message });
      } catch (error) {
        if (error?.code === "23505") throw new HttpError(409, "Já existe uma categoria com esse nome.", { fields: { name: "Nome repetido" } });
        throw error;
      }
    }

    if (action === "category-set-active") {
      const ctx = await getContext(request, "categorias", "write");
      const id = requireUuid(body.id, "Categoria");
      const active = Boolean(body.isActive);
      await tx(async (db) => {
        await db.query("update categories set is_active = $3, updated_at = now() where company_id = $2 and (id = $1 or parent_id = $1)", [id, ctx.companyId, active]);
        await audit(db, ctx, active ? "activate" : "deactivate", "category", id);
      });
      return json({ ok: true, message: active ? "Categoria reativada." : "Categoria desativada." });
    }

    if (action === "barcode-link") {
      const ctx = await getContext(request, "produtos", "write");
      const productId = requireUuid(body.productId, "Produto");
      const code = String(body.code ?? "").trim().replace(/\s/g, "").slice(0, 40);
      if (!code) throw new HttpError(400, "Informe o código.");
      const factor = Number(String(body.factor ?? 1).replace(",", ".")) || 1;
      await tx(async (db) => {
        await owned(db, "products", productId, ctx.companyId, "Produto");
        const other = await db.one("select product_id from product_barcodes where company_id = $1 and code = $2", [ctx.companyId, code]);
        if (other && other.product_id !== productId) throw new HttpError(409, "Este código já pertence a outro produto.");
        await db.query(
          `insert into product_barcodes (company_id, product_id, code, factor) values ($1,$2,$3,$4)
           on conflict (company_id, code) do update set factor = excluded.factor`,
          [ctx.companyId, productId, code, factor > 0 ? factor : 1],
        );
        await audit(db, ctx, "link_barcode", "product", productId, { code });
      });
      return json({ ok: true, message: "Código associado ao produto." });
    }

    return notFoundAction();
  },
});
