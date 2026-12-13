// Conexão com o Postgres da Vercel (Neon) e criação automática das tabelas.
// Não é preciso rodar SQL à mão: na primeira chamada o servidor cria o que faltar.
import pg from "pg";

// Datas puras (aaaa-mm-dd) chegam como texto, sem conversão de fuso; numeric vira número.
pg.types.setTypeParser(1082, (v) => v);
pg.types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));
pg.types.setTypeParser(20, (v) => (v === null ? null : Number(v)));

/**
 * Aceita os nomes de variável que a integração Neon/Postgres da Vercel cria.
 * Prefere a conexão direta (sem pooler), que mantém o search_path da sessão.
 */
export function databaseUrl() {
  const names = ["DATABASE_URL_UNPOOLED", "POSTGRES_URL_NON_POOLING", "DATABASE_URL", "POSTGRES_URL", "POSTGRES_PRISMA_URL"];
  for (const n of names) if (process.env[n]) return process.env[n];
  const found = Object.entries(process.env).filter(
    ([key, value]) => value && /(_DATABASE_URL|_POSTGRES_URL)(_UNPOOLED|_NON_POOLING)?$/.test(key) && /^postgres(ql)?:\/\//.test(value),
  );
  const direct = found.find(([key]) => /(_UNPOOLED|_NON_POOLING)$/.test(key));
  return (direct ?? found[0])?.[1] ?? null;
}

/**
 * Todas as tabelas ficam no esquema próprio "gestao", separadas de qualquer outra coisa
 * que já exista no mesmo banco (por exemplo, tabelas de versões antigas do app).
 */
const APP_SCHEMA = "gestao";

let pool = null;
function getPool() {
  if (!pool) {
    pool = new pg.Pool({ connectionString: databaseUrl(), max: 3, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 20_000 });
    pool.on("connect", (client) => {
      client.query(`set search_path to ${APP_SCHEMA}`).catch(() => {});
    });
    // Conexão ociosa derrubada pelo Neon: descarta sem derrubar a função.
    pool.on("error", (error) => console.error("[db] conexão encerrada:", error.message));
  }
  return pool;
}

export class DbNotConfigured extends Error {
  constructor() {
    super("O banco de dados ainda não foi conectado. Na Vercel: Storage → Neon → Connect Project e depois Redeploy.");
    this.status = 503;
    this.code = "DATABASE_NOT_CONFIGURED";
  }
}

// Versão do esquema. Ao mudar o SQL abaixo, some 1 e escreva a alteração em MIGRATIONS.
const SCHEMA_VERSION = 8;

const SCHEMA = `
create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  password_hash text not null,
  email_verified boolean not null default false,
  phone text,
  theme text not null default 'system' check (theme in ('system','light','dark')),
  avatar_file_id uuid,
  last_company_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists users_email_uq on users (lower(email));

create table if not exists sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  token_hash text not null unique,
  user_agent text,
  ip text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists sessions_user_idx on sessions (user_id);

create table if not exists auth_tokens (
  token_hash text primary key,
  user_id uuid not null references users(id) on delete cascade,
  purpose text not null check (purpose in ('verify','reset')),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists login_attempts (
  id bigserial primary key,
  key text not null,
  created_at timestamptz not null default now()
);
create index if not exists login_attempts_key_idx on login_attempts (key, created_at);

create table if not exists companies (
  id uuid primary key default gen_random_uuid(),
  trade_name text not null,
  legal_name text,
  document text,
  state_registration text,
  segment text not null,
  email text,
  phone text,
  whatsapp text,
  postal_code text,
  street text,
  number text,
  complement text,
  district text,
  city text,
  state text,
  tax_regime text,
  logo_file_id uuid,
  currency text not null default 'BRL',
  timezone text not null default 'America/Sao_Paulo',
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists memberships (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  role text not null check (role in ('proprietario','gerente','financeiro','estoque')),
  status text not null default 'active' check (status in ('active','disabled')),
  created_at timestamptz not null default now(),
  unique (company_id, user_id)
);
create index if not exists memberships_user_idx on memberships (user_id);

create table if not exists invitations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  email text not null,
  role text not null check (role in ('proprietario','gerente','financeiro','estoque')),
  token_hash text not null unique,
  invited_by uuid references users(id) on delete set null,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  accepted_by uuid references users(id) on delete set null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists invitations_pending_uq on invitations (company_id, lower(email))
  where accepted_at is null and revoked_at is null;

create table if not exists categories (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  kind text not null check (kind in ('fornecedor','despesa','receita','produto')),
  name text not null,
  parent_id uuid references categories(id) on delete cascade,
  dre_line text,
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists categories_company_idx on categories (company_id, kind);
create unique index if not exists categories_name_uq on categories
  (company_id, kind, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));

create table if not exists files (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references companies(id) on delete cascade,
  owner_user_id uuid references users(id) on delete set null,
  purpose text not null,
  mime_type text not null,
  size_bytes int not null check (size_bytes > 0 and size_bytes <= 1048576),
  data bytea not null,
  created_at timestamptz not null default now()
);

create table if not exists notifications (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  type text not null,
  title text not null,
  body text,
  link text,
  dedupe_key text,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);
create index if not exists notifications_user_idx on notifications (company_id, user_id, created_at desc);

create table if not exists audit_logs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  user_id uuid references users(id) on delete set null,
  action text not null,
  entity text not null,
  entity_id text,
  data jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_logs_company_idx on audit_logs (company_id, created_at desc);

-- A trilha de auditoria não pode ser alterada nem apagada.
create or replace function audit_logs_readonly() returns trigger language plpgsql as $$
begin
  raise exception 'audit_logs é somente inclusão';
end $$;
drop trigger if exists audit_logs_no_change on audit_logs;
create trigger audit_logs_no_change before update or delete on audit_logs
  for each row when (pg_trigger_depth() = 0) execute function audit_logs_readonly();

create table if not exists app_schema (version int not null);
`;

