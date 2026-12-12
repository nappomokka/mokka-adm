// App: tema, sessão, rotas e o "casco" (menu lateral, barra de cima e navegação inferior).
import AccountBalanceWalletOutlined from "@mui/icons-material/AccountBalanceWalletOutlined";
import AddRounded from "@mui/icons-material/AddRounded";
import CalendarMonthOutlined from "@mui/icons-material/CalendarMonthOutlined";
import DocumentScannerOutlined from "@mui/icons-material/DocumentScannerOutlined";
import InsertChartOutlined from "@mui/icons-material/InsertChartOutlined";
import Inventory2Outlined from "@mui/icons-material/Inventory2Outlined";
import LocalShippingOutlined from "@mui/icons-material/LocalShippingOutlined";
import LogoutRounded from "@mui/icons-material/LogoutRounded";
import MenuRounded from "@mui/icons-material/MenuRounded";
import CheckRounded from "@mui/icons-material/CheckRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import AddBoxOutlined from "@mui/icons-material/AddBoxOutlined";
import IosShareRounded from "@mui/icons-material/IosShareRounded";
import MoreVertRounded from "@mui/icons-material/MoreVertRounded";
import StorefrontOutlined from "@mui/icons-material/StorefrontOutlined";
import NotificationsNoneRounded from "@mui/icons-material/NotificationsNoneRounded";
import PersonAddOutlined from "@mui/icons-material/PersonAddOutlined";
import PersonRounded from "@mui/icons-material/PersonRounded";
import ReceiptLongOutlined from "@mui/icons-material/ReceiptLongOutlined";
import SearchRounded from "@mui/icons-material/SearchRounded";
import SettingsOutlined from "@mui/icons-material/SettingsOutlined";
import ShoppingCartOutlined from "@mui/icons-material/ShoppingCartOutlined";
import SpaceDashboardOutlined from "@mui/icons-material/SpaceDashboardOutlined";
import WarehouseOutlined from "@mui/icons-material/WarehouseOutlined";
import AdminPanelSettingsOutlined from "@mui/icons-material/AdminPanelSettingsOutlined";
import AutoAwesomeOutlined from "@mui/icons-material/AutoAwesomeOutlined";
import ReceiptOutlined from "@mui/icons-material/ReceiptOutlined";
import SmartToyOutlined from "@mui/icons-material/SmartToyOutlined";
import TaskAltOutlined from "@mui/icons-material/TaskAltOutlined";
import Avatar from "@mui/material/Avatar";
import Badge from "@mui/material/Badge";
import BottomNavigation from "@mui/material/BottomNavigation";
import BottomNavigationAction from "@mui/material/BottomNavigationAction";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import ButtonBase from "@mui/material/ButtonBase";
import CssBaseline from "@mui/material/CssBaseline";
import Dialog from "@mui/material/Dialog";
import Divider from "@mui/material/Divider";
import Drawer from "@mui/material/Drawer";
import IconButton from "@mui/material/IconButton";
import InitColorSchemeScript from "@mui/material/InitColorSchemeScript";
import InputAdornment from "@mui/material/InputAdornment";
import List from "@mui/material/List";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Popper from "@mui/material/Popper";
import CircularProgress from "@mui/material/CircularProgress";
import Popover from "@mui/material/Popover";
import Stack from "@mui/material/Stack";
import { ThemeProvider, useColorScheme } from "@mui/material/styles";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { api } from "./api";
import { AuthRoutes } from "./AuthPages";
import { Admin } from "./Admin";
import { AssistantDrawer } from "./Assistant";
import { Calendar } from "./Calendar";
import { Dashboard } from "./Dashboard";
import { Finance } from "./Finance";
import { NoCompany } from "./Onboarding";
import { Products } from "./Products";
import { Profile } from "./Profile";
import { Purchases } from "./Purchases";
import { Quote } from "./Quote";
import { Reports } from "./Reports";
import { Settings } from "./Settings";
import { Stock } from "./Stock";
import { Suppliers } from "./Suppliers";
import { Tasks } from "./Tasks";
import { can, formatDateTime, initials, NAV_ITEMS, ROLE_LABELS } from "./shared";
import { makeTheme } from "./theme";
import { BrandSquare, Loading, ThemeToggle, ToastProvider } from "./ui";

/* ---------- Sessão ---------- */

const SessionContext = createContext(null);
export const useSession = () => useContext(SessionContext);

/* ---------- Marca da empresa (cores) ---------- */

const BRAND_KEY = "mokka-marca";
const BrandContext = createContext(() => {});
/** Aplica na hora as cores da marca (usado em Configurações › Aparência). */
export const useSetBrand = () => useContext(BrandContext);

function readBrand() {
  try {
    return JSON.parse(localStorage.getItem(BRAND_KEY) || "null");
  } catch {
    return null;
  }
}

