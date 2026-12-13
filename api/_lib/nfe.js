// Importação de NF-e (XML lido no navegador e enviado já estruturado).
// Casa fornecedor (CNPJ) e produtos (código de barras ou código do fornecedor), cadastra o que faltar,
// e pode lançar a compra já recebida: estoque com custo, contas a pagar pelas duplicatas da nota.
import { formatDate, isIsoDate, isValidGtin, onlyDigits, round2, round4, UNITS, unitFromInvoice } from "../../src/shared.js";
import { addMovement, ensureBatch, owned } from "./biz.js";
import { HttpError, isUuid } from "./http.js";
import { audit } from "./db.js";

const TPAG = { "01": "dinheiro", "03": "cartao_credito", "04": "cartao_debito", "15": "boleto", "16": "transferencia", "17": "pix", "18": "transferencia" };
const num = (v) => {
  const n = Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};
const txt = (v, max = 200) => String(v ?? "").trim().slice(0, max) || null;

/** Valida e normaliza a nota enviada pelo navegador. */
export function normalizeNote(raw) {
  const n = raw ?? {};
  const key = onlyDigits(n.key).slice(0, 44);
  if (key.length !== 44) throw new HttpError(400, "XML sem chave de acesso válida: confira se é uma NF-e.");
  const items = (Array.isArray(n.items) ? n.items : []).slice(0, 400).map((it, i) => {
    const qCom = num(it.qCom);
    const qTrib = num(it.qTrib) || qCom;
    const factor = qCom > 0 ? round4(qTrib / qCom) : 1;
    return {
      index: i,
      code: txt(it.code, 60),
      ean: isValidGtin(onlyDigits(it.ean)) ? onlyDigits(it.ean) : null,
      eanTrib: isValidGtin(onlyDigits(it.eanTrib)) ? onlyDigits(it.eanTrib) : null,
      name: txt(it.name, 160) ?? `Item ${i + 1}`,
      ncm: txt(it.ncm, 10),
      uCom: txt(it.uCom, 10) ?? "UN",
      uTrib: txt(it.uTrib, 10) ?? txt(it.uCom, 10) ?? "UN",
      qCom,
      qTrib,
      factor: factor > 0 ? factor : 1,
      vUnCom: num(it.vUnCom),
      vProd: num(it.vProd),
      vDesc: num(it.vDesc),
      vOutro: num(it.vOutro) + num(it.vFrete) + num(it.vSeg),
      lot: txt(it.lot, 60),
      expiresOn: isIsoDate(it.expiresOn) ? it.expiresOn : null,
      manufacturedOn: isIsoDate(it.manufacturedOn) ? it.manufacturedOn : null,
    };
  });
  if (!items.length || items.some((i) => !(i.qCom > 0))) throw new HttpError(400, "A nota não tem itens com quantidade.");
  const s = n.supplier ?? {};
  return {
    key,
    number: txt(n.number, 20),
    series: txt(n.series, 5),
    issuedAt: isIsoDate(n.issuedAt) ? n.issuedAt : null,
    items,
    supplier: {
      document: onlyDigits(s.document).slice(0, 14),
      legalName: txt(s.legalName, 160),
      tradeName: txt(s.tradeName, 120) ?? txt(s.legalName, 120),
      stateRegistration: txt(s.stateRegistration, 30),
      phone: onlyDigits(s.phone).slice(0, 11) || null,
      street: txt(s.street, 160),
      number: txt(s.number, 20),
      district: txt(s.district, 80),
      city: txt(s.city, 80),
      state: txt(s.state, 2),
      postalCode: onlyDigits(s.postalCode).slice(0, 8) || null,
    },
    freight: num(n.freight),
    other: num(n.other) + num(n.insurance) + num(n.ipi) + num(n.st),
    discount: num(n.discount),
    total: num(n.total),
    paymentMethod: TPAG[String(n.tPag ?? "").padStart(2, "0")] ?? null,
    duplicates: (Array.isArray(n.duplicates) ? n.duplicates : [])
      .map((d) => ({ number: txt(d.number, 20), due: isIsoDate(d.due) ? d.due : null, amount: round2(num(d.amount)) }))
      .filter((d) => d.due && d.amount > 0)
      .slice(0, 24),
  };
}