/* Fases 2 a 4: fornecedores, financeiro, recorrências, produtos, estoque, compras e anexos. */
const MIGRATION_2 = `
alter table companies add column if not exists settings jsonb not null default '{}'::jsonb;
alter table companies add column if not exists purchase_seq int not null default 0;
alter table files drop constraint if exists files_size_bytes_check;
alter table files add constraint files_size_bytes_check check (size_bytes > 0 and size_bytes <= 3145728);
create unique index if not exists notifications_dedupe_uq on notifications (company_id, user_id, dedupe_key) where dedupe_key is not null;

create table suppliers (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  trade_name text not null,
  legal_name text,
  document text,
  state_registration text,
  category_id uuid references categories(id) on delete set null,
  status text not null default 'ativo' check (status in ('ativo','inativo','bloqueado')),
  contact_name text,
  phone text,
  whatsapp text,
  email text,
  website text,
  postal_code text, street text, number text, complement text, district text, city text, state text,
  order_days int[] not null default '{}',
  delivery_days int[] not null default '{}',
  delivery_window text,
  order_cutoff text,
  lead_time_days int,
  min_order text,
  freight text,
  payment_methods text[] not null default '{}',
  payment_terms text,
  bank_name text, bank_agency text, bank_account text, pix_key text,
  rating_quality smallint check (rating_quality between 1 and 5),
  rating_price smallint check (rating_price between 1 and 5),
  rating_punctuality smallint check (rating_punctuality between 1 and 5),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index suppliers_company_idx on suppliers (company_id, lower(trade_name));

create table financial_accounts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  name text not null,
  kind text not null default 'banco' check (kind in ('caixa','banco','cartao','outro')),
  opening_balance numeric(14,2) not null default 0,
  opening_date date not null default '2000-01-01',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create index financial_accounts_company_idx on financial_accounts (company_id);

create table recurrence_rules (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  kind text not null check (kind in ('despesa','receita')),
  description text not null,
  supplier_id uuid references suppliers(id) on delete set null,
  category_id uuid references categories(id) on delete set null,
  account_id uuid references financial_accounts(id) on delete set null,
  payment_method text,
  amount numeric(14,2) not null check (amount > 0),
  variable_amount boolean not null default false,
  frequency text not null check (frequency in ('semanal','quinzenal','mensal','bimestral','trimestral','semestral','anual','dias')),
  interval_days int,
  start_date date not null,
  end_date date,
  max_occurrences int,
  is_active boolean not null default true,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table purchase_orders (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  number int not null,
  supplier_id uuid not null references suppliers(id),
  status text not null default 'rascunho' check (status in ('rascunho','pedido','parcial','recebido','cancelado')),
  order_date date not null,
  expected_date date,
  freight numeric(14,2) not null default 0,
  discount numeric(14,2) not null default 0,
  payment_terms text,
  payment_method text,
  generate_payables boolean not null default true,
  payables_generated boolean not null default false,
  invoice_number text,
  notes text,
  request_key text,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, number)
);
create unique index purchase_orders_request_uq on purchase_orders (company_id, request_key) where request_key is not null;
create index purchase_orders_company_idx on purchase_orders (company_id, order_date desc);

create table financial_entries (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  kind text not null check (kind in ('despesa','receita')),
  description text not null,
  supplier_id uuid references suppliers(id) on delete set null,
  category_id uuid references categories(id) on delete set null,
  account_id uuid references financial_accounts(id) on delete set null,
  payment_method text,
  amount numeric(14,2) not null check (amount > 0),
  competence_date date not null,
  due_date date not null,
  scheduled boolean not null default false,
  document_number text,
  notes text,
  group_id uuid,
  installment_number int,
  installment_count int,
  recurrence_id uuid references recurrence_rules(id) on delete set null,
  recurrence_date date,
  detached boolean not null default false,
  purchase_id uuid references purchase_orders(id) on delete set null,
  request_key text,
  canceled_at timestamptz,
  canceled_by uuid references users(id) on delete set null,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index financial_entries_request_idx on financial_entries (company_id, request_key) where request_key is not null;
create index financial_entries_due_idx on financial_entries (company_id, due_date);
create index financial_entries_comp_idx on financial_entries (company_id, competence_date);
create index financial_entries_supplier_idx on financial_entries (company_id, supplier_id);
create unique index financial_entries_recurrence_uq on financial_entries (recurrence_id, recurrence_date) where recurrence_id is not null;
create unique index financial_entries_purchase_uq on financial_entries (purchase_id, installment_number) where purchase_id is not null;

create table settlements (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  entry_id uuid not null references financial_entries(id) on delete cascade,
  paid_at date not null,
  amount numeric(14,2) not null check (amount > 0),
  interest numeric(14,2) not null default 0 check (interest >= 0),
  fine numeric(14,2) not null default 0 check (fine >= 0),
  discount numeric(14,2) not null default 0 check (discount >= 0),
  account_id uuid references financial_accounts(id) on delete set null,
  payment_method text,
  notes text,
  reversed_at timestamptz,
  reversed_by uuid references users(id) on delete set null,
  reverse_reason text,
  request_key text,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index settlements_request_uq on settlements (company_id, request_key) where request_key is not null;
create index settlements_entry_idx on settlements (entry_id);
create index settlements_company_idx on settlements (company_id, paid_at);

create table reminders (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  title text not null,
  kind text not null default 'lembrete' check (kind in ('lembrete','contrato','manutencao','pedido','outro')),
  date date not null,
  time text,
  notes text,
  done_at timestamptz,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index reminders_company_idx on reminders (company_id, date);

create table stock_locations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index stock_locations_name_uq on stock_locations (company_id, lower(name));

create table products (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  name text not null,
  type text not null default 'insumo' check (type in ('revenda','insumo','consumo')),
  sku text,
  category_id uuid references categories(id) on delete set null,
  brand text,
  description text,
  status text not null default 'ativo' check (status in ('ativo','inativo')),
  unit text not null default 'un',
  purchase_unit text,
  conversion_factor numeric(14,4) not null default 1 check (conversion_factor > 0),
  last_cost numeric(14,4),
  avg_cost numeric(14,4) not null default 0,
  sale_price numeric(14,2),
  min_qty numeric(14,3),
  ideal_qty numeric(14,3),
  default_location_id uuid references stock_locations(id) on delete set null,
  track_batches boolean not null default false,
  image_file_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index products_company_idx on products (company_id, lower(name));
create unique index products_sku_uq on products (company_id, lower(sku)) where sku is not null;

create table product_barcodes (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  code text not null,
  factor numeric(14,4) not null default 1 check (factor > 0),
  label text,
  created_at timestamptz not null default now(),
  unique (company_id, code)
);

create table supplier_products (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  supplier_id uuid not null references suppliers(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  supplier_code text,
  pack_description text,
  last_price numeric(14,4),
  notes text,
  created_at timestamptz not null default now(),
  unique (supplier_id, product_id)
);

create table stock_batches (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  code text not null,
  manufactured_on date,
  expires_on date,
  created_at timestamptz not null default now(),
  unique (product_id, code)
);

create table purchase_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  order_id uuid not null references purchase_orders(id) on delete cascade,
  product_id uuid not null references products(id),
  qty numeric(14,3) not null check (qty > 0),
  factor numeric(14,4) not null default 1 check (factor > 0),
  unit_label text,
  unit_price numeric(14,4) not null check (unit_price >= 0),
  received_qty numeric(14,3) not null default 0,
  sort_order int not null default 0
);
create index purchase_items_order_idx on purchase_items (order_id);

create table receipts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  order_id uuid not null references purchase_orders(id) on delete cascade,
  received_at date not null,
  notes text,
  request_key text not null,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (company_id, request_key)
);

create table stock_movements (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  product_id uuid not null references products(id),
  location_id uuid not null references stock_locations(id),
  batch_id uuid references stock_batches(id),
  type text not null,
  qty numeric(14,3) not null check (qty <> 0),
  unit_cost numeric(14,4) not null default 0,
  total_cost numeric(14,2) not null default 0,
  reason text,
  reference_type text,
  reference_id uuid,
  transfer_group uuid,
  reversal_of uuid unique references stock_movements(id),
  supplier_id uuid references suppliers(id) on delete set null,
  request_key text,
  occurred_at timestamptz not null default now(),
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index stock_movements_product_idx on stock_movements (company_id, product_id, location_id);
create index stock_movements_time_idx on stock_movements (company_id, occurred_at);
create unique index stock_movements_request_uq on stock_movements (company_id, request_key, product_id, location_id, type) where request_key is not null;

create or replace function stock_movements_readonly() returns trigger language plpgsql as $$
begin
  raise exception 'movimentações de estoque não podem ser alteradas: use estorno';
end $$;
create trigger stock_movements_no_change before update or delete on stock_movements
  for each row when (pg_trigger_depth() = 0) execute function stock_movements_readonly();

create table inventory_counts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  location_id uuid not null references stock_locations(id),
  status text not null default 'aberta' check (status in ('aberta','concluida','cancelada')),
  notes text,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  completed_by uuid references users(id) on delete set null
);
create table inventory_count_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  count_id uuid not null references inventory_counts(id) on delete cascade,
  product_id uuid not null references products(id),
  counted_qty numeric(14,3),
  system_qty numeric(14,3),
  unique (count_id, product_id)
);

create table attachments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  entity text not null check (entity in ('supplier','entry','purchase','product')),
  entity_id uuid not null,
  file_id uuid not null references files(id) on delete cascade,
  name text not null,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index attachments_entity_idx on attachments (company_id, entity, entity_id);

create table company_jobs (
  company_id uuid primary key references companies(id) on delete cascade,
  last_run date not null
);

insert into stock_locations (company_id, name)
  select c.id, l.name from companies c cross join (values ('Depósito'), ('Cozinha'), ('Bar')) as l(name)
  on conflict do nothing;
insert into financial_accounts (company_id, name, kind) select id, 'Caixa', 'caixa' from companies;
`;