function SessionProvider({ children, onBrand }) {
  const [state, setState] = useState({ loading: true, me: null, error: null });
  const brand = state.me?.company?.settings?.brand;
  const brandKey = JSON.stringify(brand ?? null);
  useEffect(() => {
    if (state.loading) return;
    onBrand(brand ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brandKey, state.loading]);
  const refresh = useCallback(async () => {
    try {
      const me = await api("/api/auth?action=me");
      setState({ loading: false, me, error: null });
      return me;
    } catch (error) {
      setState({ loading: false, me: null, error });
      return null;
    }
  }, []);
  useEffect(() => {
    let active = true;
    api("/api/auth?action=me")
      .then((me) => active && setState({ loading: false, me, error: null }))
      .catch((error) => active && setState({ loading: false, me: null, error }));
    return () => {
      active = false;
    };
  }, []);
  const value = useMemo(() => ({ ...state, refresh }), [state, refresh]);
  return <SessionContext value={value}>{children}</SessionContext>;
}

/** Sai da conta e recarrega a página de login (limpa todo o estado da sessão). */
export async function signOut(_navigate, _refresh, to = "/entrar") {
  await api("/api/auth?action=logout", { body: {} }).catch(() => {});
  window.location.replace(to);
}

/* ---------- Rotas ---------- */

export default function App() {
  // Guarda as cores da última empresa aberta para não piscar o azul padrão ao recarregar.
  const [brand, setBrandState] = useState(readBrand);
  const setBrand = useCallback((next) => {
    setBrandState(next);
    try {
      if (next && Object.keys(next).length) localStorage.setItem(BRAND_KEY, JSON.stringify(next));
      else localStorage.removeItem(BRAND_KEY);
    } catch {
      /* navegador sem armazenamento */
    }
  }, []);
  const theme = useMemo(() => makeTheme(brand), [brand]);
  useEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme.colorSchemes.light.palette.primary.main);
  }, [theme]);
  return (
    <ThemeProvider theme={theme} defaultMode="system" disableTransitionOnChange>
      <InitColorSchemeScript attribute="class" defaultMode="system" />
      <CssBaseline enableColorScheme />
      <BrandContext value={setBrand}>
        <ToastProvider>
          <SessionProvider onBrand={setBrand}>
            <AppRoutes />
          </SessionProvider>
        </ToastProvider>
      </BrandContext>
    </ThemeProvider>
  );
}

function AppRoutes() {
  const { loading, me } = useSession();
  const location = useLocation();
  if (loading) return <Loading />;
  const user = me?.user;
  const hasCompany = Boolean(me?.company);
  const publicPaths = ["/entrar", "/criar-conta", "/verificar", "/verificar-email", "/esqueci-senha", "/redefinir-senha", "/convite"];
  const isPublic = publicPaths.some((p) => location.pathname === p || location.pathname.startsWith(`${p}/`));

  if (isPublic) return <AuthRoutes />;
  if (!user) {
    const next = location.pathname === "/" || location.pathname === "/inicio" ? "" : `?next=${encodeURIComponent(location.pathname + location.search)}`;
    return <Navigate to={`/entrar${next}`} replace />;
  }
  if (!hasCompany) return <NoCompany />;

  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<Navigate to="/inicio" replace />} />
        <Route path="/inicio" element={<Dashboard />} />
        <Route path="/configuracoes/*" element={<Settings />} />
        <Route path="/perfil" element={<Profile />} />
        <Route path="/fornecedores/*" element={<Suppliers />} />
        <Route path="/financeiro/*" element={<Finance />} />
        <Route path="/calendario" element={<Calendar />} />
        <Route path="/compras/*" element={<Purchases />} />
        <Route path="/produtos/*" element={<Products />} />
        <Route path="/estoque/*" element={<Stock />} />
        <Route path="/relatorios/*" element={<Reports />} />
        <Route path="/tarefas/*" element={<Tasks />} />
        <Route path="/cotacao" element={<Quote />} />
        <Route path="/admin/*" element={<Admin />} />
        <Route path="/onboarding" element={<Navigate to="/inicio" replace />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </AppShell>
  );
}

function NotFound() {
  return (
    <Stack spacing={2} sx={{ alignItems: "center", textAlign: "center", py: 8 }}>
      <Typography variant="h1">Página não encontrada</Typography>
      <Button component={Link} to="/inicio" variant="contained">
        Ir para o início
      </Button>
    </Stack>
  );
}

/* ---------- Casco do app ---------- */

const ICONS = {
  inicio: <SpaceDashboardOutlined />,
  fornecedores: <LocalShippingOutlined />,
  financeiro: <AccountBalanceWalletOutlined />,
  calendario: <CalendarMonthOutlined />,
  compras: <ShoppingCartOutlined />,
  produtos: <Inventory2Outlined />,
  estoque: <WarehouseOutlined />,
  relatorios: <InsertChartOutlined />,
  tarefas: <TaskAltOutlined />,
  cotacao: <AutoAwesomeOutlined />,
  admin: <AdminPanelSettingsOutlined />,
  configuracoes: <SettingsOutlined />,
};
const BOTTOM_PREFERENCE = ["inicio", "financeiro", "estoque", "calendario", "produtos", "compras", "fornecedores"];
const RAIL = 76;
const isActive = (pathname, href) => pathname === href || pathname.startsWith(`${href}/`);

