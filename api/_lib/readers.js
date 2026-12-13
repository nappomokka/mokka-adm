// Leituras com IA para cadastro e lançamentos:
//   identifyProduct  foto de um produto → dados para o cadastro
//   extractRegistry  nota fiscal (PDF/foto), planilha, CSV ou texto colado → produtos e fornecedores
//   readEntry        foto/PDF de nota, cupom, boleto ou comprovante → receita ou despesa
import { onlyDigits, PAYMENT_METHODS, PRODUCT_TYPES, round2, round4, UNITS } from "../../src/shared.js";
import { claudeTool } from "./claude.js";
import { HttpError } from "./http.js";

const UNIT_KEYS = Object.keys(UNITS);
const TYPE_KEYS = Object.keys(PRODUCT_TYPES);
const str = (v, max) => (typeof v === "string" && v.trim() ? v.replace(/\s+/g, " ").trim().slice(0, max) : null);
const pos = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);
const isoDate = (v) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const ean = (v) => {
  const d = onlyDigits(String(v ?? ""));
  return [8, 12, 13, 14].includes(d.length) ? d : null;
};

/** Conteúdo da mensagem para a IA a partir de { pdf } | { image: { data, mimeType } } | { text }. */
function contentOf(source, label) {
  const content = [];
  if (source.pdf) content.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: source.pdf.toString("base64") } });
  if (source.image) content.push({ type: "image", source: { type: "base64", media_type: source.image.mimeType, data: source.image.data.toString("base64") } });
  if (source.text) content.push({ type: "text", text: `${label}${source.fileName ? ` (arquivo "${source.fileName}")` : ""}:\n\n${source.text.slice(0, 300_000)}` });
  return content;
}

const categoryList = (cats) => (cats.length ? cats.map((c) => `${c.id} = ${c.name}`).join("\n") : "(nenhuma categoria cadastrada)");

/* ---------- 1. Produto pela foto ---------- */

const PRODUCT_TOOL = {
  name: "identificar_produto",
  description: "Registra os dados do produto que aparece na foto, para o cadastro de estoque de um bar ou restaurante.",
  input_schema: {
    type: "object",
    properties: {
      identificado: { type: "boolean", description: "false se a foto não mostra um produto reconhecível" },
      nome: { type: ["string", "null"], description: "Nome do produto para o cadastro, curto e claro, com tamanho/volume. Ex.: 'Cerveja Heineken long neck 330 ml', 'Azeite extra virgem Gallo 500 ml'" },
      marca: { type: ["string", "null"] },
      tipo: { type: "string", enum: TYPE_KEYS, description: "revenda = vendido ao cliente como está (bebidas, etc.); insumo = ingrediente de preparo; consumo = limpeza, descartáveis, escritório" },
      unidade: { type: "string", enum: UNIT_KEYS, description: "Unidade em que o estoque é contado. Embalagem individual = un; vendido a granel = kg ou L" },
      unidade_compra: { type: ["string", "null"], enum: [...UNIT_KEYS, null], description: "Se a foto mostra uma embalagem com várias unidades (caixa, fardo), a unidade dessa embalagem" },
      fator: { type: ["number", "null"], description: "Quantas unidades de estoque vêm na embalagem de compra (ex.: fardo com 12 latas = 12)" },
      codigo_barras: { type: ["string", "null"], description: "Números do código de barras (EAN) se estiverem legíveis na foto; não invente" },
      categoria_id: { type: ["string", "null"], description: "id da categoria mais adequada da lista, ou null" },
      ncm: { type: ["string", "null"], description: "NCM (8 números) mais provável para este produto, só se tiver boa certeza; senão null" },
      descricao: { type: ["string", "null"], description: "Detalhes úteis lidos no rótulo (sabor, tipo, teor alcoólico), em uma frase" },
      confianca: { type: "string", enum: ["alta", "media", "baixa"] },
    },
    required: ["identificado", "tipo", "unidade", "confianca"],
  },
};