/** Descobre o que já existe no cadastro. */
export async function previewNote(db, ctx, note) {
  const dup = await db.one("select id, number from purchase_orders where company_id = $1 and nfe_key = $2", [ctx.companyId, note.key]);
  const supplier = note.supplier.document
    ? await db.one("select id, trade_name, status from suppliers where company_id = $1 and document = $2 limit 1", [ctx.companyId, note.supplier.document])
    : null;
  const items = [];
  for (const it of note.items) {
    let match = null;
    for (const code of [it.eanTrib, it.ean].filter(Boolean)) {
      const r = await db.one(
        "select p.id, p.name, p.unit, b.factor from product_barcodes b join products p on p.id = b.product_id where b.company_id = $1 and b.code = $2",
        [ctx.companyId, code],
      );
      if (r) {
        match = { productId: r.id, name: r.name, unit: r.unit, by: "código de barras" };
        break;
      }
    }
    if (!match && supplier && it.code) {
      const r = await db.one(
        "select p.id, p.name, p.unit from supplier_products sp join products p on p.id = sp.product_id where sp.supplier_id = $1 and sp.supplier_code = $2",
        [supplier.id, it.code],
      );
      if (r) match = { productId: r.id, name: r.name, unit: r.unit, by: "código do fornecedor" };
    }
    const unit = unitFromInvoice(it.factor > 1 ? it.uTrib : it.uCom);
    items.push({
      index: it.index,
      match,
      suggestion: {
        name: titleCase(it.name),
        unit,
        purchaseUnit: it.factor > 1 ? unitFromInvoice(it.uCom) : null,
        factor: it.factor,
      },
    });
  }
  return {
    duplicate: dup ? { id: dup.id, number: dup.number } : null,
    supplier: supplier ? { id: supplier.id, name: supplier.trade_name, status: supplier.status } : null,
    items,
  };
}