// Alterações do esquema, aplicadas em ordem. Nunca edite uma versão já publicada: crie a próxima.
const MIGRATIONS = {
  2: MIGRATION_2,
  // Índices para saldos por lote e por produto com muitas movimentações (ex.: conta de demonstração).
  3: `
create index if not exists stock_movements_batch_idx on stock_movements (batch_id) where batch_id is not null;
create index if not exists stock_movements_product_only_idx on stock_movements (product_id);
create index if not exists stock_batches_product_idx on stock_batches (product_id);
create index if not exists settlements_account_idx on settlements (account_id);
create index if not exists financial_entries_purchase_idx on financial_entries (purchase_id) where purchase_id is not null;
`,
  // Tarefas, comentários, especiais, catálogos de fornecedores e importação de NF-e.
  4: `
alter table files drop constraint if exists files_size_bytes_check;
alter table files add constraint files_size_bytes_check check (size_bytes > 0 and size_bytes <= 4404019);

create table if not exists tasks (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  title text not null,
  description text,
  category text not null default 'outros',
  priority text not null default 'normal' check (priority in ('baixa','normal','alta','urgente')),
  status text not null default 'aberta' check (status in ('aberta','andamento','concluida','cancelada')),
  assigned_to uuid references users(id) on delete set null,
  due_date date,
  due_time text,
  entity text,
  entity_id uuid,
  completed_at timestamptz,
  completed_by uuid references users(id) on delete set null,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tasks_company_idx on tasks (company_id, status, due_date);
create index if not exists tasks_assigned_idx on tasks (company_id, assigned_to, status);

create table if not exists comments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  entity text not null,
  entity_id uuid not null,
  body text not null,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists comments_entity_idx on comments (company_id, entity, entity_id, created_at);

create table if not exists marks (
  company_id uuid not null references companies(id) on delete cascade,
  entity text not null,
  entity_id uuid not null,
  note text,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (company_id, entity, entity_id)
);

create table if not exists supplier_catalogs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  supplier_id uuid not null references suppliers(id) on delete cascade,
  title text not null,
  source text not null default 'arquivo',
  file_id uuid references files(id) on delete set null,
  file_name text,
  valid_until date,
  status text not null default 'pronto' check (status in ('pronto','erro')),
  error text,
  item_count int not null default 0,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists supplier_catalogs_idx on supplier_catalogs (company_id, supplier_id, created_at desc);

create table if not exists catalog_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  catalog_id uuid not null references supplier_catalogs(id) on delete cascade,
  name text not null,
  brand text,
  code text,
  pack text,
  unit text,
  pack_qty numeric(14,4),
  price numeric(14,4) not null,
  unit_price numeric(14,4)
);
create index if not exists catalog_items_catalog_idx on catalog_items (catalog_id);

alter table purchase_orders add column if not exists nfe_key text;
create unique index if not exists purchase_orders_nfe_uq on purchase_orders (company_id, nfe_key) where nfe_key is not null;
alter table users add column if not exists blocked_at timestamptz;
`,
  // Cotação mágica: catálogo sem fornecedor cadastrado (nome lido pela IA).
  5: `
alter table supplier_catalogs alter column supplier_id drop not null;
alter table supplier_catalogs add column if not exists supplier_name text;
`,
  // Ajustes gerais do sistema (antes do login): cores e logo da tela de login.
  6: `
create table if not exists app_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  data bytea,
  mime text,
  updated_at timestamptz not null default now()
);
`,
  // (7 não é usada: ficou reservada por uma versão descartada.)
  // NCM do produto (classificação fiscal, 8 números).
  8: `
alter table products add column if not exists ncm text;
`,
};