function NavList({ items, pathname, onNavigate }) {
  return (
    <List component="nav" aria-label="Menu" sx={{ px: 1.5, display: "grid", gap: 1.5 }}>
      {items.map((item) => {
        const active = isActive(pathname, item.href);
        return (
          <ListItemButton
            key={item.key}
            component={Link}
            to={item.href}
            selected={active}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            sx={{
              minHeight: 50,
              px: 2,
              "&.Mui-selected, &.Mui-selected:hover": { bgcolor: "primary.main", color: "primary.contrastText" },
              "&.Mui-selected .MuiListItemIcon-root": { color: "primary.contrastText" },
            }}
          >
            <ListItemIcon sx={{ minWidth: 40 }}>{ICONS[item.key]}</ListItemIcon>
            <ListItemText primary={item.label} slotProps={{ primary: { sx: { fontWeight: 500, fontSize: 15.5 } } }} />
          </ListItemButton>
        );
      })}
    </List>
  );
}

/** Logo no canto superior esquerdo: quadrado com cantos arredondados, igual em todos os tamanhos de tela. */
function Wordmark() {
  const { me } = useSession();
  return (
    <ButtonBase component={Link} to="/inicio" aria-label={`${me.company.tradeName}, início`} sx={{ borderRadius: "18%", flexShrink: 0 }}>
      <BrandSquare src={me.company.logoUrl} alt={me.company.tradeName} size={{ xs: 40, sm: 48, md: 67 }} />
    </ButtonBase>
  );
}

function Rail({ items, pathname }) {
  return (
    <Stack
      component="nav"
      aria-label="Menu principal"
      className="no-print"
      spacing={1.5}
      sx={{ display: { xs: "none", md: "flex" }, position: "sticky", top: 109, mt: "1px", alignSelf: "flex-start", width: RAIL, flexShrink: 0, alignItems: "center" }}
    >
      {items.map((item) => {
        const active = isActive(pathname, item.href);
        return (
          <Tooltip key={item.key} title={item.label} placement="right">
            <IconButton
              component={Link}
              to={item.href}
              aria-label={item.label}
              aria-current={active ? "page" : undefined}
              sx={{
                width: 54,
                height: 54,
                bgcolor: active ? "primary.main" : "background.paper",
                color: active ? "primary.contrastText" : "text.primary",
                "&:hover": { bgcolor: active ? "primary.light" : "action.hover" },
                "& svg": { fontSize: 24 },
              }}
            >
              {ICONS[item.key]}
            </IconButton>
          </Tooltip>
        );
      })}
    </Stack>
  );
}

const roundIcon = {
  width: 50,
  height: 50,
  bgcolor: "background.paper",
  color: "text.primary",
  "&:hover": { bgcolor: "action.hover" },
};