/** "AGUA MINERAL S/GAS 500ML" → "Agua Mineral S/gas 500ml" (só quando vem tudo em maiúsculas). */
function titleCase(s) {
  if (s !== s.toUpperCase()) return s;
  return s.toLowerCase().replace(/(^|\s)(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
}

/** Condição de pagamento a partir das duplicatas: "28/56" (dias depois da emissão). */
function termsFrom(note) {
  if (!note.duplicates.length || !note.issuedAt) return null;
  const days = note.duplicates.map((d) => Math.round((Date.parse(d.due) - Date.parse(note.issuedAt)) / 86400000)).map((d) => Math.max(0, d));
  return days.every((d) => d === 0) ? "à vista" : days.join("/");
}

/**
 * Importa a nota. opts = { mode: 'receber' | 'cadastrar', supplierId?, locationId, receivedAt, items: [{ index, action, productId, name, unit, type }] }
 * helpers = { nextPurchaseNumber, generatePayables }
 */
export async function importNote(db, ctx, note, opts, helpers) {
  const dup = await db.one("select id, number from purchase_orders where company_id = $1 and nfe_key = $2", [ctx.companyId, note.key]);
  if (dup && opts.mode === "receber") throw new HttpError(409, `Esta nota já foi lançada na compra #${dup.number}.`, { id: dup.id });
  const receivedAt = isIsoDate(opts.receivedAt) ? opts.receivedAt : ctx.today;
  if (receivedAt > ctx.today) throw new HttpError(400, "Data de recebimento no futuro.");
  const location = opts.locationId ? await owned(db, "stock_locations", opts.locationId, ctx.companyId, "Local") : null;
  if (opts.mode === "receber" && !location) throw new HttpError(400, "Escolha o local onde a mercadoria entra.");

  // Fornecedor: o escolhido, o do mesmo CNPJ ou um novo com os dados da nota.
  let supplier = null;
  if (opts.supplierId) supplier = await owned(db, "suppliers", opts.supplierId, ctx.companyId, "Fornecedor");
  if (!supplier && note.supplier.document) {
    supplier = await db.one("select * from suppliers where company_id = $1 and document = $2 limit 1", [ctx.companyId, note.supplier.document]);
  }
  let supplierCreated = false;
  if (!supplier) {
    const s = note.supplier;
    supplier = await db.one(
      `insert into suppliers (company_id, trade_name, legal_name, document, state_registration, phone, street, number, district, city, state, postal_code,
         payment_terms, payment_methods, notes)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'Cadastrado pela importação de NF-e.') returning *`,
      [ctx.companyId, s.tradeName ?? "Fornecedor da nota", s.legalName, s.document || null, s.stateRegistration, s.phone, s.street, s.number, s.district, s.city, s.state, s.postalCode, termsFrom(note), note.paymentMethod ? [note.paymentMethod] : []],
    );
    supplierCreated = true;
  }
  if (supplier.status === "bloqueado" && opts.mode === "receber") throw new HttpError(409, `${supplier.trade_name} está bloqueado. Reative antes de lançar a compra.`);

  const decisions = new Map((Array.isArray(opts.items) ? opts.items : []).map((d) => [Number(d.index), d]));
  const lines = [];
  let createdProducts = 0;
  let linkedCodes = 0;
  for (const it of note.items) {
    const d = decisions.get(it.index) ?? { action: "novo" };
    if (d.action === "ignorar") continue;
    let product;
    if (d.action === "vincular") {
      if (!isUuid(d.productId)) throw new HttpError(400, `Escolha o produto para "${it.name}".`);
      product = await owned(db, "products", d.productId, ctx.companyId, "Produto");
    } else {
      const unit = UNITS[d.unit] ? d.unit : unitFromInvoice(it.factor > 1 ? it.uTrib : it.uCom);
      const purchaseUnit = it.factor > 1 ? unitFromInvoice(it.uCom) : null;
      const type = ["revenda", "insumo", "consumo"].includes(d.type) ? d.type : "insumo";
      const name = String(d.name ?? "").trim().slice(0, 160) || titleCase(it.name);
      product = await db.one(
        `insert into products (company_id, name, type, unit, purchase_unit, conversion_factor, default_location_id, ncm)
         values ($1,$2,$3,$4,$5,$6,$7,$8) returning *`,
        [ctx.companyId, name, type, unit, purchaseUnit, it.factor > 0 ? it.factor : 1, location?.id ?? null, /^\d{8}$/.test(String(it.ncm ?? "")) ? it.ncm : null],
      );
      createdProducts += 1;
    }
    // Códigos da nota: unidade (cEANTrib) e embalagem de compra (cEAN), se ainda não forem de outro produto.
    const codes = [];
    if (it.eanTrib) codes.push([it.eanTrib, 1, "Unidade"]);
    if (it.ean && it.ean !== it.eanTrib) codes.push([it.ean, it.factor, it.factor > 1 ? "Embalagem de compra" : "Unidade"]);
    for (const [code, factor, label] of codes) {
      const r = await db.query(
        `insert into product_barcodes (company_id, product_id, code, factor, label) values ($1,$2,$3,$4,$5) on conflict (company_id, code) do nothing`,
        [ctx.companyId, product.id, code, factor, label],
      );
      linkedCodes += r.rowCount;
    }
    await db.query(
      `insert into supplier_products (company_id, supplier_id, product_id, supplier_code, pack_description, last_price) values ($1,$2,$3,$4,$5,$6)
       on conflict (supplier_id, product_id) do update set supplier_code = coalesce(excluded.supplier_code, supplier_products.supplier_code),
         pack_description = coalesce(excluded.pack_description, supplier_products.pack_description), last_price = excluded.last_price`,
      [ctx.companyId, supplier.id, product.id, it.code, it.factor > 1 ? `${it.uCom} com ${it.factor} ${product.unit}` : it.uCom, it.vUnCom],
    );
    lines.push({ it, product });
  }
  if (!lines.length) throw new HttpError(400, "Todos os itens foram ignorados.");

  let order = null;
  if (opts.mode === "receber") {
    const number = await helpers.nextPurchaseNumber(db, ctx.companyId);
    const itemDiscount = lines.reduce((a, l) => a + l.it.vDesc, 0);
    const itemOther = lines.reduce((a, l) => a + l.it.vOutro, 0);
    const discount = round2(Math.max(note.discount, itemDiscount));
    const freight = round2(note.freight + note.other + (note.freight || note.other ? 0 : itemOther));
    const orderDate = note.issuedAt ?? receivedAt;
    order = await db.one(
      `insert into purchase_orders (company_id, number, supplier_id, status, order_date, expected_date, freight, discount, payment_terms, payment_method,
         generate_payables, invoice_number, notes, created_by, nfe_key)
       values ($1,$2,$3,'pedido',$4,$5,$6,$7,$8,$9,true,$10,$11,$12,$13) returning *`,
      [
        ctx.companyId,
        number,
        supplier.id,
        orderDate,
        receivedAt,
        freight,
        discount,
        termsFrom(note) ?? supplier.payment_terms,
        note.paymentMethod ?? supplier.payment_methods?.[0] ?? null,
        note.number ? `NF ${note.number}${note.series ? `-${note.series}` : ""}` : null,
        `Importada da NF-e ${note.key}.`,
        ctx.userId,
        note.key,
      ],
    );
    let i = 0;
    const items = [];
    for (const { it, product } of lines) {
      const r = await db.one(
        "insert into purchase_items (company_id, order_id, product_id, qty, factor, unit_label, unit_price, received_qty, sort_order) values ($1,$2,$3,$4,$5,$6,$7,$4,$8) returning id",
        [ctx.companyId, order.id, product.id, it.qCom, it.factor, it.factor > 1 ? unitFromInvoice(it.uCom) : product.unit, it.vUnCom, i++],
      );
      items.push({ id: r.id, it, product });
    }
    // Contas a pagar: pelas duplicatas da nota; sem duplicatas, pela condição do fornecedor.
    if (note.duplicates.length) {
      const parts = note.duplicates;
      for (let k = 0; k < parts.length; k++) {
        await db.query(
          `insert into financial_entries (company_id, kind, description, supplier_id, payment_method, amount, competence_date, due_date,
             document_number, purchase_id, installment_number, installment_count, created_by)
           values ($1,'despesa',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
          [ctx.companyId, `Compra #${number} · ${supplier.trade_name}`, supplier.id, order.payment_method, parts[k].amount, orderDate, parts[k].due, parts[k].number ? `Dup. ${parts[k].number}` : order.invoice_number, order.id, k + 1, parts.length, ctx.userId],
        );
      }
      await db.query("update purchase_orders set payables_generated = true where id = $1", [order.id]);
    } else {
      await helpers.generatePayables(db, ctx, order);
    }
    // Entrada no estoque com o custo da nota (frete e outras despesas rateados, desconto abatido).
    const subtotal = items.reduce((a, x) => a + x.it.qCom * x.it.vUnCom, 0);
    const allocation = subtotal > 0 ? 1 + (freight - discount) / subtotal : 1;
    const receipt = await db.one(
      "insert into receipts (company_id, order_id, received_at, notes, request_key, created_by) values ($1,$2,$3,$4,$5,$6) returning id",
      [ctx.companyId, order.id, receivedAt, "Recebido pela importação da NF-e.", `nfe:${note.key}`, ctx.userId],
    );
    for (const x of items) {
      let batchId = null;
      if (x.it.lot || x.product.track_batches) {
        batchId = await ensureBatch(db, ctx.companyId, x.product.id, x.it.lot ?? `NF${note.number ?? ""}`, x.it.expiresOn, x.it.manufacturedOn);
      }
      await addMovement(db, ctx, {
        productId: x.product.id,
        locationId: x.product.default_location_id ?? location.id,
        batchId,
        type: "compra",
        qty: round4(x.it.qCom * x.it.factor),
        unitCost: round4((x.it.vUnCom * allocation) / x.it.factor),
        supplierId: supplier.id,
        referenceType: "receipt",
        referenceId: receipt.id,
        reason: `Pedido #${number} · NF ${note.number ?? ""}`.trim(),
        occurredAt: `${receivedAt}T12:00:00-03:00`,
      });
    }
    await db.query("update purchase_orders set status = 'recebido', updated_at = now() where id = $1", [order.id]);
  }
  await audit(db, ctx, "import_nfe", "purchase", order?.id ?? null, { key: note.key, items: lines.length, createdProducts, supplierCreated });
  const parts = [];
  if (order) parts.push(`Compra #${order.number} lançada e recebida`);
  if (createdProducts) parts.push(`${createdProducts} produto(s) novo(s)`);
  if (linkedCodes) parts.push(`${linkedCodes} código(s) de barras`);
  if (supplierCreated) parts.push(`fornecedor ${supplier.trade_name} cadastrado`);
  return {
    orderId: order?.id ?? null,
    number: order?.number ?? null,
    message: `${parts.join(", ") || "Nada novo para cadastrar"}.${note.issuedAt ? ` Nota de ${formatDate(note.issuedAt)}.` : ""}`,
  };
}