export async function identifyProduct(image, categories) {
  const out = await claudeTool({
    system: "Você identifica produtos em fotos para o cadastro de estoque de bares e restaurantes no Brasil. Responda em português do Brasil.",
    messages: [
      {
        role: "user",
        content: [
          ...contentOf({ image }),
          {
            type: "text",
            text: `Identifique o produto desta foto e chame identificar_produto uma vez. Leia marca, volume/peso e o código de barras só se estiverem visíveis. Não invente dados.\n\nCategorias de produto da empresa (id = nome):\n${categoryList(categories)}`,
          },
        ],
      },
    ],
    tool: PRODUCT_TOOL,
    maxTokens: 6000,
  });
  if (out.identificado === false || !str(out.nome, 160)) throw new HttpError(422, "Não consegui identificar o produto nesta foto. Tente com o rótulo de frente e bem iluminado.");
  const purchaseUnit = UNITS[out.unidade_compra] && out.unidade_compra !== out.unidade ? out.unidade_compra : null;
  return {
    name: str(out.nome, 160),
    brand: str(out.marca, 80),
    type: TYPE_KEYS.includes(out.tipo) ? out.tipo : "insumo",
    unit: UNITS[out.unidade] ? out.unidade : "un",
    purchaseUnit,
    conversionFactor: purchaseUnit ? (pos(out.fator) ?? 1) : 1,
    barcode: ean(out.codigo_barras),
    categoryId: categories.some((c) => c.id === out.categoria_id) ? out.categoria_id : null,
    ncm: /^\d{8}$/.test(onlyDigits(String(out.ncm ?? ""))) ? onlyDigits(String(out.ncm)) : null,
    description: str(out.descricao, 300),
    confidence: ["alta", "media", "baixa"].includes(out.confianca) ? out.confianca : "media",
  };
}

/* ---------- 2. Produtos e fornecedores de nota, planilha ou texto ---------- */

const REGISTRY_TOOL = {
  name: "registrar_cadastro",
  description: "Registra os fornecedores e os produtos encontrados no documento, para cadastrar no sistema.",
  input_schema: {
    type: "object",
    properties: {
      fornecedores: {
        type: "array",
        items: {
          type: "object",
          properties: {
            ref: { type: "string", description: "Identificador curto deste fornecedor no documento (ex.: 'f1'), usado nos produtos" },
            nome: { type: "string", description: "Nome fantasia (ou razão social se não houver)" },
            razao_social: { type: ["string", "null"] },
            cnpj: { type: ["string", "null"], description: "CNPJ ou CPF, só se aparecer" },
            telefone: { type: ["string", "null"] },
            email: { type: ["string", "null"] },
            contato: { type: ["string", "null"], description: "Nome da pessoa de contato" },
            cidade: { type: ["string", "null"] },
            uf: { type: ["string", "null"] },
          },
          required: ["ref", "nome"],
        },
      },
      produtos: {
        type: "array",
        items: {
          type: "object",
          properties: {
            nome: { type: "string", description: "Nome do produto, legível (não tudo em maiúsculas), com tamanho/volume" },
            marca: { type: ["string", "null"] },
            tipo: { type: "string", enum: TYPE_KEYS },
            unidade: { type: "string", enum: UNIT_KEYS, description: "Unidade de estoque (un, kg, L…)" },
            unidade_compra: { type: ["string", "null"], enum: [...UNIT_KEYS, null] },
            fator: { type: ["number", "null"], description: "Unidades de estoque por embalagem de compra" },
            codigo_barras: { type: ["string", "null"], description: "EAN/GTIN, se houver" },
            codigo_fornecedor: { type: ["string", "null"], description: "Código do produto no fornecedor, se houver" },
            ncm: { type: ["string", "null"], description: "NCM (8 números) se aparecer no documento (nas notas fiscais aparece por item)" },
            fornecedor_ref: { type: ["string", "null"], description: "ref do fornecedor deste produto, se houver" },
            preco_compra: { type: ["number", "null"], description: "Preço de compra da embalagem, em reais" },
            preco_venda: { type: ["number", "null"], description: "Preço de venda ao cliente, se o documento trouxer" },
            categoria_id: { type: ["string", "null"], description: "id da categoria da lista, ou null" },
          },
          required: ["nome", "tipo", "unidade"],
        },
      },
    },
    required: ["fornecedores", "produtos"],
  },
};