function AppShell({ children }) {
  const { me, refresh } = useSession();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { setMode } = useColorScheme();
  const [moreOpen, setMoreOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchInput = useRef(null);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const role = me.role;

  // Ao trocar de página, começa do topo (sem herdar a rolagem da página anterior).
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  const savedTheme = me.user.theme;
  useEffect(() => {
    if (["light", "dark", "system"].includes(savedTheme)) setMode(savedTheme);
  }, [savedTheme, setMode]);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        // No computador, vai para a barra de busca do topo; no celular, abre a busca em tela.
        if (searchInput.current && searchInput.current.offsetParent !== null) searchInput.current.focus();
        else setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const items = NAV_ITEMS.filter((i) => !i.module || can(role, i.module) || (i.key === "relatorios" && can(role, "estoque")));
  const bottomKeys = BOTTOM_PREFERENCE.filter((k) => items.some((i) => i.key === k)).slice(0, 4);
  const bottomItems = bottomKeys.map((k) => items.find((i) => i.key === k));
  const bottomValue = bottomItems.find((i) => isActive(pathname, i.href))?.key ?? "mais";
  const moreItems = items.filter((i) => !bottomKeys.includes(i.key));

  return (
    <Box sx={{ minHeight: "100dvh", bgcolor: "background.default" }}>
      <Box
        component="header"
        className="no-print"
        sx={{ position: "sticky", top: 0, zIndex: (t) => t.zIndex.appBar, bgcolor: "background.default", pt: "env(safe-area-inset-top)" }}
      >
        <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", height: { xs: 68, md: 108 }, px: { xs: 2, sm: 3, md: 4 } }}>
          <Box sx={{ flex: { xs: 1, md: "0 0 auto" }, minWidth: { xs: 0, md: RAIL }, display: "flex" }}>
            {/* No computador, o logo fica centralizado na mesma coluna do menu lateral. */}
            <Box sx={{ display: "flex", justifyContent: "center", width: { md: RAIL }, flexShrink: 0 }}>
              <Wordmark />
            </Box>
          </Box>
          <Stack direction="row" spacing={1.5} sx={{ flex: { xs: "0 0 auto", md: "1 1 auto" }, minWidth: 0, justifyContent: "flex-end", alignItems: "center" }}>
            {/* Busca encostada nos botões, com o mesmo espaço entre eles. */}
            <HeaderSearch role={role} inputRef={searchInput} />
            <Tooltip title="Buscar">
              <IconButton aria-label="Buscar" onClick={() => setSearchOpen(true)} sx={{ ...roundIcon, width: 36, height: 36, display: { md: "none" } }}>
                <SearchRounded />
              </IconButton>
            </Tooltip>
            {can(role, "assistente") && (
              <Tooltip title="Assistente de IA">
                <IconButton aria-label="Assistente de IA" onClick={() => setAssistantOpen(true)} sx={{ ...roundIcon, width: { xs: 36, md: 50 }, height: { xs: 36, md: 50 } }}>
                  <SmartToyOutlined />
                </IconButton>
              </Tooltip>
            )}
            <QuickCreate role={role} />
            <NotificationsButton />
            {can(role, "empresa") && (
              <Tooltip title="Configurações">
                <IconButton component={Link} to="/configuracoes" aria-label="Configurações" sx={{ ...roundIcon, display: { xs: "none", md: "inline-flex" } }}>
                  <SettingsOutlined />
                </IconButton>
              </Tooltip>
            )}
            <UserMenu />
          </Stack>
        </Stack>
      </Box>

      <Box sx={{ display: "flex", gap: { md: 2, lg: 3 }, px: { xs: 2, sm: 3, md: 4 }, pb: { xs: "calc(110px + env(safe-area-inset-bottom))", md: 6 } }}>
        <Rail items={items} pathname={pathname} />
        <Box component="main" className="app-content" sx={{ flex: 1, minWidth: 0, pt: { xs: 1, md: 0 } }}>
          {children}
        </Box>
      </Box>

      <Box
        className="no-print"
        sx={{ display: { xs: "block", md: "none" }, position: "fixed", left: 12, right: 12, bottom: "calc(12px + env(safe-area-inset-bottom))", zIndex: (t) => t.zIndex.appBar }}
      >
        <Paper sx={{ borderRadius: "19.5px", border: 1, borderColor: "divider", boxShadow: "0 10px 30px rgba(15,30,40,.12)", overflow: "hidden", p: 0.75 }}>
          <BottomNavigation showLabels value={bottomValue} sx={{ height: 62, bgcolor: "transparent", gap: 1.5 }}>
            {[...bottomItems, { key: "mais", label: "Mais" }].map((item) => {
              const active = bottomValue === item.key;
              const common = {
                value: item.key,
                label: item.short ?? item.label,
                icon: item.key === "mais" ? <MenuRounded /> : ICONS[item.key],
                sx: {
                  minWidth: 0,
                  px: 0.25,
                  borderRadius: "15px",
                  color: active ? "primary.contrastText" : "text.secondary",
                  bgcolor: active ? "primary.main" : "transparent",
                  "&.Mui-selected": { color: "primary.contrastText" },
                  "& .MuiBottomNavigationAction-label": { fontSize: 11, mt: 0.25, fontWeight: 500 },
                  "& .MuiBottomNavigationAction-label.Mui-selected": { fontSize: 11 },
                },
              };
              return item.key === "mais" ? (
                <BottomNavigationAction key={item.key} {...common} onClick={() => setMoreOpen(true)} />
              ) : (
                <BottomNavigationAction key={item.key} {...common} component={Link} to={item.href} />
              );
            })}
          </BottomNavigation>
        </Paper>
      </Box>

      <InstallBanner />

      <Drawer
        anchor="bottom"
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        slotProps={{ paper: { sx: { borderTopLeftRadius: 15, borderTopRightRadius: 15, maxHeight: "85dvh", pb: "env(safe-area-inset-bottom)" } } }}
      >
        <Box sx={{ width: 40, height: 4, borderRadius: 2, bgcolor: "divider", mx: "auto", mt: 1.5, mb: 1 }} />
        <Typography variant="h3" sx={{ px: 3, py: 1 }}>
          Menu
        </Typography>
        <NavList items={moreItems} pathname={pathname} onNavigate={() => setMoreOpen(false)} />
        <Divider sx={{ my: 1 }} />
        <List sx={{ px: 1.5 }}>
          <ListItemButton component={Link} to="/perfil" onClick={() => setMoreOpen(false)} sx={{ minHeight: 48 }}>
            <ListItemIcon sx={{ minWidth: 40 }}>
              <PersonRounded />
            </ListItemIcon>
            <ListItemText primary="Meu perfil" />
          </ListItemButton>
          <ListItemButton onClick={() => signOut(navigate, refresh)} sx={{ minHeight: 48 }}>
            <ListItemIcon sx={{ minWidth: 40 }}>
              <LogoutRounded />
            </ListItemIcon>
            <ListItemText primary="Sair" />
          </ListItemButton>
        </List>
        <Box sx={{ px: 3, pb: 3, pt: 1 }}>
          <ThemeToggle />
        </Box>
      </Drawer>

      <SearchDialog open={searchOpen} onClose={() => setSearchOpen(false)} role={role} />
      {can(role, "assistente") && <AssistantDrawer open={assistantOpen} onClose={() => setAssistantOpen(false)} />}
    </Box>
  );
}

function QuickCreate({ role }) {
  const [anchor, setAnchor] = useState(null);
  const actions = [
    ...(can(role, "estoque", "write") ? [{ label: "Escanear código", icon: <DocumentScannerOutlined />, to: "/estoque/leitor" }] : []),
    ...(can(role, "financeiro", "write") ? [{ label: "Despesa", icon: <ReceiptLongOutlined />, to: "/financeiro/novo?tipo=despesa" }] : []),
    ...(can(role, "financeiro", "write") ? [{ label: "Receita", icon: <AccountBalanceWalletOutlined />, to: "/financeiro/novo?tipo=receita" }] : []),
    ...(can(role, "tarefas", "write") ? [{ label: "Tarefa para a equipe", icon: <TaskAltOutlined />, to: "/tarefas?nova=1" }] : []),
    ...(can(role, "compras", "write") ? [{ label: "Compra", icon: <ShoppingCartOutlined />, to: "/compras/nova" }] : []),
    ...(can(role, "compras", "write") ? [{ label: "Importar nota (XML)", icon: <ReceiptOutlined />, to: "/compras/importar" }] : []),
    ...(can(role, "produtos", "write") ? [{ label: "Produto", icon: <Inventory2Outlined />, to: "/produtos/novo" }] : []),
    ...(can(role, "fornecedores", "write") ? [{ label: "Fornecedor", icon: <LocalShippingOutlined />, to: "/fornecedores/novo" }] : []),
    ...(can(role, "calendario", "write") ? [{ label: "Lembrete", icon: <CalendarMonthOutlined />, to: "/calendario" }] : []),
    ...(can(role, "usuarios", "write") ? [{ label: "Convidar usuário", icon: <PersonAddOutlined />, to: "/configuracoes/usuarios?convidar=1" }] : []),
  ];
  return (
    <>
      <Tooltip title="Criar">
        <IconButton
          aria-label="Criar"
          onClick={(e) => setAnchor(e.currentTarget)}
          sx={{ width: { xs: 36, md: 50 }, height: { xs: 36, md: 50 }, bgcolor: "primary.main", color: "primary.contrastText", "&:hover": { bgcolor: "primary.light" } }}
        >
          <AddRounded />
        </IconButton>
      </Tooltip>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)} slotProps={{ paper: { sx: { minWidth: 260 } } }}>
        {actions.map((a) => (
          <MenuItem key={a.label} component={Link} to={a.to} onClick={() => setAnchor(null)}>
            <ListItemIcon>{a.icon}</ListItemIcon>
            {a.label}
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}

function NotificationsButton() {
  const { me, refresh } = useSession();
  const [anchor, setAnchor] = useState(null);
  const { items, unread } = me.notifications;
  const markRead = async (id) => {
    await api("/api/profile?action=notifications-read", { body: id ? { id } : {} }).catch(() => {});
    refresh();
  };
  return (
    <>
      <Tooltip title="Notificações">
        <IconButton
          aria-label={`Notificações${unread ? `, ${unread} não lidas` : ""}`}
          onClick={(e) => setAnchor(e.currentTarget)}
          sx={{ ...roundIcon, width: { xs: 36, md: 50 }, height: { xs: 36, md: 50 } }}
        >
          <Badge variant="dot" invisible={!unread} color="error" overlap="circular" sx={{ "& .MuiBadge-dot": { width: 9, height: 9, borderRadius: "50%", border: "2px solid var(--mui-palette-background-paper)" } }}>
            <NotificationsNoneRounded />
          </Badge>
        </IconButton>
      </Tooltip>
      <Popover
        anchorEl={anchor}
        open={Boolean(anchor)}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        slotProps={{ paper: { sx: { width: 360, maxWidth: "calc(100vw - 24px)", borderRadius: 4 } } }}
      >
        <Stack direction="row" sx={{ px: 2, py: 1.5, alignItems: "center", justifyContent: "space-between" }}>
          <Typography variant="subtitle1">Notificações</Typography>
          {unread > 0 && (
            <Button size="small" onClick={() => markRead()}>
              Marcar como lidas
            </Button>
          )}
        </Stack>
        <Divider />
        {items.length === 0 ? (
          <Typography color="text.secondary" sx={{ p: 3, textAlign: "center" }}>
            Nada por aqui ainda. Alertas de vencimentos, entregas e estoque aparecem aqui.
          </Typography>
        ) : (
          <List dense sx={{ maxHeight: 420, overflow: "auto" }}>
            {items.map((n) => (
              <ListItemButton
                key={n.id}
                component={n.link ? Link : "div"}
                to={n.link ?? undefined}
                onClick={() => {
                  setAnchor(null);
                  if (!n.read_at) markRead(n.id);
                }}
                sx={{ borderRadius: 0, alignItems: "flex-start", gap: 1 }}
              >
                <Box sx={{ width: 8, height: 8, mt: 1, borderRadius: "50%", flexShrink: 0, bgcolor: n.read_at ? "transparent" : "primary.main" }} />
                <ListItemText
                  primary={n.title}
                  secondary={
                    <>
                      {n.body && <span style={{ display: "block" }}>{n.body}</span>}
                      {formatDateTime(n.created_at)}
                    </>
                  }
                />
              </ListItemButton>
            ))}
          </List>
        )}
      </Popover>
    </>
  );
}

/* ---------- Banner de instalação do app (PWA) ---------- */

const INSTALL_KEY = "mokka-banner-instalar";

function installEnv() {
  const ua = navigator.userAgent;
  const ios = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const android = /android/i.test(ua);
  const standalone = window.matchMedia?.("(display-mode: standalone)").matches || navigator.standalone === true;
  return { ios, android, standalone, mobile: ios || android };
}

function InstallStep({ icon, children }) {
  return (
    <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
      <Box sx={{ width: 34, height: 34, flexShrink: 0, borderRadius: "8.2px", bgcolor: "action.hover", display: "grid", placeItems: "center", color: "text.primary" }}>{icon}</Box>
      <Typography sx={{ fontSize: 14.5 }}>{children}</Typography>
    </Stack>
  );
}

/** Ensina a instalar o Mokka na tela inicial do celular. Some quando fechado ou depois de instalado. */
function InstallBanner() {
  const env = useMemo(installEnv, []);
  const [prompt, setPrompt] = useState(() => window.__installPrompt ?? null);
  const [closed, setClosed] = useState(() => {
    try {
      return localStorage.getItem(INSTALL_KEY) === "fechado";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    const ready = () => setPrompt(window.__installPrompt ?? null);
    const installed = () => setClosed(true);
    window.addEventListener("mokka-install-ready", ready);
    window.addEventListener("appinstalled", installed);
    return () => {
      window.removeEventListener("mokka-install-ready", ready);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);
  const close = () => {
    setClosed(true);
    try {
      localStorage.setItem(INSTALL_KEY, "fechado");
    } catch {
      /* navegador sem armazenamento: fecha só nesta visita */
    }
  };
  if (closed || env.standalone || !(env.mobile || prompt)) return null;

  const install = async () => {
    prompt.prompt();
    const choice = await prompt.userChoice.catch(() => null);
    window.__installPrompt = null;
    setPrompt(null);
    if (choice?.outcome === "accepted") close();
  };

  return (
    <Paper
      role="region"
      aria-label="Instalar o app"
      className="no-print"
      sx={{
        position: "fixed",
        zIndex: (t) => t.zIndex.appBar + 1,
        left: { xs: 12, md: "auto" },
        right: { xs: 12, md: 24 },
        bottom: { xs: "calc(100px + env(safe-area-inset-bottom))", md: 24 },
        width: { md: 380 },
        p: 2.5,
        borderRadius: "15px",
        border: 1,
        borderColor: "divider",
        boxShadow: "0 16px 40px rgba(15,30,40,.18)",
      }}
    >
      <Stack direction="row" spacing={1.5} sx={{ alignItems: "flex-start" }}>
        <Box component="img" src="/icon-192.png" alt="" sx={{ width: 48, height: 48, borderRadius: "9px", flexShrink: 0 }} />
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography sx={{ fontWeight: 600, fontSize: 16.5 }}>Instale o Mokka no celular</Typography>
          <Typography color="text.secondary" sx={{ fontSize: 14, mt: 0.25 }}>
            Abre direto da tela inicial, em tela cheia, como um app.
          </Typography>
        </Box>
        <IconButton aria-label="Fechar" onClick={close} size="small" sx={{ mt: -0.5, mr: -0.5 }}>
          <CloseRounded />
        </IconButton>
      </Stack>
      {prompt ? (
        <Button variant="contained" fullWidth onClick={install} sx={{ mt: 2 }}>
          Instalar app
        </Button>
      ) : env.ios ? (
        <Stack spacing={1.5} sx={{ mt: 2 }}>
          <InstallStep icon={<IosShareRounded fontSize="small" />}>
            1. No Safari, toque em <b>Compartilhar</b>
          </InstallStep>
          <InstallStep icon={<AddBoxOutlined fontSize="small" />}>
            2. Toque em <b>Adicionar à Tela de Início</b>
          </InstallStep>
        </Stack>
      ) : (
        <Stack spacing={1.5} sx={{ mt: 2 }}>
          <InstallStep icon={<MoreVertRounded fontSize="small" />}>
            1. No Chrome, toque no menu <b>⋮</b>
          </InstallStep>
          <InstallStep icon={<AddBoxOutlined fontSize="small" />}>
            2. Toque em <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>
          </InstallStep>
        </Stack>
      )}
    </Paper>
  );
}

function UserMenu() {
  const { me, refresh } = useSession();
  const navigate = useNavigate();
  const [anchor, setAnchor] = useState(null);
  const user = me.user;
  return (
    <>
      <ButtonBase aria-label="Menu do perfil" onClick={(e) => setAnchor(e.currentTarget)} sx={{ borderRadius: "13.5px", gap: 1.25, pl: 0.5, pr: { xs: 0.5, xl: 1 }, py: 0.5, textAlign: "left" }}>
        <Avatar src={user.image ?? undefined} sx={{ width: { xs: 36, md: 50 }, height: { xs: 36, md: 50 }, fontSize: 17, bgcolor: "secondary.main" }}>
          {initials(user.name)}
        </Avatar>
        <Box sx={{ display: { xs: "none", xl: "block" }, minWidth: 0 }}>
          <Typography noWrap sx={{ fontSize: 17, fontWeight: 500, lineHeight: 1.2, maxWidth: 170 }}>
            {user.name}
          </Typography>
          <Typography noWrap color="text.secondary" sx={{ fontSize: 14 }}>
            {ROLE_LABELS[me.role]}
          </Typography>
        </Box>
      </ButtonBase>
      <Menu
        anchorEl={anchor}
        open={Boolean(anchor)}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        slotProps={{ paper: { sx: { width: { xs: 300, sm: 360 }, maxWidth: "calc(100vw - 24px)" } } }}
      >
        <Box sx={{ px: 2, py: 1.5 }}>
          <Typography noWrap sx={{ fontWeight: 650 }}>
            {user.name}
          </Typography>
          <Typography noWrap variant="body2" color="text.secondary">
            {user.email}
          </Typography>
        </Box>
        <Divider />
        {me.companies.length > 1 && (
          <Box sx={{ py: 0.5 }}>
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", px: 2, pt: 0.5 }}>
              Empresas
            </Typography>
            {me.companies.map((c) => (
              <MenuItem
                key={c.id}
                selected={c.id === me.company.id}
                onClick={async () => {
                  setAnchor(null);
                  if (c.id === me.company.id) return;
                  await api("/api/companies?action=switch", { body: { companyId: c.id } });
                  window.location.replace("/inicio");
                }}
              >
                <ListItemIcon>{c.id === me.company.id ? <CheckRounded /> : <StorefrontOutlined />}</ListItemIcon>
                <Typography noWrap sx={{ flex: 1 }}>
                  {c.tradeName}
                  {c.settings?.demo ? " (demo)" : ""}
                </Typography>
              </MenuItem>
            ))}
            <Divider sx={{ mt: 0.5 }} />
          </Box>
        )}
        <MenuItem component={Link} to="/perfil" onClick={() => setAnchor(null)}>
          <ListItemIcon>
            <PersonRounded />
          </ListItemIcon>
          Meu perfil
        </MenuItem>
        <Box sx={{ px: 2, py: 1.5 }}>
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 1 }}>
            Tema
          </Typography>
          <ThemeToggle />
        </Box>
        <Divider />
        <MenuItem
          onClick={() => {
            setAnchor(null);
            signOut(navigate, refresh);
          }}
        >
          <ListItemIcon>
            <LogoutRounded />
          </ListItemIcon>
          Sair
        </MenuItem>
      </Menu>
    </>
  );
}

const normalize = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Resultados da busca: cadastros e lançamentos (servidor) + páginas do sistema. */
function useSearchResults(query, role) {
  const [remote, setRemote] = useState({ q: "", list: [] });
  const [loading, setLoading] = useState(false);
  const destinations = useMemo(() => {
    const list = NAV_ITEMS.filter((i) => !i.module || can(role, i.module)).map((i) => ({ label: i.label, href: i.href, hint: i.description, kind: "Página" }));
    if (can(role, "empresa")) list.push({ label: "Dados da empresa", href: "/configuracoes", hint: "Configurações", kind: "Página" });
    if (can(role, "usuarios")) list.push({ label: "Usuários e convites", href: "/configuracoes/usuarios", hint: "Configurações", kind: "Página" });
    list.push({ label: "Categorias", href: "/configuracoes/categorias", hint: "Configurações", kind: "Página" });
    if (can(role, "empresa", "write")) list.push({ label: "Aparência", href: "/configuracoes/aparencia", hint: "Logo e cores", kind: "Página" });
    if (can(role, "estoque", "write")) list.push({ label: "Leitor de código", href: "/estoque/leitor", hint: "Estoque", kind: "Página" });
    if (can(role, "financeiro")) list.push({ label: "Fluxo de caixa", href: "/financeiro?aba=fluxo", hint: "Financeiro", kind: "Página" });
    if (can(role, "produtos", "write")) list.push({ label: "Importar produtos e fornecedores", href: "/produtos/importar", hint: "Nota, planilha ou texto", kind: "Página" });
    list.push({ label: "Meu perfil", href: "/perfil", hint: "Foto, senha, tema e sessões", kind: "Página" });
    return list;
  }, [role]);
  const q = query.trim();
  useEffect(() => {
    if (q.length < 2) {
      setRemote({ q: "", list: [] });
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    const t = setTimeout(() => {
      api(`/api/catalog?action=search&q=${encodeURIComponent(q)}`)
        .then((d) => active && setRemote({ q, list: d.results.map((r) => ({ label: r.title, href: r.href, hint: r.hint, kind: r.type })) }))
        .catch(() => {})
        .finally(() => active && setLoading(false));
    }, 200);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [q]);
  const pages = q ? destinations.filter((d) => normalize(`${d.label} ${d.hint}`).includes(normalize(q))).slice(0, 6) : [];
  return { results: [...(remote.q === q ? remote.list : []), ...pages], loading, empty: q.length > 0 };
}

/** Barra de busca do topo (computador e tablet): mostra os resultados enquanto digita. */
function HeaderSearch({ role, inputRef }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const anchor = useRef(null);
  const navigate = useNavigate();
  const { results, loading, empty } = useSearchResults(query, role);
  useEffect(() => setActive(0), [query]);
  const go = (href) => {
    setOpen(false);
    setQuery("");
    inputRef.current?.blur();
    navigate(href);
  };
  const show = open && empty;
  return (
    <Box ref={anchor} sx={{ display: { xs: "none", md: "block" }, flex: "1 1 auto", maxWidth: 640, minWidth: 0, position: "relative" }}>
      <TextField
        inputRef={inputRef}
        fullWidth
        value={query}
        placeholder="Buscar fornecedor, produto, conta, pedido ou página"
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((i) => Math.min(i + 1, results.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((i) => Math.max(i - 1, 0));
          } else if (e.key === "Enter" && results[active]) {
            e.preventDefault();
            go(results[active].href);
          } else if (e.key === "Escape") {
            setOpen(false);
            e.currentTarget.blur();
          }
        }}
        slotProps={{
          htmlInput: { "aria-label": "Buscar", role: "combobox", "aria-expanded": show, "aria-controls": "busca-topo", autoComplete: "off" },
          input: {
            startAdornment: (
              <InputAdornment position="start">
                <SearchRounded />
              </InputAdornment>
            ),
            endAdornment: loading ? (
              <InputAdornment position="end">
                <CircularProgress size={18} />
              </InputAdornment>
            ) : null,
            sx: { height: 50, borderRadius: "18.8px", bgcolor: "background.paper", pl: 2 },
          },
        }}
      />
      <Popper open={show} anchorEl={anchor.current} placement="bottom-start" sx={{ zIndex: (t) => t.zIndex.modal, width: anchor.current?.offsetWidth }}>
        <Paper id="busca-topo" role="listbox" sx={{ mt: 1, borderRadius: "12.8px", overflow: "hidden", boxShadow: "0 16px 40px rgba(15,30,40,.16)", border: 1, borderColor: "divider" }}>
          <List dense sx={{ maxHeight: 440, overflow: "auto", py: 1 }}>
            {results.map((r, i) => (
              <ListItemButton
                key={r.href + r.label}
                selected={i === active}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => go(r.href)}
                role="option"
                aria-selected={i === active}
                sx={{ mx: 1, borderRadius: "9px", gap: 1.5 }}
              >
                <ListItemText primary={r.label} secondary={r.hint} slotProps={{ primary: { noWrap: true, sx: { fontWeight: 500 } }, secondary: { noWrap: true } }} />
                <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0, whiteSpace: "nowrap" }}>
                  {r.kind}
                </Typography>
              </ListItemButton>
            ))}
            {results.length === 0 && (
              <Typography color="text.secondary" sx={{ px: 3, py: 2 }}>
                {loading ? "Buscando…" : "Nenhum resultado."}
              </Typography>
            )}
          </List>
        </Paper>
      </Popper>
    </Box>
  );
}

function SearchDialog({ open, onClose, role }) {
  const [query, setQuery] = useState("");
  const navigate = useNavigate();
  const { results } = useSearchResults(query, role);
  const go = (href) => {
    onClose();
    setQuery("");
    navigate(href);
  };
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <Box sx={{ p: 2 }}>
        <TextField
          autoFocus
          placeholder="Buscar fornecedor, produto, lançamento, pedido ou página"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && results[0] && go(results[0].href)}
          slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRounded /></InputAdornment> } }}
        />
      </Box>
      <List sx={{ pt: 0, maxHeight: 420, overflow: "auto" }}>
        {results.map((r) => (
          <ListItemButton key={r.href + r.label} onClick={() => go(r.href)} sx={{ mx: 1 }}>
            <ListItemText primary={r.label} secondary={[r.kind, r.hint].filter(Boolean).join(" · ")} />
          </ListItemButton>
        ))}
        {results.length === 0 && (
          <Typography color="text.secondary" sx={{ p: 3, textAlign: "center" }}>
            {query.trim() ? "Nenhum resultado." : "Digite para buscar."}
          </Typography>
        )}
      </List>
    </Dialog>
  );
}