let ready = null;

async function ensureSchema() {
  const client = await getPool().connect();
  try {
    // Lock dentro da transação: funciona também pelo pooler do Neon.
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(727001)");
    await client.query(`create schema if not exists ${APP_SCHEMA}`);
    await client.query(`set local search_path to ${APP_SCHEMA}`);
    const exists = await client.query(`select to_regclass('${APP_SCHEMA}.app_schema') is not null as ok`);
    let version = 0;
    if (exists.rows[0].ok) {
      const r = await client.query("select version from app_schema limit 1");
      version = r.rows[0]?.version ?? 0;
    }
    if (version === 0) {
      await client.query(SCHEMA);
      await client.query("delete from app_schema");
      await client.query("insert into app_schema (version) values (1)");
      version = 1;
    }
    if (version < SCHEMA_VERSION) {
      for (let v = version + 1; v <= SCHEMA_VERSION; v++) if (MIGRATIONS[v]) await client.query(MIGRATIONS[v]);
      await client.query("update app_schema set version = $1", [SCHEMA_VERSION]);
    }
    await client.query("commit");
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function init() {
  if (!databaseUrl()) throw new DbNotConfigured();
  ready ??= ensureSchema().catch((error) => {
    ready = null;
    throw error;
  });
  await ready;
  return getPool();
}

/** Consulta simples. */
export async function query(text, params = []) {
  const p = await init();
  return p.query(text, params);
}

/** Uma linha (ou null). */
export async function one(text, params = []) {
  const r = await query(text, params);
  return r.rows[0] ?? null;
}

/** Executa várias consultas numa transação. */
export async function tx(fn) {
  const p = await init();
  const client = await p.connect();
  try {
    await client.query("begin");
    const result = await fn({
      query: (text, params = []) => client.query(text, params),
      one: async (text, params = []) => (await client.query(text, params)).rows[0] ?? null,
    });
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

/** Registra uma alteração na auditoria (sem dados sensíveis). */
export function audit(db, ctx, action, entity, entityId = null, data = null) {
  return db.query(
    "insert into audit_logs (company_id, user_id, action, entity, entity_id, data) values ($1,$2,$3,$4,$5,$6)",
    [ctx.companyId, ctx.userId, action, entity, entityId, data ? JSON.stringify(data) : null],
  );
}