export async function extractRegistry(source, categories) {
  const out = await claudeTool({
    system:
      "Você organiza cadastros de produtos e fornecedores para bares e restaurantes no Brasil. Lê notas fiscais (DANFE), listas, planilhas e textos soltos com precisão e não inventa dados.",
    messages: [
      {
        role: "user",
        content: [
          ...contentOf(source, "Conteúdo enviado"),
          {
            type: "text",
            text: `Encontre TODOS os produtos e fornecedores deste conteúdo e chame registrar_cadastro uma vez.
Regras: numa nota fiscal, o fornecedor é o emitente e os produtos são os itens. Numa lista só de fornecedores, deixe produtos vazio (e vice-versa). Junte linhas repetidas do mesmo produto. Escreva nomes legíveis, sem códigos no meio. Se não souber o tipo, use insumo.

Categorias de produto da empresa (id = nome):
${categoryList(categories)}`,
          },
        ],
      },
    ],
    tool: REGISTRY_TOOL,
    maxTokens: 32000,
  });
  const suppliers = (Array.isArray(out.fornecedores) ? out.fornecedores : [])
    .map((s) => ({
      ref: str(s.ref, 20) ?? "",
      name: str(s.nome, 120),
      legalName: str(s.razao_social, 160),
      document: (() => {
        const d = onlyDigits(String(s.cnpj ?? ""));
        return d.length === 14 || d.length === 11 ? d : null;
      })(),
      phone: str(s.telefone, 40),
      email: str(s.email, 120)?.toLowerCase() ?? null,
      contactName: str(s.contato, 80),
      city: str(s.cidade, 80),
      state: str(s.uf, 2)?.toUpperCase() ?? null,
    }))
    .filter((s) => s.name)
    .slice(0, 300);
  const products = (Array.isArray(out.produtos) ? out.produtos : [])
    .map((p) => {
      const unit = UNITS[p.unidade] ? p.unidade : "un";
      const purchaseUnit = UNITS[p.unidade_compra] && p.unidade_compra !== unit ? p.unidade_compra : null;
      return {
        name: str(p.nome, 160),
        brand: str(p.marca, 80),
        type: TYPE_KEYS.includes(p.tipo) ? p.tipo : "insumo",
        unit,
        purchaseUnit,
        conversionFactor: purchaseUnit ? round4(pos(p.fator) ?? 1) : 1,
        barcode: ean(p.codigo_barras),
        supplierCode: str(p.codigo_fornecedor, 40),
        ncm: /^\d{8}$/.test(onlyDigits(String(p.ncm ?? ""))) ? onlyDigits(String(p.ncm)) : null,
        supplierRef: str(p.fornecedor_ref, 20),
        purchasePrice: pos(p.preco_compra) ? round2(p.preco_compra) : null,
        salePrice: pos(p.preco_venda) ? round2(p.preco_venda) : null,
        categoryId: categories.some((c) => c.id === p.categoria_id) ? p.categoria_id : null,
      };
    })
    .filter((p) => p.name)
    .slice(0, 2000);
  if (!suppliers.length && !products.length) throw new HttpError(422, "Não encontrei produtos nem fornecedores neste conteúdo.");
  return { suppliers, products };
}

/* ---------- 3. Receita ou despesa pela foto ---------- */

const ENTRY_TOOL = {
  name: "ler_lancamento",
  description: "Registra o lançamento financeiro lido no documento (nota, cupom, boleto, recibo, comprovante de Pix ou de cartão).",
  input_schema: {
    type: "object",
    properties: {
      legivel: { type: "boolean", description: "false se não há documento financeiro legível" },
      tipo: { type: "string", enum: ["despesa", "receita"], description: "Do ponto de vista da empresa: pagou/vai pagar = despesa; recebeu/vai receber = receita" },
      motivo: { type: "string", description: "Uma frase curta explicando por que é receita ou despesa" },
      documento: { type: "string", description: "O que é: nota fiscal, cupom, boleto, recibo, comprovante de Pix…" },
      descricao: { type: "string", description: "Descrição curta para o lançamento. Ex.: 'Compra de hortifrúti', 'Conta de luz novembro'" },
      outra_parte: { type: ["string", "null"], description: "Nome de quem emitiu (despesa) ou de quem pagou (receita)" },
      outra_parte_documento: { type: ["string", "null"], description: "CNPJ/CPF da outra parte, se aparecer" },
      valor: { type: ["number", "null"], description: "Valor total a pagar/receber em reais" },
      vencimento: { type: ["string", "null"], description: "aaaa-mm-dd. Para boleto, o vencimento; para pagamento já feito, a data do pagamento" },
      emissao: { type: ["string", "null"], description: "aaaa-mm-dd da emissão/competência" },
      ja_pago: { type: "boolean", description: "true se o documento comprova que já foi pago/recebido (cupom pago, comprovante de Pix, recibo)" },
      forma_pagamento: { type: ["string", "null"], enum: [...Object.keys(PAYMENT_METHODS), null] },
      numero_documento: { type: ["string", "null"], description: "Número da nota, do recibo ou a linha digitável do boleto" },
      categoria_id: { type: ["string", "null"], description: "id da categoria da lista que combina com o tipo escolhido, ou null" },
      confianca: { type: "string", enum: ["alta", "media", "baixa"] },
    },
    required: ["legivel", "tipo", "motivo", "descricao", "ja_pago", "confianca"],
  },
};

export async function readEntry(source, categories, company) {
  const out = await claudeTool({
    system: "Você lê documentos financeiros (notas, cupons, boletos, recibos, comprovantes) de bares e restaurantes no Brasil. Valores em reais. Não invente dados.",
    messages: [
      {
        role: "user",
        content: [
          ...contentOf(source, "Documento"),
          {
            type: "text",
            text: `A empresa é ${company.name}${company.document ? ` (CNPJ ${company.document})` : ""}. Leia o documento e chame ler_lancamento uma vez, dizendo se para ela é receita ou despesa.

Categorias da empresa (id = tipo · nome):
${categories.length ? categories.map((c) => `${c.id} = ${c.kind} · ${c.name}`).join("\n") : "(nenhuma)"}`,
          },
        ],
      },
    ],
    tool: ENTRY_TOOL,
    maxTokens: 6000,
  });
  if (out.legivel === false) throw new HttpError(422, "Não encontrei um documento financeiro legível nesta foto. Tente de novo com o documento inteiro e sem reflexo.");
  const kind = out.tipo === "receita" ? "receita" : "despesa";
  const cat = categories.find((c) => c.id === out.categoria_id && c.kind === kind);
  return {
    kind,
    reason: str(out.motivo, 240),
    documentType: str(out.documento, 60),
    description: str(out.descricao, 160) ?? (kind === "receita" ? "Receita" : "Despesa"),
    counterparty: str(out.outra_parte, 160),
    counterpartyDocument: (() => {
      const d = onlyDigits(String(out.outra_parte_documento ?? ""));
      return d.length === 14 || d.length === 11 ? d : null;
    })(),
    amount: pos(out.valor) ? round2(out.valor) : null,
    dueDate: isoDate(out.vencimento),
    competenceDate: isoDate(out.emissao),
    paid: out.ja_pago === true,
    paymentMethod: PAYMENT_METHODS[out.forma_pagamento] ? out.forma_pagamento : null,
    documentNumber: str(out.numero_documento, 60),
    categoryId: cat?.id ?? null,
    confidence: ["alta", "media", "baixa"].includes(out.confianca) ? out.confianca : "media",
  };
}
