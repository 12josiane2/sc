import React, { useState, useEffect, useCallback, useRef } from "react";
import { AlertTriangle, Banknote, BarChart3, Bell, Building2, Calendar, Camera, Check, CheckCircle2, ChevronDown, ChevronRight, Circle, ClipboardList, Clock, Download, Euro, Eye, FileEdit, FileText, Folder, FolderOpen, Gift, Hash, Home, House, Image as ImageIcon, Inbox, Key, LayoutDashboard, Lightbulb, Lock, LogOut, Mail, MapPin, Medal, Menu, Moon, Pencil, PenLine, Pin, PlaneLanding, PlaneTakeoff, Plus, Receipt, RefreshCw, Search, Send, Settings, ShoppingCart, Smartphone, Sparkles, StickyNote, Tag, Timer, Trash2, TrendingDown, Trophy, User, UserCircle, Users, Wallet, Wrench, X, Zap } from "lucide-react";

// ── Détection mobile + orientation ──
function useIsMobile() {
  const [mobile, setMobile] = useState(window.innerWidth < 768);
  useEffect(() => {
    const handler = () => setMobile(window.innerWidth < 768);
    const orientHandler = () => {
      // Délai pour attendre que le navigateur mette à jour les dimensions
      setTimeout(handler, 150);
    };
    window.addEventListener("resize", handler);
    window.addEventListener("orientationchange", orientHandler);
    // Force le viewport correct au montage
    let meta = document.querySelector('meta[name="viewport"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "viewport";
      document.head.appendChild(meta);
    }
    meta.content = "width=device-width, initial-scale=1.0, viewport-fit=cover";
    // Verrouiller en portrait sur mobile
    if (window.innerWidth < 768 && screen.orientation && screen.orientation.lock) {
      screen.orientation.lock("portrait-primary").catch(() => {});
    }
    return () => {
      window.removeEventListener("resize", handler);
      window.removeEventListener("orientationchange", orientHandler);
    };
  }, []);
  return mobile;
}

const API = (() => {
  const h = window.location.hostname;
  if (h === "localhost" || h === "127.0.0.1") return "http://localhost:8000/api";
  return "/api";
})();

const getToken = () => localStorage.getItem("synclean_token") || "";
const authHeaders = () => ({
  "Content-Type": "application/json",
  ...(getToken() ? { "Authorization": `Bearer ${getToken()}` } : {}),
});

const apiCall = async (method, path, body) => {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: authHeaders(),
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401) {
    // Token expiré → déconnexion automatique (seulement si on était connecté)
    const wasLoggedIn = !!localStorage.getItem("synclean_token");
    localStorage.removeItem("synclean_token");
    localStorage.removeItem("synclean_user");
    if (wasLoggedIn) {
      window.location.reload();
    }
    throw new Error("Session expirée — reconnexion requise");
  }
  if (!res.ok && res.status !== 204) {
    let msg = res.statusText;
    try { const j = await res.json(); msg = j.detail || JSON.stringify(j); } catch {}
    throw new Error(`${res.status} — ${msg}`);
  }
  if (res.status === 204) return null;
  return res.json();
};

const api = {
  get:    (path)       => apiCall("GET",    path),
  post:   (path, body) => apiCall("POST",   path, body),
  patch:  (path, body) => apiCall("PATCH",  path, body),
  delete: (path)       => apiCall("DELETE", path),
};

function formatDate(dateStr) {
  if (!dateStr) return "—";
  const d = String(dateStr).replace(/T.*/, "").replace(/-/g, "");
  if (d.length < 8) return dateStr;
  return `${d.slice(6, 8)}/${d.slice(4, 6)}/${d.slice(0, 4)}`;
}

function timeAgo(dateStr) {
  if (!dateStr) return "";
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "à l'instant";
  if (mins < 60) return `il y a ${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `il y a ${hrs}h`;
  return `il y a ${Math.floor(hrs / 24)}j`;
}

function toHtmlDate(icalDate) {
  if (!icalDate || String(icalDate).length < 8) return "";
  const d = String(icalDate).replace(/T.*/, "").replace(/-/g, "");
  return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
}

function nightsBetween(start, end) {
  if (!start || !end) return 0;
  const s = new Date(toHtmlDate(start));
  const e = new Date(toHtmlDate(end));
  return Math.max(0, Math.round((e - s) / 86400000));
}

function formatLongDate(icalDate) {
  const h = toHtmlDate(icalDate);
  if (!h) return "—";
  return new Date(h + "T12:00:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

// ─── Composants partagés ──────────────────────────────────────────────────────

const Pill = ({ status }) => {
  const map = { success: ["#dcfce7","#16a34a","Synchronisé"], error: ["#fee2e2","#dc2626","Erreur"], running: ["#dbeafe","#2563eb","En cours…"], idle: ["#f1f5f9","#64748b","En attente"] };
  const [bg, color, label] = map[status] || map.idle;
  return <span style={{ background: bg, color, border: `1px solid ${color}33`, padding: "2px 10px", borderRadius: 20, fontSize: 11, fontWeight: 600 }}>{label}</span>;
};

const Spinner = ({ size = 16, color = "#3730A3" }) => (
  <>
    <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={{ animation: "spin 0.8s linear infinite", flexShrink: 0 }}>
      <circle cx="12" cy="12" r="10" stroke={color} strokeWidth="2" strokeOpacity="0.2"/>
      <path d="M12 2a10 10 0 0110 10" stroke={color} strokeWidth="2" strokeLinecap="round"/>
    </svg>
  </>
);

const Toast = ({ message, type, onClose }) => {
  useEffect(() => {
    const t = setTimeout(onClose, type === "error" ? 6000 : 3500);
    return () => clearTimeout(t);
  }, []);
  const color = type === "success" ? "#16a34a" : type === "error" ? "#dc2626" : "#3730A3";
  const bg    = type === "success" ? "#f0fdf4"  : type === "error" ? "#fef2f2"  : "#fffbeb";
  const icon  = type === "success" ? "" : type === "error" ? "" : "ℹ";

  return (
    <div style={{
      position: "fixed", bottom: 24, right: 24, zIndex: 9999,
      background: "#fff", border: `1px solid ${color}44`, borderLeft: `4px solid ${color}`,
      padding: "14px 20px", borderRadius: 12,
      display: "flex", alignItems: "flex-start", gap: 12,
      boxShadow: "none", maxWidth: 380,
      animation: "slideInRight 0.2s ease",
    }}>
      <style>{`@keyframes slideInRight{from{transform:translateX(100%);opacity:0}to{transform:translateX(0);opacity:1}}`}</style>
      <span style={{ color, fontSize: 18, flexShrink: 0, marginTop: 1 }}>{icon}</span>
      <span style={{ fontSize: 13, color: "#1e293b", flex: 1, lineHeight: 1.5 }}>{message}</span>
      <button onClick={onClose} style={{ background: "none", border: "none", color: "#94a3b8", cursor: "pointer", fontSize: 18, padding: 0, flexShrink: 0 }}>×</button>
    </div>
  );
};

const Toggle = ({ checked, onChange }) => (
  <button onClick={() => onChange(!checked)} style={{ width: 36, height: 20, borderRadius: 10, padding: 0, background: checked ? "#3730A3" : "#cbd5e1", border: "none", cursor: "pointer", position: "relative", transition: "background 0.2s", flexShrink: 0 }}>
    <div style={{ width: 14, height: 14, borderRadius: 7, background: "#fff", position: "absolute", top: 3, left: checked ? 19 : 3, transition: "left 0.2s", boxShadow: "0 1px 3px rgba(0,0,0,0.2)" }} />
  </button>
);

// ─── Design system ────────────────────────────────────────────────────────────

const T = {
  brand:      "#5B5FE9",
  brandLight: "#DCE5F8",
  brandSoft:  "#EEF2FF",
  brandDark:  "#3730A3",
  brandHover: "#4A4ED4",
  bg:         "#F8FAFC",
  surface:    "#FFFFFF",
  sidebarBg:  "#DCE5F8",
  text:       "#1F2937",
  textMuted:  "#64748B",
  textDim:    "#94A3B8",
  border:     "#E5E7EB",
  borderSoft: "#F1F5F9",
  blue:   { fg: "#2563EB", bg: "#DBEAFE" },
  green:  { fg: "#10B981", bg: "#D1FAE5" },
  orange: { fg: "#F59E0B", bg: "#FEF3C7" },
  red:    { fg: "#EF4444", bg: "#FEE2E2" },
  purple: { fg: "#7C3AED", bg: "#EDE9FE" },
  brandChip: { fg: "#3730A3", bg: "#DCE5F8" },
  statusMint:  "#B8E5D0",
  statusSky:   "#B5DDF0",
  statusPeach: "#FFB99F",
  shadowCard:  "0 1px 2px rgba(15,23,42,.04), 0 2px 8px rgba(15,23,42,.04)",
  shadowHover: "0 4px 16px rgba(15,23,42,.08)",
  radius:     12,
  radiusBtn:  10,
  radiusBig:  16,
  font: "-apple-system, BlinkMacSystemFont, 'Inter', 'Segoe UI', sans-serif",
};

// Sidebar nav item button
function SideNavItem({ icon, label, active, onClick }) {
  return (
    <button onClick={onClick} style={{
      display: "flex", alignItems: "center", gap: 12,
      padding: "9px 12px", borderRadius: 8,
      background: active ? T.brandLight : "transparent",
      border: "none", cursor: "pointer", width: "100%", textAlign: "left",
      color: active ? T.brandDark : T.text,
      fontWeight: active ? 600 : 500, fontSize: 13.5,
      position: "relative", transition: "background .15s, color .15s",
    }}
      onMouseEnter={e => { if (!active) e.currentTarget.style.background = T.borderSoft; }}
      onMouseLeave={e => { if (!active) e.currentTarget.style.background = "transparent"; }}>
      {active && <div style={{ position: "absolute", left: -14, top: 8, bottom: 8, width: 3, borderRadius: 2, background: T.brand }} />}
      {icon && React.cloneElement(icon, { size: 17, strokeWidth: active ? 2.2 : 1.8 })}
      <span>{label}</span>
    </button>
  );
}

// Section label "NAVIGATION" / "PARAMÈTRES"
function SideSection({ title, children }) {
  return (
    <div>
      <div style={{ fontSize: 10, fontWeight: 700, color: T.textDim, textTransform: "uppercase", letterSpacing: ".1em", padding: "0 12px 8px" }}>
        {title}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>{children}</div>
    </div>
  );
}

function Sidebar({ children, user, role, roleLabel, onLogout, onAccount }) {
  const initials = (user?.full_name || user?.username || "U").split(/\s+/).map(s => s[0]).join("").slice(0,2).toUpperCase();
  return (
    <aside style={{
      width: 248, minHeight: "100vh", background: T.sidebarBg,
      borderRight: `1px solid ${T.border}`,
      display: "flex", flexDirection: "column",
      position: "fixed", left: 0, top: 0, bottom: 0,
      padding: "22px 14px 14px", overflowY: "auto", zIndex: 50,
    }}>
      {/* Logo block */}
      <div style={{ display: "flex", alignItems: "center", gap: 11, padding: "0 6px 18px", borderBottom: `1px solid ${T.borderSoft}`, marginBottom: 18 }}>
        <div style={{ width: 40, height: 40, borderRadius: 10, background: T.brand, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 4px 12px rgba(184,92,42,0.25)" }}>
          <Sparkles size={20} color="#fff" strokeWidth={2.4} />
        </div>
        <div style={{ lineHeight: 1.1 }}>
          <div style={{ fontWeight: 800, fontSize: 17, color: T.text, letterSpacing: "-0.01em" }}>SYNCLEAN</div>
          <div style={{ fontSize: 10, color: T.textMuted, textTransform: "uppercase", letterSpacing: ".1em", marginTop: 3, fontWeight: 600 }}>Gestion ménage</div>
        </div>
      </div>

      <nav style={{ flex: 1, display: "flex", flexDirection: "column", gap: 18 }}>{children}</nav>

      {/* User footer */}
      <div style={{ borderTop: `1px solid ${T.borderSoft}`, paddingTop: 12, marginTop: 12, display: "flex", alignItems: "center", gap: 10, padding: "12px 6px 0" }}>
        <button onClick={onAccount} title="Mon compte" style={{
          width: 36, height: 36, borderRadius: "50%", background: T.brand, color: "#fff",
          display: "flex", alignItems: "center", justifyContent: "center",
          fontWeight: 700, fontSize: 12, border: "none", cursor: "pointer", flexShrink: 0,
        }}>{initials}</button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: T.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {user?.full_name || user?.username}
          </div>
          <div style={{ fontSize: 11, color: T.textMuted, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {user?.email || roleLabel}
          </div>
        </div>
        <button onClick={onLogout} title="Déconnexion" style={{
          background: "none", border: `1px solid ${T.border}`, cursor: "pointer",
          color: T.textMuted, padding: 7, borderRadius: 8, display: "flex", alignItems: "center",
        }}
          onMouseEnter={e => { e.currentTarget.style.background = T.borderSoft; e.currentTarget.style.color = T.red.fg; }}
          onMouseLeave={e => { e.currentTarget.style.background = "transparent"; e.currentTarget.style.color = T.textMuted; }}>
          <Lock size={13} />
        </button>
      </div>
    </aside>
  );
}

// Small chip used in KPI card
function KPICard({ icon, label, value, sublabel, color = "purple" }) {
  const c = T[color] || T.purple;
  return (
    <div style={{
      background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radius,
      padding: "18px 20px", boxShadow: T.shadowCard,
      display: "flex", alignItems: "center", gap: 16,
    }}>
      <div style={{
        width: 44, height: 44, borderRadius: 11,
        background: c.bg, color: c.fg,
        display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
      }}>
        {icon && React.cloneElement(icon, { size: 22, strokeWidth: 2 })}
      </div>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ fontSize: 10, color: T.textMuted, textTransform: "uppercase", letterSpacing: ".08em", fontWeight: 700 }}>{label}</div>
        <div style={{ fontSize: 24, fontWeight: 800, color: T.text, lineHeight: 1.15, marginTop: 3, letterSpacing: "-0.01em" }}>{value}</div>
        {sublabel && <div style={{ fontSize: 11, color: T.textDim, marginTop: 2 }}>{sublabel}</div>}
      </div>
    </div>
  );
}

// Hero gradient card (rentability-style)
function GradientStatCard({ label, value, sublabel, stats = [], icon }) {
  return (
    <div style={{
      borderRadius: T.radiusBig, padding: "26px 28px",
      background: `linear-gradient(135deg, ${T.brand} 0%, ${T.brandDark} 100%)`,
      color: "#fff", boxShadow: "0 12px 32px rgba(184,92,42,0.25)",
      position: "relative", overflow: "hidden",
    }}>
      <div style={{ position: "absolute", top: -40, right: -40, width: 160, height: 160, borderRadius: "50%", background: "rgba(255,255,255,0.08)" }}/>
      <div style={{ position: "absolute", bottom: -60, right: 40, width: 120, height: 120, borderRadius: "50%", background: "rgba(255,255,255,0.05)" }}/>
      <div style={{ position: "relative", zIndex: 1 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <div style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".12em", opacity: 0.85 }}>{label}</div>
          {icon && <div style={{ opacity: 0.7 }}>{React.cloneElement(icon, { size: 22 })}</div>}
        </div>
        <div style={{ fontSize: 44, fontWeight: 800, marginTop: 8, letterSpacing: "-0.02em", lineHeight: 1 }}>{value}</div>
        {sublabel && <div style={{ fontSize: 13, opacity: 0.85, marginTop: 8 }}>{sublabel}</div>}
        {stats.length > 0 && (
          <div style={{ display: "grid", gridTemplateColumns: `repeat(${stats.length},1fr)`, gap: 10, marginTop: 20 }}>
            {stats.map((s, i) => (
              <div key={i} style={{ background: "rgba(255,255,255,0.13)", borderRadius: 10, padding: "10px 14px", border: "1px solid rgba(255,255,255,0.15)" }}>
                <div style={{ fontSize: 10, fontWeight: 700, opacity: 0.85, textTransform: "uppercase", letterSpacing: ".1em" }}>{s.label}</div>
                <div style={{ fontSize: 18, fontWeight: 700, marginTop: 3 }}>{s.value}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// Page header with title + breadcrumb + actions
function PageHeader({ title, subtitle, actions, breadcrumb }) {
  return (
    <div style={{ marginBottom: 24 }}>
      {breadcrumb && (
        <div style={{ fontSize: 12, color: T.textMuted, marginBottom: 14, display: "flex", alignItems: "center", gap: 6 }}>
          <Home size={13} />
          {breadcrumb.map((b, i) => (
            <React.Fragment key={i}>
              <span style={{ color: T.textDim }}>›</span>
              <span style={{ color: i === breadcrumb.length - 1 ? T.text : T.textMuted, fontWeight: i === breadcrumb.length - 1 ? 600 : 500 }}>{b}</span>
            </React.Fragment>
          ))}
        </div>
      )}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 16 }}>
        <div style={{ minWidth: 0 }}>
          <h1 style={{ fontSize: 30, fontWeight: 800, color: T.text, lineHeight: 1.1, margin: 0, letterSpacing: "-0.02em" }}>{title}</h1>
          {subtitle && <p style={{ marginTop: 6, fontSize: 14, color: T.textMuted, margin: "6px 0 0" }}>{subtitle}</p>}
        </div>
        {actions && <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>{actions}</div>}
      </div>
    </div>
  );
}

// Primary action button (orange filled)
function PrimaryButton({ icon, children, onClick, disabled, type = "button" }) {
  return (
    <button type={type} onClick={onClick} disabled={disabled} style={{
      display: "inline-flex", alignItems: "center", gap: 8,
      padding: "10px 18px", borderRadius: T.radiusBtn,
      background: disabled ? "#E5E5E5" : T.brand,
      color: disabled ? "#94A3B8" : "#fff",
      border: "none", cursor: disabled ? "not-allowed" : "pointer",
      fontSize: 13.5, fontWeight: 600,
      boxShadow: disabled ? "none" : "0 4px 12px rgba(184,92,42,0.22)",
      transition: "transform .15s, box-shadow .15s, background .15s",
    }}
      onMouseEnter={e => { if (!disabled) { e.currentTarget.style.background = T.brandHover; e.currentTarget.style.transform = "translateY(-1px)"; } }}
      onMouseLeave={e => { if (!disabled) { e.currentTarget.style.background = T.brand; e.currentTarget.style.transform = "none"; } }}>
      {icon && React.cloneElement(icon, { size: 16, strokeWidth: 2.2 })}
      {children}
    </button>
  );
}

// Secondary action button (white outlined)
function SecondaryButton({ icon, children, onClick, disabled }) {
  return (
    <button onClick={onClick} disabled={disabled} style={{
      display: "inline-flex", alignItems: "center", gap: 8,
      padding: "9px 16px", borderRadius: T.radiusBtn,
      background: T.surface, color: T.text,
      border: `1px solid ${T.border}`, cursor: disabled ? "not-allowed" : "pointer",
      fontSize: 13.5, fontWeight: 600, transition: "background .15s",
    }}
      onMouseEnter={e => { if (!disabled) e.currentTarget.style.background = T.borderSoft; }}
      onMouseLeave={e => { if (!disabled) e.currentTarget.style.background = T.surface; }}>
      {icon && React.cloneElement(icon, { size: 16 })}
      {children}
    </button>
  );
}

// ─── App principale ───────────────────────────────────────────────────────────

// ─── Écran de connexion ──────────────────────────────────────────────────────

function LoginView({ onLogin }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const usernameRef = useRef(null);
  const passwordRef = useRef(null);
  const [forgotMode, setForgotMode] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotSending, setForgotSending] = useState(false);
  const [forgotSent, setForgotSent] = useState(false);
  // Détection token de reset dans l'URL (search ou hash)
  const [resetToken, setResetToken] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("reset")) return params.get("reset");
    // Fallback: chercher dans le hash (si SPA avec hash router)
    const hash = window.location.hash || "";
    const hashParams = new URLSearchParams(hash.includes("?") ? hash.split("?")[1] : "");
    if (hashParams.get("reset")) return hashParams.get("reset");
    // Fallback: chercher directement dans l'URL complète
    const m = window.location.href.match(/[?&]reset=([^&#]+)/);
    return m ? m[1] : "";
  });
  const [newPwd, setNewPwd] = useState("");
  const [newPwd2, setNewPwd2] = useState("");
  const [resetLoading, setResetLoading] = useState(false);
  const [resetDone, setResetDone] = useState(false);
  const [resetError, setResetError] = useState("");

  const submit = async () => {
    // Lire depuis le DOM pour gérer l'autofill du navigateur
    const u = (usernameRef.current?.value || username || "").trim();
    const p = (passwordRef.current?.value || password || "");
    if (!u || !p) { setError("Remplissez tous les champs"); return; }
    setLoading(true); setError("");
    try {
      const res = await fetch(`${API}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: u, password: p }),
      });
      if (res.status === 401) { setError("Identifiants incorrects"); return; }
      if (!res.ok) {
        const txt = await res.text();
        setError("Erreur serveur " + res.status + " : " + txt.slice(0, 120));
        return;
      }
      const data = await res.json();
      // Vider le cache localStorage (données obsolètes) — la DB fait référence
      ["dates_menage", "heures_menage", "assign_femme", "dates_customized", "changed_dates", "femmes_menage", "femmes_menage_names"].forEach(k => localStorage.removeItem(k));
      localStorage.setItem("synclean_token", data.token);
      localStorage.setItem("synclean_user",  JSON.stringify(data));
      onLogin(data);
    } catch (e) {
      setError("Impossible de joindre le serveur. Vérifiez que le backend tourne sur le port 8000.");
    } finally { setLoading(false); }
  };

  const handleForgot = async () => {
    if (!forgotEmail.trim()) return;
    setForgotSending(true);
    try {
      const res = await fetch(`${API}/auth/forgot-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: forgotEmail.trim().toLowerCase() }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setError(d.detail || "Erreur");
        return;
      }
      setForgotSent(true);
    } catch { setError("Impossible de joindre le serveur."); }
    finally { setForgotSending(false); }
  };

  const handleReset = async () => {
    setResetError("");
    if (!newPwd || newPwd.length < 6) { setResetError("Le mot de passe doit contenir au moins 6 caractères"); return; }
    if (newPwd !== newPwd2) { setResetError("Les mots de passe ne correspondent pas"); return; }
    setResetLoading(true);
    try {
      const res = await fetch(`${API}/auth/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: resetToken, new_password: newPwd }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setResetError(d.detail || "Erreur"); return; }
      setResetDone(true);
      // Nettoyer la session locale (les tokens serveur ont été invalidés)
      localStorage.removeItem("synclean_token");
      localStorage.removeItem("synclean_user");
      window.history.replaceState({}, "", window.location.pathname);
    } catch { setResetError("Impossible de joindre le serveur."); }
    finally { setResetLoading(false); }
  };

  const cardStyle = { background: T.surface, borderRadius: T.radiusBig, padding: "36px 36px 32px", width: "100%", maxWidth: 420, boxShadow: "0 8px 24px rgba(15,23,42,0.06), 0 2px 6px rgba(15,23,42,0.04)", border: `1px solid ${T.border}` };
  const logoBlock = (
    <div style={{ textAlign: "center", marginBottom: 28 }}>
      <div style={{ display: "inline-flex", alignItems: "center", gap: 12, marginBottom: 6 }}>
        <div style={{ width: 56, height: 56, borderRadius: 14, background: T.brand, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 8px 20px rgba(184,92,42,0.3)" }}>
          <Sparkles size={28} color="#fff" strokeWidth={2.4} />
        </div>
        <h1 style={{ fontSize: 32, fontWeight: 800, color: T.text, margin: 0, letterSpacing: "-0.02em" }}>SYNCLEAN</h1>
      </div>
    </div>
  );
  const inputStyle = { width: "100%", padding: "12px 14px", borderRadius: T.radiusBtn, border: `1px solid ${T.border}`, fontSize: 14, outline: "none", boxSizing: "border-box", background: T.bg, color: T.text, transition: "border-color .15s, background .15s" };
  const labelStyle = { display: "block", fontSize: 13, fontWeight: 600, color: T.text, marginBottom: 7 };
  const btnStyle = (active) => ({ marginTop: 8, padding: "13px", borderRadius: T.radiusBtn, border: "none", cursor: active ? "not-allowed" : "pointer", background: active ? "#E5E5E5" : T.brand, color: active ? T.textDim : "#fff", fontWeight: 600, fontSize: 14.5, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, width: "100%", boxShadow: active ? "none" : "0 4px 14px rgba(184,92,42,0.28)", transition: "background .15s, transform .15s" });

  return (
    <div style={{ minHeight: "100vh", minHeight: "100dvh", background: `linear-gradient(180deg, ${T.brandSoft} 0%, ${T.bg} 60%)`, display: "flex", alignItems: "center", justifyContent: "center", padding: 16, fontFamily: T.font }}>
      <style>{`
        input:focus { border-color: ${T.brand} !important; background: ${T.surface} !important; box-shadow: 0 0 0 3px rgba(184,92,42,0.12) !important; }
      `}</style>

      {/* ── Reset password form ── */}
      {resetToken && !resetDone ? (
        <div style={cardStyle}>
          {logoBlock}
          <p style={{ color: "#64748b", fontSize: 13, textAlign: "center", marginBottom: 24 }}>Définissez votre nouveau mot de passe</p>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div>
              <label style={labelStyle}>Nouveau mot de passe</label>
              <div style={{ position: "relative" }}>
                <input type={showPassword ? "text" : "password"} value={newPwd} onChange={e => setNewPwd(e.target.value)} placeholder="Minimum 6 caractères" style={{ ...inputStyle, paddingRight: 44 }} autoFocus />
                <button type="button" onClick={() => setShowPassword(v => !v)}
                  style={{ position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "#94a3b8", display: "flex", alignItems: "center", padding: 0 }}>
                  {showPassword
                    ? <svg viewBox="0 0 24 24" width="18" height="18" fill="none"><path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19m-6.72-1.07a3 3 0 11-4.24-4.24" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/><line x1="1" y1="1" x2="23" y2="23" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
                    : <svg viewBox="0 0 24 24" width="18" height="18" fill="none"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/><circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="2"/></svg>
                  }
                </button>
              </div>
            </div>
            <div>
              <label style={labelStyle}>Confirmer le mot de passe</label>
              <div style={{ position: "relative" }}>
                <input type={showPassword ? "text" : "password"} value={newPwd2} onChange={e => setNewPwd2(e.target.value)} onKeyDown={e => e.key === "Enter" && handleReset()} placeholder="Retapez le mot de passe" style={{ ...inputStyle, paddingRight: 44 }} />
                <button type="button" onClick={() => setShowPassword(v => !v)}
                  style={{ position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "#94a3b8", display: "flex", alignItems: "center", padding: 0 }}>
                  {showPassword
                    ? <svg viewBox="0 0 24 24" width="18" height="18" fill="none"><path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19m-6.72-1.07a3 3 0 11-4.24-4.24" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/><line x1="1" y1="1" x2="23" y2="23" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
                    : <svg viewBox="0 0 24 24" width="18" height="18" fill="none"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/><circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="2"/></svg>
                  }
                </button>
              </div>
            </div>
            {resetError && <div style={{ background: "#fee2e2", border: "1px solid #fecaca", borderRadius: 8, padding: "10px 14px", fontSize: 13, color: "#dc2626", fontWeight: 500 }}><AlertTriangle size="1em" /> {resetError}</div>}
            <button onClick={handleReset} disabled={resetLoading} style={btnStyle(resetLoading)}>
              {resetLoading ? <><Spinner size={16} color="#94a3b8" /> Modification…</> : "Modifier le mot de passe"}
            </button>
          </div>
        </div>
      ) : resetToken && resetDone ? (
        <div style={cardStyle}>
          {logoBlock}
          <div style={{ textAlign: "center", padding: "20px 0" }}>
            <div style={{ fontSize: 48, marginBottom: 16 }}><CheckCircle2 size="1em" /></div>
            <h2 style={{ fontSize: 18, fontWeight: 500, color: "#0f172a", marginBottom: 8 }}>Mot de passe modifié</h2>
            <p style={{ fontSize: 13, color: "#64748b", marginBottom: 24 }}>Vous pouvez maintenant vous connecter avec votre nouveau mot de passe.</p>
            <button onClick={() => window.location.href = window.location.pathname} style={{ ...btnStyle(false), marginTop: 0 }}>Se connecter →</button>
          </div>
        </div>

      /* ── Forgot password form ── */
      ) : forgotMode && !forgotSent ? (
        <div style={cardStyle}>
          {logoBlock}
          <p style={{ color: "#64748b", fontSize: 13, textAlign: "center", marginBottom: 24 }}>Entrez votre adresse email pour recevoir un lien de réinitialisation</p>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div>
              <label style={labelStyle}>Adresse email</label>
              <input type="email" value={forgotEmail} onChange={e => setForgotEmail(e.target.value)} onKeyDown={e => e.key === "Enter" && handleForgot()} placeholder="votre@email.com" style={inputStyle} autoFocus />
            </div>
            {error && <div style={{ background: "#fee2e2", border: "1px solid #fecaca", borderRadius: 8, padding: "10px 14px", fontSize: 13, color: "#dc2626", fontWeight: 500 }}><AlertTriangle size="1em" /> {error}</div>}
            <button onClick={handleForgot} disabled={forgotSending} style={btnStyle(forgotSending)}>
              {forgotSending ? <><Spinner size={16} color="#94a3b8" /> Envoi…</> : "Envoyer le lien"}
            </button>
            <button onClick={() => { setForgotMode(false); setError(""); }} style={{ background: "none", border: "none", cursor: "pointer", color: "#64748b", fontSize: 13, marginTop: 4, textAlign: "center" }}>← Retour à la connexion</button>
          </div>
        </div>
      ) : forgotMode && forgotSent ? (
        <div style={cardStyle}>
          {logoBlock}
          <div style={{ textAlign: "center", padding: "20px 0" }}>
            <div style={{ fontSize: 48, marginBottom: 16 }}><Inbox size="1em" /></div>
            <h2 style={{ fontSize: 18, fontWeight: 500, color: "#0f172a", marginBottom: 8 }}>Email envoyé</h2>
            <p style={{ fontSize: 13, color: "#64748b", marginBottom: 24 }}>Si cette adresse est associée à un compte, un lien de réinitialisation a été envoyé. Vérifiez votre boîte mail (et les spams).</p>
            <button onClick={() => { setForgotMode(false); setForgotSent(false); setForgotEmail(""); }} style={{ ...btnStyle(false), marginTop: 0 }}>← Retour à la connexion</button>
          </div>
        </div>

      /* ── Login form ── */
      ) : (
        <div style={cardStyle}>
          {logoBlock}
          <p style={{ color: "#94a3b8", fontSize: 13, textAlign: "center", marginTop: -20, marginBottom: 24 }}>Connectez-vous pour continuer</p>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div>
              <label style={labelStyle}>Nom d'utilisateur ou email</label>
              <input ref={usernameRef} value={username} onChange={e => setUsername(e.target.value)}
                onKeyDown={e => e.key === "Enter" && submit()}
                autoFocus autoComplete="username" placeholder="admin"
                style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Mot de passe</label>
              <div style={{ position: "relative" }}>
                <input ref={passwordRef} type={showPassword ? "text" : "password"} value={password} onChange={e => setPassword(e.target.value)}
                  onKeyDown={e => e.key === "Enter" && submit()}
                  autoComplete="current-password" placeholder="••••••••"
                  style={{ ...inputStyle, paddingRight: 44 }} />
                <button type="button" onClick={() => setShowPassword(v => !v)}
                  style={{ position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "#94a3b8", display: "flex", alignItems: "center", padding: 0 }}>
                  {showPassword
                    ? <svg viewBox="0 0 24 24" width="18" height="18" fill="none"><path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19m-6.72-1.07a3 3 0 11-4.24-4.24" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/><line x1="1" y1="1" x2="23" y2="23" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
                    : <svg viewBox="0 0 24 24" width="18" height="18" fill="none"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/><circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="2"/></svg>
                  }
                </button>
              </div>
            </div>

            {error && (
              <div style={{ background: "#fee2e2", border: "1px solid #fecaca", borderRadius: 8, padding: "10px 14px", fontSize: 13, color: "#dc2626", fontWeight: 500 }}><AlertTriangle size="1em" /> {error}</div>
            )}

            <button onClick={submit} disabled={loading} style={btnStyle(loading)}>
              {loading ? <><Spinner size={16} color="#94a3b8"/> Connexion…</> : "Se connecter →"}
            </button>

            <button onClick={() => { setForgotMode(true); setError(""); }} style={{ background: "none", border: "none", cursor: "pointer", color: "#94a3b8", fontSize: 13, marginTop: 4, textAlign: "center" }}>
              Mot de passe oublié ?
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Gestion des utilisateurs (Admin) ────────────────────────────────────────

function UsersView({ showToast }) {
  const EMPTY_FORM = { username: "", password: "", full_name: "", email: "", role: "gestionnaire", staff_name: "", prenom: "", date_contrat: "" };
  const [users, setUsers]     = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm]       = useState({ ...EMPTY_FORM });
  const [editing, setEditing] = useState(null);
  // Modale propriétaire
  const [showProprioModal, setShowProprioModal] = useState(false);
  const [pendingForm, setPendingForm] = useState(null); // form en attente de confirmation

  const femmes = (() => { try { return JSON.parse(localStorage.getItem("femmes_menage") || "[]"); } catch { return []; } })();
  const femmesNames = femmes.map(f => typeof f === "string" ? f : f.name);

  const load = async () => {
    setLoading(true);
    try { setUsers(await api.get("/users")); } catch { showToast("Erreur chargement utilisateurs", "error"); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const doSave = async (finalForm) => {
    try {
      if (editing) {
        const patch = { full_name: finalForm.full_name, email: finalForm.email, role: finalForm.role, staff_name: finalForm.staff_name, prenom: finalForm.prenom, date_contrat: finalForm.date_contrat || null };
        if (finalForm.password) patch.password = finalForm.password;
        await api.patch(`/users/${editing}`, patch);
        showToast("Utilisateur modifié", "success");
      } else {
        await api.post("/users", finalForm);
        showToast("Utilisateur créé", "success");
      }
      setForm({ ...EMPTY_FORM });
      setEditing(null);
      await load();
    } catch (e) { showToast(e.message || "Erreur", "error"); }
  };

  const save = async () => {
    if (!form.username || (!editing && !form.password)) { showToast("Login et mot de passe requis", "error"); return; }
    if (form.role === "proprietaire") {
      // Ouvrir la modale pour saisir nom/prénom/date contrat
      setPendingForm({ ...form });
      setShowProprioModal(true);
      return;
    }
    await doSave(form);
  };

  const remove = async (id) => {
    if (!confirm("Supprimer cet utilisateur ?")) return;
    try { await api.delete(`/users/${id}`); showToast("Supprimé", "success"); await load(); }
    catch (e) { showToast(e.message || "Erreur", "error"); }
  };

  const roleLabel = {
    admin:        ["Admin",           "#7c3aed", "#faf5ff", "#ddd6fe"],
    gestionnaire: ["Gestionnaire",    "#0891b2", "#ecfeff", "#a5f3fc"],
    femme_menage: ["Femme de ménage", "#16a34a", "#f0fdf4", "#bbf7d0"],
    proprietaire: ["Propriétaire",    "#5B5FE9", "#EEF2FF", "#FFB99F"],
  };
  const inp = { width: "100%", padding: "10px 14px", borderRadius: 8, border: "0.5px solid #e8e8e8", background: "#f8fafc", color: "#1e293b", fontSize: 13, outline: "none", boxSizing: "border-box" };
  const lbl = { display: "block", fontSize: 11, fontWeight: 600, color: "#64748b", marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.07em" };

  return (
    <div>
      {/* ── Modale propriétaire ── */}
      {showProprioModal && pendingForm && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ background: "#fff", borderRadius: 12, padding: 32, width: 440, boxShadow: "0 20px 60px rgba(0,0,0,0.2)", border: "1px solid #FFB99F" }}>
            <h3 style={{ fontSize: 18, fontWeight: 500, color: "#0f172a", marginBottom: 6 }}><Home size="1em" /> Informations propriétaire</h3>
            <p style={{ fontSize: 13, color: "#9a9a9a", marginBottom: 24 }}>Renseignez les informations du propriétaire avant de créer le compte.</p>
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div>
                <label style={lbl}>Nom <span style={{ color: "#ef4444" }}>*</span></label>
                <input value={pendingForm.full_name} onChange={e => setPendingForm(f => ({...f, full_name: e.target.value}))} placeholder="Nom de famille" style={inp} />
              </div>
              <div>
                <label style={lbl}>Prénom <span style={{ color: "#ef4444" }}>*</span></label>
                <input value={pendingForm.prenom} onChange={e => setPendingForm(f => ({...f, prenom: e.target.value}))} placeholder="Prénom" style={inp} />
              </div>
              <div>
                <label style={lbl}>Date du contrat <span style={{ fontWeight: 400, color: "#94a3b8" }}>(optionnel)</span></label>
                <input type="date" value={pendingForm.date_contrat} onChange={e => setPendingForm(f => ({...f, date_contrat: e.target.value}))} style={inp} />
              </div>
            </div>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 24 }}>
              <button onClick={() => { setShowProprioModal(false); setPendingForm(null); }}
                style={{ padding: "10px 20px", borderRadius: 9, border: "0.5px solid #e8e8e8", background: "#f8fafc", color: "#64748b", fontWeight: 600, fontSize: 13, cursor: "pointer" }}>
                Annuler
              </button>
              <button onClick={async () => {
                if (!pendingForm.full_name || !pendingForm.prenom) { showToast("Nom et prénom requis", "error"); return; }
                setShowProprioModal(false);
                await doSave(pendingForm);
                setPendingForm(null);
              }} style={{ padding: "10px 24px", borderRadius: 9, border: "none", background: "#5B5FE9", color: "#fff", fontWeight: 500, fontSize: 13, cursor: "pointer", boxShadow: "0 4px 12px rgba(184,92,42,0.2)" }}>
                <CheckCircle2 size="1em" /> Confirmer et créer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Formulaire */}
      <div id="user-form-top" style={{ background: "#fff", border: `1px solid ${editing ? "#FFB99F" : "#e2e8f0"}`, borderRadius: 12, padding: 24, marginBottom: 24, boxShadow: "none" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 18 }}>
          <h3 style={{ fontSize: 14, fontWeight: 500, color: editing ? "#3730A3" : "#0f172a" }}>
            {editing ? "Modifier l'utilisateur" : "Nouvel utilisateur"}
          </h3>
          {editing && (
            <button
              onClick={() => { setEditing(null); setForm({ ...EMPTY_FORM }); }}
              style={{ display: "flex", alignItems: "center", gap: 6, padding: "7px 16px", borderRadius: 8, border: "none", background: "#5B5FE9", color: "#fff", fontWeight: 500, fontSize: 12, cursor: "pointer", boxShadow: "0 2px 8px rgba(184,92,42,0.2)" }}>
              <Plus size="1em" /> Nouvel utilisateur
            </button>
          )}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12, marginBottom: 12 }}>
          <div><label style={lbl}>Login</label><input value={form.username} onChange={e => setForm(f => ({...f, username: e.target.value}))} disabled={!!editing} placeholder="login" style={{...inp, opacity: editing ? 0.5 : 1}} /></div>
          <div><label style={lbl}>{editing ? "Nouveau mot de passe" : "Mot de passe"}</label><input type="password" value={form.password} onChange={e => setForm(f => ({...f, password: e.target.value}))} placeholder={editing ? "Laisser vide = inchangé" : "••••••••"} style={inp} /></div>
          <div><label style={lbl}>Nom complet</label><input value={form.full_name} onChange={e => setForm(f => ({...f, full_name: e.target.value}))} placeholder="Prénom Nom" style={inp} /></div>
          <div><label style={lbl}>Email</label><input type="email" value={form.email} onChange={e => setForm(f => ({...f, email: e.target.value}))} placeholder="email@exemple.com" style={inp} /></div>
          <div>
            <label style={lbl}>Rôle</label>
            <select value={form.role} onChange={e => setForm(f => ({...f, role: e.target.value, staff_name: e.target.value !== "femme_menage" ? "" : f.staff_name}))} style={inp}>
              <option value="admin"> Admin</option>
              <option value="gestionnaire"> Gestionnaire</option>
              <option value="femme_menage"> Femme de ménage</option>
              <option value="proprietaire"> Propriétaire</option>
            </select>
          </div>
          {form.role === "femme_menage" && (
            <div>
              <label style={lbl}>Associer à</label>
              <select value={form.staff_name} onChange={e => setForm(f => ({...f, staff_name: e.target.value}))} style={inp}>
                <option value="">— Choisir —</option>
                {femmesNames.map(n => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
          )}
        </div>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          {editing && <button onClick={() => { setEditing(null); setForm({ ...EMPTY_FORM }); }} style={{ padding: "9px 18px", borderRadius: 8, border: "0.5px solid #e8e8e8", background: "#f8fafc", color: "#64748b", fontWeight: 600, fontSize: 13, cursor: "pointer" }}>Annuler</button>}
          <button onClick={save} style={{ padding: "9px 22px", borderRadius: 8, border: "none", background: "#5B5FE9", color: "#fff", fontWeight: 500, fontSize: 13, cursor: "pointer" }}>
            {editing ? "Enregistrer" : form.role === "proprietaire" ? "Créer →" : "Créer"}
          </button>
        </div>
      </div>

      {/* Liste */}
      {loading ? <div style={{ padding: 32, textAlign: "center", color: "#94a3b8" }}><Spinner /> Chargement…</div> : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {users.map(u => {
            const [rl, rc, rbg, rborder] = roleLabel[u.role] || roleLabel.gestionnaire;
            return (
              <div key={u.id} style={{ background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 10, padding: "14px 20px", display: "flex", alignItems: "center", gap: 14, boxShadow: "none", opacity: u.active ? 1 : 0.5 }}>
                <div style={{ width: 40, height: 40, borderRadius: "50%", background: rbg, border: `2px solid ${rborder}`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, fontSize: 18 }}>
                  {u.role === "admin" ? "" : u.role === "femme_menage" ? "" : u.role === "proprietaire" ? "" : ""}
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 500, fontSize: 14, color: "#0f172a" }}>{u.full_name || u.username} <span style={{ fontWeight: 400, color: "#94a3b8", fontSize: 12 }}>@{u.username}</span></div>
                  <div style={{ display: "flex", gap: 10, marginTop: 3, flexWrap: "wrap", alignItems: "center" }}>
                    <span style={{ fontSize: 11, fontWeight: 500, color: rc, background: rbg, border: `1px solid ${rborder}`, padding: "1px 10px", borderRadius: 20 }}>{rl}</span>
                    {u.email && <span style={{ fontSize: 12, color: "#64748b" }}>{u.email}</span>}
                    {u.staff_name && <span style={{ fontSize: 12, color: "#16a34a" }}>→ {u.staff_name}</span>}
                    {u.role === "proprietaire" && u.prenom && <span style={{ fontSize: 12, color: "#5B5FE9" }}><User size="1em" /> {u.prenom} {u.full_name}</span>}
                    {u.role === "proprietaire" && u.date_contrat && <span style={{ fontSize: 12, color: "#64748b" }}><FileText size="1em" /> Contrat : {new Date(u.date_contrat + "T12:00:00").toLocaleDateString("fr-FR")}</span>}
                    {!u.active && <span style={{ fontSize: 11, color: "#ef4444", fontWeight: 600 }}>Désactivé</span>}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <button onClick={() => { setEditing(u.id); setForm({ username: u.username, password: "", full_name: u.full_name || "", email: u.email || "", role: u.role, staff_name: u.staff_name || "", prenom: u.prenom || "", date_contrat: u.date_contrat || "" }); setTimeout(() => document.getElementById("user-form-top")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50); }} style={{ background: "none", border: "0.5px solid #e8e8e8", borderRadius: 7, cursor: "pointer", fontSize: 14, padding: "5px 8px" }}><Pencil size="1em" /></button>
                  <button onClick={() => api.patch(`/users/${u.id}`, { active: !u.active }).then(() => load())} style={{ background: "none", border: `1px solid ${u.active ? "#fef9c3" : "#f0fdf4"}`, borderRadius: 7, cursor: "pointer", fontSize: 14, padding: "5px 8px" }} title={u.active ? "Désactiver" : "Activer"}>{u.active ? "" : ""}</button>
                  <button onClick={() => remove(u.id)} style={{ background: "none", border: "1px solid #fee2e2", borderRadius: 7, cursor: "pointer", fontSize: 14, padding: "5px 8px" }}><Trash2 size="1em" /></button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── App principale ───────────────────────────────────────────────────────────

// ─── Page Achats ──────────────────────────────────────────────────────────────

function AchatsView({ calendars, showToast, onNavigate, isFemmeMenage, staffName, reservations }) {
  const isMobile = useIsMobile();
  const [achats, setAchats]       = useState([]);
  const [loading, setLoading]     = useState(true);
  const [editing, setEditing]     = useState(null); // id or null
  const [filterCal, setFilterCal] = useState("all");
  const [photo, setPhoto]         = useState(null); // base64
  const [photoPreview, setPhotoPreview] = useState(null);
  const [lightbox, setLightbox]   = useState(null); // url pour agrandir
  const fileInputRef = useRef(null);

  function today() {
    return new Date().toISOString().slice(0, 10);
  }

  // ── Logement(s) du jour pour la femme de ménage ──
  const todayCalendarIds = isFemmeMenage && reservations ? (() => {
    const todayStr = today();
    return reservations
      .filter(r => {
        if (r.resa_status === "cancelled") return false;
        if (r.assigned_staff !== staffName) return false;
        const endStr = toHtmlDate(r.end_date);
        if (!endStr) return false;
        // Ménage du jour : end_date = aujourd'hui ou demain (départ = ménage)
        const diff = Math.ceil((new Date(endStr) - new Date(todayStr)) / 86400000);
        return diff >= 0 && diff <= 1;
      })
      .map(r => r.calendar_id);
  })() : [];

  const autoCalendarId = todayCalendarIds.length > 0 ? String(todayCalendarIds[0]) : "";
  const [form, setForm] = useState({ calendar_id: isFemmeMenage ? autoCalendarId : "", description: "", montant: "", date_achat: today() });

  // Mettre à jour si autoCalendarId change
  useEffect(() => {
    if (isFemmeMenage && autoCalendarId) {
      setForm(f => ({ ...f, calendar_id: autoCalendarId }));
    }
  }, [autoCalendarId, isFemmeMenage]);

  const load = async () => {
    setLoading(true);
    try { setAchats(await api.get("/achats")); }
    catch { showToast("Erreur chargement achats", "error"); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const resetForm = () => {
    setForm({ calendar_id: isFemmeMenage ? autoCalendarId : "", description: "", montant: "", date_achat: today() });
    setPhoto(null);
    setPhotoPreview(null);
  };

  const handlePhotoChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      setPhoto(ev.target.result);
      setPhotoPreview(ev.target.result);
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const save = async () => {
    if (!form.description.trim() || !form.montant.trim() || !form.date_achat || !form.calendar_id) {
      showToast("Remplissez tous les champs obligatoires (logement inclus)", "error"); return;
    }
    const payload = {
      calendar_id:  parseInt(form.calendar_id),
      description:  form.description.trim(),
      montant:      form.montant.trim(),
      date_achat:   form.date_achat,
      photo:        photo || null,
    };
    try {
      if (editing) {
        await api.patch(`/achats/${editing}`, payload);
        showToast("Achat modifié", "success");
      } else {
        await api.post("/achats", payload);
        showToast("Achat ajouté", "success");
      }
      setEditing(null);
      resetForm();
      await load();
    } catch (e) { showToast(e.message || "Erreur", "error"); }
  };

  const remove = async (id) => {
    if (!confirm("Supprimer cet achat ?")) return;
    try { await api.delete(`/achats/${id}`); showToast("Supprimé", "success"); await load(); }
    catch (e) { showToast(e.message || "Erreur", "error"); }
  };

  const startEdit = (a) => {
    setEditing(a.id);
    setForm({ calendar_id: a.calendar_id || "", description: a.description, montant: a.montant, date_achat: a.date_achat });
    setPhoto(a.photo || null);
    setPhotoPreview(a.photo || null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const cancelEdit = () => { setEditing(null); resetForm(); };

  // Formatage montant
  const fmtMontant = (m) => {
    const n = parseFloat(m);
    return isNaN(n) ? m : n.toFixed(2).replace(".", ",") + " €";
  };

  // Formatage date
  const fmtDate = (d) => {
    if (!d) return "—";
    const [y, mo, day] = d.split("-");
    return `${day}/${mo}/${y}`;
  };

  // Total filtré
  const filtered = achats
    .filter(a => filterCal === "all" || String(a.calendar_id) === filterCal)
    .sort((a, b) => (b.date_achat || "").localeCompare(a.date_achat || ""));
  const total = filtered.reduce((sum, a) => {
    const n = parseFloat(a.montant);
    return sum + (isNaN(n) ? 0 : n);
  }, 0);

  // Totaux par logement
  const totauxParCal = {};
  achats.forEach(a => {
    const key = a.calendar_id ? String(a.calendar_id) : "general";
    totauxParCal[key] = (totauxParCal[key] || 0) + (parseFloat(a.montant) || 0);
  });

  const calName = (id) => {
    if (!id) return "— Général —";
    const c = calendars.find(c => c.id === parseInt(id));
    return c ? c.name : `Logement #${id}`;
  };

  const inp = {
    width: "100%", padding: "10px 14px", borderRadius: 9, border: "0.5px solid #e8e8e8",
    background: "#f8fafc", color: "#1e293b", fontSize: 14, outline: "none",
    boxSizing: "border-box", fontFamily: "inherit",
  };
  const lbl = {
    display: "block", fontSize: 11, fontWeight: 500, color: "#64748b",
    marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.07em",
  };

  // KPI totals
  const totalAll = achats.filter(a => !a.cancelled).reduce((s, a) => s + (parseFloat(a.montant) || 0), 0);
  const totalThisMonth = (() => {
    const now = new Date();
    const ym = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}`;
    return achats.filter(a => !a.cancelled && (a.date_achat || "").startsWith(ym)).reduce((s,a) => s + (parseFloat(a.montant)||0), 0);
  })();

  return (
    <main style={{ padding: isMobile ? "20px 16px" : "28px 32px 60px", maxWidth: 1280, margin: "0 auto" }}>

      <PageHeader
        title="Achats"
        subtitle="Suivez les dépenses et achats par logement"
      />

      {/* KPI summary */}
      {!isMobile && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14, marginBottom: 20 }}>
          <KPICard icon={<ShoppingCart/>} color="orange" label="Total dépenses" value={totalAll.toFixed(2).replace(".", ",") + " €"} sublabel={`${achats.length} achat${achats.length>1?"s":""}`} />
          <KPICard icon={<Calendar/>}     color="blue"   label="Ce mois-ci"     value={totalThisMonth.toFixed(2).replace(".", ",") + " €"} sublabel="Dépenses du mois en cours" />
          <KPICard icon={<Building2/>}    color="purple" label="Logements"      value={Object.keys(totauxParCal).length} sublabel="Concernés par des achats" />
          <KPICard icon={<Receipt/>}      color="green"  label="Tickets"        value={achats.filter(a => a.photo).length} sublabel="Avec photo justificative" />
        </div>
      )}

      {/* Formulaire ajout/modification */}
      <div style={{ background: T.surface, border: `1px solid ${editing ? T.brand : T.border}`, borderRadius: T.radius, overflow: "hidden", marginBottom: isMobile ? 20 : 24, boxShadow: editing ? "0 4px 16px rgba(184,92,42,0.12)" : T.shadowCard, transition: "border-color .2s, box-shadow .2s" }}>

        <h3 style={{ fontSize: 15, fontWeight: 700, color: editing ? T.brandDark : T.text, padding: isMobile ? "16px 16px 0" : "20px 24px 0", display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 32, height: 32, borderRadius: 8, background: editing ? T.brandLight : T.brandLight, color: T.brand, display: "flex", alignItems: "center", justifyContent: "center" }}>
            {editing ? <Pencil size={15}/> : <Plus size={16} strokeWidth={2.4}/>}
          </div>
          {editing ? "Modifier l'achat" : "Nouvel achat"}
          {editing && (
            <button onClick={cancelEdit} style={{ marginLeft: "auto", padding: "6px 12px", borderRadius: 8, border: `1px solid ${T.border}`, background: T.surface, color: T.textMuted, fontSize: 12, cursor: "pointer", fontWeight: 600 }}>
              Annuler
            </button>
          )}
        </h3>

        {/* ── Section 1 : Appartement ── */}
        {isFemmeMenage ? (
          /* Femme de ménage : appartement du jour fixé automatiquement */
          <div style={{ margin: isMobile ? "14px 16px" : "20px 28px", padding: isMobile ? "12px" : "14px 18px", background: autoCalendarId ? "#f0fdf4" : "#fef2f2", border: autoCalendarId ? "1.5px solid #bbf7d0" : "1.5px solid #fecaca", borderRadius: 10 }}>
            <label style={{ ...lbl, color: autoCalendarId ? "#16a34a" : "#dc2626", marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}>
              <Home size="1em" /> Appartement du jour
            </label>
            {todayCalendarIds.length === 0 ? (
              <div style={{ padding: "10px 14px", background: "#fff", borderRadius: 8, border: "1px solid #fecaca", color: "#dc2626", fontSize: 13, fontWeight: 500, textAlign: "center" }}>
                Aucun ménage prévu aujourd'hui
              </div>
            ) : todayCalendarIds.length === 1 ? (
              <div style={{ padding: "10px 14px", background: "#fff", borderRadius: 8, border: "1px solid #bbf7d0", display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 18 }}><Home size="1em" /></span>
                <span style={{ fontSize: 14, fontWeight: 600, color: "#0f172a" }}>
                  {calendars.find(c => c.id === todayCalendarIds[0])?.name || "Logement"}
                </span>
                <span style={{ marginLeft: "auto", fontSize: 10, color: "#16a34a", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em" }}><Check size="1em" /> Aujourd'hui</span>
              </div>
            ) : (
              /* Plusieurs ménages aujourd'hui : choix limité */
              <select
                value={form.calendar_id}
                onChange={e => setForm(f => ({ ...f, calendar_id: e.target.value }))}
                style={{ ...inp, background: "#fff", fontWeight: 600, color: "#0f172a", borderColor: "#bbf7d0" }}
              >
                {todayCalendarIds.map(cid => {
                  const c = calendars.find(cal => cal.id === cid);
                  return <option key={cid} value={cid}>{c?.name || "Logement #" + cid}</option>;
                })}
              </select>
            )}
          </div>
        ) : (
          /* Admin / Gestionnaire : liste déroulante complète */
          <div style={{ margin: isMobile ? "14px 16px" : "20px 28px", padding: isMobile ? "12px" : "14px 18px", background: form.calendar_id ? "#f0fdf4" : "#EEF2FF", border: form.calendar_id ? "1.5px solid #bbf7d0" : "1.5px dashed #FFB99F", borderRadius: 10, transition: "all 0.2s" }}>
            <label style={{ ...lbl, color: form.calendar_id ? "#16a34a" : "#92400e", marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}>
              <Home size="1em" /> Appartement {!form.calendar_id && <span style={{ fontSize: 10, color: "#dc2626", fontWeight: 400, textTransform: "none", letterSpacing: 0 }}>· obligatoire</span>}
            </label>
            <select
              value={form.calendar_id}
              onChange={e => setForm(f => ({ ...f, calendar_id: e.target.value }))}
              style={{ ...inp, background: "#fff", fontWeight: form.calendar_id ? 600 : 400, color: form.calendar_id ? "#0f172a" : "#94a3b8", borderColor: form.calendar_id ? "#bbf7d0" : "#FFB99F" }}
            >
              <option value="">— Choisir un logement —</option>
              {calendars.filter(c => c.active).map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
        )}

        {/* ── Section 2 : Détails de l'achat ── */}
        <div style={{ padding: isMobile ? "0 16px 16px" : "0 28px 24px" }}>
          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "2fr 1fr 1fr", gap: isMobile ? 12 : 16, marginBottom: 16 }}>
            {/* Description */}
            <div>
              <label style={lbl}>Catégorie *</label>
              <select value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} style={inp}>
                  <option value="">— Choisir —</option>
                  {(()=>{ try{ return JSON.parse(localStorage.getItem("liste_achats")||'["Produits ménagers","Produits de toilette","Épicerie","Laverie machine","Autre"]'); }catch{ return ["Produits ménagers","Produits de toilette","Épicerie","Laverie machine","Autre"]; } })().map(o=><option key={o}>{o}</option>)}
                </select>
            </div>
            {/* Montant + Date sur même ligne en mobile */}
            {isMobile ? (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div>
                  <label style={lbl}>Montant (€) *</label>
                  <input type="number" min="0" step="0.01" value={form.montant}
                    onChange={e => setForm(f => ({ ...f, montant: e.target.value }))}
                    placeholder="0,00" style={{ ...inp, textAlign: "right" }}
                    onKeyDown={e => e.key === "Enter" && save()} />
                </div>
                <div>
                  <label style={lbl}>Date</label>
                  <input type="date" value={form.date_achat}
                    onChange={e => setForm(f => ({ ...f, date_achat: e.target.value }))}
                    style={inp} />
                </div>
              </div>
            ) : (
              <>
                <div>
                  <label style={lbl}>Montant (€) *</label>
                  <input type="number" min="0" step="0.01" value={form.montant}
                    onChange={e => setForm(f => ({ ...f, montant: e.target.value }))}
                    placeholder="0,00" style={{ ...inp, textAlign: "right" }}
                    onKeyDown={e => e.key === "Enter" && save()} />
                </div>
                <div>
                  <label style={lbl}>Date</label>
                  <input type="date" value={form.date_achat}
                    onChange={e => setForm(f => ({ ...f, date_achat: e.target.value }))}
                    style={inp} />
                </div>
              </>
            )}
          </div>

          {/* Photo ticket */}
          <div style={{ display: "flex", alignItems: "flex-start", gap: 14, marginBottom: 16 }}>
            <div style={{ flex: 1 }}>
              <label style={lbl}><Camera size="1em" /> Photo du ticket</label>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" onClick={() => { if(fileInputRef.current){ fileInputRef.current.setAttribute("capture","environment"); fileInputRef.current.click(); }}}
                  style={{ padding: "9px 14px", borderRadius: 8, border: "0.5px solid #e8e8e8", background: "#f8fafc", cursor: "pointer", fontSize: 13, fontWeight: 600, color: "#475569", display: "flex", alignItems: "center", gap: 6 }}>
                  <Camera size="1em" /> {isMobile ? "Photo" : "Prendre une photo"}
                </button>
                <button type="button" onClick={() => { if(fileInputRef.current){ fileInputRef.current.removeAttribute("capture"); fileInputRef.current.click(); }}}
                  style={{ padding: "9px 14px", borderRadius: 8, border: "0.5px solid #e8e8e8", background: "#f8fafc", cursor: "pointer", fontSize: 13, fontWeight: 600, color: "#475569", display: "flex", alignItems: "center", gap: 6 }}>
                  <Folder size="1em" /> Importer
                </button>
                <input ref={fileInputRef} type="file" accept="image/*" style={{ display: "none" }} onChange={handlePhotoChange} />
              </div>
            </div>
            {/* Preview */}
            {photoPreview && (
              <div style={{ position: "relative", marginTop: 22 }}>
                <img src={photoPreview} alt="ticket" onClick={() => setLightbox(photoPreview)}
                  style={{ width: 72, height: 72, objectFit: "cover", borderRadius: 8, border: "1px solid #5B5FE9", cursor: "zoom-in", boxShadow: "0 2px 8px rgba(0,0,0,0.12)" }} />
                <button type="button" onClick={() => { setPhoto(null); setPhotoPreview(null); }}
                  style={{ position: "absolute", top: -6, right: -6, width: 20, height: 20, borderRadius: "50%", border: "none", background: "#ef4444", color: "#fff", fontSize: 11, fontWeight: 500, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", lineHeight: 1 }}>
                  ×
                </button>
              </div>
            )}
            {!photoPreview && (
              <div style={{ marginTop: 22, width: 72, height: 72, borderRadius: 8, border: "2px dashed #e2e8f0", display: "flex", alignItems: "center", justifyContent: "center", color: "#cbd5e1", fontSize: 24, flexShrink: 0 }}>
                <Receipt size="1em" />
              </div>
            )}
          </div>

          {/* Bouton enregistrer pleine largeur */}
          <button onClick={save}
            style={{
              width: "100%", padding: "13px 28px", borderRadius: 10, border: "none", cursor: "pointer",
              background: "#5B5FE9", color: "#fff", fontWeight: 600, fontSize: 14,
              display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
              boxShadow: "0 4px 14px rgba(217,119,6,0.35)", letterSpacing: "0.02em",
            }}>
            {editing ? "Enregistrer la modification" : "Enregistrer l'achat"}
          </button>
        </div>

        {/* Lightbox */}
        {lightbox && (
          <div onClick={() => setLightbox(null)}
            style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center", cursor: "zoom-out" }}>
            <img src={lightbox} alt="ticket" style={{ maxWidth: "90vw", maxHeight: "90vh", borderRadius: 12, boxShadow: "0 8px 40px rgba(0,0,0,0.5)" }} />
          </div>
        )}
      </div>

      {/* Mobile compact summary */}
      {isMobile && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginBottom: 16 }}>
          <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radius, padding: "10px 12px", textAlign: "center", boxShadow: T.shadowCard }}>
            <div style={{ fontSize: 16, fontWeight: 800, color: T.brand }}>{achats.length}</div>
            <div style={{ fontSize: 10, color: T.textMuted, marginTop: 2, fontWeight: 600, textTransform: "uppercase", letterSpacing: ".06em" }}>Achats</div>
          </div>
          <div style={{ background: `linear-gradient(135deg, ${T.brand}, ${T.brandDark})`, borderRadius: T.radius, padding: "10px 12px", textAlign: "center", color: "#fff" }}>
            <div style={{ fontSize: 16, fontWeight: 800 }}>{totalAll.toFixed(0).replace(".", ",")} €</div>
            <div style={{ fontSize: 10, marginTop: 2, fontWeight: 600, textTransform: "uppercase", letterSpacing: ".06em", opacity: 0.9 }}>Total</div>
          </div>
          <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radius, padding: "10px 12px", textAlign: "center", boxShadow: T.shadowCard }}>
            <div style={{ fontSize: 16, fontWeight: 800, color: T.blue.fg }}>{Object.keys(totauxParCal).length}</div>
            <div style={{ fontSize: 10, color: T.textMuted, marginTop: 2, fontWeight: 600, textTransform: "uppercase", letterSpacing: ".06em" }}>Logements</div>
          </div>
        </div>
      )}

      {/* Filtres logement — masqués pour femme de ménage */}
      {!isFemmeMenage && Object.keys(totauxParCal).length > 0 && (
        <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radius, boxShadow: T.shadowCard, padding: "12px 16px", marginBottom: 16, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: T.textMuted, fontWeight: 600 }}>
            <Search size={14}/> Filtrer :
          </div>
          <button onClick={() => setFilterCal("all")} style={{
            padding: "6px 14px", borderRadius: 999,
            border: `1px solid ${filterCal === "all" ? T.brand : T.border}`,
            cursor: "pointer", fontSize: 12.5, fontWeight: 600,
            background: filterCal === "all" ? T.brandLight : T.surface,
            color: filterCal === "all" ? T.brandDark : T.text,
            display: "inline-flex", alignItems: "center", gap: 6,
          }}>
            Tous
            <span style={{ fontSize: 10.5, padding: "1px 7px", borderRadius: 10, background: filterCal === "all" ? T.brand : T.borderSoft, color: filterCal === "all" ? "#fff" : T.textMuted, fontWeight: 700 }}>{achats.length}</span>
          </button>
          {Object.entries(totauxParCal).map(([calId, tot]) => {
            const active = calId === "general" ? filterCal === "" : filterCal === calId;
            return (
              <button key={calId} onClick={() => setFilterCal(calId === "general" ? "" : calId)} style={{
                padding: "6px 14px", borderRadius: 999,
                border: `1px solid ${active ? T.brand : T.border}`,
                cursor: "pointer", fontSize: 12.5, fontWeight: 600,
                background: active ? T.brandLight : T.surface,
                color: active ? T.brandDark : T.text,
                display: "inline-flex", alignItems: "center", gap: 8,
              }}>
                {calName(calId === "general" ? null : calId)}
                <span style={{ fontSize: 10.5, padding: "1px 7px", borderRadius: 10, background: active ? T.brand : T.borderSoft, color: active ? "#fff" : T.textMuted, fontWeight: 700, fontFamily: "monospace" }}>{tot.toFixed(0)} €</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Liste des achats */}
      <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radius, overflow: "hidden", boxShadow: T.shadowCard }}>
        {!isMobile && filtered.length > 0 && (
          <div style={{ padding: "16px 22px", borderBottom: `1px solid ${T.borderSoft}`, display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ width: 32, height: 32, borderRadius: 8, background: T.brandLight, color: T.brand, display: "flex", alignItems: "center", justifyContent: "center" }}><ShoppingCart size={16}/></div>
            <h2 style={{ fontSize: 16, fontWeight: 700, color: T.text, margin: 0 }}>{filtered.length} achat{filtered.length > 1 ? "s" : ""}</h2>
          </div>
        )}
        {loading ? (
          <div style={{ padding: 50, textAlign: "center", color: T.textMuted, display: "flex", alignItems: "center", justifyContent: "center", gap: 10 }}><Spinner size={16}/> Chargement…</div>
        ) : filtered.length === 0 ? (
          <div style={{ padding: 56, textAlign: "center" }}>
            <div style={{ display: "inline-flex", width: 56, height: 56, borderRadius: 14, background: T.brandLight, color: T.brand, alignItems: "center", justifyContent: "center", marginBottom: 14 }}><ShoppingCart size={26}/></div>
            <div style={{ fontSize: 15, color: T.text, fontWeight: 600 }}>Aucun achat enregistré</div>
            <div style={{ fontSize: 13, color: T.textMuted, marginTop: 6 }}>Ajoutez votre premier achat avec le formulaire ci-dessus</div>
          </div>
        ) : isMobile ? (
          /* ── Vue mobile : cartes ── */
          <div>
            {/* En-tête */}
            <div style={{ padding: "12px 16px", background: "#f9f8f6", borderBottom: "0.5px solid #e8e8e8", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 11, fontWeight: 500, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.07em" }}>
                {filtered.length} achat{filtered.length > 1 ? "s" : ""}
              </span>
              <span style={{ fontSize: 13, fontWeight: 600, color: "#0f172a", fontFamily: "monospace" }}>
                {total.toFixed(2).replace(".", ",")} €
              </span>
            </div>
            {filtered.map((a, i) => (
              <div key={a.id} style={{ padding: "12px 16px", borderBottom: "1px solid #f1f5f9", background: i % 2 === 0 ? "#fff" : "#fafafa" }}>
                {/* Ligne 1 : date + montant */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                  <span style={{ fontSize: 12, color: "#64748b", fontFamily: "monospace" }}>{fmtDate(a.date_achat)}</span>
                  <span style={{ fontSize: 16, fontWeight: 600, color: "#5B5FE9", fontFamily: "monospace" }}>{fmtMontant(a.montant)}</span>
                </div>
                {/* Ligne 2 : catégorie */}
                <div style={{ fontSize: 13, color: "#0f172a", fontWeight: 500, marginBottom: 8 }}>{a.description}</div>
                {/* Ligne 3 : appartement cliquable + actions */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  {a.calendar_id ? (
                    <button onClick={() => onNavigate && onNavigate("saisie")}
                      style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 12px", borderRadius: 8, background: "#EEF2FF", border: "1px solid #FFB99F", fontSize: 12, color: "#3730A3", fontWeight: 600, cursor: "pointer" }}>
                      <Home size="1em" /> {calName(a.calendar_id)}
                      <span style={{ fontSize: 10, color: "#5B5FE9", opacity: 0.7 }}>→ saisie</span>
                    </button>
                  ) : (
                    <span style={{ fontSize: 12, color: "#94a3b8", fontStyle: "italic" }}>Général</span>
                  )}
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    {a.photo && (
                      <img src={a.photo} alt="ticket" onClick={() => setLightbox(a.photo)}
                        style={{ width: 32, height: 32, objectFit: "cover", borderRadius: 6, border: "1px solid #FFB99F", cursor: "zoom-in" }} />
                    )}
                    <button onClick={() => startEdit(a)} style={{ background: "none", border: "0.5px solid #e8e8e8", borderRadius: 7, cursor: "pointer", fontSize: 13, padding: "4px 7px" }}><Pencil size="1em" /></button>
                    <button onClick={() => remove(a.id)} style={{ background: "none", border: "1px solid #fee2e2", borderRadius: 7, cursor: "pointer", fontSize: 13, padding: "4px 7px" }}><Trash2 size="1em" /></button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          /* ── Vue desktop : tableau ── */
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  {[["Date", "110px", "left"], ["Logement", "auto", "left"], ["Description", "auto", "left"], ["Montant", "120px", "right"], ["Ticket", "70px", "center"], ["Actions", "100px", "right"]].map(([label, w, align]) => (
                    <th key={label} style={{ padding: "12px 16px", textAlign: align, fontSize: 10.5, fontWeight: 700, color: T.textMuted, textTransform: "uppercase", letterSpacing: "0.08em", background: T.bg, borderBottom: `1px solid ${T.border}`, width: w }}>
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((a, i) => (
                  <tr key={a.id} style={{ borderBottom: i < filtered.length - 1 ? `1px solid ${T.borderSoft}` : "none", transition: "background 0.1s" }}
                    onMouseEnter={e => e.currentTarget.style.background = T.bg}
                    onMouseLeave={e => e.currentTarget.style.background = "transparent"}
                  >
                    <td style={{ padding: "13px 16px", fontSize: 12.5, color: T.textMuted, fontVariantNumeric: "tabular-nums" }}>
                      {fmtDate(a.date_achat)}
                    </td>
                    <td style={{ padding: "13px 16px" }}>
                      {a.calendar_id ? (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 11px", borderRadius: 999, background: T.brandLight, color: T.brandDark, fontSize: 12, fontWeight: 600 }}>
                          <Building2 size={12}/> {calName(a.calendar_id)}
                        </span>
                      ) : (
                        <span style={{ fontSize: 12, color: T.textDim, fontStyle: "italic" }}>Général</span>
                      )}
                    </td>
                    <td style={{ padding: "13px 16px", fontSize: 13.5, color: T.text, fontWeight: 500 }}>
                      {a.description}
                    </td>
                    <td style={{ padding: "13px 16px", textAlign: "right", fontSize: 14.5, fontWeight: 700, color: T.brand, fontVariantNumeric: "tabular-nums" }}>
                      {fmtMontant(a.montant)}
                    </td>
                    <td style={{ padding: "8px 16px", textAlign: "center" }}>
                      {a.photo ? (
                        <img src={a.photo} alt="ticket" onClick={() => setLightbox(a.photo)}
                          style={{ width: 40, height: 40, objectFit: "cover", borderRadius: 8, border: `1px solid ${T.border}`, cursor: "zoom-in" }} />
                      ) : (
                        <span style={{ color: T.textDim, opacity: 0.5 }}><Receipt size={18}/></span>
                      )}
                    </td>
                    <td style={{ padding: "13px 16px", textAlign: "right" }}>
                      <div style={{ display: "inline-flex", gap: 6 }}>
                        <button onClick={() => startEdit(a)} title="Modifier" style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: 7, cursor: "pointer", padding: "6px 8px", color: T.textMuted, display: "flex", alignItems: "center" }}
                          onMouseEnter={e => { e.currentTarget.style.background = T.brandLight; e.currentTarget.style.color = T.brand; }}
                          onMouseLeave={e => { e.currentTarget.style.background = T.surface; e.currentTarget.style.color = T.textMuted; }}><Pencil size={14}/></button>
                        <button onClick={() => remove(a.id)} title="Supprimer" style={{ background: T.surface, border: `1px solid ${T.red.bg}`, borderRadius: 7, cursor: "pointer", padding: "6px 8px", color: T.red.fg, display: "flex", alignItems: "center" }}
                          onMouseEnter={e => { e.currentTarget.style.background = T.red.bg; }}
                          onMouseLeave={e => { e.currentTarget.style.background = T.surface; }}><Trash2 size={14}/></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr style={{ background: T.bg, borderTop: `1px solid ${T.border}` }}>
                  <td colSpan={3} style={{ padding: "13px 16px", fontSize: 11, fontWeight: 700, color: T.textMuted, textTransform: "uppercase", letterSpacing: "0.08em" }}>
                    Total · {filtered.length} achat{filtered.length > 1 ? "s" : ""}
                  </td>
                  <td style={{ padding: "13px 16px", textAlign: "right", fontSize: 17, fontWeight: 800, color: T.brand, fontVariantNumeric: "tabular-nums" }}>
                    {total.toFixed(2).replace(".", ",")} €
                  </td>
                  <td /><td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* Lightbox global */}
      {lightbox && (
        <div onClick={() => setLightbox(null)}
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center", cursor: "zoom-out" }}>
          <img src={lightbox} alt="ticket" style={{ maxWidth: "90vw", maxHeight: "90vh", borderRadius: 12, boxShadow: "0 8px 40px rgba(0,0,0,0.5)" }} />
        </div>
      )}
    </main>
  );
}


// ─── Mes Décomptes (Propriétaire) ─────────────────────────────────────────────

function MesDecomptesView({ currentUser, calendars, reservations, showToast, staffList }) {
  const now = new Date();
  const [mois, setMois] = useState(now.getMonth());
  const [annee, setAnnee] = useState(now.getFullYear());
  const [entries, setEntries] = useState([]);
  const [achats, setAchats] = useState([]);
  const [avances, setAvances] = useState([]);
  const [loading, setLoading] = useState(true);
  const isMobile = useIsMobile();

  const moisLabels = ["Janvier","Février","Mars","Avril","Mai","Juin","Juillet","Août","Septembre","Octobre","Novembre","Décembre"];
  const proprioName = [currentUser.prenom, currentUser.full_name].filter(Boolean).join(" ") || currentUser.username;

  const myCalendars = calendars.filter(c => c.active && parseInt(c.proprietaire_id) === parseInt(currentUser.user_id));

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const [e, a] = await Promise.all([ api.get("/cleaning-entries"), api.get("/achats") ]);
        setEntries(e); setAchats(a);
        try { const av = await api.get("/avances"); setAvances(av || []); } catch { setAvances([]); }
      } catch { setEntries([]); setAchats([]); }
      finally { setLoading(false); }
    };
    load();
  }, []);

  const inMonth = (dateStr) => {
    if (!dateStr) return false;
    const d = new Date(dateStr + "T12:00:00");
    return d.getMonth() === mois && d.getFullYear() === annee;
  };

  const inMonthRaw = (dateStr) => {
    if (!dateStr) return false;
    const parts = dateStr.split("-");
    return parseInt(parts[0]) === annee && parseInt(parts[1]) === mois + 1;
  };

  const femmesTarifs = (() => {
    const map = {};
    (staffList || []).forEach(f => { if (typeof f !== "string" && f.name) map[f.name] = parseFloat(f.tarifHoraire) || 0; });
    return map;
  })();

  const logData = myCalendars.map(cal => {
    const resas = reservations.filter(r =>
      parseInt(r.calendar_id) === cal.id && r.resa_status !== "cancelled" && inMonth(toHtmlDate(r.end_date))
    );
    const menages = entries.filter(e => {
      const eCal = calendars.find(c => c.name === e.logement_name);
      return eCal && eCal.id === cal.id && inMonth(e.cleaning_date);
    });
    const achatsLog = achats.filter(a => parseInt(a.calendar_id) === cal.id && inMonth(a.date_achat));
    const avancesLog = avances.filter(av => parseInt(av.calendar_id) === cal.id && inMonthRaw(av.date_avance));

    const totalLocation = resas.reduce((s, r) => s + (parseFloat(r.montant_location) || 0), 0);
    const totalMenageMin = menages.reduce((s, e) => s + (e.duration_minutes || 0), 0);
    const totalMenage = menages.reduce((s, e) => s + ((e.duration_minutes || 0) / 60) * (femmesTarifs[e.staff_name] || 0), 0);
    const totalAchats = achatsLog.filter(a => !a.cancelled).reduce((s, a) => s + (parseFloat(a.montant) || 0), 0);
    const totalAvances = avancesLog.reduce((s, av) => s + (parseFloat(av.montant) || 0), 0);
    const pctEden = parseFloat(cal.pct_eden_flat) || 0;
    const deduc = cal.deduction_charges !== false;
    const totalBrut = deduc ? (totalLocation - totalAchats - totalMenage) : totalLocation;
    const commEden = pctEden > 0 ? (totalBrut * pctEden / 100) : 0;
    const soldeProprio = deduc ? (totalBrut - commEden - totalAvances) : (totalBrut - totalAchats - totalMenage - commEden - totalAvances);
    return { cal, resas, menages, achatsLog, avancesLog, totalLocation, totalMenage, totalMenageMin, totalAchats, totalAvances, pctEden, totalBrut, commEden, soldeProprio };
  });

  const grandTotalLoc = logData.reduce((s, l) => s + l.totalLocation, 0);
  const grandTotalMen = logData.reduce((s, l) => s + l.totalMenage, 0);
  const grandTotalAch = logData.reduce((s, l) => s + l.totalAchats, 0);
  const grandTotalAvances = logData.reduce((s, l) => s + l.totalAvances, 0);
  const grandTotalBrut = logData.reduce((s, l) => s + l.totalBrut, 0);
  const grandCommEden = logData.reduce((s, l) => s + l.commEden, 0);
  const grandSoldeProprio = logData.reduce((s, l) => s + l.soldeProprio, 0);
  const grandNet = grandTotalLoc - grandTotalMen - grandTotalAch;

  const prevMois = () => { if (mois === 0) { setMois(11); setAnnee(a => a - 1); } else setMois(m => m - 1); };
  const nextMois = () => { if (mois === 11) { setMois(0); setAnnee(a => a + 1); } else setMois(m => m + 1); };

  const fmt = (v) => (v || 0).toFixed(2).replace(".", ",") + " €";
  const fmtD = (d) => { if (!d) return "—"; const nd = toHtmlDate(d); return nd ? new Date(nd + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) : "—"; };
  const fmtH = (m) => { if (!m) return "0h"; const h = Math.floor(m / 60), mn = m % 60; return h > 0 ? `${h}h${mn > 0 ? String(mn).padStart(2, "0") : ""}` : `${mn}min`; };
  const fmtDateRaw = (d) => { if (!d) return "—"; const p = d.split("-"); return p[2] + "/" + p[1] + "/" + p[0]; };

  const thStyle = (align) => ({ padding: "8px 14px", textAlign: align || "left", fontSize: 10, fontWeight: 500, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.06em", borderBottom: "1px solid #f1f5f9" });
  const tdStyle = (extra) => ({ padding: "10px 14px", fontSize: 12, color: "#475569", ...extra });

  return (
    <main style={{ padding: isMobile ? "16px" : "40px", maxWidth: 1000, margin: "0 auto" }}>

      {/* ── En-tête proprio + mois ── */}
      <div style={{ background: "linear-gradient(135deg, #EEF2FF 0%, #fef3c7 100%)", border: "1px solid #FFB99F", borderRadius: 12, padding: isMobile ? "16px" : "28px 32px", marginBottom: isMobile ? 16 : 28 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: isMobile ? 10 : 16 }}>
          <div>
            <div style={{ fontSize: isMobile ? 11 : 13, fontWeight: 500, color: "#3730A3", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 4 }}>Décompte propriétaire</div>
            <h1 style={{ fontFamily: "'Playfair Display', serif", fontSize: isMobile ? 20 : 30, fontWeight: 500, color: "#0f172a" }}>{""} {proprioName}</h1>
            <p style={{ fontSize: isMobile ? 11 : 13, color: "#3730A3", marginTop: 4, opacity: 0.8 }}>{myCalendars.length} logement{myCalendars.length > 1 ? "s" : ""}</p>
          </div>
          {/* Nav mois */}
          <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 8 : 12, background: "#fff", padding: isMobile ? "8px 12px" : "10px 18px", borderRadius: 12, border: "0.5px solid #e8e8e8", boxShadow: "0 1px 4px rgba(0,0,0,0.06)" }}>
            <button onClick={prevMois} style={{ background: "none", border: "0.5px solid #e8e8e8", borderRadius: 8, padding: "5px 10px", cursor: "pointer", fontSize: 14, color: "#475569" }}>{"\u25c0"}</button>
            <span style={{ fontFamily: "'Playfair Display', serif", fontSize: isMobile ? 15 : 20, fontWeight: 500, color: "#0f172a", minWidth: isMobile ? 120 : 180, textAlign: "center" }}>
              {moisLabels[mois]} {annee}
            </span>
            <button onClick={nextMois} style={{ background: "none", border: "0.5px solid #e8e8e8", borderRadius: 8, padding: "5px 10px", cursor: "pointer", fontSize: 14, color: "#475569" }}>{"\u25b6"}</button>
          </div>
        </div>
      </div>

      {loading ? (
        <div style={{ textAlign: "center", padding: 60, color: "#94a3b8" }}><Spinner size={20} /> Chargement…</div>
      ) : (
        <>
          {/* ── Résumé global ── */}
          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "repeat(2, 1fr)" : "repeat(6, 1fr)", gap: isMobile ? 8 : 12, marginBottom: isMobile ? 16 : 32 }}>
            {[
              ["Revenu", fmt(grandTotalLoc), "#16a34a", "#f0fdf4", "#dcfce7"],
              ["Charges", fmt(grandTotalAch), "#5B5FE9", "#EEF2FF", "#fef3c7"],
              ["Total brut", fmt(grandTotalBrut), "#0891b2", "#ecfeff", "#cffafe"],
              ["Comm. EDEN", fmt(grandCommEden), "#7c3aed", "#faf5ff", "#ede9fe"],
              ["Avances", fmt(grandTotalAvances), "#dc2626", "#fef2f2", "#fecaca"],
              ["Solde", fmt(grandSoldeProprio), grandSoldeProprio >= 0 ? "#16a34a" : "#dc2626", grandSoldeProprio >= 0 ? "#f0fdf4" : "#fef2f2", grandSoldeProprio >= 0 ? "#dcfce7" : "#fecaca"],
            ].map(([label, val, color, bg, border]) => (
              <div key={label} style={{ background: bg, border: `2px solid ${border}`, borderRadius: 12, padding: isMobile ? "12px 10px" : "18px 20px", textAlign: "center" }}>
                <div style={{ fontSize: isMobile ? 16 : 22, fontWeight: 500, color, fontFamily: "monospace" }}>{val}</div>
                <div style={{ fontSize: isMobile ? 10 : 12, color: "#64748b", marginTop: 4, fontWeight: 600 }}>{label}</div>
              </div>
            ))}
          </div>

          {/* ── Détail par appartement ── */}
          {myCalendars.length === 0 ? (
            <div style={{ textAlign: "center", padding: 60, background: "#fff", borderRadius: 12, border: "0.5px solid #e8e8e8", color: "#94a3b8" }}>
              <div style={{ fontSize: 48, marginBottom: 12 }}><Home size="1em" /></div>
              <p>Aucun logement rattaché à votre compte</p>
            </div>
          ) : (
            logData.map(({ cal, resas, menages, achatsLog, avancesLog, totalLocation, totalMenage, totalMenageMin, totalAchats, totalAvances, pctEden, totalBrut, commEden, soldeProprio }) => {
              const hasData = resas.length > 0 || menages.length > 0 || achatsLog.length > 0 || avancesLog.length > 0;
              const platform = cal.platform || "";
              const pfColor = platform.toLowerCase().includes("booking") ? "#003580" : platform.toLowerCase().includes("airbnb") ? "#FF5A5F" : "#64748b";

              return (
                <div key={cal.id} style={{ background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, marginBottom: isMobile ? 14 : 24, overflow: "hidden", boxShadow: "0 2px 8px rgba(0,0,0,0.04)" }}>

                  {/* ── Header logement ── */}
                  <div style={{ padding: isMobile ? "12px 14px" : "18px 24px", background: "#f9f8f6", borderBottom: "0.5px solid #e8e8e8", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: isMobile ? 8 : 12 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 8 : 12 }}>
                      {!isMobile && <div style={{ width: 44, height: 44, borderRadius: 12, background: "linear-gradient(135deg, #5B5FE9, #f59e0b)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22 }}><Home size="1em" /></div>}
                      <div>
                        <div style={{ fontSize: isMobile ? 14 : 17, fontWeight: 500, color: "#0f172a" }}>{cal.name}</div>
                        <div style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 2 }}>
                          <span style={{ fontSize: 10, fontWeight: 600, color: pfColor, background: pfColor + "10", padding: "2px 6px", borderRadius: 12 }}>{platform || "Autre"}</span>
                          {pctEden > 0 && <span style={{ fontSize: 10, fontWeight: 600, color: "#7c3aed", background: "#faf5ff", padding: "2px 6px", borderRadius: 12 }}>EDEN {pctEden}%</span>}
                        </div>
                      </div>
                    </div>
                    <span style={{ fontSize: isMobile ? 15 : 18, fontWeight: 500, fontFamily: "monospace", color: soldeProprio >= 0 ? "#16a34a" : "#dc2626", background: soldeProprio >= 0 ? "#f0fdf4" : "#fef2f2", padding: "4px 12px", borderRadius: 20, border: `1px solid ${soldeProprio >= 0 ? "#bbf7d0" : "#fecaca"}` }}>
                      {fmt(soldeProprio)}
                    </span>
                  </div>

                  {!hasData ? (
                    <div style={{ padding: 32, textAlign: "center", color: "#94a3b8", fontSize: 13 }}>
                      Aucune activité en {moisLabels[mois]} {annee}
                    </div>
                  ) : (
                    <div>
                      {/* ── Locations ── */}
                      {resas.length > 0 && (
                        <div>
                          <div style={{ padding: isMobile ? "8px 14px" : "10px 24px", background: "#f0fdf4", borderBottom: "1px solid #dcfce7", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                            <span style={{ fontSize: 11, fontWeight: 500, color: "#16a34a", textTransform: "uppercase", letterSpacing: "0.06em" }}>{""} Locations</span>
                            <span style={{ fontSize: 13, fontWeight: 500, color: "#16a34a", fontFamily: "monospace" }}>+{fmt(totalLocation)}</span>
                          </div>
                          <div style={{ overflowX: "auto" }}>
                          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: isMobile ? 400 : "auto" }}>
                            <thead><tr>
                              <th style={thStyle()}>Client</th>
                              <th style={thStyle()}>Arrivée</th>
                              <th style={thStyle()}>Départ</th>
                              <th style={thStyle()}>Nuits</th>
                              <th style={thStyle("right")}>Montant</th>
                            </tr></thead>
                            <tbody>
                              {resas.map((r, i) => (
                                <tr key={r.id} style={{ borderBottom: i < resas.length - 1 ? "1px solid #f8fafc" : "none" }}>
                                  <td style={tdStyle({ fontWeight: 600, color: "#1e293b" })}>{r.summary || "—"}</td>
                                  <td style={tdStyle({ fontFamily: "monospace" })}>{fmtD(r.start_date)}</td>
                                  <td style={tdStyle({ fontFamily: "monospace" })}>{fmtD(r.end_date)}</td>
                                  <td style={tdStyle()}>{nightsBetween(r.start_date, r.end_date)}</td>
                                  <td style={tdStyle({ textAlign: "right", fontFamily: "monospace", fontWeight: 500, color: "#16a34a" })}>{fmt(parseFloat(r.montant_location || 0))}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          </div>
                        </div>
                      )}

                      {/* ── Ménages ── */}
                      {menages.length > 0 && (
                        <div>
                          <div style={{ padding: "10px 24px", background: "#faf5ff", borderBottom: "1px solid #ede9fe", borderTop: "1px solid #e2e8f0", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                            <span style={{ fontSize: 12, fontWeight: 500, color: "#7c3aed", textTransform: "uppercase", letterSpacing: "0.06em" }}><Sparkles size="1em" /> Ménages · {fmtH(totalMenageMin)}</span>
                            <span style={{ fontSize: 13, fontWeight: 500, color: "#dc2626", fontFamily: "monospace" }}>−{fmt(totalMenage)}</span>
                          </div>
                          <div style={{ overflowX: "auto" }}>
                          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: isMobile ? 400 : "auto" }}>
                            <thead><tr>
                              <th style={thStyle()}>Date</th>
                              <th style={thStyle()}>Intervenant</th>
                              <th style={thStyle()}>Horaires</th>
                              <th style={thStyle()}>Durée</th>
                              <th style={thStyle("right")}>Coût</th>
                            </tr></thead>
                            <tbody>
                              {menages.map((e, i) => {
                                const cost = ((e.duration_minutes || 0) / 60) * (femmesTarifs[e.staff_name] || 0);
                                return (
                                  <tr key={e.id} style={{ borderBottom: i < menages.length - 1 ? "1px solid #f8fafc" : "none" }}>
                                    <td style={tdStyle({ fontFamily: "monospace", fontWeight: 600, color: "#1e293b" })}>{fmtD(e.cleaning_date)}</td>
                                    <td style={tdStyle()}>{e.staff_name || "—"}</td>
                                    <td style={tdStyle({ fontFamily: "monospace" })}>{e.start_time || "—"} → {e.end_time || "—"}</td>
                                    <td style={tdStyle()}>
                                      <span style={{ background: "#faf5ff", color: "#7c3aed", fontFamily: "monospace", fontWeight: 500, padding: "2px 8px", borderRadius: 12, fontSize: 11 }}>{fmtH(e.duration_minutes)}</span>
                                    </td>
                                    <td style={tdStyle({ textAlign: "right", fontFamily: "monospace", fontWeight: 500, color: "#7c3aed" })}>{fmt(cost)}</td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                          </div>
                        </div>
                      )}

                      {/* ── Achats ── */}
                      {achatsLog.filter(a => !a.cancelled).length > 0 && (
                        <div>
                          <div style={{ padding: "10px 24px", background: "#EEF2FF", borderBottom: "1px solid #fef3c7", borderTop: "1px solid #e2e8f0", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                            <span style={{ fontSize: 12, fontWeight: 500, color: "#5B5FE9", textTransform: "uppercase", letterSpacing: "0.06em" }}>{""} Charges (achats)</span>
                            <span style={{ fontSize: 13, fontWeight: 500, color: "#5B5FE9", fontFamily: "monospace" }}>{"\u2212"}{fmt(totalAchats)}</span>
                          </div>
                          <div style={{ overflowX: "auto" }}>
                          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: isMobile ? 350 : "auto" }}>
                            <thead><tr>
                              <th style={thStyle()}>Date</th>
                              <th style={thStyle()}>Description</th>
                              <th style={thStyle("right")}>Montant</th>
                            </tr></thead>
                            <tbody>
                              {achatsLog.filter(a => !a.cancelled).map((a, i) => (
                                <tr key={a.id} style={{ borderBottom: i < achatsLog.filter(x => !x.cancelled).length - 1 ? "1px solid #f8fafc" : "none" }}>
                                  <td style={tdStyle({ fontFamily: "monospace", fontWeight: 600, color: "#1e293b" })}>{fmtD(a.date_achat)}</td>
                                  <td style={tdStyle({ color: "#78350f" })}>{a.description || "—"}</td>
                                  <td style={tdStyle({ textAlign: "right", fontFamily: "monospace", fontWeight: 500, color: "#5B5FE9" })}>{fmt(parseFloat(a.montant || 0))}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          </div>
                        </div>
                      )}

                      {/* ── Avances propriétaire ── */}
                      {avancesLog.length > 0 && (
                        <div>
                          <div style={{ padding: "10px 24px", background: "#fef2f2", borderBottom: "1px solid #fecaca", borderTop: "1px solid #e2e8f0", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                            <span style={{ fontSize: 12, fontWeight: 500, color: "#dc2626", textTransform: "uppercase", letterSpacing: "0.06em" }}>{""} Avances — {avancesLog.length} avance{avancesLog.length > 1 ? "s" : ""}</span>
                            <span style={{ fontSize: 13, fontWeight: 500, color: "#dc2626", fontFamily: "monospace" }}>{"\u2212"}{fmt(totalAvances)}</span>
                          </div>
                          <div style={{ overflowX: "auto" }}>
                          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: isMobile ? 300 : "auto" }}>
                            <thead><tr><th style={thStyle()}>Date</th><th style={thStyle()}>Catégorie</th><th style={thStyle("right")}>Montant</th></tr></thead>
                            <tbody>
                              {avancesLog.map((av, i) => (
                                <tr key={av.id} style={{ borderBottom: i < avancesLog.length - 1 ? "1px solid #f8fafc" : "none" }}>
                                  <td style={tdStyle({ fontFamily: "monospace", fontWeight: 600, color: "#1e293b" })}>{fmtDateRaw(av.date_avance)}</td>
                                  <td style={tdStyle({ color: "#991b1b" })}>{av.categorie}</td>
                                  <td style={tdStyle({ textAlign: "right", fontFamily: "monospace", fontWeight: 500, color: "#dc2626" })}>{fmt(parseFloat(av.montant || 0))}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          </div>
                        </div>
                      )}

                      {/* ── Sous-total logement ── */}
                      <div style={{ padding: "14px 24px", background: "#f8fafc", borderTop: "2px solid #e2e8f0" }}>
                        <table style={{ width: "100%", borderCollapse: "collapse" }}>
                          <tbody>
                            <tr>
                              <td style={{ padding: "4px 0", fontSize: 12, color: "#475569" }}>Revenu</td>
                              <td style={{ padding: "4px 0", textAlign: "right", fontFamily: "monospace", fontSize: 13, fontWeight: 600, color: "#16a34a" }}>+{fmt(totalLocation)}</td>
                            </tr>
                            {totalMenage > 0 && <tr>
                              <td style={{ padding: "4px 0", fontSize: 12, color: "#475569" }}>Ménages</td>
                              <td style={{ padding: "4px 0", textAlign: "right", fontFamily: "monospace", fontSize: 13, fontWeight: 600, color: "#7c3aed" }}>−{fmt(totalMenage)}</td>
                            </tr>}
                            {totalAchats > 0 && <tr>
                              <td style={{ padding: "4px 0", fontSize: 12, color: "#475569" }}>Charges (achats)</td>
                              <td style={{ padding: "4px 0", textAlign: "right", fontFamily: "monospace", fontSize: 13, fontWeight: 600, color: "#5B5FE9" }}>−{fmt(totalAchats)}</td>
                            </tr>}
                            <tr style={{ borderTop: "1px solid #e2e8f0" }}>
                              <td style={{ padding: "6px 0", fontSize: 13, fontWeight: 500, color: "#0891b2" }}>Total brut</td>
                              <td style={{ padding: "6px 0", textAlign: "right", fontFamily: "monospace", fontSize: 14, fontWeight: 500, color: "#0891b2" }}>{fmt(totalBrut)}</td>
                            </tr>
                            {commEden > 0 && <tr>
                              <td style={{ padding: "4px 0", fontSize: 12, color: "#475569" }}>Commission EDEN Flat ({pctEden}%)</td>
                              <td style={{ padding: "4px 0", textAlign: "right", fontFamily: "monospace", fontSize: 13, fontWeight: 600, color: "#7c3aed" }}>−{fmt(commEden)}</td>
                            </tr>}
                            {totalAvances > 0 && <tr>
                              <td style={{ padding: "4px 0", fontSize: 12, color: "#475569" }}>Avances propriétaire</td>
                              <td style={{ padding: "4px 0", textAlign: "right", fontFamily: "monospace", fontSize: 13, fontWeight: 600, color: "#dc2626" }}>−{fmt(totalAvances)}</td>
                            </tr>}
                            <tr style={{ borderTop: "2px solid #0f172a" }}>
                              <td style={{ padding: "8px 0 4px", fontSize: 14, fontWeight: 600, color: "#0f172a" }}>SOLDE PROPRIÉTAIRE</td>
                              <td style={{ padding: "8px 0 4px", textAlign: "right", fontFamily: "monospace", fontSize: 18, fontWeight: 600, color: soldeProprio >= 0 ? "#16a34a" : "#dc2626" }}>{fmt(soldeProprio)}</td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}

          {/* ── Total général ── */}
          {myCalendars.length > 0 && logData.some(l => l.resas.length > 0 || l.menages.length > 0 || l.achatsLog.length > 0 || l.avancesLog.length > 0) && (
            <div style={{ background: "#0f172a", borderRadius: 12, padding: "24px 32px", marginTop: 8, boxShadow: "0 4px 16px rgba(0,0,0,0.15)" }}>
              <div style={{ fontSize: 11, fontWeight: 500, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 12 }}>
                Récapitulatif — {proprioName} — {moisLabels[mois]} {annee}
              </div>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <tbody>
                  <tr>
                    <td style={{ padding: "4px 0", fontSize: 13, color: "#cbd5e1" }}>Revenus</td>
                    <td style={{ padding: "4px 0", textAlign: "right", fontFamily: "monospace", fontSize: 14, fontWeight: 600, color: "#86efac" }}>+{fmt(grandTotalLoc)}</td>
                  </tr>
                  {grandTotalMen > 0 && <tr>
                    <td style={{ padding: "4px 0", fontSize: 13, color: "#cbd5e1" }}>Ménages</td>
                    <td style={{ padding: "4px 0", textAlign: "right", fontFamily: "monospace", fontSize: 14, fontWeight: 600, color: "#c4b5fd" }}>−{fmt(grandTotalMen)}</td>
                  </tr>}
                  {grandTotalAch > 0 && <tr>
                    <td style={{ padding: "4px 0", fontSize: 13, color: "#cbd5e1" }}>Charges (achats)</td>
                    <td style={{ padding: "4px 0", textAlign: "right", fontFamily: "monospace", fontSize: 14, fontWeight: 600, color: "#FFB99F" }}>−{fmt(grandTotalAch)}</td>
                  </tr>}
                  <tr style={{ borderTop: "1px solid #334155" }}>
                    <td style={{ padding: "6px 0", fontSize: 13, fontWeight: 500, color: "#67e8f9" }}>Total brut</td>
                    <td style={{ padding: "6px 0", textAlign: "right", fontFamily: "monospace", fontSize: 14, fontWeight: 500, color: "#67e8f9" }}>{fmt(grandTotalBrut)}</td>
                  </tr>
                  {grandCommEden > 0 && <tr>
                    <td style={{ padding: "4px 0", fontSize: 13, color: "#cbd5e1" }}>Commission EDEN Flat</td>
                    <td style={{ padding: "4px 0", textAlign: "right", fontFamily: "monospace", fontSize: 14, fontWeight: 600, color: "#c4b5fd" }}>−{fmt(grandCommEden)}</td>
                  </tr>}
                  {grandTotalAvances > 0 && <tr>
                    <td style={{ padding: "4px 0", fontSize: 13, color: "#cbd5e1" }}>Avances propriétaire</td>
                    <td style={{ padding: "4px 0", textAlign: "right", fontFamily: "monospace", fontSize: 14, fontWeight: 600, color: "#fca5a5" }}>−{fmt(grandTotalAvances)}</td>
                  </tr>}
                  <tr style={{ borderTop: "2px solid #334155" }}>
                    <td style={{ paddingTop: 10, fontSize: 16, fontWeight: 500, color: "#fff" }}>SOLDE PROPRIÉTAIRE</td>
                    <td style={{ paddingTop: 10, textAlign: "right", fontFamily: "monospace", fontSize: 24, fontWeight: 500, color: grandSoldeProprio >= 0 ? "#4ade80" : "#f87171" }}>{fmt(grandSoldeProprio)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </main>
  );
}


// ─── ProprietaireView ─────────────────────────────────────────────────────────
function ProprietaireView({ currentUser, calendars, reservations }) {
  const myCalendars = calendars.filter(c => c.active && parseInt(c.proprietaire_id) === parseInt(currentUser.user_id));
  const today = new Date().toISOString().slice(0, 10);
  const [selectedCal, setSelectedCal] = useState(null); // null = liste, cal object = calendrier
  const [calMonth, setCalMonth] = useState(() => {
    const d = new Date(); return { year: d.getFullYear(), month: d.getMonth() };
  });

  const statsForCal = (calId) => {
    const resas = reservations.filter(r => parseInt(r.calendar_id) === parseInt(calId) && r.resa_status !== "cancelled");
    const sd = r => toHtmlDate(r.start_date) || "";
    const ed = r => toHtmlDate(r.end_date)   || "";
    const active   = resas.filter(r => sd(r) <= today && ed(r) >= today);
    const upcoming = resas.filter(r => sd(r) > today).sort((a,b) => sd(a) > sd(b) ? 1 : -1);
    const past     = resas.filter(r => ed(r) < today);
    const isBlocked = r => !r.montant_location || parseFloat(r.montant_location) === 0;
    let paidNights = 0, blockedNights = 0;
    resas.forEach(r => {
      const s = toHtmlDate(r.start_date), e = toHtmlDate(r.end_date);
      if (!s || !e) return;
      const n = Math.round((new Date(e + "T12:00:00") - new Date(s + "T12:00:00")) / 86400000);
      if (isBlocked(r)) blockedNights += n; else paidNights += n;
    });
    const totalNights = paidNights + blockedNights;
    return { total: resas.length, active, upcoming, past, totalNights, paidNights, blockedNights };
  };

  const fmtDate = (d) => {
    if (!d) return "—";
    const nd = toHtmlDate(d);
    return nd ? new Date(nd + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) : "—";
  };

  // ── Calendar grid helpers ──
  const getDaysInMonth = (year, month) => new Date(year, month + 1, 0).getDate();
  const getFirstDayOfWeek = (year, month) => { let d = new Date(year, month, 1).getDay(); return d === 0 ? 6 : d - 1; }; // Mon=0

  const MONTH_NAMES = ["Janvier","Février","Mars","Avril","Mai","Juin","Juillet","Août","Septembre","Octobre","Novembre","Décembre"];
  const DAY_NAMES = ["lun.","mar.","mer.","jeu.","ven.","sam.","dim."];

  // Build reservation segments for the current month
  const buildCalGrid = (calId) => {
    const resas = reservations.filter(r => parseInt(r.calendar_id) === parseInt(calId) && r.resa_status !== "cancelled");
    const { year, month } = calMonth;
    const daysInMonth = getDaysInMonth(year, month);
    const firstDow = getFirstDayOfWeek(year, month);

    // For each day cell: which resa spans it
    const dayResas = {}; // day (1-based) -> resa[]
    resas.forEach(r => {
      if (!r.start_date || !r.end_date) return;
      const startStr = toHtmlDate(r.start_date);
      const endStr   = toHtmlDate(r.end_date);
      if (!startStr || !endStr) return;
      const start = new Date(startStr + "T12:00:00");
      const end   = new Date(endStr   + "T12:00:00");
      for (let d = 1; d <= daysInMonth; d++) {
        const cur = new Date(year, month, d);
        if (cur >= start && cur < end) {
          if (!dayResas[d]) dayResas[d] = [];
          if (!dayResas[d].find(x => x.id === r.id)) dayResas[d].push(r);
        }
      }
    });

    // Build rows (weeks)
    const weeks = [];
    let cells = [];
    // leading empty cells
    for (let i = 0; i < firstDow; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ day: d, resas: dayResas[d] || [] });
      if (cells.length === 7) { weeks.push(cells); cells = []; }
    }
    if (cells.length > 0) {
      while (cells.length < 7) cells.push(null);
      weeks.push(cells);
    }
    return weeks;
  };

  // Color palette for reservations
  const resaColor = (r) => {
    const isBlocked = !r.montant_location || parseFloat(r.montant_location) === 0;
    if (isBlocked) return "#94a3b8";
    const colors = ["#2d5fa6","#1e7a6e","#7c3aed","#3730A3","#0891b2","#be185d","#166534"];
    return colors[r.id % colors.length];
  };
  const isBlockedResa = (r) => !r.montant_location || parseFloat(r.montant_location) === 0;

  // Detect if a resa starts / ends / continues on given day in given month
  const resaSegment = (r, day, year, month) => {
    const daysInMonth = getDaysInMonth(year, month);
    const startStr = toHtmlDate(r.start_date);
    const endStr   = toHtmlDate(r.end_date);
    const start = new Date((startStr || r.start_date) + "T12:00:00");
    const end   = new Date((endStr   || r.end_date)   + "T12:00:00");
    const cur   = new Date(year, month, day);
    const isFirst = start.getFullYear() === year && start.getMonth() === month && start.getDate() === day;
    const isLast  = end.getFullYear()   === year && end.getMonth()   === month && end.getDate()   === day;
    const isRowStart = day === 1 || new Date(year, month, day).getDay() === 1; // Monday
    const isRowEnd   = day === daysInMonth || new Date(year, month, day).getDay() === 0; // Sunday
    return { isFirst: isFirst || isRowStart, isLast: isLast || isRowEnd, showLabel: isFirst || isRowStart };
  };

  if (selectedCal) {
    const weeks = buildCalGrid(selectedCal.id);
    const calResas = reservations.filter(r => parseInt(r.calendar_id) === parseInt(selectedCal.id) && r.resa_status !== "cancelled");

    return (
      <main style={{ padding: "32px 40px", maxWidth: 1100, margin: "0 auto" }}>
        {/* Back + title */}
        <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 28 }}>
          <button onClick={() => setSelectedCal(null)}
            style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 16px", borderRadius: 8, border: "0.5px solid #e8e8e8", background: "#fff", color: "#64748b", fontWeight: 600, fontSize: 13, cursor: "pointer" }}>
            ← Retour
          </button>
          <div>
            <h1 style={{ fontFamily: "'Playfair Display', serif", fontSize: 26, fontWeight: 500, color: "#0f172a" }}>{selectedCal.name}</h1>
            <span style={{ fontSize: 12, color: selectedCal.platform === "airbnb" ? "#FF5A5F" : selectedCal.platform === "direct" ? "#059669" : "#003580", fontWeight: 600 }}>
              {selectedCal.platform === "airbnb" ? "Airbnb" : selectedCal.platform === "direct" ? "Directe" : "Booking.com"}
            </span>
          </div>
        </div>

        {/* Calendar nav */}
        <div style={{ background: "#fff", borderRadius: 12, border: "0.5px solid #e8e8e8", overflow: "hidden", boxShadow: "0 2px 8px rgba(0,0,0,0.05)" }}>
          {/* Year nav */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 16, padding: "14px 24px", borderBottom: "1px solid #f1f5f9" }}>
            <button onClick={() => setCalMonth(({ year, month }) => ({ year: year - 1, month }))}
              style={{ background: "none", border: "0.5px solid #e8e8e8", borderRadius: 8, padding: "4px 12px", cursor: "pointer", fontSize: 14, color: "#64748b", fontWeight: 600 }}>◀</button>
            <h2 style={{ fontFamily: "'Playfair Display', serif", fontSize: 20, fontWeight: 500, color: "#0f172a", minWidth: 80, textAlign: "center" }}>{calMonth.year}</h2>
            <button onClick={() => setCalMonth(({ year, month }) => ({ year: year + 1, month }))}
              style={{ background: "none", border: "0.5px solid #e8e8e8", borderRadius: 8, padding: "4px 12px", cursor: "pointer", fontSize: 14, color: "#64748b", fontWeight: 600 }}>▶</button>
          </div>
          {/* Month slider */}
          <div style={{ display: "flex", borderBottom: "1px solid #f1f5f9" }}>
            {MONTH_NAMES.map((mn, mi) => (
              <button key={mi} onClick={() => setCalMonth(({ year }) => ({ year, month: mi }))}
                style={{ flex: 1, padding: "10px 2px", border: "none", borderBottom: mi === calMonth.month ? "3px solid #5B5FE9" : "3px solid transparent", background: mi === calMonth.month ? "#EEF2FF" : "transparent", cursor: "pointer", fontSize: 12, fontWeight: mi === calMonth.month ? 700 : 500, color: mi === calMonth.month ? "#3730A3" : (mi === new Date().getMonth() && calMonth.year === new Date().getFullYear()) ? "#0891b2" : "#64748b", transition: "all 0.15s", textAlign: "center" }}>
                {mn.slice(0, 3)}
              </button>
            ))}
          </div>

          {/* Day headers */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", borderBottom: "1px solid #f1f5f9" }}>
            {DAY_NAMES.map(d => (
              <div key={d} style={{ padding: "10px 12px", fontSize: 12, fontWeight: 500, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.07em", borderRight: "1px solid #f8fafc" }}>{d}</div>
            ))}
          </div>

          {/* Weeks */}
          {weeks.map((week, wi) => (
            <div key={wi} style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", borderBottom: wi < weeks.length - 1 ? "1px solid #f1f5f9" : "none", minHeight: 90 }}>
              {week.map((cell, ci) => {
                if (!cell) return (
                  <div key={ci} style={{ background: "#f8fafc", borderRight: ci < 6 ? "1px solid #f1f5f9" : "none", minHeight: 90 }} />
                );
                const { day, resas } = cell;
                const isToday = new Date().getFullYear() === calMonth.year && new Date().getMonth() === calMonth.month && new Date().getDate() === day;
                return (
                  <div key={ci} style={{ borderRight: ci < 6 ? "1px solid #f1f5f9" : "none", minHeight: 90, padding: "8px 0 4px", background: isToday ? "#eff6ff" : "#fff", position: "relative" }}>
                    {/* Day number */}
                    <div style={{ paddingLeft: 10, marginBottom: 4 }}>
                      <span style={{
                        fontSize: 13, fontWeight: isToday ? 800 : 500,
                        color: isToday ? "#fff" : resas.length === 0 ? "#94a3b8" : "#0f172a",
                        background: isToday ? "#2d5fa6" : "transparent",
                        borderRadius: "50%", width: 24, height: 24,
                        display: "inline-flex", alignItems: "center", justifyContent: "center",
                      }}>{day}</span>
                    </div>
                    {/* Reservation bars */}
                    {resas.slice(0, 2).map(r => {
                      const seg = resaSegment(r, day, calMonth.year, calMonth.month);
                      const color = resaColor(r);
                      const blocked = isBlockedResa(r);
                      return (
                        <div key={r.id} style={{
                          margin: "2px 0",
                          marginLeft: seg.isFirst ? 6 : 0,
                          marginRight: seg.isLast ? 6 : 0,
                          paddingLeft: seg.isFirst ? 8 : 4,
                          paddingRight: seg.isLast ? 8 : 4,
                          height: 22,
                          background: blocked ? `repeating-linear-gradient(45deg, ${color}, ${color} 4px, ${color}99 4px, ${color}99 8px)` : color,
                          borderRadius: `${seg.isFirst ? "10px" : "0"} ${seg.isLast ? "10px" : "0"} ${seg.isLast ? "10px" : "0"} ${seg.isFirst ? "10px" : "0"}`,
                          display: "flex", alignItems: "center",
                          overflow: "hidden",
                          opacity: blocked ? 0.7 : 0.92,
                        }}>
                          {seg.showLabel && (
                            <span style={{ fontSize: 11, color: "#fff", fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                              {blocked ? "" : ""}{r.summary || "Réservation"}
                            </span>
                          )}
                        </div>
                      );
                    })}
                    {resas.length === 0 && (
                      <div style={{ paddingLeft: 10, fontSize: 11, color: "#c7d2e0", marginTop: 2 }}>Disponible</div>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>

        {/* Legend */}
        {calResas.length > 0 && (
          <div style={{ marginTop: 20, background: "#fff", borderRadius: 12, border: "0.5px solid #e8e8e8", padding: "16px 24px" }}>
            <div style={{ fontSize: 12, fontWeight: 500, color: "#64748b", marginBottom: 10, textTransform: "uppercase", letterSpacing: "0.07em" }}>Réservations ce mois</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
              {calResas.filter(r => {
                const sStr = toHtmlDate(r.start_date);
                const eStr = toHtmlDate(r.end_date);
                if (!sStr || !eStr) return false;
                const s = new Date(sStr + "T12:00:00");
                const e = new Date(eStr + "T12:00:00");
                const mStart = new Date(calMonth.year, calMonth.month, 1);
                const mEnd   = new Date(calMonth.year, calMonth.month + 1, 0);
                return s <= mEnd && e >= mStart;
              }).map(r => {
                const blocked = isBlockedResa(r);
                const color = resaColor(r);
                return (
                <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "5px 12px", borderRadius: 20, background: blocked ? "#f1f5f9" : color + "15", border: `1px solid ${blocked ? "#cbd5e1" : color + "40"}` }}>
                  <div style={{ width: 10, height: 10, borderRadius: "50%", background: color, flexShrink: 0 }} />
                  <span style={{ fontSize: 12, fontWeight: 600, color: "#0f172a" }}>{blocked ? "" : ""}{r.summary || "Réservation"}</span>
                  <span style={{ fontSize: 11, color: "#64748b" }}>{fmtDate(r.start_date)} → {fmtDate(r.end_date)}</span>
                  {blocked && <span style={{ fontSize: 10, fontWeight: 600, color: "#dc2626", background: "#fef2f2", padding: "1px 8px", borderRadius: 10 }}>Blocage</span>}
                </div>
              )})}
            </div>
          </div>
        )}
      </main>
    );
  }

  // ── Liste des appartements ──
  return (
    <main style={{ padding: "40px", maxWidth: 1100, margin: "0 auto" }}>
      <div style={{ marginBottom: 36 }}>
        <h1 style={{ fontFamily: "'Playfair Display', serif", fontSize: 22, fontWeight: 500, color: "#1a1a1a" }}>
          <Home size="1em" /> Mes appartements
        </h1>
        <p style={{ marginTop: 6, fontSize: 14, color: "#94a3b8" }}>
          Bonjour {currentUser.prenom ? currentUser.prenom : currentUser.full_name} · {myCalendars.length} logement{myCalendars.length > 1 ? "s" : ""} enregistré{myCalendars.length > 1 ? "s" : ""}
        </p>
      </div>

      {myCalendars.length === 0 ? (
        <div style={{ background: "#fff", border: "2px dashed #e2e8f0", borderRadius: 12, padding: "60px 40px", textAlign: "center" }}>
          <div style={{ fontSize: 48, marginBottom: 16 }}><House size="1em" /></div>
          <p style={{ fontSize: 16, color: "#64748b", fontWeight: 500 }}>Aucun appartement ne vous est encore attribué.</p>
          <p style={{ fontSize: 13, color: "#9a9a9a", marginTop: 6 }}>Contactez votre gestionnaire pour associer vos logements à votre compte.</p>
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 20 }}>
          {myCalendars.map(cal => {
            const { total, active, upcoming, past, totalNights, paidNights, blockedNights } = statsForCal(cal.id);
            const isOccupied = active.length > 0;
            const nextResa = upcoming[0];
            const platform = cal.platform === "airbnb" ? "Airbnb" : cal.platform === "direct" ? "Directe" : "Booking.com";
            const platformColor = cal.platform === "airbnb" ? "#FF5A5F" : cal.platform === "direct" ? "#059669" : "#003580";

            return (
              <div key={cal.id}
                onClick={() => { setSelectedCal(cal); setCalMonth({ year: new Date().getFullYear(), month: new Date().getMonth() }); }}
                style={{
                  background: "#fff",
                  border: `2px solid ${isOccupied ? "#FFB99F" : "#e2e8f0"}`,
                  borderRadius: 12,
                  overflow: "hidden",
                  boxShadow: "none",
                  cursor: "pointer",
                  transition: "transform 0.15s, box-shadow 0.15s",
                }}
                onMouseEnter={e => { e.currentTarget.style.transform = "translateY(-3px)"; e.currentTarget.style.boxShadow = "0 8px 24px rgba(0,0,0,0.12)"; }}
                onMouseLeave={e => { e.currentTarget.style.transform = "translateY(0)"; e.currentTarget.style.boxShadow = "0 2px 8px rgba(0,0,0,0.06)"; }}
              >
                <div style={{
                  background: isOccupied ? "linear-gradient(135deg, #fef3c7, #fde68a)" : "linear-gradient(135deg, #f8fafc, #f1f5f9)",
                  padding: "20px 24px 16px",
                  borderBottom: "1px solid #f1f5f9",
                }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 }}>
                    <div style={{ fontSize: 11, fontWeight: 500, padding: "3px 10px", borderRadius: 20, background: isOccupied ? "#fef3c7" : "#f0fdf4", color: isOccupied ? "#3730A3" : "#16a34a", border: `1px solid ${isOccupied ? "#FFB99F" : "#bbf7d0"}`, textTransform: "uppercase", letterSpacing: "0.06em" }}>
                      {isOccupied ? "Occupé" : "Disponible"}
                    </div>
                    <div style={{ fontSize: 11, fontWeight: 500, padding: "3px 10px", borderRadius: 20, background: platformColor + "15", color: platformColor, border: `1px solid ${platformColor}30` }}>
                      {platform}
                    </div>
                  </div>
                  <h2 style={{ fontSize: 18, fontWeight: 500, color: "#0f172a", marginBottom: 4, lineHeight: 1.3 }}>{cal.name}</h2>
                  <div style={{ fontSize: 12, color: "#94a3b8" }}>Cliquer pour voir le calendrier →</div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", borderBottom: "1px solid #f1f5f9" }}>
                  {[["", total, "réservations", "#0f172a"], ["", paidNights, "nuits réservées", "#16a34a"], ["", blockedNights, "nuits bloquées", "#dc2626"], ["", past.length, "terminées", "#0f172a"]].map(([icon, val, label, color]) => (
                    <div key={label} style={{ padding: "14px 8px", textAlign: "center", borderRight: "1px solid #f1f5f9" }}>
                      <div style={{ fontSize: 16, marginBottom: 2 }}>{icon}</div>
                      <div style={{ fontSize: 18, fontWeight: 600, color }}>{val}</div>
                      <div style={{ fontSize: 9, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.05em" }}>{label}</div>
                    </div>
                  ))}
                </div>

                {isOccupied && (
                  <div style={{ padding: "14px 24px", background: "#EEF2FF", borderBottom: "1px solid #fde68a" }}>
                    <div style={{ fontSize: 11, fontWeight: 500, color: "#3730A3", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6 }}><Zap size="1em" /> En cours</div>
                    {active.map(r => (
                      <div key={r.id} style={{ fontSize: 13, color: "#0f172a", display: "flex", justifyContent: "space-between" }}>
                        <span style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "60%" }}>{r.summary || "Réservation"}</span>
                        <span style={{ color: "#64748b", flexShrink: 0 }}>{fmtDate(r.start_date)} → {fmtDate(r.end_date)}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div style={{ padding: "14px 24px" }}>
                  {nextResa ? (
                    <div>
                      <div style={{ fontSize: 11, fontWeight: 500, color: "#0284c7", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6 }}><Pin size="1em" /> Prochaine réservation</div>
                      <div style={{ fontSize: 13, color: "#0f172a", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "55%" }}>{nextResa.summary || "Réservation"}</span>
                        <span style={{ fontSize: 12, color: "#64748b", flexShrink: 0 }}>{fmtDate(nextResa.start_date)} → {fmtDate(nextResa.end_date)}</span>
                      </div>
                      <div style={{ marginTop: 6, fontSize: 12, color: "#94a3b8" }}>{Math.ceil((new Date(nextResa.start_date) - new Date()) / 86400000)} jours avant l'arrivée</div>
                    </div>
                  ) : (
                    <div style={{ fontSize: 13, color: "#9a9a9a", fontStyle: "italic" }}>Aucune réservation à venir</div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}


export default function App() {
  // ── Auth ──
  const [currentUser, setCurrentUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem("synclean_user") || "null"); } catch { return null; }
  });

  const handleLogin = (userData) => {
    setCurrentUser(userData);
    // Redirige femme_menage directement vers saisie
    if (userData.role === "femme_menage")  setView("saisie");
    if (userData.role === "proprietaire")  setView("proprio");
  };

  const handleLogout = async () => {
    try { await api.post("/auth/logout"); } catch {}
    localStorage.removeItem("synclean_token");
    localStorage.removeItem("synclean_user");
    setCurrentUser(null);
    setView("main");
  };

  const role = currentUser?.role || "";
  const isAdmin = role === "admin";
  const isGestionnaire = role === "admin" || role === "gestionnaire";
  const isFemmeMenage  = role === "femme_menage";
  const isProprietaire = role === "proprietaire";
  const isMobile = useIsMobile();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [view, setView] = useState(isFemmeMenage ? "saisie" : isProprietaire ? "proprio" : "main");
  const [resaMenuOpen, setResaMenuOpen] = useState(false);
  const [financesMenuOpen, setFinancesMenuOpen] = useState(false);
  const [menageMenuOpen, setMenageMenuOpen] = useState(false);
  const [achatsMenuOpen, setAchatsMenuOpen] = useState(false);

  // Ferme les menus déroulants si on clique ailleurs
  useEffect(() => {
    if (!resaMenuOpen && !financesMenuOpen && !menageMenuOpen && !achatsMenuOpen) return;
    const close = () => { setResaMenuOpen(false); setFinancesMenuOpen(false); setMenageMenuOpen(false); setAchatsMenuOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [resaMenuOpen, financesMenuOpen, menageMenuOpen, achatsMenuOpen]);
  const [calendars, setCalendars] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [logs, setLogs] = useState([]);
  const [assignFemmeGlobal, setAssignFemmeGlobal] = useState({});
  const [datesMenageGlobal, setDatesMenageGlobal] = useState({});
  const [heuresMenageGlobal, setHeuresMenageGlobal] = useState({});
  const [syncStatus, setSyncStatus] = useState({});
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [toast, setToast] = useState(null);
  const [selectedResa, setSelectedResa] = useState(null);
  const [monCompteOpen, setMonCompteOpen] = useState(false);

  // ── Scroll-to-top global ──
  const [showScrollTop, setShowScrollTop] = useState(false);
  useEffect(() => {
    const onScroll = () => setShowScrollTop(window.scrollY > 200);
    window.addEventListener("scroll", onScroll);
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // ── Auto-sync ──
  const [autoSync, setAutoSync] = useState({});
  const [autoSyncStatus, setAutoSyncStatus] = useState(null);
  const autoSyncTimer  = useRef(null);
  const countdownTimer = useRef(null);
  const nextSyncAt     = useRef(null);

  useEffect(() => {
    api.get("/app-config/autosync_config").then(d => { if (d && typeof d === "object" && Object.keys(d).length > 0) setAutoSync(d); }).catch(() => {});
  }, []);

  const saveAutoSync = (cfg) => {
    setAutoSync(cfg);
    api.post("/app-config/autosync_config", cfg).catch(() => {});
  };

  const showToast = (message, type = "success") => setToast({ message, type });

  const loadAll = useCallback(async () => {
    try {
      const [cals, resas, lg] = await Promise.all([api.get("/calendars"), api.get("/reservations"), api.get("/logs?limit=20")]);
      setCalendars(cals); setReservations(resas); setLogs(lg);
      // Charge les affectations et dates depuis la DB
      // Règle : date_menage = date saisie par l'utilisateur, sinon end_date par défaut
      const af = {}, dm = {}, hm = {};
      resas.forEach(r => {
        af[r.id] = r.assigned_staff || "";
        dm[r.id] = r.date_menage || toHtmlDate(r.end_date) || "";
        hm[r.id] = r.heure_menage || "11:00";
      });
      setAssignFemmeGlobal(af);
      setDatesMenageGlobal(dm);
      setHeuresMenageGlobal(hm);
      // ── Sync listes configurables depuis le serveur ──
      try {
        const lists = await api.get("/lists");
        if (lists) {
          if (lists.liste_achats)      localStorage.setItem("liste_achats", JSON.stringify(lists.liste_achats));
          if (lists.liste_prestations) localStorage.setItem("liste_prestations", JSON.stringify(lists.liste_prestations));
          if (lists.liste_avances)     localStorage.setItem("liste_avances", JSON.stringify(lists.liste_avances));
        }
      } catch { /* API lists non disponible — fallback localStorage */ }
      // ── Sync staff depuis le serveur ──
      try {
        const staff = await api.get("/staff");
        if (Array.isArray(staff)) {
          setStaffList(staff);
          localStorage.setItem("femmes_menage", JSON.stringify(staff));
          localStorage.setItem("femmes_menage_names", JSON.stringify(staff.map(f => f.name)));
        }
      } catch { /* fallback localStorage */ }
    } catch { showToast("Impossible de joindre l'API.", "error"); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { loadAll(); }, [loadAll]);

  // Recharger les données quand l'utilisateur se connecte
  useEffect(() => {
    if (currentUser?.username) loadAll();
  }, [currentUser?.username]); // eslint-disable-line

  // Recharge les données quand on change d'onglet mobile (femme de ménage / proprio)
  useEffect(() => {
    if (isMobile && (isFemmeMenage || isProprietaire)) {
      loadAll();
    }
  }, [view]);

  // Garde une ref à jour vers calendars pour y accéder depuis le timer
  const calendarsRef = useRef([]);
  useEffect(() => { calendarsRef.current = calendars; }, [calendars]);

  // ── Timer auto-sync ──
  useEffect(() => {
    clearInterval(autoSyncTimer.current);
    clearInterval(countdownTimer.current);
    setAutoSyncStatus(null);

    if (!autoSync.enabled || !autoSync.intervalMin || autoSync.intervalMin < 1) return;

    const intervalMs = autoSync.intervalMin * 60 * 1000;

    nextSyncAt.current = Date.now() + intervalMs;

    autoSyncTimer.current = setInterval(() => {
      runSequentialSync(calendarsRef.current);
      nextSyncAt.current = Date.now() + intervalMs;
    }, intervalMs);

    countdownTimer.current = setInterval(() => {
      if (nextSyncAt.current) {
        const remaining = Math.max(0, Math.round((nextSyncAt.current - Date.now()) / 1000));
        setAutoSyncStatus(s => (s?.running ? s : { running: false, current: 0, total: 0, calName: "", nextIn: remaining }));
      }
    }, 1000);

    return () => {
      clearInterval(autoSyncTimer.current);
      clearInterval(countdownTimer.current);
    };
  }, [autoSync.enabled, autoSync.intervalMin]);

  // Sync une à une avec délai 5s entre chaque calendrier
  const runSequentialSync = useCallback(async (calendarList) => {
    const activeCals = (calendarList || []).filter(c => c.active && c.ical_url);
    if (activeCals.length === 0) return;
    setAutoSyncStatus({ running: true, current: 0, total: activeCals.length, calName: "…", nextIn: null, emptyCals: [], results: [] });
    const emptyCals = [];
    const results = [];
    for (let i = 0; i < activeCals.length; i++) {
      const cal = activeCals[i];
      setAutoSyncStatus(s => ({ ...s, current: i + 1, calName: cal.name }));
      setSyncStatus(s => ({ ...s, [cal.id]: "running" }));
      try {
        const r = await api.post(`/sync/${cal.id}`);
        setSyncStatus(s => ({ ...s, [cal.id]: r.status }));
        results.push({ cal, events_found: r.events_found || 0, events_saved: r.events_saved || 0, status: r.status });
        if ((r.events_found || 0) === 0) emptyCals.push(cal);
      } catch {
        setSyncStatus(s => ({ ...s, [cal.id]: "error" }));
        results.push({ cal, events_found: 0, events_saved: 0, status: "error" });
      }
      if (i < activeCals.length - 1) await new Promise(res => setTimeout(res, 5000));
    }
    await loadAll();
    setAutoSyncStatus(s => ({ ...s, running: false, emptyCals, results, doneAt: Date.now() }));
  }, [loadAll]);

  const syncAll = async () => {
    setSyncing(true);
    calendars.filter(c => c.active && c.ical_url).forEach(c => setSyncStatus(s => ({ ...s, [c.id]: "running" })));
    try {
      const results = await api.post("/sync/all");
      results.forEach(r => setSyncStatus(s => ({ ...s, [r.calendar_id]: r.status })));
      const ok = results.filter(r => r.status === "success").length;
      showToast(`${ok}/${results.length} calendrier(s) synchronisé(s)`, ok === results.length ? "success" : "error");
      await loadAll();
    } catch { showToast("Erreur synchronisation globale", "error"); }
    finally { setSyncing(false); }
  };

  const syncOne = async (cal) => {
    setSyncStatus(s => ({ ...s, [cal.id]: "running" }));
    try {
      const r = await api.post(`/sync/${cal.id}`);
      setSyncStatus(s => ({ ...s, [cal.id]: r.status }));
      showToast(`${r.events_saved} réservation(s) importée(s)`, r.status);
      await loadAll();
    } catch { setSyncStatus(s => ({ ...s, [cal.id]: "error" })); showToast("Erreur synchronisation", "error"); }
  };

  const openResa = (resa) => { setSelectedResa(resa); setView("detail"); };
  const lastSuccessLog = logs.find(l => l.status === "success");

  // ── Si pas connecté → écran login ──────────────────────────────────────────
  // Si un token de reset est dans l'URL, afficher la page de reset même si connecté
  const hasResetToken = /[?&]reset=/.test(window.location.href);

  if (!currentUser || hasResetToken) {
    return (
      <>
        <style>{`* { box-sizing: border-box; margin: 0; padding: 0; }
        ::-webkit-scrollbar { width: 4px; height: 4px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: #d1cdc7; border-radius: 2px; }
        ::-webkit-scrollbar-thumb:hover { background: #b5b0a8; }
        #synclean-rotate-overlay-login { display: none; }
        @media screen and (orientation: landscape) and (max-height: 500px) {
          #synclean-rotate-overlay-login {
            display: flex !important;
            position: fixed; inset: 0; z-index: 99999;
            background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%);
            flex-direction: column; align-items: center; justify-content: center; gap: 16px;
          }
        }`}</style>
        <div id="synclean-rotate-overlay-login">
          <div style={{ fontSize: 56 }}><Smartphone size="1em" /></div>
          <div style={{ color: "#fff", fontSize: 18, fontWeight: 600 }}>Veuillez tourner votre téléphone</div>
          <div style={{ color: "#94a3b8", fontSize: 13 }}>SYNCLEAN fonctionne en mode portrait</div>
        </div>
        <link href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,600;1,400&display=swap" rel="stylesheet"/>
        <LoginView onLogin={handleLogin} />
        {toast && <Toast {...toast} onClose={() => setToast(null)} />}
      </>
    );
  }

  // ── Navigation filtrée par rôle ──────────────────────────────────────────────
  const navItems = [
    !isFemmeMenage && !isProprietaire && ["main",         "Tableau de bord"],
    !isFemmeMenage && !isProprietaire && ["reservations", "Réservations"],
    !isFemmeMenage && !isProprietaire && ["menage",       "Planning ménage"],
                      !isProprietaire && ["saisie",       "Saisie ménage"],
    isFemmeMenage                     && ["facture_fm",   "Ma facturation"],
    !isFemmeMenage && !isProprietaire && ["finances",     "Finances"],
    isAdmin                           && ["admin",        "Administration"],
    (isAdmin || isGestionnaire)       && ["achats",       "Achats"],
    !isFemmeMenage && !isProprietaire && ["logs",         "Journaux"],
    isProprietaire                    && ["proprio",      "Mes appartements"],
    isProprietaire                    && ["mes_decomptes", "Mes décomptes"],
  ].filter(Boolean);

  const roleColors = { admin: ["#7c3aed","#faf5ff"], gestionnaire: ["#0891b2","#ecfeff"], femme_menage: ["#16a34a","#f0fdf4"], proprietaire: ["#5B5FE9","#EEF2FF"] };
  const [rColor, rBg] = roleColors[role] || ["#64748b","#f1f5f9"];
  const roleDisplay = { admin: "Admin", gestionnaire: "Gestionnaire", femme_menage: "Ménage", proprietaire: "Propriétaire" };

  return (
    <div style={{ minHeight: "100vh", width: "100%", background: "#f7f6f4", fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif", color: "#1e293b" }}>
      <style>{`
        * { box-sizing: border-box; margin: 0; padding: 0; }
        ::-webkit-scrollbar { width: 4px; height: 4px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: #d1cdc7; border-radius: 2px; }
        ::-webkit-scrollbar-thumb:hover { background: #b5b0a8; }
        body, #root { background: #f7f6f4; }
        input:focus, select:focus, textarea:focus { outline: 2px solid #5B5FE9 !important; outline-offset: 1px; }
        @keyframes pulse { 0%,100% { opacity: 1; } 50% { opacity: 0.55; } }
        @keyframes slideIn { from { opacity:0; transform: translateX(-8px); } to { opacity:1; transform: translateX(0); } }
        tr[data-new="1"] { animation: slideIn 0.4s ease; }
        #synclean-rotate-overlay { display: none; }
        @media screen and (orientation: landscape) and (max-height: 500px) {
          #synclean-rotate-overlay {
            display: flex !important;
            position: fixed; inset: 0; z-index: 99999;
            background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%);
            flex-direction: column; align-items: center; justify-content: center; gap: 16px;
          }
        }
      `}</style>
      {/* Overlay rotation paysage */}
      <div id="synclean-rotate-overlay">
        <div style={{ fontSize: 56, animation: "pulse 1.5s ease infinite" }}><Smartphone size="1em" /></div>
        <div style={{ color: "#fff", fontSize: 18, fontWeight: 600, textAlign: "center" }}>Veuillez tourner votre téléphone</div>
        <div style={{ color: "#94a3b8", fontSize: 13, textAlign: "center" }}>SYNCLEAN fonctionne en mode portrait</div>
      </div>
      <link href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,600;1,400&display=swap" rel="stylesheet"/>

      {/* Sidebar (desktop) */}
      {!isMobile && (
        <Sidebar user={currentUser} role={role} roleLabel={roleDisplay[role]} onLogout={handleLogout} onAccount={() => setMonCompteOpen(true)}>
          {isFemmeMenage ? (
            <SideSection title="Navigation">
              <SideNavItem icon={<Calendar/>}     label="Planning"        active={view==="menage_avenir"} onClick={() => setView("menage_avenir")} />
              <SideNavItem icon={<Pencil/>}       label="Saisie ménage"   active={view==="saisie"}        onClick={() => setView("saisie")} />
              <SideNavItem icon={<ShoppingCart/>} label="Achats"          active={view==="achats"}        onClick={() => setView("achats")} />
              <SideNavItem icon={<Receipt/>}      label="Ma facturation"  active={view==="facture_fm"}    onClick={() => setView("facture_fm")} />
            </SideSection>
          ) : isProprietaire ? (
            <SideSection title="Navigation">
              <SideNavItem icon={<Building2/>} label="Mes appartements" active={view==="proprio"}        onClick={() => setView("proprio")} />
              <SideNavItem icon={<Euro/>}      label="Mes décomptes"    active={view==="mes_decomptes"} onClick={() => setView("mes_decomptes")} />
            </SideSection>
          ) : (
            <>
              <SideSection title="Navigation">
                <SideNavItem icon={<LayoutDashboard/>} label="Tableau de bord"     active={view==="main"}                                  onClick={() => setView("main")} />
                <SideNavItem icon={<ClipboardList/>}   label="Réservations"        active={view==="reservations" || view==="detail"}       onClick={() => setView("reservations")} />
                <SideNavItem icon={<PenLine/>}         label="Réservation directe" active={view==="resa_directe"}                          onClick={() => setView("resa_directe")} />
                <SideNavItem icon={<Calendar/>}        label="Planning ménage"     active={view==="menage" || view==="menage_avenir"}      onClick={() => setView("menage_avenir")} />
                <SideNavItem icon={<Pencil/>}          label="Saisie ménage"       active={view==="saisie"}                                onClick={() => setView("saisie")} />
                <SideNavItem icon={<ShoppingCart/>}    label="Achats"              active={view==="achats"}                                onClick={() => setView("achats")} />
              </SideSection>
              <SideSection title="Finances">
                <SideNavItem icon={<Euro/>}      label="Décomptes propriétaires" active={view==="decomptes_proprio"} onClick={() => setView("decomptes_proprio")} />
                <SideNavItem icon={<Banknote/>}  label="Avances"                 active={view==="avances_proprio"}   onClick={() => setView("avances_proprio")} />
                <SideNavItem icon={<Send/>}      label="Envoi des décomptes"     active={view==="decomptes_envoi"}   onClick={() => setView("decomptes_envoi")} />
                <SideNavItem icon={<FileText/>}  label="Pré-facturation"         active={view==="facturation"}       onClick={() => setView("facturation")} />
                <SideNavItem icon={<Receipt/>}   label="Factures ménages"        active={view==="factures_menage"}   onClick={() => setView("factures_menage")} />
                <SideNavItem icon={<BarChart3/>} label="Reporting"               active={view==="reporting"}         onClick={() => setView("reporting")} />
              </SideSection>
              <SideSection title="Paramètres">
                {isAdmin && <SideNavItem icon={<Settings/>} label="Administration" active={view==="admin"} onClick={() => setView("admin")} />}
                <SideNavItem icon={<FileText/>} label="Journaux" active={view==="logs"} onClick={() => setView("logs")} />
              </SideSection>
            </>
          )}
        </Sidebar>
      )}

      {/* Mobile top bar */}
      {isMobile && (
        <header style={{ position: "sticky", top: 0, zIndex: 100, background: T.surface, borderBottom: `1px solid ${T.border}`, padding: "10px 14px", paddingTop: "env(safe-area-inset-top, 10px)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ width: 32, height: 32, borderRadius: 8, background: T.brand, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 4px 10px rgba(184,92,42,0.25)" }}>
              <Sparkles size={16} color="#fff" strokeWidth={2.4}/>
            </div>
            <span style={{ fontWeight: 800, fontSize: 15, color: T.text, letterSpacing: "-0.01em" }}>SYNCLEAN</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            {autoSync.enabled && !isFemmeMenage && (
              <div style={{ display: "flex", alignItems: "center", gap: 5, background: autoSyncStatus?.running ? T.brandLight : T.green.bg, color: autoSyncStatus?.running ? T.brand : T.green.fg, padding: "3px 8px", borderRadius: 14, fontSize: 10, fontWeight: 600 }}>
                {autoSyncStatus?.running ? <Spinner size={10} color={T.brand}/> : <Circle size={6} fill={T.green.fg} stroke={T.green.fg}/>}
                <span>{autoSyncStatus?.running ? `${autoSyncStatus.current}/${autoSyncStatus.total}` : "Auto"}</span>
              </div>
            )}
            <button onClick={() => setMonCompteOpen(true)} title="Mon compte" style={{ background: T.borderSoft, border: "none", cursor: "pointer", color: T.text, padding: 7, display: "flex", borderRadius: 8 }}>
              <User size={16}/>
            </button>
            <button onClick={handleLogout} title="Déconnexion" style={{ background: T.borderSoft, border: "none", cursor: "pointer", color: T.red.fg, padding: 7, display: "flex", borderRadius: 8 }}>
              <LogOut size={16}/>
            </button>
          </div>
        </header>
      )}

      {/* Legacy header div (kept invisible — sidebar replaces) */}
      <header style={{ display: "none" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 28, height: 28, borderRadius: 6, background: "#5B5FE9", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none">
              <rect x="3" y="4" width="18" height="16" rx="2" stroke="white" strokeWidth="1.8"/>
              <path d="M3 9h18M8 4v2M16 4v2" stroke="white" strokeWidth="1.8" strokeLinecap="round"/>
              <rect x="6" y="13" width="5" height="3" rx="0.5" fill="white" opacity="0.8"/>
              <rect x="13" y="13" width="5" height="3" rx="0.5" fill="white"/>
            </svg>
          </div>
          <span style={{ fontFamily: "'Playfair Display', serif", fontSize: isMobile ? 15 : 17, fontWeight: 500, color: "#fff", letterSpacing: "-0.3px" }}>SYNCLEAN</span>
        </div>

        {/* Desktop nav — hidden on mobile */}
        {!isMobile && (
        <nav style={{ display: "flex", gap: 2, alignItems: "center" }}>
          {navItems.map(([v, label]) => {
            if (v === "reservations") {
              const isActive = ["reservations","detail","resa_directe"].includes(view);
              return (
                <div key={v} style={{ position: "relative" }}>
                  <button
                    onClick={() => setResaMenuOpen(o => !o)}
                    style={{ padding: "5px 12px", height: "auto", borderRadius: 8, border: "none", cursor: "pointer", fontSize: 12, fontWeight: 500, background: isActive || resaMenuOpen ? "#2563eb" : "rgba(255,255,255,0.08)", color: isActive || resaMenuOpen ? "#fff" : "rgba(255,255,255,0.65)", transition: "all 0.15s", display: "flex", alignItems: "center", gap: 4 }}>
                    {label}
                    <svg viewBox="0 0 24 24" width="10" height="10" fill="none" style={{ transform: resaMenuOpen ? "rotate(180deg)" : "none", transition: "transform 0.2s" }}><path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
                  </button>
                  {resaMenuOpen && (
                    <div onMouseDown={e => e.stopPropagation()} style={{ position: "absolute", top: "calc(100% + 6px)", left: 0, background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, boxShadow: "0 8px 30px rgba(0,0,0,0.13)", minWidth: 200, zIndex: 200, overflow: "hidden" }}>
                      <div style={{ padding: "6px" }}>
                        <button onClick={() => { setView("reservations"); setResaMenuOpen(false); }} style={{ width: "100%", padding: "10px 12px", border: "none", background: view === "reservations" || view === "detail" ? "#EEF2FF" : "transparent", color: view === "reservations" || view === "detail" ? "#3730A3" : "#1e293b", fontSize: 13, fontWeight: 500, cursor: "pointer", textAlign: "left", display: "flex", alignItems: "center", gap: 10, borderRadius: 8 }}>
                          <span style={{ fontSize: 18, flexShrink: 0 }}><ClipboardList size="1em" /></span>
                          <div>
                            <div style={{ fontWeight: 600, fontSize: 13 }}>Toutes réservations</div>
                            <div style={{ fontSize: 11, color: "#94a3b8" }}>Airbnb / Booking / Directes</div>
                          </div>
                          {(view === "reservations" || view === "detail") && <span style={{ marginLeft: "auto", width: 6, height: 6, borderRadius: "50%", background: "#5B5FE9", flexShrink: 0 }}/>}
                        </button>
                        <button onClick={() => { setView("resa_directe"); setResaMenuOpen(false); }} style={{ width: "100%", padding: "10px 12px", border: "none", background: view === "resa_directe" ? "#EEF2FF" : "transparent", color: view === "resa_directe" ? "#3730A3" : "#1e293b", fontSize: 13, fontWeight: 500, cursor: "pointer", textAlign: "left", display: "flex", alignItems: "center", gap: 10, borderRadius: 8 }}>
                          <span style={{ fontSize: 18, flexShrink: 0 }}><PenLine size="1em" /></span>
                          <div>
                            <div style={{ fontWeight: 600, fontSize: 13 }}>Rés. directe</div>
                            <div style={{ fontSize: 11, color: "#94a3b8" }}>Saisie manuelle</div>
                          </div>
                          {view === "resa_directe" && <span style={{ marginLeft: "auto", width: 6, height: 6, borderRadius: "50%", background: "#5B5FE9", flexShrink: 0 }}/>}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            }
            if (v === "menage") {
              const isActive = ["menage","menage_avenir"].includes(view);
              return (
                <div key={v} style={{ position: "relative" }}>
                  <button
                    onClick={() => setMenageMenuOpen(o => !o)}
                    style={{ padding: "5px 12px", height: "auto", borderRadius: 8, border: "none", cursor: "pointer", fontSize: 12, fontWeight: 500, background: isActive || menageMenuOpen ? "#7c3aed" : "rgba(255,255,255,0.08)", color: isActive || menageMenuOpen ? "#fff" : "rgba(255,255,255,0.65)", transition: "all 0.15s", display: "flex", alignItems: "center", gap: 4 }}>
                    {label}
                    <svg viewBox="0 0 24 24" width="10" height="10" fill="none" style={{ transform: menageMenuOpen ? "rotate(180deg)" : "none", transition: "transform 0.2s" }}><path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
                  </button>
                  {menageMenuOpen && (
                    <div onMouseDown={e => e.stopPropagation()} style={{ position: "absolute", top: "calc(100% + 6px)", left: 0, background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, boxShadow: "0 8px 30px rgba(0,0,0,0.13)", minWidth: 220, zIndex: 200, overflow: "hidden" }}>
                      <div style={{ padding: "6px" }}>
                        <button onClick={() => { setView("menage_avenir"); setMenageMenuOpen(false); }} style={{ width: "100%", padding: "10px 12px", border: "none", background: view === "menage_avenir" ? "#EEF2FF" : "transparent", color: view === "menage_avenir" ? "#3730A3" : "#1e293b", fontSize: 13, fontWeight: 500, cursor: "pointer", textAlign: "left", display: "flex", alignItems: "center", gap: 10, borderRadius: 8 }}>
                          <span style={{ fontSize: 18, flexShrink: 0 }}><Calendar size="1em" /></span>
                          <div>
                            <div style={{ fontWeight: 600, fontSize: 13 }}>Ménages à venir</div>
                            <div style={{ fontSize: 11, color: "#94a3b8" }}>Départs aujourd'hui et après</div>
                          </div>
                          {view === "menage_avenir" && <span style={{ marginLeft: "auto", width: 6, height: 6, borderRadius: "50%", background: "#5B5FE9", flexShrink: 0 }}/>}
                        </button>
                        <button onClick={() => { setView("menage"); setMenageMenuOpen(false); }} style={{ width: "100%", padding: "10px 12px", border: "none", background: view === "menage" ? "#EEF2FF" : "transparent", color: view === "menage" ? "#3730A3" : "#1e293b", fontSize: 13, fontWeight: 500, cursor: "pointer", textAlign: "left", display: "flex", alignItems: "center", gap: 10, borderRadius: 8 }}>
                          <span style={{ fontSize: 18, flexShrink: 0 }}><Sparkles size="1em" /></span>
                          <div>
                            <div style={{ fontWeight: 600, fontSize: 13 }}>Tous les ménages</div>
                            <div style={{ fontSize: 11, color: "#94a3b8" }}>Historique complet</div>
                          </div>
                          {view === "menage" && <span style={{ marginLeft: "auto", width: 6, height: 6, borderRadius: "50%", background: "#5B5FE9", flexShrink: 0 }}/>}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            }
            if (v === "finances") {
              const isActive = ["facturation","decomptes_proprio","reporting","factures_menage"].includes(view);
              return (
                <div key={v} style={{ position: "relative" }}>
                  <button
                    onClick={() => setFinancesMenuOpen(o => !o)}
                    style={{ padding: "7px 16px", borderRadius: 8, border: "none", cursor: "pointer", fontSize: 13, fontWeight: 500, background: isActive || financesMenuOpen ? "#059669" : "rgba(255,255,255,0.08)", color: isActive || financesMenuOpen ? "#fff" : "rgba(255,255,255,0.65)", transition: "all 0.15s", display: "flex", alignItems: "center", gap: 4 }}>
                    {label}
                    <svg viewBox="0 0 24 24" width="10" height="10" fill="none" style={{ transform: financesMenuOpen ? "rotate(180deg)" : "none", transition: "transform 0.2s" }}><path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
                  </button>
                  {financesMenuOpen && (
                    <div onMouseDown={e => e.stopPropagation()} style={{ position: "absolute", top: "calc(100% + 6px)", left: 0, background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, boxShadow: "0 8px 30px rgba(0,0,0,0.13)", minWidth: 220, zIndex: 200, overflow: "hidden" }}>
                      <div style={{ padding: "6px" }}>
                        <button onClick={() => { setView("facturation"); setFinancesMenuOpen(false); }} style={{ width: "100%", padding: "10px 12px", border: "none", background: view === "facturation" ? "#EEF2FF" : "transparent", color: view === "facturation" ? "#3730A3" : "#1e293b", fontSize: 13, fontWeight: 500, cursor: "pointer", textAlign: "left", display: "flex", alignItems: "center", gap: 10, borderRadius: 8 }}>
                          <span style={{ fontSize: 18, flexShrink: 0 }}><Euro size="1em" /></span>
                          <div>
                            <div style={{ fontWeight: 600, fontSize: 13 }}>Pré-facturation</div>
                            <div style={{ fontSize: 11, color: "#94a3b8" }}>Récap heures / montants</div>
                          </div>
                          {view === "facturation" && <span style={{ marginLeft: "auto", width: 6, height: 6, borderRadius: "50%", background: "#5B5FE9", flexShrink: 0 }}/>}
                        </button>
                        <button onClick={() => { setView("factures_menage"); setFinancesMenuOpen(false); }} style={{ width: "100%", padding: "10px 12px", border: "none", background: view === "factures_menage" ? "#EEF2FF" : "transparent", color: view === "factures_menage" ? "#3730A3" : "#1e293b", fontSize: 13, fontWeight: 500, cursor: "pointer", textAlign: "left", display: "flex", alignItems: "center", gap: 10, borderRadius: 8 }}>
                          <span style={{ fontSize: 18, flexShrink: 0 }}><Receipt size="1em" /></span>
                          <div>
                            <div style={{ fontWeight: 600, fontSize: 13 }}>Factures ménages</div>
                            <div style={{ fontSize: 11, color: "#94a3b8" }}>Historique factures PDF</div>
                          </div>
                          {view === "factures_menage" && <span style={{ marginLeft: "auto", width: 6, height: 6, borderRadius: "50%", background: "#5B5FE9", flexShrink: 0 }}/>}
                        </button>
                        <button onClick={() => { setView("decomptes_proprio"); setFinancesMenuOpen(false); }} style={{ width: "100%", padding: "10px 12px", border: "none", background: view === "decomptes_proprio" ? "#EEF2FF" : "transparent", color: view === "decomptes_proprio" ? "#3730A3" : "#1e293b", fontSize: 13, fontWeight: 500, cursor: "pointer", textAlign: "left", display: "flex", alignItems: "center", gap: 10, borderRadius: 8 }}>
                          <span style={{ fontSize: 18, flexShrink: 0 }}><Home size="1em" /></span>
                          <div>
                            <div style={{ fontWeight: 600, fontSize: 13 }}>Décomptes proprio</div>
                            <div style={{ fontSize: 11, color: "#94a3b8" }}>Par propriétaire / logement</div>
                          </div>
                          {view === "decomptes_proprio" && <span style={{ marginLeft: "auto", width: 6, height: 6, borderRadius: "50%", background: "#5B5FE9", flexShrink: 0 }}/>}
                        </button>
                        <button onClick={() => { setView("reporting"); setFinancesMenuOpen(false); }} style={{ width: "100%", padding: "10px 12px", border: "none", background: view === "reporting" ? "#EEF2FF" : "transparent", color: view === "reporting" ? "#3730A3" : "#1e293b", fontSize: 13, fontWeight: 500, cursor: "pointer", textAlign: "left", display: "flex", alignItems: "center", gap: 10, borderRadius: 8 }}>
                          <span style={{ fontSize: 18, flexShrink: 0 }}><BarChart3 size="1em" /></span>
                          <div>
                            <div style={{ fontWeight: 600, fontSize: 13 }}>Reporting</div>
                            <div style={{ fontSize: 11, color: "#94a3b8" }}>Graphiques revenus</div>
                          </div>
                          {view === "reporting" && <span style={{ marginLeft: "auto", width: 6, height: 6, borderRadius: "50%", background: "#5B5FE9", flexShrink: 0 }}/>}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            }
            if (v === "achats") {
              const isActive = ["achats","avances_proprio"].includes(view);
              return (
                <div key={v} style={{ position: "relative" }}>
                  <button
                    onClick={() => setAchatsMenuOpen(o => !o)}
                    style={{ padding: "7px 16px", borderRadius: 8, border: "none", cursor: "pointer", fontSize: 13, fontWeight: 500, background: isActive || achatsMenuOpen ? "#5B5FE9" : "rgba(255,255,255,0.08)", color: isActive || achatsMenuOpen ? "#fff" : "rgba(255,255,255,0.65)", transition: "all 0.15s", display: "flex", alignItems: "center", gap: 4 }}>
                    {label}
                    <svg viewBox="0 0 24 24" width="10" height="10" fill="none" style={{ transform: achatsMenuOpen ? "rotate(180deg)" : "none", transition: "transform 0.2s" }}><path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
                  </button>
                  {achatsMenuOpen && (
                    <div onMouseDown={e => e.stopPropagation()} style={{ position: "absolute", top: "calc(100% + 6px)", left: 0, background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, boxShadow: "0 8px 30px rgba(0,0,0,0.13)", minWidth: 240, zIndex: 200, overflow: "hidden" }}>
                      <div style={{ padding: "6px" }}>
                        <button onClick={() => { setView("achats"); setAchatsMenuOpen(false); }} style={{ width: "100%", padding: "10px 12px", border: "none", background: view === "achats" ? "#EEF2FF" : "transparent", color: view === "achats" ? "#3730A3" : "#1e293b", fontSize: 13, fontWeight: 500, cursor: "pointer", textAlign: "left", display: "flex", alignItems: "center", gap: 10, borderRadius: 8 }}>
                          <span style={{ fontSize: 18, flexShrink: 0 }}><ShoppingCart size="1em" /></span>
                          <div>
                            <div style={{ fontWeight: 600, fontSize: 13 }}>Achats</div>
                            <div style={{ fontSize: 11, color: "#94a3b8" }}>D{"\u00e9"}penses par logement</div>
                          </div>
                          {view === "achats" && <span style={{ marginLeft: "auto", width: 6, height: 6, borderRadius: "50%", background: "#5B5FE9", flexShrink: 0 }}/>}
                        </button>
                        <button onClick={() => { setView("avances_proprio"); setAchatsMenuOpen(false); }} style={{ width: "100%", padding: "10px 12px", border: "none", background: view === "avances_proprio" ? "#EEF2FF" : "transparent", color: view === "avances_proprio" ? "#3730A3" : "#1e293b", fontSize: 13, fontWeight: 500, cursor: "pointer", textAlign: "left", display: "flex", alignItems: "center", gap: 10, borderRadius: 8 }}>
                          <span style={{ fontSize: 18, flexShrink: 0 }}><Banknote size="1em" /></span>
                          <div>
                            <div style={{ fontWeight: 600, fontSize: 13 }}>D{"\u00e9"}penses exceptionnelles</div>
                            <div style={{ fontSize: 11, color: "#94a3b8" }}>Avances propri{"\u00e9"}taires</div>
                          </div>
                          {view === "avances_proprio" && <span style={{ marginLeft: "auto", width: 6, height: 6, borderRadius: "50%", background: "#5B5FE9", flexShrink: 0 }}/>}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            }
            return (
              <button key={v} onClick={() => setView(v)} style={{ padding: "5px 12px", borderRadius: 8, border: "none", cursor: "pointer", fontSize: 12, fontWeight: 500, background: (view === v || (view === "detail" && v === "reservations")) ? "rgba(255,255,255,0.18)" : "rgba(255,255,255,0.06)", color: (view === v || (view === "detail" && v === "reservations")) ? "#fff" : "rgba(255,255,255,0.6)", transition: "all 0.15s" }}>
                {label}
              </button>
            );
          })}
        </nav>
        )}

        <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 6 : 10 }}>
          {/* Auto-sync indicator — desktop only */}
          {!isMobile && autoSync.enabled && !isFemmeMenage && (
            <div style={{ display: "flex", alignItems: "center", gap: 6, background: autoSyncStatus?.running ? "rgba(255,255,255,0.15)" : "rgba(34,197,94,0.2)", border: `1px solid ${autoSyncStatus?.running ? "rgba(255,255,255,0.3)" : "rgba(34,197,94,0.4)"}`, borderRadius: 20, padding: "3px 10px" }}>
              {autoSyncStatus?.running ? <Spinner size={12} color="#5B5FE9" /> : <div style={{ width: 7, height: 7, borderRadius: "50%", background: "#22c55e" }} />}
              <span style={{ fontSize: 11, color: "#fff", fontFamily: "monospace", fontWeight: 600 }}>
                {autoSyncStatus?.running ? `Sync ${autoSyncStatus.current}/${autoSyncStatus.total}` : autoSyncStatus?.nextIn != null ? `Sync dans ${autoSyncStatus.nextIn < 60 ? autoSyncStatus.nextIn + "s" : Math.round(autoSyncStatus.nextIn/60)+"min"}` : `Auto ${autoSync.intervalMin}min`}
              </span>
            </div>
          )}
          {/* Utilisateur connecté */}
          <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 4 : 8, background: "rgba(255,255,255,0.1)", border: "1px solid rgba(255,255,255,0.15)", borderRadius: 20, padding: isMobile ? "3px 8px 3px 4px" : "4px 12px 4px 6px" }}>
            <div style={{ width: isMobile ? 22 : 26, height: isMobile ? 22 : 26, borderRadius: "50%", background: rColor, display: "flex", alignItems: "center", justifyContent: "center", fontSize: isMobile ? 11 : 13 }}>
              {role === "admin" ? "" : role === "femme_menage" ? "" : role === "proprietaire" ? "" : ""}
            </div>
            {!isMobile && (
            <div style={{ lineHeight: 1.2 }}>
              <div style={{ fontSize: 12, fontWeight: 500, color: "#fff" }}>{currentUser.full_name || currentUser.username}</div>
              <div style={{ fontSize: 10, color: "rgba(255,255,255,0.6)", fontWeight: 500 }}>{roleDisplay[role]}</div>
            </div>
            )}
            <button onClick={() => setMonCompteOpen(true)} title="Mon compte"
              style={{ marginLeft: 2, background: "none", border: "none", cursor: "pointer", color: "rgba(255,255,255,0.5)", fontSize: 16, padding: "0 2px", display: "flex", alignItems: "center" }}>
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/><circle cx="12" cy="7" r="4" stroke="currentColor" strokeWidth="2"/></svg>
            </button>
            <button onClick={handleLogout} title="Déconnexion"
              style={{ marginLeft: 2, background: "none", border: "none", cursor: "pointer", color: "rgba(255,255,255,0.5)", fontSize: 16, padding: "0 2px", display: "flex", alignItems: "center" }}>
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
            </button>
          </div>
        </div>
      </header>

      {/* ── Mobile bottom tab bar ── */}
      {isMobile && (
        <nav style={{ position: "fixed", bottom: 0, left: 0, right: 0, zIndex: 200, background: "#fff", borderTop: "1px solid #e2e8f0", display: "flex", boxShadow: "0 -2px 10px rgba(0,0,0,0.06)", paddingBottom: "env(safe-area-inset-bottom, 8px)", transform: "translateZ(0)", WebkitTransform: "translateZ(0)" }}>
          {(() => {
            var tabs = [];
            if (isFemmeMenage) {
              tabs = [
                ["menage_avenir", "", "Planning"],
                ["saisie", "", "Ménage"],
                ["achats", "", "Achats"],
                ["facture_fm", "", "Facturation"],
              ];
            } else if (isProprietaire) {
              tabs = [
                ["proprio", "", "Appartements"],
                ["mes_decomptes", "", "Décomptes"],
              ];
            } else {
              tabs = [
                ["main", "", "Accueil"],
                ["menage_avenir", "", "Ménages"],
                ["reservations", "", "Résas"],
                ["decomptes_proprio", "", "Finances"],
              ];
            }
            return tabs.map(function(t) {
              var isActive = view === t[0] || (t[0] === "reservations" && view === "detail");
              return (
                <button key={t[0]} onClick={function() { setView(t[0]); }}
                  style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 2, padding: "8px 4px 6px", border: "none", background: "transparent", cursor: "pointer", color: isActive ? "#5B5FE9" : "#94a3b8", transition: "color 0.15s" }}>
                  <span style={{ fontSize: 20 }}>{t[1]}</span>
                  <span style={{ fontSize: 10, fontWeight: isActive ? 700 : 500 }}>{t[2]}</span>
                  {isActive && <div style={{ width: 20, height: 3, borderRadius: 2, background: "#5B5FE9", marginTop: 1 }} />}
                </button>
              );
            });
          })()}
        </nav>
      )}

      {/* Routes */}
      <div style={{ paddingBottom: isMobile ? 70 : 0, marginLeft: isMobile ? 0 : 248, minHeight: "100vh", background: T.bg }}>

      {/* Desktop top bar */}
      {!isMobile && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 32px", background: T.surface, borderBottom: `1px solid ${T.border}`, position: "sticky", top: 0, zIndex: 40 }}>
          <div style={{ fontSize: 12.5, color: T.textMuted, display: "flex", alignItems: "center", gap: 6 }}>
            <Home size={14} color={T.textDim}/>
            <ChevronRight size={13} color={T.textDim}/>
            <span style={{ color: T.text, fontWeight: 600 }}>
              {(() => {
                const map = { main: "Tableau de bord", reservations: "Réservations", detail: "Détail réservation", resa_directe: "Réservation directe", menage: "Planning ménage", menage_avenir: "Ménages à venir", saisie: "Saisie ménage", achats: "Achats", facturation: "Pré-facturation", factures_menage: "Factures ménages", decomptes_proprio: "Décomptes propriétaires", avances_proprio: "Avances", decomptes_envoi: "Envoi des décomptes", reporting: "Reporting", admin: "Administration", logs: "Journaux", facture_fm: "Ma facturation", proprio: "Mes appartements", mes_decomptes: "Mes décomptes" };
                return map[view] || view;
              })()}
            </span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {autoSync.enabled && !isFemmeMenage && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, background: autoSyncStatus?.running ? T.brandLight : T.green.bg, color: autoSyncStatus?.running ? T.brandDark : T.green.fg, padding: "6px 12px", borderRadius: 999, fontSize: 12, fontWeight: 600, border: `1px solid ${autoSyncStatus?.running ? T.brand + "30" : T.green.fg + "30"}` }}>
                {autoSyncStatus?.running ? <Spinner size={12} color={T.brand}/> : <Circle size={7} fill={T.green.fg} stroke={T.green.fg}/>}
                <span>
                  {autoSyncStatus?.running ? `Sync ${autoSyncStatus.current}/${autoSyncStatus.total}` : autoSyncStatus?.nextIn != null ? `Sync dans ${autoSyncStatus.nextIn < 60 ? autoSyncStatus.nextIn + "s" : Math.round(autoSyncStatus.nextIn/60)+"min"}` : `Auto ${autoSync.intervalMin}min`}
                </span>
              </div>
            )}
            {(isAdmin || (role === "gestionnaire")) && (
              <button onClick={syncAll} disabled={syncing} title="Synchroniser tous les calendriers" style={{
                display: "inline-flex", alignItems: "center", gap: 7,
                padding: "8px 14px", borderRadius: T.radiusBtn,
                background: syncing ? T.borderSoft : T.brand,
                color: syncing ? T.textDim : "#fff",
                border: "none", cursor: syncing ? "default" : "pointer",
                fontSize: 13, fontWeight: 600,
                boxShadow: syncing ? "none" : "0 4px 12px rgba(184,92,42,0.22)",
                transition: "background .15s, transform .15s",
              }}
                onMouseEnter={e => { if (!syncing) e.currentTarget.style.background = T.brandHover; }}
                onMouseLeave={e => { if (!syncing) e.currentTarget.style.background = T.brand; }}>
                {syncing ? <Spinner size={13} color={T.textDim}/> : <RefreshCw size={14} strokeWidth={2.2}/>}
                {syncing ? "Synchronisation…" : "Synchroniser"}
              </button>
            )}
          </div>
        </div>
      )}

      {loading ? (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "calc(100vh - 64px)", gap: 10, color: T.textMuted }}>
          <Spinner size={20} /> <span>Chargement…</span>
        </div>
      ) : isFemmeMenage && view === "facture_fm" ? (
        <FacturationFemmeView staffList={staffList} staffName={currentUser.staff_name} calendars={calendars} showToast={showToast} />
      ) : isFemmeMenage && view === "menage_avenir" ? (
        /* Femme de ménage : planning en cards mobile */
        <MesMenagesMobileView reservations={reservations} calendars={calendars} staffName={currentUser.staff_name} showToast={showToast} onNavigate={setView} />
      ) : isFemmeMenage && view === "achats" ? (
        <AchatsView calendars={calendars} showToast={showToast} onNavigate={setView} isFemmeMenage={true} staffName={currentUser.staff_name} reservations={reservations} />
      ) : isFemmeMenage ? (
        /* Femme de ménage : saisie (vue par défaut) */
        <SaisieMenageView staffList={staffList} reservations={reservations} calendars={calendars} showToast={showToast} staffFilter={currentUser.staff_name} assignFemmeInit={assignFemmeGlobal} datesMenageInit={datesMenageGlobal} />
      ) : isProprietaire && view === "mes_decomptes" ? (
        <MesDecomptesView currentUser={currentUser} calendars={calendars} reservations={reservations} showToast={showToast} staffList={staffList} />
      ) : isProprietaire ? (
        /* Propriétaire : page dédiée */
        <ProprietaireView currentUser={currentUser} calendars={calendars} reservations={reservations} />
      ) : view === "main" ? (
        <MainView calendars={calendars} reservations={reservations} syncStatus={syncStatus} syncing={syncing} lastSync={lastSuccessLog?.finished_at} onSyncAll={syncAll} onSyncOne={syncOne} onOpenResa={openResa} />
      ) : view === "reservations" ? (
        <ReservationsView reservations={reservations} calendars={calendars} onOpen={openResa} />
      ) : view === "detail" ? (
        <ReservationFormView resa={selectedResa} calendars={calendars} onBack={() => setView("reservations")} />
      ) : view === "resa_directe" ? (
        <ResaDirecteView calendars={calendars} showToast={showToast} onRefresh={loadAll} />
      ) : view === "menage" ? (
        <>
          <PlanningMenageView staffList={staffList} reservations={reservations} calendars={calendars} assignFemmeInit={assignFemmeGlobal} onAssignChange={(id, val) => setAssignFemmeGlobal(prev => ({...prev, [id]: val}))} datesMenageInit={datesMenageGlobal} heuresMenageInit={heuresMenageGlobal} filterAvenir={false} />
          {isAdmin && <ImportExcelSection showToast={showToast} onRefresh={loadAll} />}
        </>
      ) : view === "menage_avenir" ? (
        <PlanningMenageView staffList={staffList} reservations={reservations} calendars={calendars} assignFemmeInit={assignFemmeGlobal} onAssignChange={(id, val) => setAssignFemmeGlobal(prev => ({...prev, [id]: val}))} datesMenageInit={datesMenageGlobal} heuresMenageInit={heuresMenageGlobal} filterAvenir={true} />
      ) : view === "saisie" ? (
        <SaisieMenageView staffList={staffList} reservations={reservations} calendars={calendars} showToast={showToast} assignFemmeInit={assignFemmeGlobal} datesMenageInit={datesMenageGlobal} />
      ) : view === "facturation" ? (
        <PreFacturationView staffList={staffList} calendars={calendars} />
      ) : view === "decomptes_proprio" ? (
        <DecomptesProprioView staffList={staffList} calendars={calendars} reservations={reservations} showToast={showToast} />
      ) : view === "avances_proprio" ? (
        <AvancesProprioView calendars={calendars} showToast={showToast} />
      ) : view === "reporting" ? (
        <ReportingView calendars={calendars} reservations={reservations} />
      ) : view === "factures_menage" ? (
        <FacturesMenageAdminView showToast={showToast} staffList={staffList} />
      ) : view === "decomptes_envoi" ? (
        <DecomptesEnvoiView calendars={calendars} reservations={reservations} showToast={showToast} />
      ) : view === "achats" && (isAdmin || isGestionnaire) ? (
        <AchatsView calendars={calendars} showToast={showToast} />
      ) : view === "admin" && isAdmin ? (
        <AdminView calendars={calendars} reservations={reservations} onRefresh={loadAll} showToast={showToast} autoSync={autoSync} onSaveAutoSync={saveAutoSync} autoSyncStatus={autoSyncStatus} onSyncNow={() => runSequentialSync(calendarsRef.current)} onSyncOne={syncOne} />
      ) : view === "logs" ? (
        <LogsView logs={logs} calendars={calendars} />
      ) : (
        <div style={{ padding: 60, textAlign: "center", color: "#94a3b8" }}>
          <div style={{ fontSize: 48, marginBottom: 16 }}><Lock size="1em" /></div>
          <p style={{ fontSize: 16 }}>Accès non autorisé</p>
        </div>
      )}
      </div>

      {/* ── Bouton flottant global "Haut de page" ── */}
      {showScrollTop && (
        <button
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          style={{
            position: "fixed", bottom: isMobile ? 80 : 32, right: isMobile ? 16 : 32, zIndex: 900,
            width: 48, height: 48, borderRadius: "50%",
            background: "#5B5FE9",
            color: "#fff", border: "none", cursor: "pointer",
            boxShadow: "0 4px 16px rgba(184,92,42,0.25)",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 20, fontWeight: 500,
            transition: "transform 0.2s, box-shadow 0.2s",
          }}
          onMouseEnter={e => { e.currentTarget.style.transform = "scale(1.1)"; e.currentTarget.style.boxShadow = "0 6px 24px rgba(217,119,6,0.5)"; }}
          onMouseLeave={e => { e.currentTarget.style.transform = "scale(1)"; e.currentTarget.style.boxShadow = "0 4px 16px rgba(184,92,42,0.25)"; }}
          title="Remonter en haut de page"
        >
          ↑
        </button>
      )}

      {monCompteOpen && (
        <MonCompteModal currentUser={currentUser} onClose={() => setMonCompteOpen(false)} showToast={showToast} onUpdate={(u) => { setCurrentUser(u); localStorage.setItem("synclean_user", JSON.stringify(u)); }} />
      )}

      {toast && <Toast {...toast} onClose={() => setToast(null)} />}
    </div>
  );
}

// ─── Modale Mon Compte ───────────────────────────────────────────────────────
function MonCompteModal({ currentUser, onClose, showToast, onUpdate }) {
  const [email, setEmail] = useState(currentUser?.email || "");
  const [currentPwd, setCurrentPwd] = useState("");
  const [newPwd, setNewPwd] = useState("");
  const [confirmPwd, setConfirmPwd] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState("email"); // 'email' ou 'password'

  const saveEmail = async () => {
    if (!email.trim()) { showToast("Email requis", "error"); return; }
    setSaving(true);
    try {
      const updated = await api.patch(`/users/${currentUser.user_id || currentUser.id}/account`, { email: email.trim() });
      onUpdate({ ...currentUser, email: email.trim() });
      showToast("Email mis à jour", "success");
      onClose();
    } catch (e) {
      showToast(e.message || "Erreur", "error");
    } finally { setSaving(false); }
  };

  const savePassword = async () => {
    if (!currentPwd) { showToast("Mot de passe actuel requis", "error"); return; }
    if (!newPwd || newPwd.length < 6) { showToast("Nouveau mot de passe : minimum 6 caractères", "error"); return; }
    if (newPwd !== confirmPwd) { showToast("Les mots de passe ne correspondent pas", "error"); return; }
    setSaving(true);
    try {
      await api.patch(`/users/${currentUser.user_id || currentUser.id}/account`, { current_password: currentPwd, new_password: newPwd });
      showToast("Mot de passe mis à jour", "success");
      setCurrentPwd(""); setNewPwd(""); setConfirmPwd("");
      onClose();
    } catch (e) {
      showToast(e.message || "Erreur", "error");
    } finally { setSaving(false); }
  };

  const lbl = { display: "block", fontSize: 11, fontWeight: 600, color: "#64748b", marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.07em" };
  const inp = { width: "100%", padding: "10px 14px", borderRadius: 9, border: "0.5px solid #e8e8e8", background: "#f8fafc", fontSize: 14, outline: "none", boxSizing: "border-box" };

  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 2000, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div onClick={e => e.stopPropagation()} style={{ background: "#fff", borderRadius: 14, width: "100%", maxWidth: 460, maxHeight: "90vh", overflow: "auto", boxShadow: "0 16px 48px rgba(0,0,0,0.15)" }}>
        {/* Header */}
        <div style={{ padding: "18px 24px", background: "linear-gradient(135deg, #5B5FE9, #3730A3)", display: "flex", alignItems: "center", justifyContent: "space-between", color: "#fff" }}>
          <div>
            <h3 style={{ fontSize: 17, fontWeight: 500 }}><User size="1em" /> Mon compte</h3>
            <p style={{ fontSize: 12, color: "rgba(255,255,255,0.8)", marginTop: 2 }}>{currentUser?.username}</p>
          </div>
          <button onClick={onClose} style={{ background: "rgba(255,255,255,0.2)", border: "none", borderRadius: 8, cursor: "pointer", width: 32, height: 32, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18, color: "#fff" }}><X size="1em" /></button>
        </div>

        {/* Tabs */}
        <div style={{ display: "flex", borderBottom: "1px solid #f1f5f9" }}>
          {[["email", "Email"], ["password", "Mot de passe"]].map(([key, label]) => (
            <button key={key} onClick={() => setTab(key)}
              style={{ flex: 1, padding: "12px 16px", border: "none", background: tab === key ? "#fff" : "#f8fafc", color: tab === key ? "#5B5FE9" : "#64748b", fontSize: 13, fontWeight: 500, cursor: "pointer", borderBottom: tab === key ? "2px solid #5B5FE9" : "2px solid transparent" }}>
              {label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div style={{ padding: 24 }}>
          {tab === "email" ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div>
                <label style={lbl}>Adresse email</label>
                <input type="email" value={email} onChange={e => setEmail(e.target.value)}
                  placeholder="exemple@domaine.fr" style={inp} />
              </div>
              <button onClick={saveEmail} disabled={saving}
                style={{ padding: "12px", borderRadius: 10, border: "none", cursor: saving ? "not-allowed" : "pointer", background: saving ? "#e2e8f0" : "#5B5FE9", color: "#fff", fontWeight: 600, fontSize: 14, marginTop: 8 }}>
                {saving ? "Enregistrement…" : "Enregistrer l'email"}
              </button>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {(() => {
                const EyeIcon = ({ shown }) => shown ? (
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none"><path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19m-6.72-1.07a3 3 0 11-4.24-4.24" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/><line x1="1" y1="1" x2="23" y2="23" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
                ) : (
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/><circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="2"/></svg>
                );
                const eyeBtn = { position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "#94a3b8", display: "flex", alignItems: "center", padding: 0 };
                const pwdInp = { ...inp, paddingRight: 44 };
                return (
                  <>
                    <div>
                      <label style={lbl}>Mot de passe actuel</label>
                      <div style={{ position: "relative" }}>
                        <input type={showCurrent ? "text" : "password"} value={currentPwd} onChange={e => setCurrentPwd(e.target.value)}
                          autoComplete="current-password" style={pwdInp} />
                        <button type="button" onClick={() => setShowCurrent(v => !v)} style={eyeBtn}><EyeIcon shown={showCurrent} /></button>
                      </div>
                    </div>
                    <div>
                      <label style={lbl}>Nouveau mot de passe</label>
                      <div style={{ position: "relative" }}>
                        <input type={showNew ? "text" : "password"} value={newPwd} onChange={e => setNewPwd(e.target.value)}
                          autoComplete="new-password" placeholder="Minimum 6 caractères" style={pwdInp} />
                        <button type="button" onClick={() => setShowNew(v => !v)} style={eyeBtn}><EyeIcon shown={showNew} /></button>
                      </div>
                    </div>
                    <div>
                      <label style={lbl}>Confirmer le nouveau mot de passe</label>
                      <div style={{ position: "relative" }}>
                        <input type={showConfirm ? "text" : "password"} value={confirmPwd} onChange={e => setConfirmPwd(e.target.value)}
                          autoComplete="new-password" style={pwdInp} />
                        <button type="button" onClick={() => setShowConfirm(v => !v)} style={eyeBtn}><EyeIcon shown={showConfirm} /></button>
                      </div>
                      {newPwd && confirmPwd && newPwd !== confirmPwd && (
                        <div style={{ fontSize: 11, color: "#dc2626", marginTop: 4 }}><AlertTriangle size="1em" /> Les mots de passe ne correspondent pas</div>
                      )}
                    </div>
                  </>
                );
              })()}
              <button onClick={savePassword} disabled={saving}
                style={{ padding: "12px", borderRadius: 10, border: "none", cursor: saving ? "not-allowed" : "pointer", background: saving ? "#e2e8f0" : "#5B5FE9", color: "#fff", fontWeight: 600, fontSize: 14, marginTop: 8 }}>
                {saving ? "Enregistrement…" : "Changer le mot de passe"}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Tableau de bord ──────────────────────────────────────────────────────────

function MainView({ calendars, reservations, syncStatus, syncing, lastSync, onSyncAll, onSyncOne, onOpenResa }) {
  const activeWithUrl = calendars.filter(c => c.active && c.ical_url);
  const bookingResas = reservations.filter(r => calendars.find(c => c.id === r.calendar_id)?.platform === "booking");
  const airbnbResas  = reservations.filter(r => calendars.find(c => c.id === r.calendar_id)?.platform === "airbnb");

  const directResas  = reservations.filter(r => calendars.find(c => c.id === r.calendar_id)?.platform === "direct");
  const uniqueLogements = [...new Set(calendars.filter(c => c.active).map(c => c.name))].length;
  const today = new Date().toISOString().slice(0,10).replace(/-/g, "");
  const upcomingResas = reservations.filter(r => r.start_date && r.start_date >= today).length;

  return (
    <main style={{ padding: "28px 32px 60px", maxWidth: 1280, margin: "0 auto" }}>
      <PageHeader
        title="Tableau de bord"
        subtitle={lastSync ? `Vue d'ensemble · Dernière sync ${timeAgo(lastSync)}` : "Vue d'ensemble · Aucune synchronisation effectuée"}
      />

      {/* KPI cards row */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14, marginBottom: 20 }}>
        <KPICard icon={<Building2/>}    color="purple" label="Logements"     value={uniqueLogements} sublabel={`${activeWithUrl.length} calendriers actifs`} />
        <KPICard icon={<ClipboardList/>} color="blue"   label="Réservations"  value={reservations.length} sublabel="Toutes plateformes confondues" />
        <KPICard icon={<Calendar/>}     color="orange" label="À venir"       value={upcomingResas} sublabel="Réservations futures" />
        <KPICard icon={<RefreshCw/>}    color="green"  label="Calendriers OK" value={`${Object.values(syncStatus).filter(s=>s==="success").length}/${activeWithUrl.length}`} sublabel="Dernière synchronisation" />
      </div>

      {/* Hero gradient + side card */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1.6fr", gap: 14, marginBottom: 28 }}>
        <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusBig, boxShadow: T.shadowCard, padding: "26px 28px", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", textAlign: "center" }}>
          <div style={{ width: 56, height: 56, borderRadius: 14, background: T.brandLight, color: T.brand, display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 12 }}>
            <Wallet size={28} strokeWidth={2}/>
          </div>
          <div style={{ fontSize: 11, fontWeight: 700, color: T.textMuted, textTransform: "uppercase", letterSpacing: ".1em" }}>Total réservations</div>
          <div style={{ fontSize: 38, fontWeight: 800, color: T.brand, marginTop: 6, letterSpacing: "-0.02em" }}>{reservations.length}</div>
          <div style={{ fontSize: 12, color: T.textDim, marginTop: 4 }}>{bookingResas.length} Booking · {airbnbResas.length} Airbnb · {directResas.length} Directes</div>
        </div>
        <GradientStatCard
          label="Plateformes · Vue d'ensemble"
          value={`${reservations.length}`}
          sublabel="Réservations agrégées sur tous les calendriers connectés"
          icon={<BarChart3/>}
          stats={[
            { label: "Booking", value: bookingResas.length },
            { label: "Airbnb",  value: airbnbResas.length },
            { label: "Directes", value: directResas.length },
          ]}
        />
      </div>

      {activeWithUrl.length === 0 && (
        <div style={{ background: T.surface, border: `1px dashed ${T.border}`, borderRadius: T.radius, padding: 40, textAlign: "center", color: T.textMuted, marginBottom: 28 }}>
          <div style={{ display: "inline-flex", width: 56, height: 56, borderRadius: 14, background: T.brandLight, color: T.brand, alignItems: "center", justifyContent: "center", marginBottom: 12 }}><Calendar size={26}/></div>
          <p style={{ fontSize: 14 }}>Aucun calendrier configuré. Allez dans <strong style={{ color: T.brand }}>Administration</strong>.</p>
        </div>
      )}

      {/* Calendars list */}
      <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radius, boxShadow: T.shadowCard, padding: "18px 22px 22px", marginBottom: 28 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
          <div style={{ width: 32, height: 32, borderRadius: 8, background: T.brandLight, color: T.brand, display: "flex", alignItems: "center", justifyContent: "center" }}><Building2 size={16}/></div>
          <h2 style={{ fontSize: 17, fontWeight: 700, color: T.text, margin: 0 }}>{calendars.length} calendrier{calendars.length > 1 ? "s" : ""}</h2>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 12 }}>
          {calendars.map(cal => {
            const status = syncStatus[cal.id] || "idle";
            const resaCount = reservations.filter(r => r.calendar_id === cal.id).length;
            const isBook = cal.platform === "booking";
            const isDirect = cal.platform === "direct";
            const platformChip = isBook ? T.blue : isDirect ? T.green : T.red;
            return (
              <div key={cal.id} style={{ background: T.bg, border: `1px solid ${T.border}`, borderRadius: T.radius, padding: 14, display: "flex", flexDirection: "column", gap: 11, transition: "transform .15s, box-shadow .15s" }}
                onMouseEnter={e => { e.currentTarget.style.transform = "translateY(-2px)"; e.currentTarget.style.boxShadow = T.shadowHover; }}
                onMouseLeave={e => { e.currentTarget.style.transform = "none"; e.currentTarget.style.boxShadow = "none"; }}>
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                    <div style={{ width: 36, height: 36, borderRadius: 9, background: platformChip.bg, color: platformChip.fg, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      {isBook ? <Building2 size={17}/> : isDirect ? <PenLine size={17}/> : <House size={17}/>}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 14, color: T.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{cal.name}</div>
                      <span style={{ fontSize: 10, background: platformChip.bg, color: platformChip.fg, padding: "1px 7px", borderRadius: 999, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".05em", display: "inline-block", marginTop: 3 }}>{isBook ? "Booking" : isDirect ? "Directe" : "Airbnb"}</span>
                    </div>
                  </div>
                  <Pill status={cal.ical_url ? status : "idle"} />
                </div>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 4 }}>
                  <span style={{ fontSize: 12, color: T.textMuted, fontWeight: 600 }}>
                    {resaCount} réservation{resaCount > 1 ? "s" : ""}
                  </span>
                  {cal.ical_url && (
                    <button onClick={() => onSyncOne(cal)} disabled={status === "running"} style={{ padding: "5px 11px", borderRadius: 7, border: `1px solid ${T.brand}40`, cursor: status === "running" ? "default" : "pointer", background: status === "running" ? T.borderSoft : T.brandLight, color: T.brand, fontWeight: 600, fontSize: 11.5, display: "flex", alignItems: "center", gap: 5 }}>
                      {status === "running" ? <Spinner size={11} color={T.brand} /> : <RefreshCw size={11} strokeWidth={2.4}/>}
                      {status === "running" ? "Sync…" : "Sync"}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {reservations.length > 0 && (
        <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radius, boxShadow: T.shadowCard, overflow: "hidden" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "16px 22px", borderBottom: `1px solid ${T.borderSoft}` }}>
            <div style={{ width: 32, height: 32, borderRadius: 8, background: T.blue.bg, color: T.blue.fg, display: "flex", alignItems: "center", justifyContent: "center" }}><Clock size={16}/></div>
            <h2 style={{ fontSize: 17, fontWeight: 700, color: T.text, margin: 0 }}>Réservations récentes</h2>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr" }}>
            {[["Booking.com", T.blue, bookingResas],["Airbnb", T.red, airbnbResas]].map(([title,col,resas]) => (
              <div key={title} style={{ borderRight: title === "Booking.com" ? `1px solid ${T.borderSoft}` : "none" }}>
                <div style={{ padding: "12px 22px 8px", display: "flex", alignItems: "center", gap: 8 }}>
                  <Circle size={9} fill={col.fg} stroke={col.fg}/>
                  <span style={{ fontWeight: 600, fontSize: 13, color: T.text }}>{title}</span>
                  <span style={{ marginLeft: "auto", fontSize: 11, color: T.textMuted, fontWeight: 600 }}>{resas.length} résa</span>
                </div>
                {resas.slice(0,5).map((r, i) => (
                  <div key={r.id} onClick={() => onOpenResa(r)} style={{ padding: "11px 22px", borderTop: `1px solid ${T.borderSoft}`, display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer", transition: "background .15s" }}
                    onMouseEnter={e => e.currentTarget.style.background = T.borderSoft}
                    onMouseLeave={e => e.currentTarget.style.background = "transparent"}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: T.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.summary || "Réservation"}</div>
                      <div style={{ fontSize: 11, color: T.textMuted, marginTop: 2 }}>{formatDate(r.start_date)} → {formatDate(r.end_date)}</div>
                    </div>
                    <ChevronRight size={14} color={T.textDim}/>
                  </div>
                ))}
                {!resas.length && <div style={{ padding: "20px 22px", fontSize: 12, color: T.textDim, fontStyle: "italic" }}>Aucune réservation</div>}
              </div>
            ))}
          </div>
        </div>
      )}
    </main>
  );
}

// ─── Liste des réservations (tableau) ────────────────────────────────────────


// ─── Réservation Directe ─────────────────────────────────────────────────────

function ResaDirecteView({ calendars, showToast, onRefresh }) {
  const emptyPrestation = { type: "Lit bébé", montant: "", quantite: "1" };
  const empty = {
    calendar_id: "", summary: "", start_date: "", end_date: "", description: "",
    montant_location: "", billing_type: "nuitee", billing_montant: "", billing_quantite: ""
  };
  const [form, setForm]           = useState(empty);
  const [prestations, setPrestations] = useState([]);
  const [saving, setSaving]       = useState(false);
  const [resas, setResas]         = useState([]);
  const [allResas, setAllResas]   = useState([]);
  const [loadingList, setLoadingList] = useState(true);
  const [deleting, setDeleting]   = useState({});
  const [conflicts, setConflicts] = useState([]);
  const [showCalModal, setShowCalModal] = useState(false);
  const [calMonth, setCalMonth]   = useState(() => { const n = new Date(); return { year: n.getFullYear(), month: n.getMonth() }; });

  const activeCalendars = calendars.filter(c => c.active);

  const load = async () => {
    setLoadingList(true);
    try {
      const all = await api.get("/reservations") || [];
      setAllResas(all);
      // Filtre les réservations directes : uid commence par DIRECT-
      const directs = all.filter(r => r.uid && r.uid.startsWith("DIRECT-"));
      console.log("[ResaDirecte] total:", all.length, "directes:", directs.length, directs.map(r => r.uid));
      setResas(directs);
    } catch (e) {
      console.error("Erreur chargement réservations directes:", e);
    }
    setLoadingList(false);
  };

  useEffect(() => { load(); }, []);

  const nights = form.start_date && form.end_date
    ? Math.max(0, Math.round((new Date(form.end_date) - new Date(form.start_date)) / 86400000))
    : 0;

  // Auto-remplir la quantité selon le type de facturation
  useEffect(() => {
    if (!form.start_date || !form.end_date) return;
    if (form.billing_type === "forfait") return; // forfait : pas de calcul auto
    const start = new Date(form.start_date);
    const end   = new Date(form.end_date);
    const n = Math.max(0, Math.round((end - start) / 86400000));

    let qty = "";
    if (form.billing_type === "nuitee") {
      qty = String(n);
    } else if (form.billing_type === "semaine") {
      qty = (n / 7).toFixed(1);
    } else if (form.billing_type === "mois") {
      // Calcul calendaire : mois complets + jours restants / jours du mois partiel
      let fullMonths = (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth());
      const dayStart = start.getDate();
      const dayEnd   = end.getDate();
      let fraction = 0;
      if (dayEnd >= dayStart) {
        fraction = (dayEnd - dayStart) / new Date(end.getFullYear(), end.getMonth() + 1, 0).getDate();
      } else {
        fullMonths -= 1;
        const prevMonth = new Date(end.getFullYear(), end.getMonth(), 0); // dernier jour du mois précédent
        const daysInPrevMonth = prevMonth.getDate();
        fraction = (daysInPrevMonth - dayStart + dayEnd) / daysInPrevMonth;
      }
      qty = (fullMonths + fraction).toFixed(1);
    }
    setForm(p => ({ ...p, billing_quantite: qty }));
  }, [form.start_date, form.end_date, form.billing_type]);

  // Calcul du total facturation
  const billingTotal = (() => {
    const m = parseFloat(form.billing_montant) || 0;
    if (form.billing_type === "forfait") return m;
    const q = parseFloat(form.billing_quantite) || 0;
    return m * q;
  })();

  const prestationsTotal = prestations.reduce((s, p) => {
    return s + (parseFloat(p.montant) || 0) * (parseFloat(p.quantite) || 0);
  }, 0);

  const grandTotal = billingTotal + prestationsTotal;

  // Détecte les chevauchements en temps réel (Booking, Airbnb, ET directes)
  useEffect(() => {
    if (!form.calendar_id || !form.start_date || !form.end_date || form.start_date >= form.end_date) {
      setConflicts([]); return;
    }
    const calId = parseInt(form.calendar_id);
    const newStart = new Date(form.start_date);
    const newEnd   = new Date(form.end_date);
    const found = allResas.filter(r => {
      if (parseInt(r.calendar_id) !== calId) return false;
      if (r.resa_status === "cancelled") return false;
      const rs = toHtmlDate(r.start_date);
      const re = toHtmlDate(r.end_date);
      if (!rs || !re) return false;
      const rStart = new Date(rs);
      const rEnd   = new Date(re);
      return rStart < newEnd && rEnd > newStart;
    });
    setConflicts(found);
  }, [form.calendar_id, form.start_date, form.end_date, allResas]);

  const conflictCal = form.calendar_id ? calendars.find(c => c.id === parseInt(form.calendar_id)) : null;

  // Mini calendrier modal pour visualiser les conflits
  const CalendarModal = () => {
    if (!conflictCal) return null;
    const { year, month } = calMonth;
    const firstDay = new Date(year, month, 1).getDay(); // 0=dim
    const startOffset = (firstDay + 6) % 7; // lundi=0
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const monthResas = allResas.filter(r => parseInt(r.calendar_id) === parseInt(form.calendar_id) && r.resa_status !== "cancelled");
    const COLORS = ["#2d5fa6","#1e7a6e","#7c3aed","#3730A3","#0891b2","#be185d","#166534"];
    const monthNames = ["Janvier","Février","Mars","Avril","Mai","Juin","Juillet","Août","Septembre","Octobre","Novembre","Décembre"];

    const dayResas = {};
    monthResas.forEach((r, ri) => {
      if (!r.start_date || !r.end_date) return;
      const s = new Date(toHtmlDate(r.start_date) + "T12:00:00");
      const e = new Date(toHtmlDate(r.end_date)   + "T12:00:00");
      for (let d = 1; d <= daysInMonth; d++) {
        const cur = new Date(year, month, d);
        if (cur >= s && cur < e) {
          if (!dayResas[d]) dayResas[d] = [];
          dayResas[d].push({ r, color: COLORS[ri % COLORS.length] });
        }
      }
    });

    // Highlight the new resa dates too
    const newStart = form.start_date ? new Date(form.start_date) : null;
    const newEnd   = form.end_date   ? new Date(form.end_date)   : null;

    const cells = [];
    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);

    return (
      <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center" }}
        onClick={() => setShowCalModal(false)}>
        <div style={{ background: "#fff", borderRadius: 12, padding: 24, width: 560, boxShadow: "0 20px 60px rgba(0,0,0,0.25)", maxHeight: "90vh", overflowY: "auto" }}
          onClick={e => e.stopPropagation()}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
            <button onClick={() => setCalMonth(p => { const d = new Date(p.year, p.month - 1); return { year: d.getFullYear(), month: d.getMonth() }; })} style={{ border: "0.5px solid #e8e8e8", background: "#f8fafc", borderRadius: 8, width: 32, height: 32, cursor: "pointer", fontSize: 16 }}>‹</button>
            <h3 style={{ fontSize: 16, fontWeight: 500 }}>{conflictCal.name} — {monthNames[month]} {year}</h3>
            <button onClick={() => setCalMonth(p => { const d = new Date(p.year, p.month + 1); return { year: d.getFullYear(), month: d.getMonth() }; })} style={{ border: "0.5px solid #e8e8e8", background: "#f8fafc", borderRadius: 8, width: 32, height: 32, cursor: "pointer", fontSize: 16 }}>›</button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 2, marginBottom: 8 }}>
            {["L","M","M","J","V","S","D"].map((d,i) => <div key={i} style={{ textAlign: "center", fontSize: 11, fontWeight: 500, color: "#94a3b8", padding: "4px 0" }}>{d}</div>)}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 2 }}>
            {cells.map((d, i) => {
              if (!d) return <div key={i} />;
              const cur = new Date(year, month, d);
              const isNew = newStart && newEnd && cur >= newStart && cur < newEnd;
              const dayR = dayResas[d] || [];
              const today = new Date(); const isToday = cur.toDateString() === today.toDateString();
              return (
                <div key={i} style={{ minHeight: 52, background: isNew ? "#fef9c3" : isToday ? "#eff6ff" : "#f8fafc", border: isNew ? "1.5px solid #FFB99F" : "1px solid #e2e8f0", borderRadius: 6, padding: "3px 4px", position: "relative" }}>
                  <div style={{ fontSize: 11, fontWeight: isToday ? 700 : 400, color: isToday ? "#2d5fa6" : "#64748b", marginBottom: 2 }}>{d}</div>
                  {dayR.slice(0,2).map((item, j) => (
                    <div key={j} style={{ background: item.color, borderRadius: 3, height: 5, marginBottom: 1, opacity: 0.85 }} title={item.r.summary || ""} />
                  ))}
                  {isNew && <div style={{ background: "#f59e0b", borderRadius: 3, height: 5, marginBottom: 1, opacity: 0.9 }} title="Nouvelle réservation" />}
                </div>
              );
            })}
          </div>
          {/* Légende */}
          <div style={{ marginTop: 14, borderTop: "1px solid #f1f5f9", paddingTop: 12, display: "flex", flexWrap: "wrap", gap: 8 }}>
            {monthResas.filter((r,ri,arr) => arr.findIndex(x => x.id === r.id) === ri).map((r,ri) => (
              <span key={r.id} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: "#64748b" }}>
                <span style={{ width: 10, height: 10, borderRadius: 2, background: COLORS[ri % COLORS.length], display: "inline-block" }}/>
                {r.summary || r.uid?.slice(0,12)}
              </span>
            ))}
            {newStart && newEnd && <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: "#5B5FE9", fontWeight: 500 }}>
              <span style={{ width: 10, height: 10, borderRadius: 2, background: "#f59e0b", display: "inline-block" }}/>
              Nouvelle réservation
            </span>}
          </div>
          <button onClick={() => setShowCalModal(false)} style={{ marginTop: 16, width: "100%", padding: "9px", borderRadius: 8, border: "0.5px solid #e8e8e8", background: "#f8fafc", color: "#64748b", cursor: "pointer", fontSize: 13 }}>Fermer</button>
        </div>
      </div>
    );
  };

  const handleSave = async () => {
    if (!form.calendar_id) return showToast("Choisissez un logement", "error");
    if (!form.summary.trim()) return showToast("Le nom du client est requis", "error");
    if (!form.start_date || !form.end_date) return showToast("Les dates sont requises", "error");
    if (form.start_date >= form.end_date) return showToast("La date de départ doit être après l'arrivée", "error");
    if (conflicts.length > 0) return showToast("Impossible d'enregistrer : des dates se chevauchent", "error");
    setSaving(true);
    try {
      const uid = "DIRECT-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7).toUpperCase();
      console.log("[ResaDirecte] saving with uid:", uid);
      const computedMontant = grandTotal > 0 ? String(grandTotal.toFixed(2)) : (form.montant_location || null);
      const saveResp = await api.post("/reservations/direct", {
        calendar_id: parseInt(form.calendar_id),
        uid,
        summary: form.summary.trim(),
        start_date: form.start_date,
        end_date: form.end_date,
        description: form.description.trim(),
        montant_location: computedMontant,
        resa_status: "active",
        billing_type: form.billing_type || null,
        billing_montant: form.billing_montant || null,
        billing_quantite: form.billing_quantite || null,
        prestations: prestations.length > 0 ? prestations : null,
      });
      console.log("[ResaDirecte] saved:", saveResp);
      showToast("Réservation directe enregistrée", "success");
      setForm(empty);
      setPrestations([]);
      setConflicts([]);
      // Reload with small delay to ensure DB committed
      setTimeout(() => { load(); onRefresh(); }, 300);
    } catch (e) {
      console.error("[ResaDirecte] save error:", e?.response?.status, e?.response?.data, e);
      showToast("Erreur: " + (e?.response?.data?.detail || e?.message || "inconnue"), "error");
    }
    setSaving(false);
  };

  const [closing, setClosing] = useState({});
  // Modal de modification des prestations (uniquement résas en cours)
  const [editingResa, setEditingResa] = useState(null);
  const [editForm, setEditForm] = useState({ billing_type: "forfait", billing_montant: "", billing_quantite: "1" });
  const [editPrestations, setEditPrestations] = useState([]);
  const [editSaving, setEditSaving] = useState(false);
  const [editReadOnly, setEditReadOnly] = useState(false);

  const openEditModal = (r) => {
    setEditReadOnly(false);
    setEditingResa(r);
    setEditForm({
      billing_type:     r.billing_type     || "forfait",
      billing_montant:  r.billing_montant  || (r.montant_location ? String(r.montant_location) : ""),
      billing_quantite: r.billing_quantite || "1",
    });
    setEditPrestations(Array.isArray(r.prestations) ? r.prestations : []);
  };

  const openViewModal = (r) => {
    setEditReadOnly(true);
    setEditingResa(r);
    setEditForm({
      billing_type:     r.billing_type     || "forfait",
      billing_montant:  r.billing_montant  || (r.montant_location ? String(r.montant_location) : ""),
      billing_quantite: r.billing_quantite || "1",
    });
    setEditPrestations(Array.isArray(r.prestations) ? r.prestations : []);
  };

  const closeEditModal = () => {
    setEditingResa(null);
    setEditPrestations([]);
    setEditReadOnly(false);
  };

  const editBillingTotal = (() => {
    const m = parseFloat(editForm.billing_montant) || 0;
    const q = parseFloat(editForm.billing_quantite) || 0;
    return m * q;
  })();
  const editPrestationsTotal = editPrestations.reduce((s, p) => s + (parseFloat(p.montant) || 0) * (parseFloat(p.quantite) || 0), 0);
  const editGrandTotal = editBillingTotal + editPrestationsTotal;

  const handleSaveEdit = async () => {
    if (!editingResa) return;
    if (editGrandTotal <= 0) return showToast("Le total doit être supérieur à 0", "error");
    setEditSaving(true);
    try {
      await api.patch(`/reservations/${editingResa.id}/prestations`, {
        prestations: editPrestations,
        montant_location: String(editGrandTotal.toFixed(2)),
      });
      showToast("Prestations mises à jour", "success");
      closeEditModal();
      load(); onRefresh();
    } catch (e) {
      showToast("Erreur : " + (e?.message || "inconnue"), "error");
    }
    setEditSaving(false);
  };

  const handleClose = async (id) => {
    if (!confirm("Clôturer cette réservation ? Elle sera verrouillée et ne pourra plus être modifiée.")) return;
    setClosing(p => ({ ...p, [id]: true }));
    try {
      await api.patch(`/reservations/${id}/close`, {});
      showToast("Réservation clôturée", "success");
      load(); onRefresh();
    } catch (e) {
      showToast("Erreur clôture : " + (e?.message || "inconnue"), "error");
    }
    setClosing(p => ({ ...p, [id]: false }));
  };

  const [confirmDel, setConfirmDel] = useState(null);  // résa à supprimer (modal)
  const [searchResas, setSearchResas] = useState("");  // recherche dans la liste
  const handleDelete = async (id) => {
    setDeleting(p => ({ ...p, [id]: true }));
    try {
      await api.delete("/reservations/" + id);
      showToast("Réservation supprimée", "success");
      load(); onRefresh();
    } catch { showToast("Erreur suppression", "error"); }
    setDeleting(p => ({ ...p, [id]: false }));
    setConfirmDel(null);
  };

  const inp = (extra = {}) => ({ width: "100%", padding: "10px 14px", borderRadius: 8, border: "0.5px solid #e8e8e8", background: "#f8fafc", color: "#1e293b", fontSize: 13, outline: "none", boxSizing: "border-box", ...extra });

  return (
    <main style={{ padding: "40px", maxWidth: 1100, margin: "0 auto" }}>
      <div style={{ marginBottom: 32 }}>
        <h1 style={{ fontFamily: "\'Playfair Display\', serif", fontSize: 22, fontWeight: 500, color: "#1a1a1a" }}><PenLine size="1em" /> Réservation directe</h1>
        <p style={{ marginTop: 6, fontSize: 13, color: "#9a9a9a" }}>Saisie manuelle — réservation hors Airbnb / Booking</p>
      </div>

      {/* Formulaire */}
      <div style={{ background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, padding: "28px 32px", boxShadow: "none", marginBottom: 32 }}>
        <h2 style={{ fontSize: 16, fontWeight: 500, color: "#0f172a", marginBottom: 20 }}>Nouvelle réservation</h2>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>

          {/* Logement */}
          <div style={{ gridColumn: "1 / -1" }}>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "#64748b", marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.05em" }}><Home size="1em" /> Logement *</label>
            <select value={form.calendar_id} onChange={e => setForm(p => ({ ...p, calendar_id: e.target.value }))} style={inp()}>
              <option value="">— Choisir un logement —</option>
              {activeCalendars.map(c => (
                <option key={c.id} value={c.id}>{c.name} ({c.platform})</option>
              ))}
            </select>
          </div>

          {/* Nom client */}
          <div style={{ gridColumn: "1 / -1" }}>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "#64748b", marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.05em" }}><User size="1em" /> Nom du client / Résumé *</label>
            <input value={form.summary} onChange={e => setForm(p => ({ ...p, summary: e.target.value }))} placeholder="Ex: Jean Dupont — Réservation directe" style={inp()} />
          </div>

          {/* Arrivée */}
          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "#64748b", marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.05em" }}><Calendar size="1em" /> Arrivée *</label>
            <input type="date" value={form.start_date} onChange={e => setForm(p => ({ ...p, start_date: e.target.value }))} style={inp()} />
          </div>

          {/* Départ */}
          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "#64748b", marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.05em" }}><Calendar size="1em" /> Départ *</label>
            <input type="date" value={form.end_date} onChange={e => setForm(p => ({ ...p, end_date: e.target.value }))} style={inp()} />
            {nights > 0 && <p style={{ marginTop: 5, fontSize: 12, color: "#5B5FE9", fontWeight: 600 }}><Moon size="1em" /> {nights} nuit{nights > 1 ? "s" : ""}</p>}
          </div>

          {/* ── Alerte conflit (entre dates et montant) ── */}
          {conflicts.length > 0 && (
            <div style={{ gridColumn: "1 / -1", background: "#fff1f2", border: "1.5px solid #fca5a5", borderRadius: 10, padding: "14px 18px" }}>
              <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                <span style={{ fontSize: 20, flexShrink: 0 }}><AlertTriangle size="1em" /></span>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 500, color: "#b91c1c", fontSize: 13, marginBottom: 6 }}>
                    Ce logement est déjà réservé sur ces dates
                  </div>
                  {conflicts.map(r => (
                    <div key={r.id} style={{ fontSize: 12, color: "#64748b", marginBottom: 3, display: "flex", alignItems: "center", gap: 6 }}>
                      <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#ef4444", display: "inline-block", flexShrink: 0 }}/>
                      <strong>{r.summary || "Réservation"}</strong>
                      <span style={{ fontFamily: "monospace" }}>{formatDate(r.start_date)} → {formatDate(r.end_date)}</span>
                      {r.uid && !r.uid.startsWith("DIRECT-") && <span style={{ fontSize: 10, background: "#fee2e2", color: "#b91c1c", padding: "1px 6px", borderRadius: 10, fontWeight: 600 }}>Plateforme</span>}
                    </div>
                  ))}
                  <button
                    onClick={() => {
                      const d = new Date(form.start_date || new Date());
                      setCalMonth({ year: d.getFullYear(), month: d.getMonth() });
                      setShowCalModal(true);
                    }}
                    style={{ marginTop: 10, padding: "6px 14px", borderRadius: 8, border: "1px solid #fca5a5", background: "#fff", color: "#b91c1c", fontSize: 12, fontWeight: 600, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
                    <Calendar size="1em" /> Voir le calendrier du logement
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Type de facturation */}
          <div style={{ gridColumn: "1 / -1" }}>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "#64748b", marginBottom: 8, textTransform: "uppercase", letterSpacing: "0.05em" }}><Euro size="1em" /> Facturation</label>
            {/* Sélecteur type */}
            <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
              {[
                { val: "nuitee",  label: "À la nuitée",   desc: "par nuit" },
                { val: "semaine", label: "Hebdomadaire",   desc: "par semaine" },
                { val: "mois",    label: "Mensuel",        desc: "par mois" },
                { val: "forfait", label: "Forfait",        desc: "montant global" },
              ].map(({ val, label, desc }) => {
                const active = form.billing_type === val;
                return (
                  <button key={val} onClick={() => setForm(p => ({ ...p, billing_type: val }))}
                    style={{
                      flex: 1, padding: "10px 12px", borderRadius: 10, cursor: "pointer", textAlign: "center",
                      border: active ? "2px solid #5B5FE9" : "1.5px solid #e2e8f0",
                      background: active ? "#EEF2FF" : "#f8fafc",
                      color: active ? "#3730A3" : "#64748b",
                      fontWeight: active ? 700 : 500, fontSize: 13, transition: "all 0.15s",
                    }}>
                    <div>{label}</div>
                    <div style={{ fontSize: 10, marginTop: 2, opacity: 0.7 }}>{desc}</div>
                  </button>
                );
              })}
            </div>
            {/* Montant + Quantité + Total */}
            {form.billing_type === "forfait" ? (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, background: "#f8fafc", border: "0.5px solid #e8e8e8", borderRadius: 10, padding: "14px 16px" }}>
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "#64748b", marginBottom: 5, textTransform: "uppercase" }}>
                    Montant global (€)
                  </label>
                  <input type="number" min="0" step="0.01"
                    value={form.billing_montant}
                    onChange={e => setForm(p => ({ ...p, billing_montant: e.target.value, billing_quantite: "1" }))}
                    placeholder="0,00"
                    style={{ ...inp(), textAlign: "right" }} />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "#64748b", marginBottom: 5, textTransform: "uppercase" }}>Total</label>
                  <div style={{ ...inp(), textAlign: "right", background: billingTotal > 0 ? "#f0fdf4" : "#f8fafc", color: billingTotal > 0 ? "#16a34a" : "#94a3b8", fontWeight: 500, display: "flex", alignItems: "center", justifyContent: "flex-end" }}>
                    {billingTotal > 0 ? `${billingTotal.toFixed(2)} €` : "—"}
                  </div>
                </div>
              </div>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12, background: "#f8fafc", border: "0.5px solid #e8e8e8", borderRadius: 10, padding: "14px 16px" }}>
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "#64748b", marginBottom: 5, textTransform: "uppercase" }}>
                    Tarif ({form.billing_type === "nuitee" ? "€/nuit" : form.billing_type === "semaine" ? "€/semaine" : "€/mois"})
                  </label>
                  <input type="number" min="0" step="0.01"
                    value={form.billing_montant}
                    onChange={e => setForm(p => ({ ...p, billing_montant: e.target.value }))}
                    placeholder="0,00"
                    style={{ ...inp(), textAlign: "right" }} />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "#64748b", marginBottom: 5, textTransform: "uppercase" }}>
                    Quantité ({form.billing_type === "nuitee" ? "nuits" : form.billing_type === "semaine" ? "semaines" : "mois"})
                  </label>
                  <input type="number" min="0" step="1"
                    value={form.billing_quantite}
                    onChange={e => setForm(p => ({ ...p, billing_quantite: e.target.value }))}
                    placeholder="0"
                    style={{ ...inp(), textAlign: "right" }} />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "#64748b", marginBottom: 5, textTransform: "uppercase" }}>Total</label>
                  <div style={{ ...inp(), textAlign: "right", background: billingTotal > 0 ? "#f0fdf4" : "#f8fafc", color: billingTotal > 0 ? "#16a34a" : "#94a3b8", fontWeight: 500, display: "flex", alignItems: "center", justifyContent: "flex-end" }}>
                    {billingTotal > 0 ? `${billingTotal.toFixed(2)} €` : "—"}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Prestations supplémentaires */}
          <div style={{ gridColumn: "1 / -1" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
              <label style={{ fontSize: 12, fontWeight: 600, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.05em" }}><Plus size="1em" /> Prestations supplémentaires</label>
              <button onClick={() => setPrestations(p => [...p, { ...emptyPrestation }])}
                style={{ padding: "5px 12px", borderRadius: 8, border: "1px solid #5B5FE9", background: "#EEF2FF", color: "#3730A3", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                + Ajouter
              </button>
            </div>
            {prestations.length === 0 ? (
              <div style={{ padding: "12px 16px", background: "#f8fafc", border: "1px dashed #e2e8f0", borderRadius: 10, fontSize: 12, color: "#94a3b8", textAlign: "center" }}>
                Aucune prestation — cliquez sur "+ Ajouter"
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ display: "grid", gridTemplateColumns: "2fr 1.2fr 1.2fr 1.2fr 32px", gap: 8, padding: "0 4px" }}>
                  {["Type", `Montant (${form.billing_type === "nuitee" ? "€/nuit" : form.billing_type === "semaine" ? "€/sem." : "€/mois"})`, "Quantité", "Total", ""].map((h, i) => (
                    <div key={i} style={{ fontSize: 10, fontWeight: 500, color: "#94a3b8", textTransform: "uppercase" }}>{h}</div>
                  ))}
                </div>
                {prestations.map((p, i) => {
                  const total = (parseFloat(p.montant) || 0) * (parseFloat(p.quantite) || 0);
                  return (
                    <div key={i} style={{ display: "grid", gridTemplateColumns: "2fr 1.2fr 1.2fr 1.2fr 32px", gap: 8, alignItems: "center", background: "#f8fafc", border: "0.5px solid #e8e8e8", borderRadius: 10, padding: "10px 12px" }}>
                      <select value={p.type} onChange={e => setPrestations(prev => prev.map((x, j) => j === i ? { ...x, type: e.target.value } : x))}
                        style={{ ...inp(), fontSize: 12, padding: "7px 10px" }}>
                        {(()=>{ try{ return JSON.parse(localStorage.getItem("liste_prestations")||'["Lit bébé","Parking","Ménage","Linge de lit","Serviettes"]'); }catch{ return ["Lit bébé","Parking","Ménage","Linge de lit","Serviettes"]; } })().map(o=><option key={o}>{o}</option>)}
                      </select>
                      <input type="number" min="0" step="0.01" value={p.montant}
                        onChange={e => setPrestations(prev => prev.map((x, j) => j === i ? { ...x, montant: e.target.value } : x))}
                        placeholder="0,00"
                        style={{ ...inp(), fontSize: 12, padding: "7px 10px", textAlign: "right" }} />
                      <input type="number" min="0" step="0.1" value={p.quantite}
                        onChange={e => setPrestations(prev => prev.map((x, j) => j === i ? { ...x, quantite: e.target.value } : x))}
                        style={{ ...inp(), fontSize: 12, padding: "7px 10px", textAlign: "right" }} />
                      <div style={{ ...inp(), fontSize: 12, padding: "7px 10px", textAlign: "right", background: total > 0 ? "#f0fdf4" : "#f8fafc", color: total > 0 ? "#16a34a" : "#94a3b8", fontWeight: 500 }}>
                        {total > 0 ? `${total.toFixed(2)} €` : "—"}
                      </div>
                      <button onClick={() => setPrestations(prev => prev.filter((_, j) => j !== i))}
                        style={{ width: 28, height: 28, borderRadius: 7, border: "1px solid #fca5a5", background: "#fff", color: "#ef4444", cursor: "pointer", fontSize: 16, fontWeight: 500, display: "flex", alignItems: "center", justifyContent: "center" }}>×</button>
                    </div>
                  );
                })}
                {prestationsTotal > 0 && (
                  <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, padding: "6px 4px 0" }}>
                    <span style={{ fontSize: 12, color: "#64748b" }}>Sous-total prestations :</span>
                    <span style={{ fontSize: 12, fontWeight: 500, color: "#16a34a", fontFamily: "monospace" }}>{prestationsTotal.toFixed(2)} €</span>
                  </div>
                )}
              </div>
            )}
            {grandTotal > 0 && (
              <div style={{ marginTop: 12, background: "#0f172a", borderRadius: 10, padding: "12px 16px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: "#94a3b8", fontSize: 13, fontWeight: 600 }}>TOTAL GÉNÉRAL</span>
                <span style={{ color: "#fbbf24", fontSize: 18, fontWeight: 500, fontFamily: "monospace" }}>{grandTotal.toFixed(2)} €</span>
              </div>
            )}
          </div>

          {/* Notes */}
          <div style={{ gridColumn: "1 / -1" }}>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "#64748b", marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.05em" }}><FileEdit size="1em" /> Notes / Description</label>
            <textarea value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} placeholder="Informations complémentaires…" rows={3} style={{ ...inp(), resize: "vertical" }} />
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 20 }}>
          <button onClick={() => { setForm(empty); setPrestations([]); }} style={{ padding: "10px 20px", borderRadius: 8, border: "0.5px solid #e8e8e8", background: "#fff", color: "#64748b", fontSize: 13, fontWeight: 500, cursor: "pointer" }}>
            Réinitialiser
          </button>
          <button onClick={handleSave} disabled={saving || conflicts.length > 0} style={{ padding: "10px 24px", borderRadius: 8, border: "none", background: conflicts.length > 0 ? "#fca5a5" : saving ? "#f1f5f9" : "#0f172a", color: conflicts.length > 0 ? "#7f1d1d" : saving ? "#94a3b8" : "#fff", fontSize: 13, fontWeight: 600, cursor: (saving || conflicts.length > 0) ? "not-allowed" : "pointer", display: "flex", alignItems: "center", gap: 8 }}>
            {saving ? <><Spinner size={13} color="#94a3b8" /> Enregistrement…</> : conflicts.length > 0 ? "Chevauchement détecté" : "Enregistrer la réservation"}
          </button>
        </div>
      </div>

      {showCalModal && <CalendarModal />}

      {/* Modal de confirmation suppression */}
      {confirmDel && (() => {
        const cal = calendars.find(c => c.id === confirmDel.calendar_id);
        const nights = Math.max(0, Math.round((new Date(confirmDel.end_date) - new Date(confirmDel.start_date)) / 86400000));
        return (
          <div onClick={() => !deleting[confirmDel.id] && setConfirmDel(null)} style={{ position: "fixed", inset: 0, background: "rgba(15, 23, 42, 0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: 20 }}>
            <div onClick={e => e.stopPropagation()} style={{ background: "#fff", borderRadius: 14, padding: "28px 32px", maxWidth: 480, width: "100%", boxShadow: "0 20px 60px rgba(0,0,0,0.2)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
                <div style={{ width: 44, height: 44, borderRadius: "50%", background: "#fef2f2", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22, flexShrink: 0 }}><AlertTriangle size="1em" /></div>
                <h3 style={{ fontSize: 17, fontWeight: 600, color: "#0f172a", margin: 0 }}>Supprimer cette réservation&nbsp;?</h3>
              </div>
              <p style={{ fontSize: 13, color: "#64748b", margin: "0 0 18px 52px", lineHeight: 1.5 }}>
                Cette action est <strong>définitive</strong> et ne peut pas être annulée.
              </p>
              <div style={{ background: "#f8fafc", border: "0.5px solid #e8e8e8", borderRadius: 10, padding: "14px 18px", marginBottom: 22 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: "#0f172a", marginBottom: 4 }}><Home size="1em" /> {cal?.name || "Logement inconnu"}</div>
                <div style={{ fontSize: 12, color: "#64748b", marginBottom: 6 }}><User size="1em" /> {confirmDel.summary || "—"}</div>
                <div style={{ display: "flex", gap: 16, fontSize: 11, color: "#64748b", fontFamily: "monospace" }}>
                  <span><Calendar size="1em" /> {formatDate(confirmDel.start_date)} → {formatDate(confirmDel.end_date)}</span>
                  <span><Moon size="1em" /> {nights} nuit{nights > 1 ? "s" : ""}</span>
                  {confirmDel.montant_location && <span style={{ color: "#0284c7", fontWeight: 700 }}>{confirmDel.montant_location} €</span>}
                </div>
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                <button onClick={() => setConfirmDel(null)} disabled={deleting[confirmDel.id]} style={{ padding: "10px 20px", borderRadius: 8, border: "0.5px solid #e8e8e8", background: "#fff", color: "#64748b", fontSize: 13, fontWeight: 500, cursor: "pointer" }}>
                  Annuler
                </button>
                <button onClick={() => handleDelete(confirmDel.id)} disabled={deleting[confirmDel.id]} style={{ padding: "10px 20px", borderRadius: 8, border: "none", background: "#ef4444", color: "#fff", fontSize: 13, fontWeight: 600, cursor: deleting[confirmDel.id] ? "not-allowed" : "pointer", display: "flex", alignItems: "center", gap: 8 }}>
                  {deleting[confirmDel.id] ? <><Spinner size={13} color="#fff" /> Suppression…</> : "Supprimer définitivement"}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal de modification des prestations */}
      {editingResa && (() => {
        const cal = calendars.find(c => c.id === editingResa.calendar_id);
        const nights = Math.max(0, Math.round((new Date(editingResa.end_date) - new Date(editingResa.start_date)) / 86400000));
        return (
          <div onClick={() => !editSaving && closeEditModal()} style={{ position: "fixed", inset: 0, background: "rgba(15, 23, 42, 0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: 20 }}>
            <div onClick={e => e.stopPropagation()} style={{ background: "#fff", borderRadius: 14, padding: "28px 32px", maxWidth: 600, width: "100%", maxHeight: "90vh", overflowY: "auto", boxShadow: "0 20px 60px rgba(0,0,0,0.2)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 18 }}>
                <div style={{ width: 44, height: 44, borderRadius: "50%", background: editReadOnly ? "#eff6ff" : "#EEF2FF", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22, flexShrink: 0 }}>{editReadOnly ? "" : ""}</div>
                <div>
                  <h3 style={{ fontSize: 17, fontWeight: 600, color: "#0f172a", margin: 0 }}>{editReadOnly ? "Détails de la réservation" : "Modifier les prestations"}</h3>
                  <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 2 }}>{editReadOnly ? "Mode consultation — lecture seule" : "Les dates et le logement sont verrouillés"}</div>
                </div>
              </div>

              {/* Récap (verrouillé) */}
              <div style={{ background: "#f8fafc", border: "0.5px solid #e8e8e8", borderRadius: 10, padding: "14px 18px", marginBottom: 22 }}>
                <div style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "6px 12px", fontSize: 12 }}>
                  <span style={{ color: "#94a3b8" }}><Home size="1em" /> Logement</span>
                  <strong style={{ color: "#0f172a" }}>{cal?.name || "—"}</strong>
                  <span style={{ color: "#94a3b8" }}><User size="1em" /> Client</span>
                  <strong style={{ color: "#0f172a" }}>{editingResa.summary || "—"}</strong>
                  <span style={{ color: "#94a3b8" }}><Calendar size="1em" /> Séjour</span>
                  <span style={{ fontFamily: "monospace", color: "#0f172a" }}>{formatDate(editingResa.start_date)} → {formatDate(editingResa.end_date)} ({nights} nuit{nights > 1 ? "s" : ""})</span>
                  <span style={{ color: "#94a3b8" }}><Euro size="1em" /> Montant actuel</span>
                  <span style={{ fontFamily: "monospace", color: "#0284c7", fontWeight: 700 }}>{editingResa.montant_location || "0"} €</span>
                </div>
              </div>

              {/* Facturation principale (verrouillée) */}
              <div style={{ marginBottom: 18, opacity: 0.55, pointerEvents: "none" }}>
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, color: "#64748b", marginBottom: 8, textTransform: "uppercase", letterSpacing: "0.05em" }}>
                  <Euro size="1em" /> Facturation principale
                  <span style={{ fontSize: 10, color: "#94a3b8", background: "#f1f5f9", padding: "2px 6px", borderRadius: 8, textTransform: "none", letterSpacing: 0, fontWeight: 500 }}><Lock size="1em" /> verrouillé</span>
                </label>
                <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
                  {[
                    { val: "nuitee",  label: "Nuitée" },
                    { val: "semaine", label: "Hebdo" },
                    { val: "mois",    label: "Mensuel" },
                    { val: "forfait", label: "Forfait" },
                  ].map(({ val, label }) => {
                    const active = editForm.billing_type === val;
                    return (
                      <button key={val} disabled
                        style={{ flex: 1, padding: "8px 10px", borderRadius: 8, cursor: "not-allowed", textAlign: "center",
                          border: active ? "1.5px solid #cbd5e1" : "1px solid #e2e8f0",
                          background: active ? "#f1f5f9" : "#f8fafc",
                          color: active ? "#475569" : "#94a3b8",
                          fontWeight: active ? 700 : 500, fontSize: 12 }}>
                        {label}
                      </button>
                    );
                  })}
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 500, color: "#94a3b8", marginBottom: 4 }}>Montant unitaire (€)</label>
                    <input type="number" value={editForm.billing_montant} readOnly disabled
                      style={{ width: "100%", padding: "8px 12px", borderRadius: 7, border: "0.5px solid #e8e8e8", background: "#f1f5f9", color: "#94a3b8", fontSize: 13, boxSizing: "border-box", cursor: "not-allowed" }} />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 500, color: "#94a3b8", marginBottom: 4 }}>Quantité</label>
                    <input type="number" value={editForm.billing_quantite} readOnly disabled
                      style={{ width: "100%", padding: "8px 12px", borderRadius: 7, border: "0.5px solid #e8e8e8", background: "#f1f5f9", color: "#94a3b8", fontSize: 13, boxSizing: "border-box", cursor: "not-allowed" }} />
                  </div>
                </div>
              </div>

              {/* Prestations supplémentaires */}
              <div style={{ marginBottom: 18 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <label style={{ fontSize: 12, fontWeight: 600, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.05em" }}><Gift size="1em" /> Prestations supplémentaires</label>
                  {!editReadOnly && (
                    <button onClick={() => setEditPrestations(p => [...p, { type: "Lit bébé", montant: "", quantite: "1" }])}
                      style={{ padding: "5px 12px", borderRadius: 7, border: "0.5px solid #e8e8e8", background: "#f8fafc", color: "#64748b", fontSize: 11, fontWeight: 500, cursor: "pointer" }}>
                      + Ajouter
                    </button>
                  )}
                </div>
                {editPrestations.length === 0 ? (
                  <div style={{ padding: 14, background: "#f8fafc", border: "0.5px dashed #e2e8f0", borderRadius: 8, textAlign: "center", fontSize: 12, color: "#94a3b8" }}>
                    Aucune prestation supplémentaire
                  </div>
                ) : editPrestations.map((p, idx) => (
                  <div key={idx} style={{ display: "grid", gridTemplateColumns: editReadOnly ? "2fr 1fr 1fr" : "2fr 1fr 1fr auto", gap: 8, marginBottom: 6, alignItems: "center" }}>
                    <select value={p.type} disabled={editReadOnly} onChange={e => setEditPrestations(arr => arr.map((x, i) => i === idx ? { ...x, type: e.target.value } : x))}
                      style={{ padding: "7px 10px", borderRadius: 7, border: "0.5px solid #e8e8e8", background: editReadOnly ? "#f8fafc" : "#fff", color: editReadOnly ? "#475569" : "#0f172a", fontSize: 12, boxSizing: "border-box", cursor: editReadOnly ? "not-allowed" : "auto" }}>
                      {(() => { try { return JSON.parse(localStorage.getItem("liste_prestations") || '["Lit bébé","Parking","Ménage","Linge de lit","Serviettes"]'); } catch { return ["Lit bébé","Parking","Ménage","Linge de lit","Serviettes"]; } })().map(o => <option key={o} value={o}>{o}</option>)}
                    </select>
                    <input type="number" min="0" step="0.01" value={p.montant} readOnly={editReadOnly} onChange={e => setEditPrestations(arr => arr.map((x, i) => i === idx ? { ...x, montant: e.target.value } : x))}
                      placeholder="Montant" style={{ padding: "7px 10px", borderRadius: 7, border: "0.5px solid #e8e8e8", background: editReadOnly ? "#f8fafc" : "#fff", color: editReadOnly ? "#475569" : "#0f172a", fontSize: 12, boxSizing: "border-box", cursor: editReadOnly ? "not-allowed" : "auto" }} />
                    <input type="number" min="0" step="0.01" value={p.quantite} readOnly={editReadOnly} onChange={e => setEditPrestations(arr => arr.map((x, i) => i === idx ? { ...x, quantite: e.target.value } : x))}
                      placeholder="Qté" style={{ padding: "7px 10px", borderRadius: 7, border: "0.5px solid #e8e8e8", background: editReadOnly ? "#f8fafc" : "#fff", color: editReadOnly ? "#475569" : "#0f172a", fontSize: 12, boxSizing: "border-box", cursor: editReadOnly ? "not-allowed" : "auto" }} />
                    {!editReadOnly && (
                      <button onClick={() => setEditPrestations(arr => arr.filter((_, i) => i !== idx))}
                        style={{ padding: "6px 10px", borderRadius: 6, border: "1px solid #fecaca", background: "#fff5f5", color: "#ef4444", fontSize: 12, cursor: "pointer" }}><X size="1em" /></button>
                    )}
                  </div>
                ))}
              </div>

              {/* Total recalculé */}
              <div style={{ background: "linear-gradient(135deg, #EEF2FF, #fef3c7)", borderRadius: 10, padding: "14px 18px", marginBottom: 22, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: "#3730A3" }}>{editReadOnly ? "Total" : "Nouveau total"}</span>
                <span style={{ fontSize: 18, fontWeight: 700, color: "#3730A3", fontFamily: "monospace" }}>{editGrandTotal.toFixed(2)} €</span>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                <button onClick={closeEditModal} disabled={editSaving} style={{ padding: "10px 20px", borderRadius: 8, border: "0.5px solid #e8e8e8", background: "#fff", color: "#64748b", fontSize: 13, fontWeight: 500, cursor: "pointer" }}>
                  {editReadOnly ? "Fermer" : "Annuler"}
                </button>
                {!editReadOnly && (
                  <button onClick={handleSaveEdit} disabled={editSaving || editGrandTotal <= 0} style={{ padding: "10px 20px", borderRadius: 8, border: "none", background: editGrandTotal <= 0 ? "#fca5a5" : "#5B5FE9", color: "#fff", fontSize: 13, fontWeight: 600, cursor: (editSaving || editGrandTotal <= 0) ? "not-allowed" : "pointer", display: "flex", alignItems: "center", gap: 8 }}>
                    {editSaving ? <><Spinner size={13} color="#fff" /> Enregistrement…</> : "Enregistrer"}
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Liste des réservations directes */}
      <div style={{ background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, overflow: "hidden", boxShadow: "none" }}>
        <div style={{ padding: "16px 24px", borderBottom: "1px solid #f1f5f9", background: "#fafafa", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
          <h2 style={{ fontSize: 15, fontWeight: 500, color: "#0f172a", margin: 0 }}>
            Réservations directes saisies
            {searchResas.trim() && (
              <span style={{ fontSize: 12, color: "#94a3b8", fontWeight: 400, marginLeft: 8 }}>
                — {(() => {
                  const q = searchResas.toLowerCase().trim();
                  return resas.filter(r => {
                    const cal = calendars.find(c => c.id === r.calendar_id);
                    return ((cal?.name || "") + " " + (cal?.nom_usuel || "") + " " + (r.summary || "") + " " + (r.description || "")).toLowerCase().includes(q);
                  }).length;
                })()} sur {resas.length}
              </span>
            )}
          </h2>
          <div style={{ position: "relative", minWidth: 240 }}>
            <input
              type="text"
              value={searchResas}
              onChange={e => setSearchResas(e.target.value)}
              placeholder="Rechercher logement, client…"
              style={{ width: "100%", padding: "8px 32px 8px 14px", borderRadius: 8, border: "0.5px solid #e8e8e8", background: "#fff", fontSize: 13, outline: "none", boxSizing: "border-box" }}
            />
            {searchResas && (
              <button
                onClick={() => setSearchResas("")}
                style={{ position: "absolute", right: 6, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "#94a3b8", fontSize: 16, padding: 4, lineHeight: 1 }}
                title="Effacer"><X size="1em" /></button>
            )}
          </div>
        </div>
        {loadingList ? (
          <div style={{ padding: 40, textAlign: "center", color: "#94a3b8" }}><Spinner size={20} color="#94a3b8" /></div>
        ) : resas.length === 0 ? (
          <div style={{ padding: 50, textAlign: "center", color: "#94a3b8" }}>
            <div style={{ fontSize: 36, marginBottom: 10 }}><ClipboardList size="1em" /></div>
            <p>Aucune réservation directe enregistrée</p>
          </div>
        ) : (() => {
          const q = searchResas.toLowerCase().trim();
          const filteredResas = q
            ? resas.filter(r => {
                const cal = calendars.find(c => c.id === r.calendar_id);
                return ((cal?.name || "") + " " + (cal?.nom_usuel || "") + " " + (r.summary || "") + " " + (r.description || "")).toLowerCase().includes(q);
              })
            : resas;
          if (filteredResas.length === 0) {
            return (
              <div style={{ padding: 40, textAlign: "center", color: "#94a3b8", fontSize: 13 }}>
                Aucun résultat pour « {searchResas} »
              </div>
            );
          }
          return (
          <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 880 }}>
            <thead>
              <tr style={{ borderBottom: "2px solid #e2e8f0", background: "#f8fafc" }}>
                {["Logement","Client / Résumé","Arrivée","Départ","Nuits","Montant","Notes","Actions"].map(h => (
                  <th key={h} style={{ padding: "10px 16px", textAlign: "left", fontSize: 11, fontWeight: 500, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.06em", whiteSpace: "nowrap" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredResas.map((r, i) => {
                const cal = calendars.find(c => c.id === r.calendar_id);
                const n = Math.max(0, Math.round((new Date(r.end_date) - new Date(r.start_date)) / 86400000));
                const isClosed = r.resa_status === "closed";
                const todayISO = new Date().toISOString().slice(0, 10);
                const startHtml = toHtmlDate(r.start_date);
                const endHtml = toHtmlDate(r.end_date);
                const isPast = !!(endHtml && endHtml <= todayISO); // résa déjà terminée chronologiquement
                const isEnCours = !!(startHtml && endHtml && startHtml <= todayISO && endHtml > todayISO); // séjour en cours
                // "Terminée" (badge) = critères naturels (client + montant + end_date passée) OU clôture manuelle
                const meetsTerminatedCriteria = !!(r.summary && r.summary.trim() && r.montant_location && isPast);
                const isTerminated = isClosed || meetsTerminatedCriteria;
                // Clôturable : pas déjà clôturée ET pas encore terminée chronologiquement
                const canClose = !isClosed && !isPast;
                // Modifiable (prestations uniquement) : tant que la date de fin est postérieure à aujourd'hui et que la résa n'est pas clôturée
                const canEdit = !isClosed && !isPast;
                return (
                  <tr key={r.id} style={{ borderBottom: i < filteredResas.length - 1 ? "1px solid #f1f5f9" : "none", background: isClosed ? "#f8fafc" : "#fff", opacity: isClosed ? 0.6 : 1 }}>
                    <td style={{ padding: "12px 16px", fontSize: 13, color: "#64748b" }}>
                      {cal?.name || "—"}
                      {isTerminated && <span style={{ marginLeft: 8, fontSize: 10, fontWeight: 600, color: "#16a34a", background: "#F0FDF4", padding: "2px 8px", borderRadius: 10, textTransform: "uppercase", letterSpacing: "0.05em", border: "1px solid #BBF7D0", whiteSpace: "nowrap" }}><CheckCircle2 size="1em" /> Terminée</span>}
                    </td>
                    <td style={{ padding: "12px 16px", fontSize: 13, fontWeight: 600, color: "#0f172a" }}>{r.summary || "—"}</td>
                    <td style={{ padding: "12px 16px", fontFamily: "monospace", fontSize: 12, whiteSpace: "nowrap" }}>{formatDate(r.start_date)}</td>
                    <td style={{ padding: "12px 16px", fontFamily: "monospace", fontSize: 12, whiteSpace: "nowrap" }}>{formatDate(r.end_date)}</td>
                    <td style={{ padding: "12px 16px", textAlign: "center" }}>
                      <span style={{ background: "#fef3c7", color: "#5B5FE9", fontWeight: 500, fontSize: 12, padding: "2px 8px", borderRadius: 20 }}>{n}</span>
                    </td>
                    <td style={{ padding: "12px 16px", fontFamily: "monospace", fontSize: 12, color: "#0284c7", fontWeight: r.montant_location ? 700 : 400, whiteSpace: "nowrap" }}>
                      {r.montant_location ? r.montant_location + " €" : "—"}
                    </td>
                    <td style={{ padding: "12px 16px", fontSize: 12, color: "#64748b", maxWidth: 200, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.description || "—"}</td>
                    <td style={{ padding: "12px 8px", textAlign: "center", whiteSpace: "nowrap" }}>
                      <button
                        onClick={() => handleClose(r.id)}
                        disabled={!canClose || closing[r.id]}
                        title={isClosed ? "Déjà clôturée" : isPast ? "Résa déjà terminée — non clôturable" : "Clôturer (verrouille la résa)"}
                        style={{
                          padding: "4px 7px", borderRadius: 6,
                          border: "1px solid " + (canClose ? "#cbd5e1" : "#e2e8f0"),
                          background: canClose ? "#f8fafc" : "#f1f5f9",
                          color: canClose ? "#475569" : "#94a3b8",
                          fontSize: 13, fontWeight: 600,
                          cursor: canClose ? "pointer" : "not-allowed",
                          marginRight: 4,
                          lineHeight: 1
                        }}>
                        {closing[r.id] ? "…" : ""}
                      </button>
                      <button
                        onClick={() => openViewModal(r)}
                        title="Voir le détail (lecture seule)"
                        style={{
                          padding: "4px 7px", borderRadius: 6,
                          border: "1px solid #bfdbfe",
                          background: "#eff6ff",
                          color: "#1d4ed8",
                          fontSize: 13, fontWeight: 600,
                          cursor: "pointer",
                          marginRight: 4,
                          lineHeight: 1
                        }}>
                        <Eye size="1em" />
                      </button>
                      <button
                        onClick={() => openEditModal(r)}
                        disabled={!canEdit}
                        title={canEdit ? "Modifier les prestations" : "Modification impossible — réservation terminée ou clôturée"}
                        style={{
                          padding: "4px 7px", borderRadius: 6,
                          border: "1px solid " + (canEdit ? "#fde68a" : "#e2e8f0"),
                          background: canEdit ? "#fffbeb" : "#f1f5f9",
                          color: canEdit ? "#5B5FE9" : "#94a3b8",
                          fontSize: 13, fontWeight: 600,
                          cursor: canEdit ? "pointer" : "not-allowed",
                          marginRight: 4,
                          lineHeight: 1
                        }}>
                        <Pencil size="1em" />
                      </button>
                      <button
                        onClick={() => setConfirmDel(r)}
                        disabled={isTerminated || deleting[r.id]}
                        title={isTerminated ? "Suppression impossible — réservation terminée" : "Supprimer"}
                        style={{
                          padding: "4px 7px", borderRadius: 6,
                          border: "1px solid " + (isTerminated ? "#e2e8f0" : "#fecaca"),
                          background: isTerminated ? "#f1f5f9" : "#fff5f5",
                          color: isTerminated ? "#94a3b8" : "#ef4444",
                          fontSize: 13, fontWeight: 600,
                          cursor: isTerminated ? "not-allowed" : "pointer",
                          lineHeight: 1
                        }}>
                        {deleting[r.id] ? "…" : ""}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
          );
        })()}
      </div>
    </main>
  );
}

function ReservationsView({ reservations, calendars, onOpen }) {
  const [filter, setFilter]   = useState("all");
  const [sortKey, setSortKey] = useState("start_date");
  const [sortDir, setSortDir] = useState("asc");
  const [search, setSearch]   = useState("");

  const q = search.trim().toLowerCase();

  const filtered = reservations
    .filter(r => {
      // Filtre plateforme
      const isDirecteR = r.uid && r.uid.startsWith("DIRECT-");
      if (filter === "directe" && !isDirecteR) return false;
      if (filter !== "all" && filter !== "directe") {
        if (isDirecteR) return false; // directes masquées si filtre booking/airbnb
        if (calendars.find(c => c.id === r.calendar_id)?.platform !== filter) return false;
      }
      // Recherche globale
      if (!q) return true;
      const cal = calendars.find(c => c.id === r.calendar_id);
      return (
        (cal?.name        || "").toLowerCase().includes(q) ||
        (r.summary        || "").toLowerCase().includes(q) ||
        (r.uid            || "").toLowerCase().includes(q) ||
        (r.start_date     || "").includes(q) ||
        (r.end_date       || "").includes(q) ||
        (cal?.platform    || "").toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      let va = a[sortKey] || "";
      let vb = b[sortKey] || "";
      if (sortKey === "nights") { va = nightsBetween(a.start_date, a.end_date); vb = nightsBetween(b.start_date, b.end_date); }
      if (sortKey === "platform") {
        va = calendars.find(c => c.id === a.calendar_id)?.platform || "";
        vb = calendars.find(c => c.id === b.calendar_id)?.platform || "";
      }
      if (sortKey === "logement") {
        va = calendars.find(c => c.id === a.calendar_id)?.name || "";
        vb = calendars.find(c => c.id === b.calendar_id)?.name || "";
      }
      if (sortKey === "synced_at") { va = a.synced_at || ""; vb = b.synced_at || ""; }
      return sortDir === "asc" ? (va > vb ? 1 : -1) : (va < vb ? 1 : -1);
    });

  const toggleSort = (key) => {
    if (sortKey === key) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortKey(key); setSortDir("asc"); }
  };

  const thStyle = (key) => ({
    padding: "12px 16px", textAlign: "left", fontSize: 10.5, fontWeight: 700,
    color: sortKey === key ? T.brand : T.textMuted,
    textTransform: "uppercase", letterSpacing: "0.08em",
    cursor: key ? "pointer" : "default", userSelect: "none", whiteSpace: "nowrap",
    background: T.bg,
    borderBottom: `1px solid ${T.border}`,
  });

  const SortIcon = ({ k }) => (
    <span style={{ marginLeft: 4, opacity: sortKey === k ? 1 : 0.25, fontSize: 9 }}>
      {sortKey === k ? (sortDir === "asc" ? "▲" : "▼") : "▲"}
    </span>
  );

  const highlight = (text) => {
    if (!q || !text) return text;
    const idx = text.toLowerCase().indexOf(q);
    if (idx === -1) return text;
    return (
      <>
        {text.slice(0, idx)}
        <mark style={{ background: T.brandLight, color: T.brandDark, borderRadius: 3, padding: "0 2px" }}>
          {text.slice(idx, idx + q.length)}
        </mark>
        {text.slice(idx + q.length)}
      </>
    );
  };

  // KPI counts
  const bookingCount = reservations.filter(r => !(r.uid && r.uid.startsWith("DIRECT-")) && calendars.find(c => c.id === r.calendar_id)?.platform === "booking").length;
  const airbnbCount  = reservations.filter(r => !(r.uid && r.uid.startsWith("DIRECT-")) && calendars.find(c => c.id === r.calendar_id)?.platform === "airbnb").length;
  const directCount  = reservations.filter(r =>  (r.uid && r.uid.startsWith("DIRECT-"))).length;

  return (
    <main style={{ padding: "28px 32px 60px", maxWidth: 1280, margin: "0 auto" }}>
      <PageHeader
        title="Réservations"
        subtitle="Toutes les réservations consolidées depuis vos calendriers iCal"
      />

      {/* KPI summary */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14, marginBottom: 20 }}>
        <KPICard icon={<ClipboardList/>} color="purple" label="Total"   value={reservations.length} sublabel="Toutes plateformes" />
        <KPICard icon={<Building2/>}     color="blue"   label="Booking" value={bookingCount} sublabel="Booking.com" />
        <KPICard icon={<House/>}         color="red"    label="Airbnb"  value={airbnbCount} sublabel="Airbnb.fr" />
        <KPICard icon={<PenLine/>}       color="green"  label="Directe" value={directCount} sublabel="Saisies manuelles" />
      </div>

      {/* Toolbar: search + filters */}
      <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radius, boxShadow: T.shadowCard, padding: "14px 18px", marginBottom: 16, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 32, height: 32, borderRadius: 8, background: T.brandLight, color: T.brand, display: "flex", alignItems: "center", justifyContent: "center" }}><Search size={15} strokeWidth={2.2}/></div>
          <div style={{ position: "relative" }}>
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Rechercher logement, voyageur, date…"
              style={{
                padding: "9px 12px",
                paddingRight: search ? 32 : 12,
                borderRadius: T.radiusBtn, border: `1px solid ${T.border}`, background: T.bg,
                fontSize: 13, color: T.text, outline: "none", width: 320,
                transition: "border-color .15s, background .15s",
              }}
              onFocus={e => { e.currentTarget.style.background = T.surface; e.currentTarget.style.borderColor = T.brand; }}
              onBlur={e => { e.currentTarget.style.background = T.bg; e.currentTarget.style.borderColor = T.border; }}
            />
            {search && (
              <button onClick={() => setSearch("")} style={{
                position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)",
                background: "none", border: "none", cursor: "pointer", color: T.textDim,
                padding: 4, display: "flex", alignItems: "center",
              }}><X size={14}/></button>
            )}
          </div>
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          {[["all","Toutes", reservations.length],["booking","Booking", bookingCount],["airbnb","Airbnb", airbnbCount],["directe","Directe", directCount]].map(([val, label, count]) => (
            <button key={val} onClick={() => setFilter(val)} style={{
              padding: "7px 14px", borderRadius: 999,
              border: `1px solid ${filter === val ? T.brand : T.border}`,
              cursor: "pointer", fontSize: 12.5, fontWeight: 600,
              background: filter === val ? T.brandLight : T.surface,
              color: filter === val ? T.brandDark : T.text,
              display: "inline-flex", alignItems: "center", gap: 8,
              transition: "background .15s, border-color .15s",
            }}>
              {label}
              <span style={{ fontSize: 10.5, padding: "1px 7px", borderRadius: 10, background: filter === val ? T.brand : T.borderSoft, color: filter === val ? "#fff" : T.textMuted, fontWeight: 700 }}>{count}</span>
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div style={{ textAlign: "center", padding: 56, background: T.surface, borderRadius: T.radius, border: `1px solid ${T.border}`, color: T.textMuted, boxShadow: T.shadowCard }}>
          <div style={{ display: "inline-flex", width: 56, height: 56, borderRadius: 14, background: T.brandLight, color: T.brand, alignItems: "center", justifyContent: "center", marginBottom: 14 }}><Search size={26}/></div>
          <p style={{ fontSize: 14 }}>{q ? `Aucun résultat pour « ${search} »` : "Aucune réservation — synchronisez depuis le tableau de bord."}</p>
          {q && <button onClick={() => setSearch("")} style={{ marginTop: 14, padding: "8px 16px", borderRadius: T.radiusBtn, border: `1px solid ${T.border}`, background: T.surface, color: T.text, cursor: "pointer", fontSize: 13, fontWeight: 600 }}>Effacer la recherche</button>}
        </div>
      ) : (
        <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radius, overflow: "hidden", boxShadow: T.shadowCard }}>
          {/* Card header */}
          <div style={{ padding: "16px 22px", borderBottom: `1px solid ${T.borderSoft}`, display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ width: 32, height: 32, borderRadius: 8, background: T.brandLight, color: T.brand, display: "flex", alignItems: "center", justifyContent: "center" }}><ClipboardList size={16}/></div>
            <h2 style={{ fontSize: 16, fontWeight: 700, color: T.text, margin: 0 }}>{filtered.length} réservation{filtered.length > 1 ? "s" : ""}{q && <span style={{ color: T.brand }}> · « {search} »</span>}</h2>
          </div>

          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th style={thStyle("platform")} onClick={() => toggleSort("platform")}>Plateforme <SortIcon k="platform"/></th>
                  <th style={thStyle("logement")} onClick={() => toggleSort("logement")}>Logement <SortIcon k="logement"/></th>
                  <th style={thStyle("start_date")} onClick={() => toggleSort("start_date")}>Arrivée <SortIcon k="start_date"/></th>
                  <th style={thStyle("end_date")} onClick={() => toggleSort("end_date")}>Départ <SortIcon k="end_date"/></th>
                  <th style={{ ...thStyle("nights"), textAlign: "center" }} onClick={() => toggleSort("nights")}>Nuits <SortIcon k="nights"/></th>
                  <th style={{ ...thStyle(""), textAlign: "center", cursor: "default" }}>UID</th>
                  <th style={{ ...thStyle("synced_at"), textAlign: "center" }} onClick={() => toggleSort("synced_at")}>Détectée <SortIcon k="synced_at"/></th>
                  <th style={{ ...thStyle(""), textAlign: "right", cursor: "default", paddingRight: 22 }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r, i) => {
                  const cal = calendars.find(c => c.id === r.calendar_id);
                  const isDirecteRow = r.uid && r.uid.startsWith("DIRECT-");
                  const isBook = !isDirecteRow && cal?.platform === "booking";
                  const nights = nightsBetween(r.start_date, r.end_date);
                  const platformChip = isDirecteRow ? T.purple : isBook ? T.blue : T.red;
                  return (
                    <tr key={r.id}
                      onClick={() => onOpen(r)}
                      style={{ cursor: "pointer", borderBottom: i < filtered.length - 1 ? `1px solid ${T.borderSoft}` : "none", transition: "background 0.1s" }}
                      onMouseEnter={e => e.currentTarget.style.background = T.bg}
                      onMouseLeave={e => e.currentTarget.style.background = "transparent"}>

                      <td style={{ padding: "13px 16px" }}>
                        <div style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "3px 10px 3px 4px", borderRadius: 999, background: platformChip.bg }}>
                          <div style={{ width: 22, height: 22, borderRadius: "50%", background: platformChip.fg, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                            {isDirecteRow ? <PenLine size={11} strokeWidth={2.5}/> : isBook ? <Building2 size={11} strokeWidth={2.5}/> : <House size={11} strokeWidth={2.5}/>}
                          </div>
                          <span style={{ fontSize: 11, fontWeight: 700, color: platformChip.fg, textTransform: "uppercase", letterSpacing: ".04em" }}>
                            {isDirecteRow ? "Directe" : isBook ? "Booking" : "Airbnb"}
                          </span>
                        </div>
                      </td>

                      <td style={{ padding: "13px 16px" }}>
                        <span style={{ fontSize: 13, color: T.text, fontWeight: 600 }}>
                          {highlight(cal?.name || "—")}
                        </span>
                      </td>

                      <td style={{ padding: "13px 16px", fontSize: 12.5, color: T.textMuted, whiteSpace: "nowrap" }}>
                        {highlight(formatDate(r.start_date))}
                      </td>

                      <td style={{ padding: "13px 16px", fontSize: 12.5, color: T.textMuted, whiteSpace: "nowrap" }}>
                        {highlight(formatDate(r.end_date))}
                      </td>

                      <td style={{ padding: "13px 16px", textAlign: "center" }}>
                        <span style={{ background: T.brandLight, color: T.brandDark, fontWeight: 700, fontSize: 12, padding: "2px 10px", borderRadius: 999, display: "inline-block" }}>
                          {nights}
                        </span>
                      </td>

                      <td style={{ padding: "13px 16px", textAlign: "center" }}>
                        <span style={{ fontSize: 10.5, fontFamily: "monospace", color: T.textDim, maxWidth: 80, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", display: "inline-block" }} title={r.uid || ""}>
                          {r.uid ? r.uid.slice(0, 12) + "…" : "—"}
                        </span>
                      </td>

                      <td style={{ padding: "13px 16px", textAlign: "center", whiteSpace: "nowrap" }}>
                        {r.synced_at ? (
                          <span style={{ fontSize: 11.5, color: T.textMuted }}>
                            {new Date(r.synced_at).toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "2-digit" })}
                          </span>
                        ) : <span style={{ color: T.textDim }}>—</span>}
                      </td>

                      <td style={{ padding: "13px 22px 13px 16px", textAlign: "right" }}>
                        <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 28, height: 28, borderRadius: 7, background: T.borderSoft, color: T.textMuted }}>
                          <ChevronRight size={14}/>
                        </span>
                      </td>

                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div style={{ padding: "12px 22px", borderTop: `1px solid ${T.borderSoft}`, background: T.bg, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ fontSize: 12, color: T.textMuted, fontWeight: 500 }}>{filtered.length} ligne{filtered.length > 1 ? "s" : ""}{q && ` sur ${reservations.length}`}</span>
            <span style={{ fontSize: 12, color: T.textMuted, fontWeight: 500 }}>
              {filtered.reduce((s, r) => s + nightsBetween(r.start_date, r.end_date), 0)} nuits au total
            </span>
          </div>
        </div>
      )}
    </main>
  );
}

// ─── Formulaire / Fiche de réservation (champs iCal) ─────────────────────────

function ReservationFormView({ resa, calendars, onBack }) {
  const cal = calendars.find(c => c.id === resa?.calendar_id);
  const isBook = cal?.platform === "booking";
  const isDirect = resa?.uid && resa.uid.startsWith("DIRECT-");
  const nights = nightsBetween(resa?.start_date, resa?.end_date);
  const syncedAt = resa?.synced_at ? new Date(resa.synced_at).toLocaleString("fr-FR") : "—";

  const inp = { width: "100%", padding: "10px 14px", borderRadius: 8, border: "0.5px solid #e8e8e8", background: "#f8fafc", color: "#1e293b", fontSize: 13, outline: "none", boxSizing: "border-box" };
  const inpMono = { ...inp, fontFamily: "monospace", color: "#475569" };
  const lbl = { display: "block", fontSize: 11, fontWeight: 600, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.07em", marginBottom: 6 };

  return (
    <main style={{ padding: "32px 36px", maxWidth: 860, margin: "0 auto" }}>
      {/* Retour */}
      <button onClick={onBack} style={{ display: "flex", alignItems: "center", gap: 6, background: "none", border: "none", cursor: "pointer", color: "#64748b", fontSize: 13, padding: "6px 0", marginBottom: 24 }}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none"><path d="M15 18l-6-6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
        Retour aux réservations
      </button>

      {/* En-tête */}
      <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 32, background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, padding: 24, boxShadow: "none" }}>
        <div style={{ width: 52, height: 52, borderRadius: 12, background: isDirect ? "#7c3aed" : isBook ? "#003580" : "#FF5A5F", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <span style={{ color: "#fff", fontSize: 17, fontWeight: 500 }}>{isDirect ? "Dir" : isBook ? "B." : "Air"}</span>
        </div>
        <div style={{ flex: 1 }}>
          <h1 style={{ fontFamily: "'Playfair Display', serif", fontSize: 26, fontWeight: 500, color: "#0f172a", lineHeight: 1.2 }}>{resa?.summary || "Réservation sans titre"}</h1>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 6, flexWrap: "wrap" }}>
            <span style={{ fontSize: 12, background: isDirect ? "#f3e8ff" : isBook ? "#dbeafe" : "#ffe4e6", color: isDirect ? "#7c3aed" : isBook ? "#1d4ed8" : "#be123c", padding: "2px 10px", borderRadius: 20, fontWeight: 600 }}>
              {isDirect ? "Directe" : isBook ? "Booking.com" : "Airbnb"}
            </span>
            <span style={{ fontSize: 12, color: "#64748b" }}>{cal?.name}</span>
            <span style={{ color: "#cbd5e1" }}>·</span>
            <span style={{ fontSize: 12, color: "#64748b" }}>{nights} nuit{nights > 1 ? "s" : ""}</span>
          </div>
        </div>
        <div style={{ textAlign: "center", background: "#fef3c7", borderRadius: 12, padding: "12px 22px", flexShrink: 0 }}>
          <div style={{ fontSize: 30, fontWeight: 500, color: "#5B5FE9", fontFamily: "monospace", lineHeight: 1 }}>{nights}</div>
          <div style={{ fontSize: 11, color: "#3730A3", marginTop: 3 }}>nuit{nights > 1 ? "s" : ""}</div>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>

        {/* Section Dates */}
        <div style={{ background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, padding: 28, boxShadow: "0 1px 4px rgba(0,0,0,0.04)" }}>
          <h3 style={{ fontSize: 13, fontWeight: 500, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 20, paddingBottom: 12, borderBottom: "1px solid #f1f5f9" }}>
            <Calendar size="1em" /> Dates du séjour
          </h3>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
            <div>
              <label style={lbl}><PlaneLanding size="1em" /> DTSTART — Arrivée</label>
              <input readOnly value={formatLongDate(resa?.start_date)} style={inp} />
            </div>
            <div>
              <label style={lbl}><PlaneTakeoff size="1em" /> DTEND — Départ</label>
              <input readOnly value={formatLongDate(resa?.end_date)} style={inp} />
            </div>
            <div>
              <label style={lbl}>DTSTART (format iCal brut)</label>
              <input readOnly value={resa?.start_date || "—"} style={inpMono} />
            </div>
            <div>
              <label style={lbl}>DTEND (format iCal brut)</label>
              <input readOnly value={resa?.end_date || "—"} style={inpMono} />
            </div>
          </div>
        </div>

        {/* Section Informations */}
        <div style={{ background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, padding: 28, boxShadow: "0 1px 4px rgba(0,0,0,0.04)" }}>
          <h3 style={{ fontSize: 13, fontWeight: 500, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 20, paddingBottom: 12, borderBottom: "1px solid #f1f5f9" }}>
            <ClipboardList size="1em" /> Informations de la réservation
          </h3>
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div>
              <label style={lbl}><User size="1em" /> SUMMARY — Titre / Nom du voyageur</label>
              <input readOnly value={resa?.summary || "—"} style={inp} />
            </div>
            <div>
              <label style={lbl}><FileEdit size="1em" /> DESCRIPTION — Détails complets</label>
              <textarea readOnly value={resa?.description || "—"} rows={4} style={{ ...inp, resize: "none", fontFamily: "inherit" }} />
            </div>
          </div>
        </div>

        {/* Section Identifiants */}
        <div style={{ background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, padding: 28, boxShadow: "0 1px 4px rgba(0,0,0,0.04)" }}>
          <h3 style={{ fontSize: 13, fontWeight: 500, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 20, paddingBottom: 12, borderBottom: "1px solid #f1f5f9" }}>
            <Wrench size="1em" /> Identifiants techniques iCal
          </h3>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
            <div style={{ gridColumn: "1 / -1" }}>
              <label style={lbl}>UID — Identifiant unique de l'événement</label>
              <input readOnly value={resa?.uid || "—"} style={inpMono} />
            </div>
            <div>
              <label style={lbl}>Calendrier source</label>
              <input readOnly value={cal ? `${cal.name} (${cal.platform})` : "—"} style={inp} />
            </div>
            <div>
              <label style={lbl}><Clock size="1em" /> DTSTAMP — Dernière synchronisation</label>
              <input readOnly value={syncedAt} style={inp} />
            </div>
            <div>
              <label style={lbl}>ID interne</label>
              <input readOnly value={`#${resa?.id}`} style={inpMono} />
            </div>
            <div>
              <label style={lbl}>ID calendrier</label>
              <input readOnly value={`#${resa?.calendar_id}`} style={inpMono} />
            </div>
          </div>
        </div>

        {/* Données brutes */}
        {resa?.raw_data && (
          <div style={{ background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, padding: 28, boxShadow: "0 1px 4px rgba(0,0,0,0.04)" }}>
            <h3 style={{ fontSize: 13, fontWeight: 500, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 16, paddingBottom: 12, borderBottom: "1px solid #f1f5f9" }}>
              <StickyNote size="1em" /> Données brutes iCal (VEVENT)
            </h3>
            <pre style={{ background: "#f8fafc", border: "0.5px solid #e8e8e8", borderRadius: 8, padding: 16, fontSize: 11, fontFamily: "monospace", color: "#475569", overflow: "auto", maxHeight: 260, whiteSpace: "pre-wrap", wordBreak: "break-all" }}>
              {resa.raw_data}
            </pre>
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <button onClick={onBack} style={{ padding: "10px 24px", borderRadius: 9, border: "0.5px solid #e8e8e8", cursor: "pointer", background: "#fff", color: "#64748b", fontWeight: 500, fontSize: 14 }}>
            Fermer
          </button>
        </div>
      </div>
    </main>
  );
}

// ─── Administration ───────────────────────────────────────────────────────────

function AdminView({ calendars, reservations, onRefresh, showToast, autoSync, onSaveAutoSync, autoSyncStatus, onSyncNow, onSyncOne }) {
  const [list, setList] = useState(calendars);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);

  // ── Auto-sync config (local state pour l'input) ──
  const [syncInterval, setSyncInterval] = useState(autoSync.intervalMin || 30);
  const [syncEnabled, setSyncEnabled] = useState(autoSync.enabled || false);

  // ── Config SMTP ──
  const [smtpConfig, setSmtpConfig] = useState({});
  const [smtpForm, setSmtpForm] = useState({ smtp_host: "", smtp_port: "587", smtp_user: "", smtp_password: "", sender_email: "", sender_name: "SYNCLEAN" });
  const [savingSmtp, setSavingSmtp] = useState(false);
  useEffect(() => {
    api.get("/app-config/smtp_config").then(d => {
      if (d && d.smtp_host) { setSmtpConfig(d); setSmtpForm(f => ({ ...f, ...d })); }
    }).catch(() => {});
  }, []);

  // ── Listes configurables ──
  const [listePrestations, setListePrestations] = useState(() => {
    try { return JSON.parse(localStorage.getItem("liste_prestations") || '["Lit bébé","Parking","Ménage","Linge de lit","Serviettes"]'); } catch { return ["Lit bébé","Parking","Ménage"]; }
  });
  const [listeAchats, setListeAchats] = useState(() => {
    try { return JSON.parse(localStorage.getItem("liste_achats") || '["Produits ménagers","Produits de toilette","Épicerie","Laverie machine","Autre"]'); } catch { return ["Produits ménagers","Produits de toilette","Épicerie","Laverie machine","Autre"]; }
  });
  const [newPrestation, setNewPrestation] = useState("");
  const [newAchat, setNewAchat] = useState("");
  const saveListePrestations = (l) => { setListePrestations(l); localStorage.setItem("liste_prestations", JSON.stringify(l)); api.post("/lists", { liste_prestations: l }).catch(() => {}); };
  const saveListeAchats = (l) => { setListeAchats(l); localStorage.setItem("liste_achats", JSON.stringify(l)); api.post("/lists", { liste_achats: l }).catch(() => {}); };

  const [listeAvances, setListeAvances] = useState(() => {
    try { return JSON.parse(localStorage.getItem("liste_avances") || '["Ménage","Laverie machine","Épicerie","Achats divers"]'); } catch { return ["Ménage","Laverie machine","Épicerie","Achats divers"]; }
  });
  const [newAvance, setNewAvance] = useState("");
  const saveListeAvances = (l) => { setListeAvances(l); localStorage.setItem("liste_avances", JSON.stringify(l)); api.post("/lists", { liste_avances: l }).catch(() => {}); };
  const [testingSmtp, setTestingSmtp] = useState(false);

  // ── Informations administratives ──
  const [adminInfo, setAdminInfo] = useState({ raisonSociale: "", adresse: "", siret: "" });
  const [adminInfoSaving, setAdminInfoSaving] = useState(false);
  useEffect(() => {
    api.get("/admin-info").then(data => { if (data) setAdminInfo(data); }).catch(() => {});
  }, []);
  const saveAdminInfo = async () => {
    setAdminInfoSaving(true);
    try {
      await api.post("/admin-info", adminInfo);
      showToast("Informations administratives enregistrées", "success");
    } catch (e) { showToast("Erreur : " + e.message, "error"); }
    finally { setAdminInfoSaving(false); }
  };

  const saveSmtpConfig = async () => {
    setSavingSmtp(true);
    try {
      await api.post("/email-config", smtpForm);
      await api.post("/app-config/smtp_config", smtpForm).catch(() => {});
      setSmtpConfig({ ...smtpForm });
      showToast("Configuration SMTP enregistrée", "success");
    } catch (e) { showToast("Erreur : " + (e.message || "inconnue"), "error"); }
    finally { setSavingSmtp(false); }
  };

  const testSmtp = async () => {
    if (!smtpConfig.smtp_host || !smtpConfig.sender_email) {
      showToast("Enregistrez d'abord la configuration SMTP", "error"); return;
    }
    setTestingSmtp(true);
    try {
      await api.post("/email-test", { to_email: smtpConfig.sender_email });
      showToast("Email de test envoyé à " + smtpConfig.sender_email, "success");
    } catch (e) { showToast("Échec du test : " + (e.message || "vérifiez vos paramètres"), "error"); }
    finally { setTestingSmtp(false); }
  };

  const isSmtpConfigured = !!(smtpConfig.smtp_host && smtpConfig.sender_email);

  // ── Planification envoi automatique ──
  const [scheduleConfig, setScheduleConfig] = useState({});
  const [scheduleForm, setScheduleForm] = useState({ enabled: false, periodicite: "semaine", heure: "08:00", jour_semaine: "1", jour_mois: "1" });
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [nextRun, setNextRun] = useState(null);

  useEffect(() => {
    api.get("/email-schedule").then(d => {
      if (d.enabled !== undefined) {
        setScheduleConfig(d);
        setScheduleForm(f => ({ ...f, ...d }));
        setNextRun(d.next_run || null);
      }
    }).catch(() => {});
  }, []);

  const saveScheduleConfig = async () => {
    setSavingSchedule(true);
    try {
      const res = await api.post("/email-schedule", scheduleForm);
      setScheduleConfig({ ...scheduleForm });
      setNextRun(res.next_run || null);
      showToast(scheduleForm.enabled ? "Planification activée" : "Planification désactivée", scheduleForm.enabled ? "success" : "idle");
    } catch (e) { showToast("Erreur : " + (e.message || "inconnue"), "error"); }
    finally { setSavingSchedule(false); }
  };

  const joursLabel = { "1": "Lundi", "2": "Mardi", "3": "Mercredi", "4": "Jeudi", "5": "Vendredi", "6": "Samedi", "7": "Dimanche" };

  const applyAutoSync = () => {
    const val = Math.max(1, parseInt(syncInterval) || 30);
    setSyncInterval(val);
    onSaveAutoSync({ enabled: syncEnabled, intervalMin: val });
    showToast(syncEnabled ? `Sync auto activée toutes les ${val} min` : "Sync auto désactivée", syncEnabled ? "success" : "idle");
  };

  // ── Femmes de ménage — stockage objet {name, email, tarifHoraire} ──
  const [femmes, setFemmes] = useState([]);
  const [femmesLoading, setFemmesLoading] = useState(true);
  const emptyFemme = { name: "", email: "", tarifHoraire: "", raisonSociale: "", siret: "" };
  const [newFemme, setNewFemme] = useState({ ...emptyFemme });
  const [editingFemme, setEditingFemme] = useState(null); // { index, data: {name,email,tarifHoraire} }

  // Charge depuis le backend au montage (source de vérité)
  useEffect(() => {
    api.get("/staff").then(data => {
      const normalized = (data || []).map(f => typeof f === "string" ? { name: f, email: "", tarifHoraire: "", raisonSociale: "", siret: "" } : { raisonSociale: "", siret: "", ...f });
      setFemmes(normalized);
      localStorage.setItem("femmes_menage", JSON.stringify(normalized));
      localStorage.setItem("femmes_menage_names", JSON.stringify(normalized.map(f => f.name)));
    }).catch(() => {
      // Fallback localStorage si backend inaccessible
      try {
        const raw = JSON.parse(localStorage.getItem("femmes_menage") || "[]");
        setFemmes(raw.map(f => typeof f === "string" ? { name: f, email: "", tarifHoraire: "", raisonSociale: "", siret: "" } : { raisonSociale: "", siret: "", ...f }));
      } catch {}
    }).finally(() => setFemmesLoading(false));
  }, []);

  const saveFemmes = async (updated) => {
    setFemmes(updated);
    // LocalStorage (compatibilité Planning/Saisie)
    localStorage.setItem("femmes_menage", JSON.stringify(updated));
    localStorage.setItem("femmes_menage_names", JSON.stringify(updated.map(f => f.name)));
    // Sauvegarde backend (source de vérité)
    try {
      await api.post("/staff", updated);
      showToast("Femmes de ménage sauvegardées", "success");
    } catch (e) {
      showToast("Erreur sauvegarde staff : " + e.message, "error");
    }
  };
  const addFemme = () => {
    const name = newFemme.name.trim();
    if (!name) { showToast("Le nom est requis", "error"); return; }
    if (femmes.some(f => f.name === name)) { showToast("Ce nom existe déjà", "error"); return; }
    saveFemmes([...femmes, { name, email: newFemme.email.trim(), tarifHoraire: newFemme.tarifHoraire, raisonSociale: newFemme.raisonSociale.trim(), siret: newFemme.siret.trim() }]);
    setNewFemme({ ...emptyFemme });
  };
  const removeFemme = (i) => { const f = [...femmes]; f.splice(i, 1); saveFemmes(f); };

  // ── Envoi email récapitulatif ──
  const [sendingEmail, setSendingEmail] = useState({}); // { [index]: bool }
  const [emailSent, setEmailSent] = useState({});       // { [index]: bool } flash
  const [sendingAll, setSendingAll] = useState(false);
  const [allSent, setAllSent] = useState(false);

  const sendAllPlannings = async () => {
    const withEmail = femmes.filter(f => f.email);
    if (withEmail.length === 0) { showToast("Aucune femme de ménage n'a d'email renseigné", "error"); return; }
    setSendingAll(true);
    let ok = 0, errors = 0;
    for (let i = 0; i < femmes.length; i++) {
      const femme = femmes[i];
      if (!femme.email) continue;
      try { await sendEmailRecap(femme, i); ok++; }
      catch { errors++; }
      // Petite pause entre chaque envoi
      if (i < femmes.length - 1) await new Promise(r => setTimeout(r, 800));
    }
    setSendingAll(false);
    setAllSent(true);
    setTimeout(() => setAllSent(false), 3000);
    showToast(`${ok} planning${ok > 1 ? "s" : ""} envoyé${ok > 1 ? "s" : ""}${errors > 0 ? " · " + errors + " erreur(s)" : ""}`, errors > 0 ? "error" : "success");
  };

  const [planningPreview, setPlanningPreview] = useState(null);

  const buildPlanningData = (femme) => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const mesResas = (reservations || [])
      .filter(r => (r.assigned_staff || "") === femme.name)
      .filter(r => { const endStr = toHtmlDate(r.end_date); return endStr && endStr >= todayStr; })
      .sort((a, b) => (a.end_date > b.end_date ? 1 : -1));
    const cals = calendars || [];
    const fmtDateLong = (d) => {
      if (!d) return "—";
      const s = String(d).replace(/T.*/, "").replace(/-/g, "");
      if (s.length < 8) return d;
      return new Date(s.slice(0,4) + "-" + s.slice(4,6) + "-" + s.slice(6,8) + "T12:00:00")
        .toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    };
    const fmtDateShort = (d) => {
      if (!d) return "—";
      const nd = toHtmlDate(d);
      return nd ? new Date(nd + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : "—";
    };
    const buildLigne = (r) => {
      const cal = cals.find(c => c.id === r.calendar_id);
      const logement = cal?.nom_usuel || cal?.name || "Logement inconnu";
      const plateforme = r.uid && r.uid.startsWith("DIRECT-") ? "Directe" : cal?.platform === "booking" ? "Booking.com" : cal?.platform === "direct" ? "Direct" : "Airbnb";
      let ligne = "  \u2022 " + logement + " (" + plateforme + ")\n" +
             "    Arrivée : " + fmtDateLong(r.start_date) + "\n" +
             "    Départ  : " + fmtDateLong(r.end_date) + "\n" +
             "    \u2192 Ménage prévu le " + fmtDateLong(r.end_date);
      if (r.old_end_date) ligne += "\n Attention : date de départ modifiée (ancien départ :" + fmtDateLong(r.old_end_date) + ")";
      return ligne;
    };
    const actives   = mesResas.filter(r => (r.resa_status || "active") !== "cancelled" && (r.resa_status || "") !== "modified");
    const modifiees = mesResas.filter(r => r.resa_status === "modified");
    const annulees  = mesResas.filter(r => r.resa_status === "cancelled");
    let sections = [];
    if (actives.length > 0) sections.push("MÉNAGES PLANIFIÉS (" + actives.length + ") :\n\n" + actives.map(buildLigne).join("\n\n"));
    if (modifiees.length > 0) sections.push("RÉSERVATIONS MODIFIÉES (" + modifiees.length + ") :\n\n" + modifiees.map(buildLigne).join("\n\n"));
    if (annulees.length > 0) sections.push("RÉSERVATIONS ANNULÉES (" + annulees.length + ") :\n\n" + annulees.map(r => {
      const cal = cals.find(c => c.id === r.calendar_id);
      return "  \u2022 " + (cal?.nom_usuel || cal?.name || "Logement inconnu") + "\n    Arrivée : " + fmtDateLong(r.start_date) + "\n    Départ  : " + fmtDateLong(r.end_date) + "\n ANNULÉE — ménage non nécessaire";
    }).join("\n\n"));
    const today = new Date().toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
    const bodyText = "Bonjour " + femme.name + ",\n\nVeuillez trouver ci-dessous votre planning de ménage au " + today + " :\n\n" +
      (sections.length === 0 ? "Aucun ménage planifié pour le moment." : sections.join("\n\n" + "\u2500".repeat(20) + "\n\n")) +
      "\n\n" + "\u2500".repeat(20) + "\nTotal : " + actives.length + " ménage" + (actives.length > 1 ? "s" : "") + " actif" + (actives.length > 1 ? "s" : "") +
      (modifiees.length > 0 ? " · " + modifiees.length + " modifié" + (modifiees.length > 1 ? "s" : "") : "") +
      (annulees.length > 0 ? " · " + annulees.length + " annulé" + (annulees.length > 1 ? "s" : "") : "") + "\n\nCordialement,\nL'équipe SYNCLEAN";
    return { bodyText, actives, modifiees, annulees, mesResas, cals, fmtDateShort, today };
  };

  const previewPlanning = (femme) => {
    const data = buildPlanningData(femme);
    setPlanningPreview({ name: femme.name, email: femme.email, ...data });
  };

  const sendEmailRecap = async (femme, i) => {
    if (!femme.email) { showToast("Aucun email renseigné pour " + femme.name, "error"); return; }
    setSendingEmail(s => ({ ...s, [i]: true }));
    try {
      const { bodyText, today } = buildPlanningData(femme);
      const subject = encodeURIComponent("Planning ménage — " + femme.name + " — " + today);
      if (isSmtpConfigured) {
        await api.post("/email-send", { to_email: femme.email, to_name: femme.name, subject: "Planning ménage — " + femme.name + " — " + today, body: bodyText });
        showToast("Email envoyé à " + femme.name + " via SMTP", "success");
      } else {
        window.open("mailto:" + femme.email + "?subject=" + subject + "&body=" + encodeURIComponent(bodyText), "_blank");
        showToast("Planning préparé pour " + femme.name + " (client mail)", "success");
      }
      setEmailSent(s => ({ ...s, [i]: true }));
      setTimeout(() => setEmailSent(s => ({ ...s, [i]: false })), 3000);
    } catch(err) { showToast("Erreur : " + err.message, "error"); }
    finally { setSendingEmail(s => ({ ...s, [i]: false })); }
  };
  const saveEditFemme = () => {
    if (!editingFemme.data.name.trim()) return;
    const f = [...femmes];
    f[editingFemme.index] = { ...editingFemme.data, name: editingFemme.data.name.trim() };
    saveFemmes(f); setEditingFemme(null);
  };

  useEffect(() => { setList(calendars); }, [calendars]);

  // Synchronise les femmes de ménage vers le backend au montage (pour le scheduler)
  useEffect(() => {
    if (femmes.length > 0) {
      api.post("/staff", femmes).catch(() => {});
    }
  }, []);

  // Charge la liste des propriétaires
  const [proprietaires, setProprietaires] = useState([]);
  useEffect(() => {
    api.get("/users").then(users => {
      setProprietaires((users || []).filter(u => u.role === "proprietaire"));
    }).catch(() => {});
  }, []);

  const startCreate = () => {
    const tmp = { id: "new", name: "", platform: "airbnb", ical_url: "", active: true, proprietaire_id: "", pct_eden_flat: "", adresse: "", code_entree: "", deduction_charges: true, identifiant_unique: "", nom_usuel: "" };
    setList(l => [...l, tmp]); setEditing("new");
    setForm({ id: "new", name: "", platform: "airbnb", ical_url: "", active: true, proprietaire_id: "", pct_eden_flat: "", adresse: "", code_entree: "", deduction_charges: true, identifiant_unique: "" });
  };

  const [syncingCal, setSyncingCal] = useState({});
  const syncCal = async (calId) => {
    if (!onSyncOne) return;
    setSyncingCal(s => ({ ...s, [calId]: true }));
    try {
      // onSyncOne attend un objet {id} — on reconstruit si nécessaire
      const calObj = calendars.find(c => c.id === calId) || { id: calId };
      await onSyncOne(calObj);
      showToast("Synchronisation terminée", "success");
      onRefresh();
    } catch (e) {
      showToast("Erreur sync : " + (e?.message || "inconnue"), "error");
    } finally {
      setSyncingCal(s => ({ ...s, [calId]: false }));
    }
  };

  const save = async () => {
    if (!form.name.trim()) { showToast("Le nom est requis", "error"); return; }
    setSaving(true);
    try {
      const calPayload = { name: form.name, platform: form.platform, ical_url: form.ical_url || null, active: form.active, proprietaire_id: form.proprietaire_id ? parseInt(form.proprietaire_id) : null, pct_eden_flat: form.pct_eden_flat !== "" ? String(form.pct_eden_flat) : null, adresse: form.adresse || null, code_entree: form.code_entree || null, deduction_charges: form.deduction_charges !== false, identifiant_unique: form.identifiant_unique || null, nom_usuel: form.nom_usuel || null };
      if (editing === "new") { await api.post("/calendars", calPayload); showToast("Calendrier créé", "success"); }
      else { await api.patch(`/calendars/${editing}`, calPayload); showToast("Calendrier mis à jour", "success"); }
      await onRefresh(); setEditing(null);
    } catch { showToast("Erreur lors de l'enregistrement", "error"); }
    finally { setSaving(false); }
  };

  const cancel = () => { setList(calendars); setEditing(null); };
  const remove = async (id) => { if (!confirm("Supprimer ?")) return; try { await api.delete(`/calendars/${id}`); showToast("Supprimé","success"); await onRefresh(); } catch { showToast("Erreur","error"); } };
  const toggle = async (cal) => { try { await api.patch(`/calendars/${cal.id}`, { active: !cal.active }); await onRefresh(); } catch { showToast("Erreur","error"); } };

  const inp = { width: "100%", padding: "10px 14px", borderRadius: 8, border: "0.5px solid #e8e8e8", background: "#f8fafc", color: "#1e293b", fontSize: 13, fontFamily: "monospace", outline: "none", boxSizing: "border-box" };
  const lbl = { display: "block", fontSize: 11, fontWeight: 600, color: "#64748b", marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.07em" };

  const scrollTo = (id) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  const ScrollTopBtn = () => null; // replaced by floating button

  const sections = [
    {
      id: "section-sync",
      icon: (
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none">
          <path d="M4 12a8 8 0 018-8V2M20 12a8 8 0 01-8 8v2m0 0l3-3m-3 3l-3-3M4 12l-3 3m3-3L7 9" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
        </svg>
      ),
      label: "Synchronisation",
      sub: syncEnabled ? `Toutes les ${autoSync.intervalMin} min` : "Désactivée",
      color: syncEnabled ? "#5B5FE9" : "#64748b",
      bg: syncEnabled ? "linear-gradient(135deg, #fffbeb, #fef3c7)" : "#f8fafc",
      border: syncEnabled ? "#FFB99F" : "#e2e8f0",
    },
    {
      id: "section-appart",
      icon: (
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none">
          <path d="M3 9.5L12 3l9 6.5V20a1 1 0 01-1 1H4a1 1 0 01-1-1V9.5z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
          <path d="M9 21V12h6v9" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
        </svg>
      ),
      label: "Appartements",
      sub: `${list.length} logement${list.length > 1 ? "s" : ""} configuré${list.length > 1 ? "s" : ""}`,
      color: "#2563eb",
      bg: "linear-gradient(135deg, #eff6ff, #dbeafe)",
      border: "#bfdbfe",
    },
    {
      id: "section-femmes",
      icon: (
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none">
          <circle cx="12" cy="8" r="4" stroke="currentColor" strokeWidth="2"/>
          <path d="M4 20c0-4 3.6-7 8-7s8 3 8 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
        </svg>
      ),
      label: "Femmes de ménage",
      sub: `${femmes.length} personne${femmes.length > 1 ? "s" : ""} enregistrée${femmes.length > 1 ? "s" : ""}`,
      color: "#7c3aed",
      bg: "linear-gradient(135deg, #faf5ff, #ede9fe)",
      border: "#ddd6fe",
    },
    {
      id: "section-users",
      icon: (
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none">
          <circle cx="9" cy="7" r="3" stroke="currentColor" strokeWidth="2"/>
          <path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
          <circle cx="17" cy="7" r="3" stroke="currentColor" strokeWidth="2"/>
          <path d="M21 20c0-3.3-2-5.5-4-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
        </svg>
      ),
      label: "Utilisateurs",
      sub: "Gestion des accès",
      color: "#7c3aed",
      bg: "linear-gradient(135deg, #faf5ff, #ede9fe)",
      border: "#ddd6fe",
    },
    {
      id: "section-import",
      icon: (
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none">
          <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6z" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
          <path d="M14 2v6h6M12 18v-6M9 15l3 3 3-3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      ),
      label: "Import Excel",
      sub: "Booking.com / XLS",
      color: "#16a34a",
      bg: "linear-gradient(135deg, #f0fdf4, #dcfce7)",
      border: "#bbf7d0",
    },
    {
      id: "section-email",
      icon: (
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none">
          <rect x="2" y="4" width="20" height="16" rx="2" stroke="currentColor" strokeWidth="2"/>
          <path d="M2 7l10 7 10-7" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>
        </svg>
      ),
      label: "Paramètres email",
      sub: isSmtpConfigured ? smtpConfig.smtp_host : "Non configuré",
      color: isSmtpConfigured ? "#0891b2" : "#64748b",
      bg: isSmtpConfigured ? "linear-gradient(135deg, #ecfeff, #cffafe)" : "#f8fafc",
      border: isSmtpConfigured ? "#a5f3fc" : "#e2e8f0",
    },
    {
      id: "section-listes",
      icon: (
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none">
          <path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
          <rect x="9" y="3" width="6" height="4" rx="1" stroke="currentColor" strokeWidth="2"/>
          <path d="M9 12h6M9 16h4" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
        </svg>
      ),
      label: "Listes",
      sub: `${listePrestations.length} prestations · ${listeAchats.length} achats · ${listeAvances.length} dépenses`,
      color: "#0891b2",
      bg: "linear-gradient(135deg, #ecfeff, #cffafe)",
      border: "#a5f3fc",
    },
    {
      id: "section-infos-admin",
      icon: (
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none">
          <path d="M3 21h18M3 7v14M21 7v14M7 11h2M7 15h2M15 11h2M15 15h2M10 21V17h4v4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
          <path d="M3 7l9-4 9 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      ),
      label: "Infos administratives",
      sub: adminInfo.raisonSociale || "Non renseigné",
      color: "#0f766e",
      bg: "linear-gradient(135deg, #f0fdfa, #ccfbf1)",
      border: "#99f6e4",
    },
  ];

  return (
    <main style={{ padding: "32px 36px", maxWidth: 860, margin: "0 auto" }}>
      {/* ── Header ── */}
      <div style={{ marginBottom: 28 }}>
        <h1 style={{ fontFamily: "'Playfair Display', serif", fontSize: 22, fontWeight: 500, color: "#1a1a1a" }}>Administration</h1>
        <p style={{ marginTop: 6, fontSize: 13, color: "#9a9a9a" }}>Gérez vos sources iCal Booking.com & Airbnb</p>
      </div>

      {/* ── Pavés de navigation ── */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 14, marginBottom: 36 }}>
        {sections.map(s => (
          <button key={s.id} onClick={() => scrollTo(s.id)}
            style={{ background: s.bg, border: `1px solid ${s.border}`, borderRadius: 12, padding: "18px 20px", cursor: "pointer", textAlign: "left", transition: "transform 0.15s, box-shadow 0.15s", boxShadow: "none" }}
            onMouseEnter={e => { e.currentTarget.style.transform = "translateY(-2px)"; e.currentTarget.style.boxShadow = "0 6px 18px rgba(0,0,0,0.1)"; }}
            onMouseLeave={e => { e.currentTarget.style.transform = "translateY(0)"; e.currentTarget.style.boxShadow = "0 1px 4px rgba(0,0,0,0.05)"; }}
          >
            <div style={{ color: s.color, marginBottom: 10 }}>{s.icon}</div>
            <div style={{ fontSize: 14, fontWeight: 500, color: "#0f172a", marginBottom: 4 }}>{s.label}</div>
            <div style={{ fontSize: 12, color: s.color, fontWeight: 500 }}>{s.sub}</div>
            <div style={{ marginTop: 10, fontSize: 11, color: "#94a3b8", display: "flex", alignItems: "center", gap: 4 }}>
              Aller à la section
              <svg viewBox="0 0 24 24" width="10" height="10" fill="none"><path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
            </div>
          </button>
        ))}
      </div>

      {/* ── Synchronisation automatique ── */}
      <div id="section-sync" style={{ background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, padding: 24, marginBottom: 28, boxShadow: "0 1px 4px rgba(0,0,0,0.04)", scrollMarginTop: 80 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ width: 36, height: 36, borderRadius: 9, background: syncEnabled ? "#5B5FE9" : "#f1f5f9", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              <svg viewBox="0 0 24 24" width="17" height="17" fill="none">
                <path d="M4 12a8 8 0 018-8V2M20 12a8 8 0 01-8 8v2m0 0l3-3m-3 3l-3-3M4 12l-3 3m3-3L7 9" stroke={syncEnabled ? "#fff" : "#94a3b8"} strokeWidth="2" strokeLinecap="round"/>
              </svg>
            </div>
            <div>
              <h2 style={{ fontSize: 15, fontWeight: 500, color: "#0f172a" }}>Synchronisation automatique</h2>
              <p style={{ fontSize: 12, color: "#94a3b8", marginTop: 2 }}>Synchronise chaque calendrier un par un avec 5 s d'intervalle</p>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Toggle checked={syncEnabled} onChange={v => setSyncEnabled(v)} />
            <ScrollTopBtn />
          </div>
        </div>

        {/* Intervalle */}
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16, flexWrap: "wrap" }}>
          <label style={{ fontSize: 13, color: "#475569", fontWeight: 500, whiteSpace: "nowrap" }}>Intervalle :</label>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <button onClick={() => setSyncInterval(v => Math.max(1, Number(v) - 5))} style={{ width: 32, height: 32, borderRadius: 8, border: "0.5px solid #e8e8e8", background: "#f8fafc", cursor: "pointer", fontSize: 16, fontWeight: 500, color: "#475569", display: "flex", alignItems: "center", justifyContent: "center" }}>−</button>
            <input
              type="number" min="1" max="1440"
              value={syncInterval}
              onChange={e => setSyncInterval(e.target.value)}
              style={{ width: 72, padding: "6px 10px", borderRadius: 8, border: "0.5px solid #e8e8e8", fontSize: 15, fontWeight: 500, textAlign: "center", color: "#0f172a", background: "#f8fafc", outline: "none" }}
            />
            <button onClick={() => setSyncInterval(v => Math.min(1440, Number(v) + 5))} style={{ width: 32, height: 32, borderRadius: 8, border: "0.5px solid #e8e8e8", background: "#f8fafc", cursor: "pointer", fontSize: 16, fontWeight: 500, color: "#475569", display: "flex", alignItems: "center", justifyContent: "center" }}>+</button>
            <span style={{ fontSize: 13, color: "#64748b" }}>minutes</span>
          </div>

          {/* Presets */}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {[15, 30, 60, 120, 240].map(v => (
              <button key={v} onClick={() => setSyncInterval(v)} style={{ padding: "5px 12px", borderRadius: 20, border: `1px solid ${syncInterval == v ? "#5B5FE9" : "#e2e8f0"}`, background: syncInterval == v ? "#fffbeb" : "#f8fafc", color: syncInterval == v ? "#3730A3" : "#64748b", fontSize: 12, fontWeight: syncInterval == v ? 700 : 400, cursor: "pointer" }}>
                {v < 60 ? `${v}min` : `${v / 60}h`}
              </button>
            ))}
          </div>
        </div>

        {/* Statut en cours */}
        {autoSyncStatus?.running && (
          <div style={{ display: "flex", alignItems: "center", gap: 10, background: "#EEF2FF", border: "1px solid #FFB99F", borderRadius: 10, padding: "10px 16px", marginBottom: 12 }}>
            <Spinner size={14} color="#5B5FE9" />
            <span style={{ fontSize: 13, color: "#3730A3", fontWeight: 500 }}>
              Synchronisation en cours… {autoSyncStatus.calName && <strong>{autoSyncStatus.current}/{autoSyncStatus.total} — {autoSyncStatus.calName}</strong>}
            </span>
          </div>
        )}

        {/* Countdown */}
        {syncEnabled && !autoSyncStatus?.running && autoSyncStatus?.nextIn != null && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 10, padding: "10px 16px", marginBottom: 12 }}>
            <span style={{ fontSize: 16 }}><Timer size="1em" /></span>
            <span style={{ fontSize: 13, color: "#15803d", fontWeight: 500 }}>
              Prochaine synchronisation dans{" "}
              <strong>
                {autoSyncStatus.nextIn >= 60
                  ? `${Math.floor(autoSyncStatus.nextIn / 60)}min ${autoSyncStatus.nextIn % 60}s`
                  : `${autoSyncStatus.nextIn}s`}
              </strong>
            </span>
          </div>
        )}

        {/* Rapport post-sync */}
        {!autoSyncStatus?.running && autoSyncStatus?.doneAt && autoSyncStatus?.results?.length > 0 && (
          <div style={{ background: "#f9f8f6", border: "0.5px solid #e8e8e8", borderRadius: 10, padding: "14px 16px", marginBottom: 12 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
              <span style={{ fontSize: 13, fontWeight: 500, color: "#1e293b" }}>
                <CheckCircle2 size="1em" /> Sync terminée — {autoSyncStatus.results.filter(r => r.status === "success").length}/{autoSyncStatus.results.length} calendriers OK
              </span>
              <button onClick={() => setAutoSyncStatus(s => ({ ...s, doneAt: null }))} style={{ background: "none", border: "none", cursor: "pointer", color: "#94a3b8", fontSize: 16 }}><X size="1em" /></button>
            </div>
            {autoSyncStatus.emptyCals?.length > 0 && (
              <div style={{ background: "#fef3c7", border: "1px solid #FFB99F", borderRadius: 8, padding: "10px 14px" }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: "#92400e", marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}>
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none"><path d="M12 9v4M12 17h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" stroke="#92400e" strokeWidth="2" strokeLinecap="round"/></svg>
                  {autoSyncStatus.emptyCals.length} calendrier{autoSyncStatus.emptyCals.length > 1 ? "s" : ""} sans données — lien iCal peut-être obsolète
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  {autoSyncStatus.emptyCals.map(cal => (
                    <div key={cal.id} style={{ display: "flex", alignItems: "center", gap: 8, background: "#fff", borderRadius: 6, padding: "6px 10px", border: "1px solid #FFB99F44" }}>
                      <span style={{ fontSize: 13 }}><Home size="1em" /></span>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 12, fontWeight: 600, color: "#78350f" }}>{cal.name}</div>
                        <div style={{ fontSize: 10, color: "#92400e", opacity: 0.7, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 320 }}>{cal.ical_url}</div>
                      </div>
                      <span style={{ fontSize: 10, background: "#EEF2FF", color: "#5B5FE9", padding: "2px 8px", borderRadius: 20, fontWeight: 600 }}>0 événement</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {autoSyncStatus.emptyCals?.length === 0 && (
              <div style={{ fontSize: 12, color: "#15803d" }}>Tous les calendriers ont retourné des données <Check size="1em" /></div>
            )}
          </div>
        )}

        {/* Boutons */}
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <button
            onClick={onSyncNow}
            disabled={autoSyncStatus?.running}
            style={{ padding: "9px 18px", borderRadius: 9, border: "1px solid #5B5FE9", cursor: autoSyncStatus?.running ? "not-allowed" : "pointer", background: "#fffbeb", color: "#3730A3", fontWeight: 600, fontSize: 13, display: "flex", alignItems: "center", gap: 6, opacity: autoSyncStatus?.running ? 0.5 : 1 }}
          >
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none"><path d="M4 12a8 8 0 018-8V2M20 12a8 8 0 01-8 8v2m0 0l3-3m-3 3l-3-3" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
            Lancer maintenant
          </button>
          <button
            onClick={applyAutoSync}
            style={{ padding: "9px 20px", borderRadius: 9, border: "none", cursor: "pointer", background: "#5B5FE9", color: "#fff", fontWeight: 600, fontSize: 13 }}
          >
            Enregistrer
          </button>
        </div>
      </div>

      <div id="section-appart" style={{ scrollMarginTop: 80 }}>
      {/* En-tête section appartements */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
        <div>
          <h2 style={{ fontFamily: "'Playfair Display', serif", fontSize: 20, fontWeight: 500, color: "#1a1a1a" }}><Home size="1em" /> Appartements</h2>
          <p style={{ fontSize: 13, color: "#9a9a9a", marginTop: 3 }}>{list.length} logement{list.length > 1 ? "s" : ""} configuré{list.length > 1 ? "s" : ""}</p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <button onClick={startCreate} style={{ padding: "10px 20px", borderRadius: 10, border: "1px solid #5B5FE9", cursor: "pointer", background: "#fffbeb", color: "#3730A3", fontWeight: 600, fontSize: 13, display: "flex", alignItems: "center", gap: 6, whiteSpace: "nowrap" }}>
          <span style={{ fontSize: 18 }}>+</span> Ajouter un logement
        </button>
        <ScrollTopBtn />
        </div>
      </div>
      <div style={{ background: "#fffbeb", border: "1px solid #FFB99F", borderRadius: 10, padding: "14px 20px", marginBottom: 24, fontSize: 12, color: "#78350f", lineHeight: 1.8 }}>
        <strong style={{ display: "block", marginBottom: 4 }}><Lightbulb size="1em" /> Comment obtenir votre lien iCal ?</strong>
        <strong style={{ color: "#1d4ed8" }}>Booking.com</strong> : Extranet → Calendrier → Exporter → Copier le lien iCal<br/>
        <strong style={{ color: "#e11d48" }}>Airbnb</strong> : Tableau de bord hôte → Calendrier → Disponibilité → Exporter le calendrier
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {list.map(cal => (
          <div key={cal.id} style={{ background: "#fff", border: `1px solid ${editing === cal.id ? "#5B5FE9" : "#e2e8f0"}`, borderRadius: 12, padding: 20, boxShadow: "none", transition: "border-color 0.2s" }}>
            {editing === cal.id ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <div style={{ display: "flex", gap: 12 }}>
                  <div style={{ flex: 1 }}>
                    <label style={lbl}>Nom du logement</label>
                    <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} style={inp} placeholder="Nom du logement" autoFocus />
                  </div>
                  <div style={{ minWidth: 170 }}>
                    <label style={lbl}>Plateforme</label>
                    <select value={form.platform} onChange={e => setForm(f => ({ ...f, platform: e.target.value }))} style={inp}>
                      <option value="booking">Booking.com</option>
                      <option value="airbnb">Airbnb</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label style={lbl}>URL iCal</label>
                  <input value={form.ical_url} onChange={e => setForm(f => ({ ...f, ical_url: e.target.value }))} style={inp} placeholder="Collez l'URL iCal ici" />
                </div>
                <div style={{ minWidth: 200 }}>
                  <label style={lbl}>Propriétaire</label>
                  <select value={form.proprietaire_id || ""} onChange={e => setForm(f => ({ ...f, proprietaire_id: e.target.value }))} style={{ ...inp, fontFamily: "inherit" }}>
                    <option value="">— Aucun —</option>
                    {proprietaires.map(p => (
                      <option key={p.id} value={p.id}>{p.prenom ? `${p.prenom} ${p.full_name}` : p.full_name || p.username}</option>
                    ))}
                  </select>
                </div>
                <div style={{ minWidth: 160 }}>
                  <label style={lbl}>% Commission EDEN Flat</label>
                  <div style={{ position: "relative" }}>
                    <input
                      type="number" min="0" max="100" step="0.1"
                      value={form.pct_eden_flat ?? ""}
                      onChange={e => setForm(f => ({ ...f, pct_eden_flat: e.target.value }))}
                      placeholder="0"
                      style={{ ...inp, paddingRight: 32 }}
                    />
                    <span style={{ position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)", fontSize: 13, color: "#9a9a9a", pointerEvents: "none" }}>%</span>
                  </div>
                  <p style={{ fontSize: 11, color: "#94a3b8", marginTop: 4 }}>Taux prélevé par EDEN Flat sur le CA brut</p>
                </div>
                <div>
                  <label style={lbl}><MapPin size="1em" /> Adresse de l'appartement</label>
                  <input
                    value={form.adresse ?? ""}
                    onChange={e => setForm(f => ({ ...f, adresse: e.target.value }))}
                    placeholder="Ex : 12 rue de la Paix, 75001 Paris"
                    style={inp}
                  />
                </div>
                <div>
                  <label style={lbl}><Tag size="1em" /> Nom usuel de l'appartement</label>
                  <input
                    value={form.nom_usuel ?? ""}
                    onChange={e => setForm(f => ({ ...f, nom_usuel: e.target.value }))}
                    placeholder="Ex : Studio Voltaire, T2 Montmartre…"
                    style={inp}
                  />
                  <p style={{ fontSize: 11, color: "#94a3b8", marginTop: 4 }}>Nom court affiché sur la fiche ménage</p>
                </div>
                <div>
                  <label style={lbl}><Hash size="1em" /> Identifiant unique</label>
                  <input
                    value={form.identifiant_unique ?? ""}
                    onChange={e => setForm(f => ({ ...f, identifiant_unique: e.target.value }))}
                    placeholder="Ex : 1639717079019775578"
                    style={{ ...inp, fontFamily: "monospace", letterSpacing: "0.05em" }}
                  />
                  <p style={{ fontSize: 11, color: "#94a3b8", marginTop: 4 }}>Identifiant plateforme (Booking, Airbnb…)</p>
                </div>
                <div>
                  <label style={lbl}><Key size="1em" /> Code boîte à clés</label>
                  <input
                    value={form.code_entree ?? ""}
                    readOnly
                    placeholder="Non encore renseigné par la femme de ménage"
                    style={{ ...inp, background: form.code_entree ? "#eff6ff" : "#f8fafc", color: form.code_entree ? "#0891b2" : "#94a3b8", fontWeight: form.code_entree ? 700 : 400, fontSize: form.code_entree ? 15 : 13, letterSpacing: form.code_entree ? "0.1em" : 0, border: form.code_entree ? "1px solid #bae6fd" : "1px solid #e2e8f0", cursor: "not-allowed" }}
                  />
                  {form.code_entree_updated_at ? (
                    <p style={{ fontSize: 11, color: "#0891b2", marginTop: 4 }}>
                      <Clock size="1em" /> Dernière mise à jour : <strong>{new Date(form.code_entree_updated_at).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}</strong>
                    </p>
                  ) : (
                    <p style={{ fontSize: 11, color: "#94a3b8", marginTop: 4 }}>Code renseigné par la femme de ménage — lecture seule</p>
                  )}
                </div>
                <div>
                  <label style={lbl}><Banknote size="1em" /> Déduction des charges avant répartition</label>
                  <div style={{ display: "flex", gap: 8 }}>
                    {[{ val: true, label: "Oui" }, { val: false, label: "Non" }].map(({ val, label }) => {
                      const active = (form.deduction_charges !== false) === val;
                      return (
                        <button key={label} type="button"
                          onClick={() => setForm(f => ({ ...f, deduction_charges: val }))}
                          style={{ flex: 1, padding: "10px 0", borderRadius: 9, border: `2px solid ${active ? (val ? "#16a34a" : "#ef4444") : "#e2e8f0"}`, background: active ? (val ? "#f0fdf4" : "#fef2f2") : "#f8fafc", color: active ? (val ? "#16a34a" : "#ef4444") : "#64748b", fontWeight: active ? 700 : 500, fontSize: 14, cursor: "pointer", transition: "all 0.15s" }}>
                          {val ? "" : ""}{label}
                        </button>
                      );
                    })}
                  </div>
                  <p style={{ fontSize: 11, color: "#94a3b8", marginTop: 4 }}>Les charges (ménage, achats…) sont déduites du CA avant le calcul de la part propriétaire</p>
                </div>
                <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                  <button onClick={cancel} style={{ padding: "8px 18px", borderRadius: 8, border: "0.5px solid #e8e8e8", cursor: "pointer", background: "#f8fafc", color: "#64748b", fontWeight: 500, fontSize: 13 }}>Annuler</button>
                  <button onClick={save} disabled={saving} style={{ padding: "8px 18px", borderRadius: 8, border: "none", cursor: "pointer", background: saving ? "#e2e8f0" : "#5B5FE9", color: saving ? "#94a3b8" : "#fff", fontWeight: 600, fontSize: 13 }}>
                    {saving ? "Enregistrement…" : "Enregistrer"}
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                <div style={{ width: 36, height: 36, borderRadius: 9, background: cal.platform === "booking" ? "#003580" : "#FF5A5F", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                  <span style={{ color: "#fff", fontSize: 12, fontWeight: 500 }}>{cal.platform === "booking" ? "B." : "Air"}</span>
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 14, color: cal.active ? "#0f172a" : "#94a3b8" }}>{cal.name || "Sans nom"}</div>
                  <div style={{ fontSize: 11, fontFamily: "monospace", color: "#94a3b8", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", marginTop: 2 }}>{cal.ical_url || "URL non renseignée"}</div>
                  {cal.proprietaire_id && (() => { const p = proprietaires.find(pr => pr.id === cal.proprietaire_id); return p ? <div style={{ fontSize: 11, color: "#5B5FE9", marginTop: 2, fontFamily: "inherit" }}><Home size="1em" /> {p.prenom ? `${p.prenom} ${p.full_name}` : p.full_name || p.username}</div> : null; })()}
                  {cal.adresse && <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}><MapPin size="1em" /> {cal.adresse}</div>}
                  {cal.code_entree && (
                    <div style={{ fontSize: 11, color: "#0891b2", marginTop: 2 }}>
                      <Key size="1em" /> Boîte à clés : <strong>{cal.code_entree}</strong>
                      {cal.code_entree_updated_at && (
                        <span style={{ marginLeft: 8, color: "#94a3b8", fontWeight: 400 }}>
                          — {new Date(cal.code_entree_updated_at).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                        </span>
                      )}
                    </div>
                  )}
                  {cal.pct_eden_flat > 0 && <div style={{ fontSize: 11, color: "#7c3aed", marginTop: 2 }}>EDEN Flat : <strong>{cal.pct_eden_flat}%</strong></div>}
                  <div style={{ fontSize: 11, marginTop: 2, color: cal.deduction_charges !== false ? "#16a34a" : "#ef4444" }}>
                    {cal.deduction_charges !== false ? "Charges déduites avant répartition" : "Charges non déduites avant répartition"}
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
                  <Toggle checked={cal.active} onChange={() => toggle(cal)} />
                  {cal.ical_url && (
                    <button
                      onClick={() => syncCal(cal.id)}
                      disabled={syncingCal[cal.id]}
                      title="Synchroniser ce logement"
                      style={{ background: syncingCal[cal.id] ? "#f1f5f9" : "#f0fdf4", border: `1px solid ${syncingCal[cal.id] ? "#e2e8f0" : "#86efac"}`, borderRadius: 8, cursor: syncingCal[cal.id] ? "not-allowed" : "pointer", padding: "4px 8px", display: "flex", alignItems: "center", gap: 4 }}>
                      {syncingCal[cal.id]
                        ? <Spinner size={12} color="#94a3b8" />
                        : <span style={{ fontSize: 14 }}><RefreshCw size="1em" /></span>}
                    </button>
                  )}
                  <button onClick={() => { setEditing(cal.id); setForm({ ...cal, ical_url: cal.ical_url || "", proprietaire_id: cal.proprietaire_id || "", pct_eden_flat: cal.pct_eden_flat ?? "", adresse: cal.adresse || "", code_entree: cal.code_entree || "", code_entree_updated_at: cal.code_entree_updated_at || "", deduction_charges: cal.deduction_charges !== false, identifiant_unique: cal.identifiant_unique || "", nom_usuel: cal.nom_usuel || "" }); }} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 16, padding: "4px 6px" }}><Pencil size="1em" /></button>
                  <button onClick={() => remove(cal.id)} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 16, padding: "4px 6px" }}><Trash2 size="1em" /></button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      </div>{/* /section-appart */}

      {/* ── Section Femmes de ménage ── */}
      <div id="section-femmes" style={{ marginTop: 48, scrollMarginTop: 80 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
          <div>
            <h2 style={{ fontFamily: "'Playfair Display', serif", fontSize: 22, fontWeight: 500, color: "#1a1a1a" }}><UserCircle size="1em" /> Femmes de ménage</h2>
            <p style={{ marginTop: 4, fontSize: 13, color: "#9a9a9a" }}>Ces noms apparaîtront dans le planning ménage</p>
          </div>
          <button
            onClick={sendAllPlannings}
            disabled={sendingAll || femmes.length === 0}
            style={{
              padding: "10px 20px", borderRadius: 10, border: "none", cursor: sendingAll || femmes.length === 0 ? "not-allowed" : "pointer",
              background: allSent ? "linear-gradient(135deg, #16a34a, #15803d)" : sendingAll ? "#e2e8f0" : "linear-gradient(135deg, #2563eb, #1d4ed8)",
              color: sendingAll ? "#94a3b8" : "#fff", fontWeight: 500, fontSize: 13,
              display: "flex", alignItems: "center", gap: 8,
              boxShadow: sendingAll ? "none" : "0 4px 14px rgba(37,99,235,0.3)",
              transition: "all 0.3s", opacity: femmes.length === 0 ? 0.4 : 1,
            }}
          >
            {sendingAll ? (
              <><Spinner size={14} color="#94a3b8" /> Envoi en cours…</>
            ) : allSent ? (
              <><svg viewBox="0 0 24 24" width="15" height="15" fill="none"><path d="M5 13l4 4L19 7" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/></svg> Tous envoyés !</>
            ) : (
              <><svg viewBox="0 0 24 24" width="15" height="15" fill="none"><path d="M22 2L11 13M22 2L15 22l-4-9-9-4 20-7z" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg> Envoyer tous les plannings</>
            )}
          </button>
          <ScrollTopBtn />
        </div>        {/* ── Formulaire ajout ── */}
        <div style={{ background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, padding: 20, marginBottom: 16, boxShadow: "none" }}>
          <div style={{ display: "grid", gridTemplateColumns: "2fr 2fr 1fr", gap: 12, marginBottom: 12 }}>
            <div>
              <label style={lbl}>Nom complet</label>
              <input
                value={newFemme.name}
                onChange={e => setNewFemme(f => ({ ...f, name: e.target.value }))}
                onKeyDown={e => e.key === "Enter" && addFemme()}
                placeholder="Ex : Mme Dupont"
                style={inp}
              />
            </div>
            <div>
              <label style={lbl}>Email</label>
              <input
                type="email"
                value={newFemme.email}
                onChange={e => setNewFemme(f => ({ ...f, email: e.target.value }))}
                placeholder="ex@email.com"
                style={inp}
              />
            </div>
            <div>
              <label style={lbl}>Tarif horaire (€)</label>
              <input
                type="number"
                min="0"
                step="0.5"
                value={newFemme.tarifHoraire}
                onChange={e => setNewFemme(f => ({ ...f, tarifHoraire: e.target.value }))}
                placeholder="15.00"
                style={inp}
              />
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "2fr 2fr 1fr", gap: 12, marginBottom: 12 }}>
            <div>
              <label style={lbl}>Raison sociale</label>
              <input
                value={newFemme.raisonSociale}
                onChange={e => setNewFemme(f => ({ ...f, raisonSociale: e.target.value }))}
                placeholder="Ex : SARL Dupont Services"
                style={inp}
              />
            </div>
            <div>
              <label style={lbl}>N° SIRET</label>
              <input
                value={newFemme.siret}
                onChange={e => setNewFemme(f => ({ ...f, siret: e.target.value }))}
                placeholder="Ex : 123 456 789 00012"
                style={inp}
              />
            </div>
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button onClick={addFemme} style={{ padding: "9px 20px", borderRadius: 8, border: "1px solid #5B5FE9", cursor: "pointer", background: "#fffbeb", color: "#3730A3", fontWeight: 600, fontSize: 13, display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ fontSize: 18 }}>+</span> Ajouter
            </button>
          </div>
        </div>

        {/* Liste */}
        {femmes.length === 0 ? (
          <div style={{ textAlign: "center", padding: 32, background: "#fff", border: "1px dashed #e2e8f0", borderRadius: 12, color: "#94a3b8", fontSize: 13 }}>
            Aucune femme de ménage — remplissez le formulaire ci-dessus.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {femmes.map((femme, i) => (
              <div key={i} style={{ background: "#fff", border: `1px solid ${editingFemme?.index === i ? "#5B5FE9" : "#e2e8f0"}`, borderRadius: 10, padding: "14px 18px", boxShadow: "none", transition: "border-color 0.2s" }}>
                {editingFemme?.index === i ? (
                  // ── Mode édition ──
                  <div>
                    <div style={{ display: "grid", gridTemplateColumns: "2fr 2fr 1fr", gap: 12, marginBottom: 12 }}>
                      <div>
                        <label style={lbl}>Nom complet</label>
                        <input
                          value={editingFemme.data.name}
                          onChange={e => setEditingFemme(f => ({ ...f, data: { ...f.data, name: e.target.value } }))}
                          onKeyDown={e => { if (e.key === "Enter") saveEditFemme(); if (e.key === "Escape") setEditingFemme(null); }}
                          autoFocus
                          style={inp}
                        />
                      </div>
                      <div>
                        <label style={lbl}>Email</label>
                        <input
                          type="email"
                          value={editingFemme.data.email}
                          onChange={e => setEditingFemme(f => ({ ...f, data: { ...f.data, email: e.target.value } }))}
                          style={inp}
                          placeholder="ex@email.com"
                        />
                      </div>
                      <div>
                        <label style={lbl}>Tarif horaire (€)</label>
                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          value={editingFemme.data.tarifHoraire}
                          onChange={e => setEditingFemme(f => ({ ...f, data: { ...f.data, tarifHoraire: e.target.value } }))}
                          style={inp}
                          placeholder="15.00"
                        />
                      </div>
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "2fr 2fr 1fr", gap: 12, marginBottom: 12 }}>
                      <div>
                        <label style={lbl}>Raison sociale</label>
                        <input
                          value={editingFemme.data.raisonSociale || ""}
                          onChange={e => setEditingFemme(f => ({ ...f, data: { ...f.data, raisonSociale: e.target.value } }))}
                          style={inp}
                          placeholder="Ex : SARL Dupont Services"
                        />
                      </div>
                      <div>
                        <label style={lbl}>N° SIRET</label>
                        <input
                          value={editingFemme.data.siret || ""}
                          onChange={e => setEditingFemme(f => ({ ...f, data: { ...f.data, siret: e.target.value } }))}
                          style={inp}
                          placeholder="Ex : 123 456 789 00012"
                        />
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                      <button onClick={() => setEditingFemme(null)} style={{ padding: "6px 16px", borderRadius: 7, border: "0.5px solid #e8e8e8", background: "#f8fafc", color: "#64748b", fontSize: 12, cursor: "pointer" }}>Annuler</button>
                      <button onClick={saveEditFemme} style={{ padding: "6px 16px", borderRadius: 7, border: "none", background: "#5B5FE9", color: "#fff", fontWeight: 600, fontSize: 12, cursor: "pointer" }}>Enregistrer</button>
                    </div>
                  </div>
                ) : (
                  // ── Mode affichage ──
                  <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                    <div style={{ width: 40, height: 40, borderRadius: "50%", background: `hsl(${(i * 67) % 360}, 60%, 88%)`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      <span style={{ fontSize: 18 }}><UserCircle size="1em" /></span>
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 14, color: "#0f172a" }}>{femme.name}</div>
                      <div style={{ display: "flex", gap: 16, marginTop: 3, flexWrap: "wrap" }}>
                        {femme.email ? (
                          <span style={{ fontSize: 12, color: "#64748b", display: "flex", alignItems: "center", gap: 4 }}>
                            <svg viewBox="0 0 24 24" width="12" height="12" fill="none"><rect x="2" y="4" width="20" height="16" rx="2" stroke="#94a3b8" strokeWidth="1.8"/><path d="M2 7l10 7 10-7" stroke="#94a3b8" strokeWidth="1.8"/></svg>
                            {femme.email}
                          </span>
                        ) : (
                          <span style={{ fontSize: 12, color: "#cbd5e1", fontStyle: "italic" }}>Pas d'email</span>
                        )}
                        {femme.tarifHoraire ? (
                          <span style={{ fontSize: 12, fontWeight: 500, color: "#16a34a", background: "#f0fdf4", border: "1px solid #bbf7d0", padding: "1px 10px", borderRadius: 20 }}>
                            {parseFloat(femme.tarifHoraire).toFixed(2)} €/h
                          </span>
                        ) : (
                          <span style={{ fontSize: 12, color: "#cbd5e1", fontStyle: "italic" }}>Tarif non renseigné</span>
                        )}
                      </div>
                      {(femme.raisonSociale || femme.siret) && (
                        <div style={{ display: "flex", gap: 16, marginTop: 3, flexWrap: "wrap" }}>
                          {femme.raisonSociale && (
                            <span style={{ fontSize: 11, color: "#64748b", display: "flex", alignItems: "center", gap: 4 }}>
                              <Building2 size="1em" /> {femme.raisonSociale}
                            </span>
                          )}
                          {femme.siret && (
                            <span style={{ fontSize: 11, color: "#64748b", fontFamily: "monospace" }}>
                              SIRET : {femme.siret}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                    <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                      {/* Bouton aperçu planning */}
                      <button onClick={() => previewPlanning(femme)} title="Voir le planning avant envoi"
                        style={{ padding: "6px 12px", borderRadius: 7, border: "1px solid #e2e8f0", background: "#f8fafc", color: "#475569", cursor: "pointer", fontSize: 13, fontWeight: 600, display: "flex", alignItems: "center", gap: 5 }}>
                        <svg viewBox="0 0 24 24" width="13" height="13" fill="none"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" stroke="currentColor" strokeWidth="1.8"/><circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.8"/></svg>
                        Aperçu planning
                      </button>
                      {/* Bouton email récapitulatif */}
                      <button
                        onClick={() => sendEmailRecap(femme, i)}
                        disabled={sendingEmail[i]}
                        title={femme.email ? `Envoyer le récapitulatif à ${femme.email}` : "Aucun email renseigné"}
                        style={{
                          padding: "6px 12px", borderRadius: 7, border: `1px solid ${emailSent[i] ? "#bbf7d0" : femme.email ? "#bfdbfe" : "#e2e8f0"}`,
                          background: emailSent[i] ? "#f0fdf4" : femme.email ? "#eff6ff" : "#f8fafc",
                          color: emailSent[i] ? "#16a34a" : femme.email ? "#2563eb" : "#cbd5e1",
                          cursor: femme.email ? "pointer" : "not-allowed",
                          fontSize: 13, fontWeight: 600,
                          display: "flex", alignItems: "center", gap: 5,
                          transition: "all 0.2s",
                          opacity: sendingEmail[i] ? 0.6 : 1,
                        }}
                      >
                        {sendingEmail[i] ? (
                          <Spinner size={13} color="#2563eb" />
                        ) : emailSent[i] ? (
                          <svg viewBox="0 0 24 24" width="13" height="13" fill="none"><path d="M5 13l4 4L19 7" stroke="#16a34a" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
                        ) : (
                          <svg viewBox="0 0 24 24" width="13" height="13" fill="none">
                            <rect x="2" y="4" width="20" height="16" rx="2" stroke="currentColor" strokeWidth="1.8"/>
                            <path d="M2 7l10 7 10-7" stroke="currentColor" strokeWidth="1.8"/>
                          </svg>
                        )}
                        {emailSent[i] ? "Envoyé !" : "Envoyer planning"}
                      </button>
                      <button onClick={() => setEditingFemme({ index: i, data: { ...femme } })} style={{ background: "none", border: "0.5px solid #e8e8e8", borderRadius: 7, cursor: "pointer", fontSize: 14, padding: "5px 8px" }}><Pencil size="1em" /></button>
                      <button onClick={() => removeFemme(i)} style={{ background: "none", border: "1px solid #fee2e2", borderRadius: 7, cursor: "pointer", fontSize: 14, padding: "5px 8px" }}><Trash2 size="1em" /></button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── Planification envoi automatique ── */}
      <div style={{ marginTop: 24, background: "#fff", border: `2px solid ${scheduleConfig.enabled ? "#bbf7d0" : "#e2e8f0"}`, borderRadius: 12, padding: 28, boxShadow: "none" }}>

        {/* Header planification */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{ width: 40, height: 40, borderRadius: 10, background: scheduleConfig.enabled ? "linear-gradient(135deg, #16a34a, #15803d)" : "#f1f5f9", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none">
                <rect x="3" y="4" width="18" height="18" rx="2" stroke={scheduleConfig.enabled ? "#fff" : "#94a3b8"} strokeWidth="2"/>
                <path d="M16 2v4M8 2v4M3 10h18" stroke={scheduleConfig.enabled ? "#fff" : "#94a3b8"} strokeWidth="2" strokeLinecap="round"/>
                <circle cx="12" cy="16" r="2" fill={scheduleConfig.enabled ? "#fff" : "#94a3b8"}/>
              </svg>
            </div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 500, color: "#0f172a" }}>Envoi automatique des plannings</div>
              <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 2 }}>
                {scheduleConfig.enabled
                  ? `Actif — tous les ${scheduleConfig.periodicite === "semaine" ? joursLabel[scheduleConfig.jour_semaine] + "s" : "1er du mois"} à ${scheduleConfig.heure}`
                  : "Désactivé — les plannings sont envoyés manuellement"}
              </div>
            </div>
          </div>
          <Toggle checked={scheduleForm.enabled} onChange={v => setScheduleForm(f => ({ ...f, enabled: v }))} />
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 16, marginBottom: 20 }}>
          {/* Périodicité */}
          <div>
            <label style={lbl}>Périodicité</label>
            <div style={{ display: "flex", gap: 8 }}>
              {[["semaine", "Hebdo"], ["mois", "Mensuel"]].map(([val, label]) => (
                <button key={val} onClick={() => setScheduleForm(f => ({ ...f, periodicite: val }))}
                  style={{ flex: 1, padding: "10px 0", borderRadius: 8, border: `2px solid ${scheduleForm.periodicite === val ? "#16a34a" : "#e2e8f0"}`, background: scheduleForm.periodicite === val ? "#f0fdf4" : "#f8fafc", color: scheduleForm.periodicite === val ? "#15803d" : "#64748b", fontWeight: 500, fontSize: 13, cursor: "pointer", transition: "all 0.15s" }}>
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Jour (semaine ou mois selon sélection) */}
          <div>
            <label style={lbl}>{scheduleForm.periodicite === "semaine" ? "Jour de la semaine" : "Jour du mois"}</label>
            {scheduleForm.periodicite === "semaine" ? (
              <select value={scheduleForm.jour_semaine} onChange={e => setScheduleForm(f => ({ ...f, jour_semaine: e.target.value }))} style={inp}>
                {Object.entries(joursLabel).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            ) : (
              <select value={scheduleForm.jour_mois} onChange={e => setScheduleForm(f => ({ ...f, jour_mois: e.target.value }))} style={inp}>
                {Array.from({ length: 28 }, (_, i) => i + 1).map(d => (
                  <option key={d} value={String(d)}>{d === 1 ? "1er" : d + "ème"}</option>
                ))}
              </select>
            )}
          </div>

          {/* Heure d'envoi */}
          <div>
            <label style={lbl}>Heure d'envoi</label>
            <input type="time" value={scheduleForm.heure} onChange={e => setScheduleForm(f => ({ ...f, heure: e.target.value }))} style={inp} />
          </div>
        </div>

        {/* Résumé */}
        {scheduleForm.enabled && (
          <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 9, padding: "12px 16px", marginBottom: 20, fontSize: 13, color: "#15803d", fontWeight: 500, lineHeight: 1.7 }}>
            <Send size="1em" /> Les plannings seront envoyés automatiquement chaque{" "}
            <strong>
              {scheduleForm.periodicite === "semaine"
                ? joursLabel[scheduleForm.jour_semaine]
                : `${scheduleForm.jour_mois === "1" ? "1er" : scheduleForm.jour_mois + "ème"} du mois`}
            </strong>{" "}
            à <strong>{scheduleForm.heure}</strong> à toutes les femmes de ménage ayant un email.
            {nextRun && (
              <div style={{ marginTop: 6, fontSize: 12, color: "#16a34a", display: "flex", alignItems: "center", gap: 6 }}>
                <svg viewBox="0 0 24 24" width="12" height="12" fill="none"><circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2"/><path d="M12 6v6l4 2" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
                Prochain envoi : <strong>{new Date(nextRun).toLocaleString("fr-FR", { weekday:"long", day:"numeric", month:"long", hour:"2-digit", minute:"2-digit" })}</strong>
              </div>
            )}
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <button onClick={saveScheduleConfig} disabled={savingSchedule}
            style={{ padding: "9px 22px", borderRadius: 9, border: "none", cursor: "pointer", background: savingSchedule ? "#e2e8f0" : "linear-gradient(135deg, #16a34a, #15803d)", color: savingSchedule ? "#94a3b8" : "#fff", fontWeight: 600, fontSize: 13, display: "flex", alignItems: "center", gap: 6, boxShadow: savingSchedule ? "none" : "0 4px 12px rgba(22,163,74,0.3)" }}>
            {savingSchedule ? <Spinner size={13} color="#94a3b8" /> : null}
            {savingSchedule ? "Enregistrement…" : "Enregistrer la planification"}
          </button>
        </div>
      </div>

      {/* ── Section Utilisateurs ── */}
      <div id="section-users" style={{ marginTop: 48, scrollMarginTop: 80 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
          <div>
            <h2 style={{ fontFamily: "'Playfair Display', serif", fontSize: 22, fontWeight: 500, color: "#1a1a1a" }}><Users size="1em" /> Gestion des utilisateurs</h2>
            <p style={{ marginTop: 4, fontSize: 13, color: "#9a9a9a" }}>Créez et gérez les accès à SYNCLEAN par rôle</p>
          </div>
          <ScrollTopBtn />
        </div>
        <UsersView showToast={showToast} />
      </div>

      {/* ── Section Import Excel ── */}
      <div id="section-import" style={{ marginTop: 48, scrollMarginTop: 80 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
          <div>
            <h2 style={{ fontFamily: "'Playfair Display', serif", fontSize: 22, fontWeight: 500, color: "#1a1a1a" }}><Download size="1em" /> Enrichissement depuis Excel Booking.com</h2>
            <p style={{ marginTop: 4, fontSize: 13, color: "#9a9a9a" }}>Complète automatiquement le nom du client, le montant et le n° de réservation des réservations existantes</p>
          </div>
          <ScrollTopBtn />
        </div>
        <ImportExcelSection showToast={showToast} onRefresh={onRefresh} />
      </div>

      {/* ── Section Paramètres email SMTP ── */}
      <div id="section-email" style={{ marginTop: 48, scrollMarginTop: 80 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
          <div>
            <h2 style={{ fontFamily: "'Playfair Display', serif", fontSize: 22, fontWeight: 500, color: "#1a1a1a" }}><Mail size="1em" /> Paramètres email</h2>
            <p style={{ marginTop: 4, fontSize: 13, color: "#9a9a9a" }}>Configurez le serveur SMTP pour envoyer les plannings sans ouvrir un client mail</p>
          </div>
          <ScrollTopBtn />
        </div>

        <div style={{ background: "#fff", border: `2px solid ${isSmtpConfigured ? "#a5f3fc" : "#e2e8f0"}`, borderRadius: 12, padding: 28, boxShadow: "none" }}>
          {/* Statut */}
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 24, padding: "10px 16px", borderRadius: 10, background: isSmtpConfigured ? "#ecfeff" : "#f8fafc", border: `1px solid ${isSmtpConfigured ? "#a5f3fc" : "#e2e8f0"}` }}>
            <div style={{ width: 10, height: 10, borderRadius: "50%", background: isSmtpConfigured ? "#06b6d4" : "#cbd5e1", flexShrink: 0 }} />
            <span style={{ fontSize: 13, fontWeight: 600, color: isSmtpConfigured ? "#0891b2" : "#94a3b8" }}>
              {isSmtpConfigured ? `SMTP configuré — ${smtpConfig.smtp_host}:${smtpConfig.smtp_port || 587}` : "SMTP non configuré — les emails utiliseront votre client mail par défaut"}
            </span>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 16 }}>
            <div>
              <label style={lbl}>Serveur SMTP</label>
              <input value={smtpForm.smtp_host || ""} onChange={e => setSmtpForm(f => ({ ...f, smtp_host: e.target.value }))} placeholder="smtp.gmail.com" style={inp} />
            </div>
            <div>
              <label style={lbl}>Port</label>
              <select value={smtpForm.smtp_port || "587"} onChange={e => setSmtpForm(f => ({ ...f, smtp_port: e.target.value }))} style={inp}>
                <option value="587">587 — TLS (recommandé)</option>
                <option value="465">465 — SSL</option>
                <option value="25">25 — Non sécurisé</option>
              </select>
            </div>
            <div>
              <label style={lbl}>Email expéditeur</label>
              <input type="email" value={smtpForm.sender_email || ""} onChange={e => setSmtpForm(f => ({ ...f, sender_email: e.target.value }))} placeholder="planning@monentreprise.com" style={inp} />
            </div>
            <div>
              <label style={lbl}>Nom affiché</label>
              <input value={smtpForm.sender_name || ""} onChange={e => setSmtpForm(f => ({ ...f, sender_name: e.target.value }))} placeholder="SYNCLEAN Planning" style={inp} />
            </div>
            <div>
              <label style={lbl}>Login SMTP</label>
              <input value={smtpForm.smtp_user || ""} onChange={e => setSmtpForm(f => ({ ...f, smtp_user: e.target.value }))} placeholder="Souvent identique à l'email" style={inp} />
            </div>
            <div>
              <label style={lbl}>Mot de passe SMTP</label>
              <input type="password" value={smtpForm.smtp_password || ""} onChange={e => setSmtpForm(f => ({ ...f, smtp_password: e.target.value }))} placeholder="••••••••••••" style={inp} />
            </div>
          </div>

          <div style={{ background: "#fffbeb", border: "1px solid #FFB99F", borderRadius: 9, padding: "12px 16px", marginBottom: 20, fontSize: 12, color: "#78350f", lineHeight: 1.7 }}>
            <strong><Lightbulb size="1em" /> Gmail :</strong> smtp.gmail.com · port 587 · utilisez un <em>mot de passe d'application</em> (pas votre mot de passe Gmail).<br/>
            <strong><Lightbulb size="1em" /> Outlook :</strong> smtp.office365.com · port 587 · vos identifiants Microsoft normaux.
          </div>

          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
            <button onClick={testSmtp} disabled={testingSmtp || !isSmtpConfigured}
              style={{ padding: "9px 18px", borderRadius: 9, border: "1px solid #a5f3fc", cursor: isSmtpConfigured ? "pointer" : "not-allowed", background: "#ecfeff", color: "#0891b2", fontWeight: 600, fontSize: 13, display: "flex", alignItems: "center", gap: 6, opacity: isSmtpConfigured ? 1 : 0.5 }}>
              {testingSmtp ? <Spinner size={13} color="#0891b2" /> : <svg viewBox="0 0 24 24" width="13" height="13" fill="none"><path d="M22 2L11 13M22 2L15 22l-4-9-9-4 20-7z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>}
              Tester l'envoi
            </button>
            <button onClick={saveSmtpConfig} disabled={savingSmtp}
              style={{ padding: "9px 22px", borderRadius: 9, border: "none", cursor: "pointer", background: savingSmtp ? "#e2e8f0" : "#5B5FE9", color: savingSmtp ? "#94a3b8" : "#fff", fontWeight: 600, fontSize: 13, display: "flex", alignItems: "center", gap: 6 }}>
              {savingSmtp ? <Spinner size={13} color="#94a3b8" /> : null}
              {savingSmtp ? "Enregistrement…" : "Enregistrer"}
            </button>
          </div>
        </div>
      </div>

      {/* ── Section Listes ── */}
      <div id="section-listes" style={{ marginTop: 48, scrollMarginTop: 80 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
          <div>
            <h2 style={{ fontFamily: "'Playfair Display', serif", fontSize: 22, fontWeight: 500, color: "#1a1a1a" }}><ClipboardList size="1em" /> Listes configurables</h2>
            <p style={{ marginTop: 4, fontSize: 13, color: "#9a9a9a" }}>Personnalisez les options disponibles dans les formulaires</p>
          </div>
          <ScrollTopBtn />
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 20 }}>
          {[
            { title: "Prestations — Location directe", desc: "Options disponibles dans les réservations directes", list: listePrestations, setList: saveListePrestations, newVal: newPrestation, setNewVal: setNewPrestation, color: "#7c3aed", bg: "linear-gradient(135deg, #faf5ff, #ede9fe)", border: "#ddd6fe" },
            { title: "Catégories — Achats ménage", desc: "Types d'articles dans la saisie achats", list: listeAchats, setList: saveListeAchats, newVal: newAchat, setNewVal: setNewAchat, color: "#5B5FE9", bg: "linear-gradient(135deg, #EEF2FF, #fef3c7)", border: "#FFB99F" },
            { title: "Dépenses exceptionnelles", desc: "Catégories disponibles dans les avances propriétaires", list: listeAvances, setList: saveListeAvances, newVal: newAvance, setNewVal: setNewAvance, color: "#7c3aed", bg: "linear-gradient(135deg, #faf5ff, #ede9fe)", border: "#ddd6fe" },
          ].map(({ title, desc, list, setList, newVal, setNewVal, color, bg, border }) => (
            <div key={title} style={{ background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, overflow: "hidden", boxShadow: "none" }}>
              <div style={{ padding: "14px 20px", background: bg, borderBottom: `1px solid ${border}` }}>
                <div style={{ fontSize: 15, fontWeight: 500, color: "#0f172a" }}>{title}</div>
                <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 3 }}>{desc}</div>
              </div>
              <div style={{ padding: "12px 16px", display: "flex", flexDirection: "column", gap: 6, maxHeight: 280, overflowY: "auto" }}>
                {list.map((item, idx) => (
                  <div key={idx} style={{ display: "flex", alignItems: "center", gap: 8, background: "#f8fafc", border: "0.5px solid #e8e8e8", borderRadius: 8, padding: "8px 12px" }}>
                    <span style={{ flex: 1, fontSize: 13, color: "#1e293b" }}>{item}</span>
                    <button onClick={() => setList(list.filter((_, i) => i !== idx))}
                      style={{ width: 24, height: 24, borderRadius: 6, border: "1px solid #fca5a5", background: "#fff1f2", color: "#ef4444", cursor: "pointer", fontSize: 14, fontWeight: 500, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>×</button>
                  </div>
                ))}
                {list.length === 0 && <div style={{ fontSize: 12, color: "#cbd5e1", fontStyle: "italic", padding: "8px 0" }}>Aucun élément</div>}
              </div>
              <div style={{ padding: "12px 16px", borderTop: "1px solid #f1f5f9", display: "flex", flexDirection: "column", gap: 8 }}>
                <input value={newVal} onChange={e => setNewVal(e.target.value)}
                  onKeyDown={e => { if (e.key === "Enter" && newVal.trim() && !list.includes(newVal.trim())) { setList([...list, newVal.trim()]); setNewVal(""); } }}
                  placeholder="Nouvel élément…"
                  style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "0.5px solid #e8e8e8", fontSize: 13, outline: "none", background: "#f8fafc", color: "#1e293b", boxSizing: "border-box" }} />
                <button onClick={() => { if (newVal.trim() && !list.includes(newVal.trim())) { setList([...list, newVal.trim()]); setNewVal(""); } }}
                  style={{ width: "100%", padding: "9px 16px", borderRadius: 8, border: `1px solid ${color}55`, background: `${color}10`, color, fontWeight: 500, fontSize: 13, cursor: "pointer" }}>
                  + Ajouter
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Informations administratives ── */}
      <div id="section-infos-admin" style={{ marginTop: 48, scrollMarginTop: 80 }}>
        <h2 style={{ fontFamily: "'Playfair Display', serif", fontSize: 20, fontWeight: 500, color: "#1a1a1a", marginBottom: 6 }}><Building2 size="1em" /> Informations administratives</h2>
        <p style={{ fontSize: 13, color: "#9a9a9a", marginBottom: 20 }}>Données de l'entreprise utilisées sur les documents et factures</p>
        <div style={{ background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, padding: 24, boxShadow: "none" }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 16 }}>
            <div>
              <label style={lbl}>Raison sociale</label>
              <input value={adminInfo.raisonSociale} onChange={e => setAdminInfo(f => ({ ...f, raisonSociale: e.target.value }))}
                placeholder="Ex : EDEN FLATS SAS" style={inp} />
            </div>
            <div>
              <label style={lbl}>N° SIRET</label>
              <input value={adminInfo.siret} onChange={e => setAdminInfo(f => ({ ...f, siret: e.target.value }))}
                placeholder="Ex : 123 456 789 00012" style={{ ...inp, fontFamily: "monospace" }} />
            </div>
          </div>
          <div style={{ marginBottom: 16 }}>
            <label style={lbl}>Adresse</label>
            <input value={adminInfo.adresse} onChange={e => setAdminInfo(f => ({ ...f, adresse: e.target.value }))}
              placeholder="Ex : 12 rue de la Paix, 75002 Paris" style={inp} />
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button onClick={saveAdminInfo} disabled={adminInfoSaving}
              style={{ padding: "10px 24px", borderRadius: 8, border: "none", background: "#0f766e", color: "#fff", fontWeight: 600, fontSize: 13, cursor: adminInfoSaving ? "not-allowed" : "pointer", display: "flex", alignItems: "center", gap: 6, opacity: adminInfoSaving ? 0.6 : 1 }}>
              {adminInfoSaving ? "Enregistrement…" : "Enregistrer"}
            </button>
          </div>
        </div>
      </div>

      {/* ── Modale aperçu planning ── */}
      {planningPreview && (
        <div onClick={() => setPlanningPreview(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 2000, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div onClick={e => e.stopPropagation()} style={{ background: "#fff", borderRadius: 14, maxWidth: 680, width: "100%", maxHeight: "90vh", overflow: "hidden", display: "flex", flexDirection: "column", boxShadow: "0 16px 48px rgba(0,0,0,0.15)" }}>
            <div style={{ padding: "18px 24px", background: "linear-gradient(135deg, #1e293b, #0f172a)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div>
                <h3 style={{ fontSize: 17, fontWeight: 500 }}><Eye size="1em" /> Aperçu planning — {planningPreview.name}</h3>
                <p style={{ fontSize: 12, color: "#94a3b8", marginTop: 2 }}>{planningPreview.email || "Pas d'email"} · {planningPreview.today}</p>
              </div>
              <button onClick={() => setPlanningPreview(null)} style={{ background: "rgba(255,255,255,0.15)", border: "none", borderRadius: 8, cursor: "pointer", width: 32, height: 32, fontSize: 18, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}><X size="1em" /></button>
            </div>
            <div style={{ display: "flex", borderBottom: "1px solid #f1f5f9" }}>
              {[["", planningPreview.actives.length, "Planifiés", "#16a34a"], ["", planningPreview.modifiees.length, "Modifiés", "#f59e0b"], ["", planningPreview.annulees.length, "Annulés", "#dc2626"]].map(([icon, val, label, color]) => (
                <div key={label} style={{ flex: 1, padding: "14px 12px", textAlign: "center", borderRight: "1px solid #f1f5f9" }}>
                  <div style={{ fontSize: 22, fontWeight: 600, color }}>{val}</div>
                  <div style={{ fontSize: 10, color: "#94a3b8", textTransform: "uppercase" }}>{icon} {label}</div>
                </div>
              ))}
            </div>
            <div style={{ overflowY: "auto", flex: 1, padding: 20 }}>
              {planningPreview.mesResas.length === 0 ? (
                <div style={{ textAlign: "center", padding: 40, color: "#94a3b8" }}>
                  <div style={{ fontSize: 40, marginBottom: 10 }}><ClipboardList size="1em" /></div>
                  <p style={{ fontSize: 14, fontWeight: 500 }}>Aucun ménage planifié</p>
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {planningPreview.mesResas.map(r => {
                    const cal = planningPreview.cals.find(c => c.id === r.calendar_id);
                    const isCancelled = r.resa_status === "cancelled";
                    const isModified = r.resa_status === "modified";
                    const statusColor = isCancelled ? "#dc2626" : isModified ? "#f59e0b" : "#16a34a";
                    const statusBg = isCancelled ? "#fef2f2" : isModified ? "#EEF2FF" : "#f0fdf4";
                    const statusLabel = isCancelled ? "Annulée" : isModified ? "Modifiée" : "Planifié";
                    return (
                      <div key={r.id} style={{ padding: "14px 16px", borderRadius: 10, border: `1px solid ${isCancelled ? "#fecaca" : "#e2e8f0"}`, background: isCancelled ? "#fef2f2" : "#fff", opacity: isCancelled ? 0.7 : 1 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
                          <div>
                            <div style={{ fontSize: 14, fontWeight: 600, color: "#0f172a" }}><Home size="1em" /> {cal?.nom_usuel || cal?.name || "Logement inconnu"}</div>
                            <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>{r.summary || "Client"}</div>
                          </div>
                          <span style={{ fontSize: 10, fontWeight: 600, padding: "3px 10px", borderRadius: 20, background: statusBg, color: statusColor, textTransform: "uppercase" }}>{statusLabel}</span>
                        </div>
                        <div style={{ display: "flex", gap: 16, fontSize: 12 }}>
                          <div><span style={{ color: "#94a3b8" }}>Arrivée </span><span style={{ fontWeight: 500, color: "#1e293b" }}>{planningPreview.fmtDateShort(r.start_date)}</span></div>
                          <div><span style={{ color: "#94a3b8" }}>Départ </span><span style={{ fontWeight: 500, color: "#1e293b" }}>{planningPreview.fmtDateShort(r.end_date)}</span></div>
                          <div><span style={{ color: "#94a3b8" }}>Ménage </span><span style={{ fontWeight: 600, color: statusColor }}>{planningPreview.fmtDateShort(r.end_date)}</span></div>
                        </div>
                        {r.old_end_date && <div style={{ marginTop: 6, fontSize: 11, color: "#f59e0b", fontWeight: 500 }}><AlertTriangle size="1em" /> Date modifiée (ancien départ : {planningPreview.fmtDateShort(r.old_end_date)})</div>}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            <div style={{ padding: "14px 24px", background: "#f8fafc", borderTop: "1px solid #e2e8f0", display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <button onClick={() => setPlanningPreview(null)} style={{ padding: "9px 18px", borderRadius: 8, border: "0.5px solid #e8e8e8", background: "#fff", color: "#64748b", fontSize: 13, fontWeight: 500, cursor: "pointer" }}>Fermer</button>
              {planningPreview.email && (
                <button onClick={() => { setPlanningPreview(null); const idx = femmes.findIndex(f => f.name === planningPreview.name); if (idx >= 0) sendEmailRecap(femmes[idx], idx); }}
                  style={{ padding: "9px 18px", borderRadius: 8, border: "none", background: "#2563eb", color: "#fff", fontSize: 13, fontWeight: 600, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}><Mail size="1em" /> Envoyer par email</button>
              )}
            </div>
          </div>
        </div>
      )}

    </main>
  );
}



// ─── Enrichissement Excel Booking ────────────────────────────────────────────
function ImportExcelSection({ showToast, onRefresh }) {
  const [file, setFile]         = useState(null);
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading]   = useState(false);
  const [result, setResult]     = useState(null);
  const [platform, setPlatform] = useState("booking"); // "booking" | "airbnb"
  const inputRef                = useRef(null);

  const handleFile = (f) => {
    if (!f) return;
    const ext = f.name.split(".").pop().toLowerCase();
    if (!["xls","xlsx","csv"].includes(ext)) {
      showToast("Format invalide — utilisez XLS, XLSX ou CSV", "error");
      return;
    }
    setFile(f);
    setResult(null);
  };

  const handleEnrich = async () => {
    if (!file) return showToast("Sélectionnez un fichier", "error");
    setLoading(true);
    try {
      // Lire et parser le fichier côté navigateur avec SheetJS
      const arrayBuffer = await file.arrayBuffer();
      const XLSX = await import("https://cdn.jsdelivr.net/npm/xlsx@0.18.5/xlsx.mjs");
      const wb = XLSX.read(arrayBuffer, { type: "array", cellDates: true });
      const ws = wb.Sheets[wb.SheetNames[0]];
      // Convertir en tableau d'objets (headers = première ligne)
      const rows = XLSX.utils.sheet_to_json(ws, { raw: false, dateNF: "YYYY-MM-DD" });

      if (rows.length === 0) {
        showToast("Fichier vide ou non lisible", "error");
        setLoading(false);
        return;
      }

      const token = localStorage.getItem("synclean_token") || "";
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 90000);
      const endpoint = platform === "airbnb"
        ? `${API}/reservations/enrich-excel-airbnb`
        : `${API}/reservations/enrich-excel`;
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ rows }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (!res.ok) {
        const errText = await res.text().catch(() => res.statusText);
        let detail = errText;
        try { detail = JSON.parse(errText)?.detail || errText; } catch {}
        throw new Error(`HTTP ${res.status} — ${detail}`);
      }
      const data = await res.json();
      setResult(data);
      if (data.updated > 0) {
        showToast(` ${data.updated} réservation(s) enrichie(s)`, "success");
        if (onRefresh) onRefresh();
      } else
        showToast(` Aucune réservation mise à jour (${data.skipped} ignorées)`, "error");
      setFile(null);
    } catch(e) {
      if (e.name === "AbortError")
        showToast("Délai dépassé (90s) — réessayez ou vérifiez le backend", "error");
      else
        showToast("Erreur : " + e.message, "error");
    }
    setLoading(false);
  };

  const actionLabel = (a) => {
    if (a === "updated")             return { text: "Enrichi",           bg: "#dcfce7", color: "#16a34a" };
    if (a === "skipped_not_found")   return { text: "Dates introuvables", bg: "#fee2e2", color: "#ef4444" };
    if (a === "skipped_no_calendar") return { text: "Logement inconnu",   bg: "#fee2e2", color: "#ef4444" };
    if (a === "skipped_no_change")   return { text: "Déjà à jour",        bg: "#fef9c3", color: "#5B5FE9" };
    return { text: "Ignoré", bg: "#f1f5f9", color: "#64748b" };
  };

  return (
    <div style={{ background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, padding: 28 }}>

      {/* Toggle plateforme */}
      <div style={{ display: "flex", gap: 10, marginBottom: 20 }}>
        {[
          { val: "booking", label: "Booking.com", color: "#003580", bg: "#e8f0fe" },
          { val: "airbnb",  label: "Airbnb",      color: "#FF5A5F", bg: "#fff0f0" },
        ].map(({ val, label, color, bg }) => (
          <button key={val} onClick={() => { setPlatform(val); setFile(null); setResult(null); }}
            style={{
              padding: "9px 20px", borderRadius: 8, border: `1.5px solid ${platform === val ? color : "#e2e8f0"}`,
              background: platform === val ? bg : "#f9f8f6", color: platform === val ? color : "#64748b",
              fontWeight: platform === val ? 600 : 400, fontSize: 13, cursor: "pointer", transition: "all 0.15s"
            }}>
            {label}
          </button>
        ))}
      </div>

      {/* Explication selon plateforme */}
      {platform === "booking" ? (
        <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 10, padding: "14px 18px", marginBottom: 24, fontSize: 13, color: "#15803d", lineHeight: 1.7 }}>
          <div style={{ fontWeight: 500, marginBottom: 4 }}>Comment ça marche — Booking.com</div>
          <div>Jointure sur <strong>Nom de l'établissement</strong> + date d'arrivée + date de départ.</div>
          <div>Champs importés : <strong>Nom du client</strong>, <strong>Paiement total</strong>, <strong>Numéro de réservation</strong>, <strong>Commission</strong>.</div>
          <div style={{ marginTop: 6, fontSize: 12, color: "#0891b2" }}><Lightbulb size="1em" /> Montant enregistré = <strong>Paiement total − Commission</strong></div>
          <div style={{ marginTop: 4, color: "#166534", fontWeight: 600 }}><AlertTriangle size="1em" /> L'UID iCal n'est jamais modifié.</div>
        </div>
      ) : (
        <div style={{ background: "#fff5f5", border: "1px solid #fecaca", borderRadius: 10, padding: "14px 18px", marginBottom: 24, fontSize: 13, color: "#991b1b", lineHeight: 1.7 }}>
          <div style={{ fontWeight: 500, marginBottom: 4 }}>Comment ça marche — Airbnb</div>
          <div>Jointure sur <strong>Annonce</strong> (nom du logement) + <strong>Date de début</strong> + <strong>Date de fin</strong>.</div>
          <div>Colonnes lues : <strong>Nom du voyageur</strong> → client · <strong>Code de confirmation</strong> → n° résa · <strong>Revenus</strong> → montant.</div>
          <div style={{ marginTop: 4, fontWeight: 600 }}><AlertTriangle size="1em" /> L'UID iCal n'est jamais modifié.</div>
        </div>
      )}

      {/* Zone drop */}
      <div
        onDragOver={e => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={e => { e.preventDefault(); setDragging(false); handleFile(e.dataTransfer.files[0]); }}
        onClick={() => inputRef.current?.click()}
        style={{
          border: `2px dashed ${dragging ? "#16a34a" : file ? "#86efac" : "#d1d5db"}`,
          borderRadius: 12, padding: "32px 24px", textAlign: "center", cursor: "pointer",
          background: dragging ? "#f0fdf4" : file ? "#f0fdf4" : "#fafafa",
          transition: "all 0.2s", marginBottom: 20,
        }}>
        <input ref={inputRef} type="file" accept=".xls,.xlsx,.csv" style={{ display: "none" }}
          onChange={e => handleFile(e.target.files[0])} />
        {file ? (
          <>
            <div style={{ fontSize: 32, marginBottom: 6 }}><FileText size="1em" /></div>
            <div style={{ fontWeight: 500, color: "#16a34a", fontSize: 14 }}>{file.name}</div>
            <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 3 }}>{(file.size/1024).toFixed(1)} Ko — cliquez pour changer</div>
          </>
        ) : (
          <>
            <div style={{ fontSize: 40, marginBottom: 8 }}><Download size="1em" /></div>
            <div style={{ fontWeight: 600, color: "#374151", fontSize: 14 }}>Glissez votre fichier ici</div>
            <div style={{ fontSize: 12, color: "#9ca3af", marginTop: 3 }}>ou cliquez pour sélectionner — XLS, XLSX, CSV</div>
          </>
        )}
      </div>

      {/* Boutons */}
      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <button onClick={handleEnrich} disabled={!file || loading}
          style={{
            padding: "10px 24px", borderRadius: 9, border: "none",
            background: (!file || loading) ? "#e2e8f0" : "#16a34a",
            color: (!file || loading) ? "#94a3b8" : "#fff",
            fontWeight: 500, fontSize: 14,
            cursor: (!file || loading) ? "not-allowed" : "pointer",
            display: "flex", alignItems: "center", gap: 8
          }}>
          {loading ? <><Spinner size={14} color="#94a3b8"/> Traitement…</> : "Enrichir les réservations"}
        </button>
        {file && !loading && (
          <button onClick={() => { setFile(null); setResult(null); }}
            style={{ padding: "10px 16px", borderRadius: 9, border: "0.5px solid #e8e8e8", background: "#fff", color: "#64748b", fontSize: 13, cursor: "pointer" }}>
            Annuler
          </button>
        )}
      </div>

      {/* Résultats */}
      {result && (
        <div style={{ marginTop: 28, border: "0.5px solid #e8e8e8", borderRadius: 12, overflow: "hidden" }}>
          {/* KPIs */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", borderBottom: "1px solid #e2e8f0" }}>
            {[["Total", result.total, "#64748b"], ["Enrichies", result.updated, "#16a34a"], ["Ignorées", result.skipped, "#5B5FE9"]].map(([label, val, color]) => (
              <div key={label} style={{ padding: "16px", textAlign: "center", borderRight: "1px solid #f1f5f9" }}>
                <div style={{ fontSize: 28, fontWeight: 600, color, fontFamily: "monospace" }}>{val}</div>
                <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 2 }}>{label}</div>
              </div>
            ))}
          </div>

          {/* Tableau détail */}
          {result.details.length > 0 && (
            <div style={{ maxHeight: 300, overflowY: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                <thead style={{ position: "sticky", top: 0, background: "#f8fafc", zIndex: 1 }}>
                  <tr>
                    {["Client","Logement","Champs mis à jour","Statut"].map(h => (
                      <th key={h} style={{ padding: "8px 14px", textAlign: "left", fontSize: 10, fontWeight: 500, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.05em", borderBottom: "1px solid #e2e8f0" }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.details.map((d, i) => {
                    const badge = actionLabel(d.action);
                    return (
                      <tr key={i} style={{ borderBottom: "1px solid #f1f5f9" }}>
                        <td style={{ padding: "9px 14px", fontWeight: 500, color: "#0f172a" }}>{d.client || "—"}</td>
                        <td style={{ padding: "9px 14px", color: "#64748b", maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{d.etablissement || "—"}</td>
                        <td style={{ padding: "9px 14px", color: "#64748b", fontFamily: "monospace", fontSize: 11 }}>{d.champs ? d.champs.join(", ") : "—"}</td>
                        <td style={{ padding: "9px 14px" }}>
                          <span style={{ fontSize: 11, fontWeight: 600, padding: "2px 9px", borderRadius: 20, background: badge.bg, color: badge.color }}>
                            {badge.text}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Erreurs */}
          {result.errors.length > 0 && (
            <div style={{ borderTop: "1px solid #fee2e2", background: "#fff1f2", padding: "12px 16px" }}>
              <div style={{ fontWeight: 500, color: "#b91c1c", fontSize: 12, marginBottom: 6 }}>
                <AlertTriangle size="1em" /> {result.errors.length} ligne(s) non traitée(s)
              </div>
              {result.errors.map((e, i) => (
                <div key={i} style={{ fontSize: 11, color: "#64748b", marginBottom: 2 }}>• {e}</div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}


// ─── Vue mobile Mes Ménages (femme de ménage) ───────────────────────────────

function MesMenagesMobileView({ reservations, calendars, staffName, showToast, onNavigate }) {
  const todayStr = new Date().toISOString().slice(0, 10);

  const myResas = reservations
    .filter(function(r) {
      if (r.resa_status === "cancelled") return false;
      if (r.assigned_staff !== staffName) return false;
      var endStr = toHtmlDate(r.end_date);
      return endStr && endStr >= todayStr;
    })
    .sort(function(a, b) { return (toHtmlDate(a.end_date) || "").localeCompare(toHtmlDate(b.end_date) || ""); });

  const nightsCalc = (s, e) => {
    const sd = toHtmlDate(s), ed = toHtmlDate(e);
    if (!sd || !ed) return 0;
    return Math.max(0, Math.round((new Date(ed) - new Date(sd)) / 86400000));
  };

  return (
    <main style={{ padding: "16px", maxWidth: 600, margin: "0 auto" }}>
      <h2 style={{ fontFamily: "'Playfair Display', serif", fontSize: 20, fontWeight: 500, color: "#0f172a", marginBottom: 16 }}>
        <Calendar size="1em" /> Mon planning — {myResas.length} intervention{myResas.length > 1 ? "s" : ""} à venir
      </h2>

      {myResas.length === 0 ? (
        <div style={{ textAlign: "center", padding: 48, background: "#fff", borderRadius: 12, border: "0.5px solid #e8e8e8" }}>
          <div style={{ fontSize: 48, marginBottom: 10 }}><CheckCircle2 size="1em" /></div>
          <p style={{ fontSize: 15, color: "#16a34a", fontWeight: 600 }}>Aucun ménage prévu !</p>
          <p style={{ fontSize: 12, color: "#94a3b8", marginTop: 4 }}>Profitez de votre journée</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {myResas.map(function(r) {
            const cal = calendars.find(c => c.id === r.calendar_id);
            const isDirecte = r.uid && r.uid.startsWith("DIRECT-");
            const dateReelle = toHtmlDate(r.end_date) || todayStr;
            const isToday = dateReelle === todayStr;
            const nights = nightsCalc(r.start_date, r.end_date);

            return (
              <div key={r.id}
                onClick={() => {
                  if (isToday && onNavigate) onNavigate("saisie");
                }}
                style={{
                  background: isToday ? "linear-gradient(135deg, #EEF2FF, #fef3c7)" : "#fff",
                  border: `2px solid ${isToday ? "#FFB99F" : "#e2e8f0"}`,
                  borderRadius: 12, padding: 20,
                  cursor: isToday ? "pointer" : "default",
                  opacity: isToday ? 1 : 0.55,
                  transition: "transform 0.15s, box-shadow 0.15s",
                  boxShadow: isToday ? "0 4px 16px rgba(217,119,6,0.12)" : "none",
                }}
              >
                {/* Badge statut + nuits */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
                  <span style={{
                    fontSize: 11, fontWeight: 500, padding: "3px 10px", borderRadius: 20,
                    background: isToday ? "#fef3c7" : "#ede9fe",
                    color: isToday ? "#3730A3" : "#7c3aed",
                    letterSpacing: "0.05em", textTransform: "uppercase",
                  }}>
                    {isToday ? "Aujourd'hui" : "À venir"}
                  </span>
                  <span style={{ fontSize: 11, color: "#94a3b8", fontWeight: 500 }}>
                    {nights} nuit{nights > 1 ? "s" : ""}
                  </span>
                </div>

                {/* Nom logement */}
                <div style={{ fontSize: 15, fontWeight: 500, color: "#0f172a", marginBottom: cal?.nom_usuel ? 2 : 6 }}>
                  <Home size="1em" /> {cal?.nom_usuel || cal?.name || "Logement"}
                </div>
                {cal?.nom_usuel && (
                  <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 6 }}>{cal.name}</div>
                )}

                {/* Plateforme */}
                <div style={{ fontSize: 12, color: "#64748b", marginBottom: 10 }}>
                  {isDirecte ? "Directe" : cal?.platform === "airbnb" ? "Airbnb" : "Booking.com"}
                </div>

                {/* Dates */}
                <div style={{ display: "flex", gap: 8, fontSize: 12 }}>
                  <div style={{ flex: 1, padding: "6px 10px", borderRadius: 8, background: "rgba(0,0,0,0.04)", textAlign: "center" }}>
                    <div style={{ color: "#94a3b8", fontSize: 10, fontWeight: 600, textTransform: "uppercase", marginBottom: 2 }}>Arrivée</div>
                    <div style={{ fontWeight: 500, color: "#0f172a" }}>{formatDate(r.start_date)}</div>
                  </div>
                  <div style={{ flex: 1, padding: "6px 10px", borderRadius: 8, background: isToday ? "rgba(217,119,6,0.1)" : "rgba(0,0,0,0.04)", textAlign: "center" }}>
                    <div style={{ color: "#94a3b8", fontSize: 10, fontWeight: 600, textTransform: "uppercase", marginBottom: 2 }}>Ménage</div>
                    <div style={{ fontWeight: 500, color: isToday ? "#5B5FE9" : "#0f172a" }}>{formatDate(dateReelle)}</div>
                  </div>
                </div>

                {/* CTA / Verrouillage */}
                {isToday ? (
                  <div style={{ marginTop: 12, textAlign: "center", fontSize: 12, color: "#7c3aed", fontWeight: 600 }}>
                    Cliquer pour saisir les heures →
                  </div>
                ) : (
                  <div style={{ marginTop: 12, textAlign: "center", fontSize: 11, color: "#94a3b8", fontStyle: "italic" }}>
                    <Lock size="1em" /> Saisie le {formatDate(dateReelle)} uniquement
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}


function PlanningMenageView({ staffList, reservations, calendars, assignFemmeInit, onAssignChange, filterAvenir, staffFilter, datesMenageInit, heuresMenageInit }) {
  const [filter, setFilter]   = useState("all");
  const [search, setSearch]   = useState("");
  const [sortKey, setSortKey] = useState("end_date");
  const [sortDir, setSortDir] = useState("asc");
  const [datesMenage, setDatesMenage] = useState(() => {
    if (datesMenageInit && Object.keys(datesMenageInit).length > 0) return datesMenageInit;
    return {};
  });
  const [heuresMenage, setHeuresMenage] = useState(() => {
    if (heuresMenageInit && Object.keys(heuresMenageInit).length > 0) return heuresMenageInit;
    return {};
  });

  // Sync depuis DB quand les props changent (après loadAll)
  useEffect(() => {
    if (datesMenageInit && Object.keys(datesMenageInit).length > 0) setDatesMenage(datesMenageInit);
  }, [datesMenageInit]);
  useEffect(() => {
    if (heuresMenageInit && Object.keys(heuresMenageInit).length > 0) setHeuresMenage(heuresMenageInit);
  }, [heuresMenageInit]);

  const saveHeureMenage = async (resaId, val) => {
    const updated = { ...heuresMenage, [resaId]: val };
    setHeuresMenage(updated);
    try {
      const token = localStorage.getItem("synclean_token");
      await fetch(`${API}/reservations/${resaId}/planning`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...(token ? { "Authorization": `Bearer ${token}` } : {}) },
        body: JSON.stringify({ heure_menage: val || null }),
      });
    } catch (e) { console.error("Erreur save heure_menage:", e); }
  };
  // Mémorise l'end_date de référence au moment où l'utilisateur a personnalisé la date réelle
  const [datesCustomized, setDatesCustomized] = useState(() => {
    try { return JSON.parse(localStorage.getItem("dates_customized") || "{}"); } catch { return {}; }
  });
  // Mémorise l'ancienne end_date quand la sync détecte un changement : { [resaId]: oldEndDate }
  const [changedDates, setChangedDates] = useState(() => {
    try { return JSON.parse(localStorage.getItem("changed_dates") || "{}"); } catch { return {}; }
  });
  // Initialise depuis les données DB passées par App() — évite le problème de timing
  const [assignFemme, setAssignFemme] = useState(() => {
    if (assignFemmeInit && Object.keys(assignFemmeInit).length > 0) return assignFemmeInit;
    try { return JSON.parse(localStorage.getItem("assign_femme") || "{}"); } catch { return {}; }
  });

  // Sync avec les nouvelles données DB quand assignFemmeInit change (ex: après login)
  useEffect(() => {
    if (assignFemmeInit && Object.keys(assignFemmeInit).length > 0) {
      setAssignFemme(assignFemmeInit);
    }
  }, [assignFemmeInit]);
  const [savingStaff, setSavingStaff] = useState({}); // { [resaId]: bool }
  const [savedStaff, setSavedStaff] = useState({});   // { [resaId]: bool } flash confirmation
  const [montantLocation, setMontantLocation] = useState(() => {
    try { return JSON.parse(localStorage.getItem("montant_location") || "{}"); } catch { return {}; }
  });
  const [savingMontant, setSavingMontant] = useState({});
  const isLocked = !!staffFilter;
  const femmes = (staffList || []).map(f => typeof f === "string" ? f : f.name).filter(Boolean);

  // Tracking dernières sync/imports
  const [lastImports, setLastImports] = useState(null);
  useEffect(() => { api.get("/last-imports").then(setLastImports).catch(() => {}); }, []);

  // Supprime la ligne fantôme (l'utilisateur a pris en compte le changement)
  const dismissChanged = async (resaId) => {
    const oldDate = changedDates[resaId];
    const femme = assignFemme[resaId];
    // Si une femme de ménage est affectée, stocker old_end_date en base via l'API
    if (oldDate && femme) {
      try {
        await api.patch(`/reservations/${resaId}/ack`, { old_end_date: oldDate });
      } catch (e) {
        console.warn("Erreur sauvegarde old_end_date:", e);
      }
    } else {
      try { await api.patch(`/reservations/${resaId}/ack`, {}); } catch {}
    }
    const updated = { ...changedDates };
    delete updated[resaId];
    setChangedDates(updated);
    localStorage.setItem("changed_dates", JSON.stringify(updated));
  };

  // Double-clic sur ligne bleue (new) → acquitte
  const ackReservation = async (resaId) => {
    try {
      await api.patch(`/reservations/${resaId}/ack`, {});
    } catch {}
    // On force le statut localement dans l'UI sans attendre le refresh
    // Le prochain loadAll resynchronisera
  };

  const saveDateMenage = async (resaId, val, endDate, startDate) => {
    if (val && endDate) {
      const endNorm = toHtmlDate(endDate);
      if (endNorm && val < endNorm) {
        // Autoriser uniquement si admin/gestionnaire ET durée > 30 jours
        const nights = startDate ? Math.round((new Date(endNorm) - new Date(toHtmlDate(startDate))) / 86400000) : 0;
        if (isLocked || nights <= 30) {
          return; // rejeté silencieusement
        }
      }
    }
    const updated = { ...datesMenage, [resaId]: val };
    setDatesMenage(updated);
    // dates persistées via API
    // Met à jour la référence + supprime la ligne fantôme si elle existe
    if (endDate) {
      const updatedC = { ...datesCustomized, [resaId]: toHtmlDate(endDate) };
      setDatesCustomized(updatedC);
      localStorage.setItem("dates_customized", JSON.stringify(updatedC));
    }
    dismissChanged(resaId); // Efface la ligne rouge si l'utilisateur met à jour la date
    if (!val) {
      // Si on efface la date, on supprime aussi la personnalisation
      const updatedC = { ...datesCustomized };
      delete updatedC[resaId];
      setDatesCustomized(updatedC);
      localStorage.setItem("dates_customized", JSON.stringify(updatedC));
    }
    // Sauvegarde en base de données
    try {
      const token = localStorage.getItem("synclean_token");
      await fetch(`${API}/reservations/${resaId}/planning`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...(token ? { "Authorization": `Bearer ${token}` } : {}) },
        body: JSON.stringify({ date_menage: val || null }),
      });
    } catch (e) { console.error("Erreur save date_menage:", e); }
  };

  const saveAssignFemme = async (resaId, val) => {
    // 1. Mise à jour locale immédiate (UI réactive)
    const updated = { ...assignFemme, [resaId]: val };
    setAssignFemme(updated);
    localStorage.setItem("assign_femme", JSON.stringify(updated));
    // 2. Sauvegarde en base de données
    setSavingStaff(s => ({ ...s, [resaId]: true }));
    try {
      const token = localStorage.getItem("synclean_token");
      console.log("[assign] token:", token ? token.slice(0,20)+"…" : "ABSENT");
      const res = await fetch(`${API}/reservations/${resaId}/assign`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { "Authorization": `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ assigned_staff: val || null }),
      });
      console.log("[assign] status:", res.status);
      if (!res.ok) {
        const txt = await res.text();
        console.error("[assign] erreur:", txt);
        throw new Error(res.status + " " + txt);
      }
      setSavedStaff(s => ({ ...s, [resaId]: true }));
      setTimeout(() => setSavedStaff(s => ({ ...s, [resaId]: false })), 1500);
      if (onAssignChange) onAssignChange(resaId, val);
    } catch (e) {
      console.error("[assign] catch:", e.message);
      alert("Erreur sauvegarde affectation : " + e.message);
    } finally {
      setSavingStaff(s => ({ ...s, [resaId]: false }));
    }
  };

  const saveMontant = async (resaId, val) => {
    const updated = { ...montantLocation, [resaId]: val };
    setMontantLocation(updated);
    localStorage.setItem("montant_location", JSON.stringify(updated));
    setSavingMontant(s => ({ ...s, [resaId]: true }));
    try {
      await api.patch(`/reservations/${resaId}/montant`, { montant_location: val || null });
    } catch (e) { console.error("Erreur montant:", e.message); }
    finally { setSavingMontant(s => ({ ...s, [resaId]: false })); }
  };

  // saveStaffToDb gardé pour compatibilité (bouton manuel)
  const saveStaffToDb = async (resaId) => {
    setSavingStaff(s => ({ ...s, [resaId]: true }));
    try {
      await api.patch(`/reservations/${resaId}/assign`, { assigned_staff: assignFemme[resaId] || null });
      setSavedStaff(s => ({ ...s, [resaId]: true }));
      setTimeout(() => setSavedStaff(s => ({ ...s, [resaId]: false })), 1500);
    } catch {
      alert("Erreur lors de l'enregistrement");
    } finally {
      setSavingStaff(s => ({ ...s, [resaId]: false }));
    }
  };

  // Les affectations sont maintenant gérées via la prop assignFemmeInit depuis App()

  // Charge les montants depuis la DB au montage
  useEffect(() => {
    if (reservations.length === 0) return;
    const fromDb = {};
    reservations.forEach(r => { if (r.montant_location) fromDb[r.id] = r.montant_location; });
    if (Object.keys(fromDb).length > 0) {
      setMontantLocation(prev => ({ ...prev, ...fromDb }));
      localStorage.setItem("montant_location", JSON.stringify({ ...montantLocation, ...fromDb }));
    }
  }, [reservations]);

  // Synchronise les dates à chaque mise à jour des réservations (sync iCal)
  useEffect(() => {
    const updatedDates = { ...datesMenage };
    const updatedRef   = { ...datesCustomized };
    const updatedChanged = { ...changedDates };
    let changed = false;

    reservations.forEach(r => {
      const newEndDate = toHtmlDate(r.end_date);
      const refDate = updatedRef[r.id];

      if (!updatedDates[r.id]) {
        // Pas encore de date → initialise
        updatedDates[r.id] = newEndDate;
        updatedRef[r.id]   = newEndDate;
        changed = true;
      } else if (!refDate) {
        // Pas de référence → enregistre
        updatedRef[r.id] = newEndDate;
        changed = true;
      } else if (refDate !== newEndDate) {
        // end_date a changé → crée une ligne fantôme avec l'ancienne date
        if (!updatedChanged[r.id]) {
          updatedChanged[r.id] = refDate; // ancienne end_date devient la ligne rouge
          changed = true;
        }
        // Met à jour la date réelle avec la nouvelle end_date
        updatedDates[r.id] = newEndDate;
        // Met à jour la référence avec la nouvelle end_date
        updatedRef[r.id] = newEndDate;
        changed = true;
      }
    });

    if (changed) {
      setDatesMenage(updatedDates);
      // dates persistées via API
      setDatesCustomized(updatedRef);
      localStorage.setItem("dates_customized", JSON.stringify(updatedRef));
      setChangedDates(updatedChanged);
      localStorage.setItem("changed_dates", JSON.stringify(updatedChanged));
    }
  }, [reservations]);

  const todayIsoStr = new Date().toISOString().slice(0, 10);
  const q = search.trim().toLowerCase();
  const filtered = reservations
    .filter(r => {
      // Filtre "à venir" : date réelle >= aujourd'hui (datesMenage si saisie, sinon end_date)
      if (filterAvenir) {
        const dateReelle = datesMenage[r.id] || toHtmlDate(r.end_date);
        if (dateReelle && dateReelle < todayIsoStr) return false;
        // Annulées : ne garder que celles dont la date ménage est dans les 2 prochains jours
        // (pour prévenir d'une annulation récente), masquer les autres
        if (r.resa_status === "cancelled") {
          if (!dateReelle) return false;
          const diffDays = Math.round((new Date(dateReelle) - new Date(todayIsoStr)) / 86400000);
          if (diffDays > 2) return false;
        }
      }
      // Filtre par femme de ménage (affectation)
      if (staffFilter) {
        if (r.assigned_staff !== staffFilter) return false;
      }
      const cal = calendars.find(c => c.id === r.calendar_id);
      const isDirecte = r.uid && r.uid.startsWith("DIRECT-");
      if (filter === "directe") { if (!isDirecte) return false; }
      else if (filter !== "all") { if (isDirecte || cal?.platform !== filter) return false; }
      if (!q) return true;
      return (
        (cal?.name        || "").toLowerCase().includes(q) ||
        (r.summary        || "").toLowerCase().includes(q) ||
        (r.start_date     || "").includes(q) ||
        (r.end_date       || "").includes(q) ||
        (assignFemme[r.id]|| "").toLowerCase().includes(q) ||
        (cal?.platform    || "").toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      let va = a[sortKey] || "";
      let vb = b[sortKey] || "";
      if (sortKey === "nights")    { va = nightsBetween(a.start_date, a.end_date); vb = nightsBetween(b.start_date, b.end_date); }
      if (sortKey === "platform")  { va = calendars.find(c => c.id === a.calendar_id)?.platform || ""; vb = calendars.find(c => c.id === b.calendar_id)?.platform || ""; }
      if (sortKey === "logement")  { va = calendars.find(c => c.id === a.calendar_id)?.name || ""; vb = calendars.find(c => c.id === b.calendar_id)?.name || ""; }
      if (sortKey === "summary")   { va = a.summary || ""; vb = b.summary || ""; }
      if (sortKey === "date_menage") { va = datesMenage[a.id] || ""; vb = datesMenage[b.id] || ""; }
      if (sortKey === "femme")     { va = assignFemme[a.id] || ""; vb = assignFemme[b.id] || ""; }
      if (sortKey === "resa_status") { va = a.resa_status || ""; vb = b.resa_status || ""; }
      if (sortKey === "booking_ref") { va = a.booking_ref || ""; vb = b.booking_ref || ""; }
      if (sortKey === "commission") { va = parseFloat(a.commission||"0"); vb = parseFloat(b.commission||"0"); return sortDir === "asc" ? va-vb : vb-va; }
      if (sortKey === "montant")   { va = parseFloat(montantLocation[a.id] || 0); vb = parseFloat(montantLocation[b.id] || 0); return sortDir === "asc" ? va - vb : vb - va; }
      if (sortKey === "synced_at") { va = a.synced_at || ""; vb = b.synced_at || ""; }
      return sortDir === "asc" ? (va > vb ? 1 : -1) : (va < vb ? 1 : -1);
    });

  const toggleSort = (key) => {
    if (sortKey === key) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortKey(key); setSortDir("asc"); }
  };

  const thStyle = (key) => ({
    padding: "12px 16px", textAlign: "left", fontSize: 11, fontWeight: 500,
    color: sortKey === key ? "#3730A3" : "#64748b",
    textTransform: "uppercase", letterSpacing: "0.07em",
    cursor: "pointer", userSelect: "none", whiteSpace: "nowrap",
    background: sortKey === key ? "#EEF2FF" : "#f8fafc",
    borderBottom: "2px solid #e2e8f0",
    position: "sticky", top: 64, zIndex: 50,
  });

  const SortIcon = ({ k }) => (
    <span style={{ marginLeft: 4, opacity: sortKey === k ? 1 : 0.3, fontSize: 10 }}>
      {sortKey === k ? (sortDir === "asc" ? "▲" : "▼") : "▲"}
    </span>
  );

  const total = filtered.length;
  const planifies = filtered.filter(r => datesMenage[r.id] && assignFemme[r.id]).length;

  const exportExcel = () => {
    // Construit les données pour l'export
    const rows = [];
    filtered.forEach(r => {
      const cal = calendars.find(c => c.id === r.calendar_id);
      const dateMenage = datesMenage[r.id] || "";
      const femme = assignFemme[r.id] || "";
      const nights = nightsBetween(r.start_date, r.end_date);
      rows.push({
        "Plateforme":      cal?.platform === "booking" ? "Booking.com" : cal?.platform === "direct" ? "Direct" : "Airbnb",
        "Logement":        cal?.name || "",
        "Arrivée":         formatDate(r.start_date),
        "Départ":          formatDate(r.end_date),
        "Nuits":           nights,
        "Date ménage auto":formatDate(r.end_date),
        "Date ménage réelle": dateMenage ? formatDate(dateMenage) : "",
        "Femme de ménage": femme,
      });
    });

    // Génère CSV (compatible Excel)
    const headers = Object.keys(rows[0] || {});
    const csvLines = [
      headers.join(";"),
      ...rows.map(row => headers.map(h => `"${(row[h] ?? "").toString().replace(/"/g, '""')}"`).join(";")),
    ];
    const bom = "﻿"; // BOM UTF-8 pour Excel
    const blob = new Blob([bom + csvLines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const today = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `planning_menage_${today}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const [page, setPage] = useState(1);
  const PAGE_SIZE = 20;
  const totalPages = Math.ceil(filtered.length / PAGE_SIZE);
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const getPlatformBadge = (platform) => {
    if (platform === "booking") return { label: "BOOKING", bg: "#1a56db", color: "#fff" };
    if (platform === "airbnb")  return { label: "AIRBNB",  bg: "#FF5A5F", color: "#fff" };
    return { label: "DIRECT", bg: "#059669", color: "#fff" };
  };

  const getStatusBadge = (status) => {
    if (!status || status === "active") return { label: "Actif", bg: "#ECFDF5", color: "#059669", border: "#A7F3D0" };
    if (status === "new")      return { label: "Réservé",       bg: "#EFF6FF", color: "#2563EB", border: "#BFDBFE" };
    if (status === "cancelled")return { label: "Annulé",        bg: "#FEF2F2", color: "#DC2626", border: "#FECACA" };
    if (status === "modified") return { label: "Modifié",       bg: "#FFFBEB", color: "#D97706", border: "#FDE68A" };
    if (status === "pending")  return { label: "En attente",    bg: "#FFF7ED", color: "#EA580C", border: "#FED7AA" };
    // "closed" (résa directe clôturée) et "terminée" sont équivalents : badge vert
    if (status === "terminée" || status === "closed") return { label: "Terminée", bg: "#F0FDF4", color: "#16a34a", border: "#BBF7D0" };
    if (status === "not_available") return { label: "Fermé", bg: "#F8FAFC", color: "#64748B", border: "#E2E8F0" };
    return { label: status, bg: "#F8FAFC", color: "#64748B", border: "#E2E8F0" };
  };

  return (
    <div style={{ padding: "28px 32px", width: "100%", background: "#F1F0EE", minHeight: "100vh" }}>

      {/* ── Breadcrumb ── */}
      {!staffFilter && (
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 18, fontSize: 13, color: "#9a9a9a" }}>
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none"><path d="M3 9.5L12 3l9 6.5V20a1 1 0 01-1 1H4a1 1 0 01-1-1V9.5z" stroke="#9a9a9a" strokeWidth="2"/></svg>
          <span style={{ color: "#1e293b", cursor: "pointer", fontWeight: 500 }}>Tableau de bord</span>
          <span>/</span>
          <span>{filterAvenir ? "Ménages à venir" : "Tous les ménages"}</span>
        </div>
      )}

      {/* ── Titre + Export ── */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24, flexWrap: "wrap", gap: 12 }}>
        <h1 style={{ fontSize: 24, fontWeight: 700, color: "#1e293b", letterSpacing: "-0.3px" }}>
          {staffFilter ? "Mes ménages" : filterAvenir ? "Ménages à venir" : "Tous les ménages"}
        </h1>
        <button onClick={exportExcel} style={{
          display: "flex", alignItems: "center", gap: 8,
          padding: "9px 18px", borderRadius: 8,
          border: "1px solid #e2e8f0", background: "#fff",
          fontSize: 13, fontWeight: 500, color: "#374151", cursor: "pointer",
        }}>
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6z" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/><path d="M14 2v6h6M12 18v-6M9 15l3 3 3-3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
          Exporter Excel
        </button>
      </div>

      {/* ── Alerte si dernière sync/import > 24h ── */}
      {lastImports && (() => {
        const now = Date.now();
        const alerts = [];
        if (lastImports.ical) {
          const h = (now - new Date(lastImports.ical).getTime()) / 3600000;
          if (h > 24) alerts.push({ label: "Synchronisation iCal", ago: h, date: new Date(lastImports.ical) });
        } else { alerts.push({ label: "Synchronisation iCal", ago: Infinity }); }
        if (lastImports.booking) {
          const h = (now - new Date(lastImports.booking).getTime()) / 3600000;
          if (h > 24) alerts.push({ label: "Import Excel Booking", ago: h, date: new Date(lastImports.booking) });
        } else { alerts.push({ label: "Import Excel Booking", ago: Infinity }); }
        if (lastImports.airbnb) {
          const h = (now - new Date(lastImports.airbnb).getTime()) / 3600000;
          if (h > 24) alerts.push({ label: "Import Excel Airbnb", ago: h, date: new Date(lastImports.airbnb) });
        } else { alerts.push({ label: "Import Excel Airbnb", ago: Infinity }); }
        if (alerts.length === 0) return null;
        const fmtAgo = (h) => h === Infinity ? "jamais" : `il y a ${Math.floor(h / 24)}j ${Math.floor(h % 24)}h`;
        return (
          <div style={{ marginBottom: 16, padding: "14px 18px", borderRadius: 10, background: "#fef2f2", border: "1px solid #fecaca" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
              <span style={{ fontSize: 18 }}><AlertTriangle size="1em" /></span>
              <span style={{ fontSize: 13, fontWeight: 600, color: "#dc2626" }}>Données potentiellement obsolètes</span>
            </div>
            {alerts.map(a => (
              <div key={a.label} style={{ fontSize: 12, color: "#991b1b", marginLeft: 28, marginBottom: 3 }}>
                • <strong>{a.label}</strong> : {fmtAgo(a.ago)}{a.date ? ` (${a.date.toLocaleDateString("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })})` : ""}
              </div>
            ))}
          </div>
        );
      })()}

      {/* ── KPIs ── */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16, marginBottom: 24 }}>
        {[
          { icon: "", label: "Total réservations", val: reservations.filter(r => r.resa_status !== "cancelled").length, color: "#1e293b" },
          { icon: "", label: "Ménages planifiés", val: planifies, color: "#059669" },
          { icon: "", label: "Non planifiés", val: reservations.filter(r => r.resa_status !== "cancelled").length - planifies, color: "#DC2626" },
        ].map(({ icon, label, val, color }) => (
          <div key={label} style={{ background: "#fff", border: "1px solid #e8e8e8", borderRadius: 12, padding: "20px 24px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12, color: "#64748b", fontSize: 13 }}>
              <span style={{ fontSize: 16 }}>{icon}</span> {label}
            </div>
            <div style={{ fontSize: 32, fontWeight: 700, color, lineHeight: 1 }}>{val}</div>
            <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 6 }}>30 derniers jours</div>
          </div>
        ))}
      </div>

      {/* ── Filtres + Recherche ── */}
      <div style={{ background: "#fff", border: "1px solid #e8e8e8", borderRadius: 12, padding: "0 0 0 0", marginBottom: 0 }}>

        <div style={{ display: "flex", alignItems: "center", padding: "14px 20px", borderBottom: "1px solid #f1f5f9", flexWrap: "wrap", gap: 10 }}>
          <div style={{ display: "flex", gap: 4 }}>
            {[["all","Toutes"],["booking","Booking"],["airbnb","Airbnb"],["directe","Directe"]].map(([val, label]) => (
              <button key={val} onClick={() => { setFilter(val); setPage(1); }} style={{
                padding: "6px 16px", borderRadius: 6, border: filter === val ? "1.5px solid #1e293b" : "1.5px solid #e2e8f0",
                cursor: "pointer", fontSize: 13, fontWeight: filter === val ? 600 : 400,
                background: filter === val ? "#f8fafc" : "#fff", color: filter === val ? "#1e293b" : "#64748b",
              }}>{label}</button>
            ))}
          </div>
          <div style={{ position: "relative", minWidth: 280 }}>
            <svg style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)" }} viewBox="0 0 24 24" width="14" height="14" fill="none">
              <circle cx="11" cy="11" r="8" stroke="#9ca3af" strokeWidth="2"/>
              <path d="M21 21l-4.35-4.35" stroke="#9ca3af" strokeWidth="2" strokeLinecap="round"/>
            </svg>
            <input value={search} onChange={e => { setSearch(e.target.value); setPage(1); }}
              placeholder="Rechercher logement, voyageur, femme…"
              style={{ width: "100%", paddingLeft: 32, paddingRight: 12, paddingTop: 8, paddingBottom: 8, borderRadius: 8, border: "1px solid #e2e8f0", fontSize: 13, outline: "none", boxSizing: "border-box" }} />
          </div>
        </div>

        {/* ── Table ── */}
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", minWidth: 1280, borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ background: "#f9fafb", borderBottom: "1px solid #f1f5f9" }}>
                <th style={{ padding: "11px 6px 11px 10px", textAlign: "left", fontWeight: 500, fontSize: 12, color: "#6b7280", whiteSpace: "nowrap", width: 32 }}>
                  <input type="checkbox" style={{ cursor: "pointer" }} />
                </th>
                {[
                  ["platform", "Plateforme"], ["logement", "Logements"], ["resa_status", "Statut"],
                  ["summary", "Client"], ["synced_at", "Date"], ["start_date", "Arrivé"],
                  ["end_date", "Départ"], ["nights", "Nuit"], ["end_date", "Ménage"],
                  ["date_menage", "Date réelle"], [null, "Heure"], ["femme", "Femme"],
                  ["montant", "Montant"], ["booking_ref", "N° Résa"],
                ].map(([k, label]) => (
                  <th key={label} onClick={k ? () => toggleSort(k) : undefined}
                    style={{ padding: "11px 8px", textAlign: "left", fontWeight: 500, fontSize: 12, color: "#6b7280", whiteSpace: "nowrap", cursor: k ? "pointer" : "default", userSelect: "none" }}>
                    {label}{k && <span style={{ marginLeft: 3, opacity: sortKey === k ? 1 : 0.3, fontSize: 10 }}>{sortKey === k ? (sortDir === "asc" ? "↑" : "↓") : "↑"}</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {paginated.length === 0 ? (
                <tr><td colSpan={15} style={{ padding: 48, textAlign: "center", color: "#9ca3af" }}>Aucune réservation</td></tr>
              ) : paginated.map((r, idx) => {
                const cal = calendars.find(c => c.id === r.calendar_id);
                const platform = cal?.platform || "booking";
                const pb = getPlatformBadge(platform);
                const sb = (() => {
                  const noMontant = !r.montant_location || parseFloat(r.montant_location) === 0;
                  const noName = !r.summary || !r.summary.trim() || /not avail/i.test(r.summary) || /^closed/i.test(r.summary);
                  if (noName && noMontant) return { label: "Blocage", bg: "#F1F5F9", color: "#64748B", border: "#CBD5E1" };
                  return getStatusBadge(r.resa_status);
                })();
                const dateMenage = datesMenage[r.id] || toHtmlDate(r.end_date) || "";
                const heure = heuresMenage[r.id] || "11:00";
                const femme = assignFemme[r.id] || "";
                const nights = nightsBetween(r.start_date, r.end_date);
                const calLetter = (cal?.name || "?").charAt(0).toUpperCase();
                const calColor = platform === "booking" ? "#1a56db" : platform === "airbnb" ? "#FF5A5F" : "#059669";
                const femmes2 = femmes;
                const fmtD = (d) => { if (!d) return "—"; const nd = toHtmlDate(d); return nd ? new Date(nd + "T12:00:00").toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" }).replace(/\//g, " ") : "—"; };

                return (
                  <tr key={r.id} style={{ borderBottom: "1px solid #f9fafb", background: idx % 2 === 0 ? "#fff" : "#fafafa" }}
                    onDoubleClick={() => r.resa_status === "new" && ackReservation(r.id)}>
                    <td style={{ padding: "10px 6px 10px 10px", width: 32 }}><input type="checkbox" style={{ cursor: "pointer" }} /></td>

                    {/* Plateforme */}
                    <td style={{ padding: "10px 8px" }}>
                      <span style={{ background: pb.bg, color: pb.color, fontSize: 10, fontWeight: 700, padding: "3px 8px", borderRadius: 4, letterSpacing: "0.04em" }}>{pb.label}</span>
                    </td>

                    {/* Logement */}
                    <td style={{ padding: "10px 8px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <div style={{ width: 24, height: 24, borderRadius: 6, background: calColor, display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontWeight: 700, fontSize: 11, flexShrink: 0 }}>{calLetter}.</div>
                        <span style={{ fontSize: 12, color: "#1e293b", fontWeight: 500, maxWidth: 180, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={cal?.name || "—"}>{cal?.name || "—"}</span>
                      </div>
                    </td>

                    {/* Statut */}
                    <td style={{ padding: "10px 8px" }}>
                      <span style={{ background: sb.bg, color: sb.color, border: `1px solid ${sb.border}`, fontSize: 10, fontWeight: 500, padding: "2px 8px", borderRadius: 20 }}>{sb.label}</span>
                    </td>

                    {/* Client */}
                    {(() => {
                      const noMontant = !montantLocation[r.id] && !r.montant_location;
                      const noName = !r.summary || !r.summary.trim() || /not avail/i.test(r.summary) || /^closed/i.test(r.summary);
                      const isBlocage = noMontant && noName;
                      return (
                        <td style={{ padding: "10px 8px", maxWidth: 110, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 12,
                          color: isBlocage ? "#dc2626" : "#374151",
                          fontWeight: isBlocage ? 600 : 400,
                        }}>
                          {isBlocage
                            ? "Propriétaire"
                            : (r.summary || <span style={{ color: "#d1d5db" }}>—</span>)}
                        </td>
                      );
                    })()}

                    {/* Date détection */}
                    <td style={{ padding: "10px 8px", color: "#6b7280", fontSize: 11 }}>{r.synced_at ? new Date(r.synced_at).toLocaleDateString("fr-FR", { day: "2-digit", month: "short" }) : "—"}</td>

                    {/* Arrivée */}
                    <td style={{ padding: "10px 8px", color: "#374151", fontFamily: "monospace", fontSize: 11 }}>{fmtD(r.start_date)}</td>

                    {/* Départ */}
                    <td style={{ padding: "10px 8px", color: "#374151", fontFamily: "monospace", fontSize: 11 }}>{fmtD(r.end_date)}</td>

                    {/* Nuits */}
                    <td style={{ padding: "10px 6px", textAlign: "center", color: "#374151", fontWeight: 600, fontSize: 12 }}>{nights || "—"}</td>

                    {/* Ménage (date auto) */}
                    <td style={{ padding: "10px 8px", color: "#6b7280", fontFamily: "monospace", fontSize: 11 }}>{fmtD(r.end_date)}</td>

                    {/* Date réelle (éditable) */}
                    <td style={{ padding: "6px 6px" }}>
                      {r.resa_status !== "cancelled" && sb.label !== "Blocage" ? (
                        <input type="date" value={dateMenage}
                          onChange={e => saveDateMenage(r.id, e.target.value, r.end_date, r.start_date)}
                          style={{ padding: "4px 6px", borderRadius: 6, border: "1px solid #e2e8f0", fontSize: 11, fontFamily: "monospace", background: dateMenage ? "#f0fdf4" : "#fff", color: dateMenage ? "#059669" : "#6b7280", outline: "none", width: 110 }} />
                      ) : <span style={{ color: "#d1d5db" }}>—</span>}
                    </td>

                    {/* Heure */}
                    <td style={{ padding: "6px 6px" }}>
                      {r.resa_status !== "cancelled" && sb.label !== "Blocage" ? (
                        <select value={heure} onChange={e => saveHeureMenage(r.id, e.target.value)}
                          style={{ padding: "4px 6px", borderRadius: 6, border: "1px solid #e2e8f0", fontSize: 11, fontFamily: "monospace", outline: "none", background: "#fff" }}>
                          {["07:00","08:00","09:00","10:00","11:00","12:00","13:00","14:00","15:00","16:00","17:00","18:00","19:00"].map(h => <option key={h}>{h}</option>)}
                        </select>
                      ) : <span style={{ color: "#d1d5db" }}>—</span>}
                    </td>

                    {/* Femme */}
                    <td style={{ padding: "6px 6px" }}>
                      {r.resa_status !== "cancelled" && sb.label !== "Blocage" ? (
                        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                          {femme && <div style={{ width: 22, height: 22, borderRadius: "50%", background: "#E0E7FF", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, fontWeight: 700, color: "#4338CA", flexShrink: 0 }}>{femme.charAt(0).toUpperCase()}</div>}
                          <select value={femme} onChange={async e => {
                            const val = e.target.value;
                            const prev = assignFemme[r.id] || "";
                            if (val === prev) return;
                            const updated = { ...assignFemme, [r.id]: val };
                            setAssignFemme(updated);
                            if (onAssignChange) onAssignChange(r.id, val);
                            localStorage.setItem("assign_femme", JSON.stringify(updated));
                            setSavingStaff(s => ({ ...s, [r.id]: true }));
                            try {
                              await api.patch(`/reservations/${r.id}/assign`, { assigned_staff: val || null });
                              setSavedStaff(s => ({ ...s, [r.id]: true }));
                              setTimeout(() => setSavedStaff(s => ({ ...s, [r.id]: false })), 1500);
                            } catch {}
                            setSavingStaff(s => ({ ...s, [r.id]: false }));
                          }}
                            style={{ padding: "3px 6px", borderRadius: 6, border: `1px solid ${savedStaff[r.id] ? "#86efac" : "#e2e8f0"}`, fontSize: 11, outline: "none", background: savedStaff[r.id] ? "#f0fdf4" : "#fff", color: "#374151", maxWidth: 100 }}>
                            <option value="">— Choisir —</option>
                            {femmes.map(f => <option key={f} value={f}>{f}</option>)}
                          </select>
                        </div>
                      ) : (() => {
                        const noMontant = !montantLocation[r.id] && !r.montant_location;
                        const noName = !r.summary || !r.summary.trim() || /not avail/i.test(r.summary) || /^closed/i.test(r.summary);
                        return (noMontant && noName)
                          ? <span style={{ color: "#d1d5db" }}>—</span>
                          : <span style={{ color: "#d1d5db", fontStyle: "italic", fontSize: 11 }}>Annulée</span>;
                      })()}
                    </td>

                    {/* Montant */}
                    <td style={{ padding: "10px 8px", textAlign: "right", fontFamily: "monospace", fontSize: 12, fontWeight: 600, color: (montantLocation[r.id] || r.montant_location) ? "#16a34a" : "#cbd5e1", whiteSpace: "nowrap" }}>
                      {(montantLocation[r.id] || r.montant_location) ? parseFloat(montantLocation[r.id] || r.montant_location).toFixed(2).replace(".", ",") + " €" : "—"}
                    </td>

                    {/* N° Résa */}
                    <td style={{ padding: "10px 8px", fontSize: 11, fontFamily: "monospace", color: "#64748b", whiteSpace: "nowrap" }}>
                      {r.booking_ref ? String(r.booking_ref).replace(/\.0+$/, "") : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* ── Pagination ── */}
        {totalPages > 1 && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 20px", borderTop: "1px solid #f1f5f9" }}>
            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}
              style={{ padding: "7px 16px", borderRadius: 6, border: "1px solid #e2e8f0", background: "#fff", fontSize: 13, cursor: page === 1 ? "not-allowed" : "pointer", color: page === 1 ? "#d1d5db" : "#374151" }}>
              Précédent
            </button>
            <div style={{ display: "flex", gap: 4 }}>
              {Array.from({ length: Math.min(totalPages, 5) }, (_, i) => {
                const p = i + 1;
                return (
                  <button key={p} onClick={() => setPage(p)}
                    style={{ width: 32, height: 32, borderRadius: 6, border: page === p ? "1.5px solid #1e293b" : "1px solid #e2e8f0", background: page === p ? "#1e293b" : "#fff", color: page === p ? "#fff" : "#374151", fontSize: 13, cursor: "pointer", fontWeight: page === p ? 600 : 400 }}>
                    {p}
                  </button>
                );
              })}
            </div>
            <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages}
              style={{ padding: "7px 16px", borderRadius: 6, border: "1px solid #e2e8f0", background: "#fff", fontSize: 13, cursor: page === totalPages ? "not-allowed" : "pointer", color: page === totalPages ? "#d1d5db" : "#374151" }}>
              Suivant
            </button>
          </div>
        )}
      </div>
    </div>
  );
}


// ─── Saisie Ménageénage ────────────────────────────────────────────────────────────

function SaisieMenageView({ staffList, reservations, calendars, showToast, staffFilter, assignFemmeInit, datesMenageInit }) {
  // staffFilter : si défini (rôle femme_menage), limite la vue à ce nom uniquement

  // Femmes depuis props (chargées par App depuis l'API)
  const femmes = (staffList || []).map(f => typeof f === "string" ? f : f.name).filter(Boolean);
  const [selectedFemme, setSelectedFemme] = useState(() => {
    if (staffFilter) return staffFilter;
    return "";
  });
  useEffect(() => {
    if (!selectedFemme && !staffFilter && femmes.length > 0) setSelectedFemme(femmes[0]);
  }, [femmes.length]);
  const isLocked = !!staffFilter;
  const [searchQuery, setSearchQuery] = useState("");  // recherche par appartement (admin uniquement)

  const [assignFemme, setAssignFemme] = useState(() => {
    // Priorité : props (depuis DB via App) > localStorage
    if (assignFemmeInit && Object.keys(assignFemmeInit).length > 0) return assignFemmeInit;
    try { return JSON.parse(localStorage.getItem("assign_femme") || "{}"); } catch { return {}; }
  });
  const [datesMenage, setDatesMenage] = useState(() => {
    if (datesMenageInit && Object.keys(datesMenageInit).length > 0) return datesMenageInit;
    return {};
  });

  // Si les props changent (rechargement API), mettre à jour le state
  useEffect(() => {
    if (assignFemmeInit && Object.keys(assignFemmeInit).length > 0) setAssignFemme(assignFemmeInit);
  }, [assignFemmeInit]);
  useEffect(() => {
    if (datesMenageInit && Object.keys(datesMenageInit).length > 0) setDatesMenage(datesMenageInit);
  }, [datesMenageInit]);

  // Tarif horaire de la femme sélectionnée
  const tarifHoraire = (() => {
    const obj = (staffList || []).find(f => (typeof f === "string" ? f : f.name) === selectedFemme);
    return obj && typeof obj !== "string" ? parseFloat(obj.tarifHoraire) || 0 : 0;
  })();
  const [entries, setEntries] = useState([]);       // saisies existantes depuis l'API
  const [loadingEntries, setLoadingEntries] = useState(false);

  // État du formulaire de saisie
  const [form, setForm] = useState({
    reservation_id: "",
    cleaning_date: new Date().toISOString().slice(0, 10),
    start_time: "",
    end_time: "",
    notes: "",
  });
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [codeEntreeLocal, setCodeEntreeLocal] = useState(""); // code d'entrée éditable

  // ── État saisie achat ──
  const [achatForm, setAchatForm] = useState({ description: "", montant: "", date_achat: new Date().toISOString().slice(0, 10), calendar_id: "" });
  const [savingAchat, setSavingAchat] = useState(false);
  const [achatSaved, setAchatSaved] = useState(false);
  const [achatPhoto, setAchatPhoto] = useState(null);
  const [achatPhotoPreview, setAchatPhotoPreview] = useState(null);
  const [achatLightbox, setAchatLightbox] = useState(null);
  const achatPhotoRef = useRef(null);
  const [photos, setPhotos] = useState([]);  // { file, url, name }
  const [myAchats, setMyAchats] = useState([]);
  const [photoModal, setPhotoModal] = useState(null); // { folder, files, entryLabel }
  const [loadingPhotos, setLoadingPhotos] = useState(false);
  const [sortEntries, setSortEntries] = useState({ key: "cleaning_date", dir: "desc" });
  const [sortAchats, setSortAchats] = useState({ key: "date_achat", dir: "desc" });

  // Charge les achats de la femme sélectionnée
  const loadAchats = async (staffName) => {
    if (!staffName) return;
    try { setMyAchats(await api.get(`/achats?staff_name=${encodeURIComponent(staffName)}`)); }
    catch { setMyAchats([]); }
  };
  useEffect(() => { loadAchats(selectedFemme); }, [selectedFemme]);

  const viewPhotos = async (entry) => {
    const resa = reservations.find(r => r.id === entry.reservation_id);
    const cal = resa ? calendars.find(c => c.id === resa.calendar_id) : null;
    const calName = cal?.name || `logement_${resa?.calendar_id || "?"}`;
    const cleanDate = entry.cleaning_date || "";
    // Construire le nom du dossier (même logique que l'upload)
    const slugify = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\w\s-]/g, "").replace(/[\s_-]+/g, "_").replace(/^_|_$/g, "") || "logement";
    const folder = `${slugify(calName)}_${cleanDate}`;
    setLoadingPhotos(true);
    try {
      const data = await api.get(`/photos/${folder}`);
      if (data.files && data.files.length > 0) {
        setPhotoModal({ folder, files: data.files, entryLabel: `${cal?.name || "Logement"} — ${cleanDate}` });
      } else {
        showToast("Aucune photo pour ce ménage", "error");
      }
    } catch {
      showToast("Aucune photo trouvée", "error");
    } finally {
      setLoadingPhotos(false);
    }
  };

  // Réservations affichées dans la dropdown et les cards
  // - Femme de ménage : ses résas, dates futures uniquement
  // - Admin : les résas de la femme sélectionnée, toutes dates (passées + futures) pour pouvoir saisir des ménages passés
  const todayISO = new Date().toISOString().slice(0, 10);
  const isAdmin = !staffFilter;
  const myResas = reservations.filter(r => {
    if (r.resa_status === "cancelled") return false;
    // Source d'affectation : state local en priorité, puis fallback sur la donnée serveur (r.assigned_staff)
    const assigned = assignFemme[r.id] || r.assigned_staff || "";
    if (assigned !== selectedFemme) return false;
    if (isAdmin) return true; // admin : toutes dates
    // femme de ménage : uniquement à venir
    const dateReelle = datesMenage[r.id] || toHtmlDate(r.end_date);
    return dateReelle && dateReelle >= todayISO;
  }).sort((a, b) => {
    const da = datesMenage[a.id] || toHtmlDate(a.end_date) || "";
    const db = datesMenage[b.id] || toHtmlDate(b.end_date) || "";
    // Admin : récentes d'abord (date décroissante). Femme : prochaines d'abord (date croissante).
    return isAdmin ? (da < db ? 1 : -1) : (da > db ? 1 : -1);
  });

  // Filtrage par recherche d'appartement (admin uniquement)
  const searchedResas = (!isLocked && searchQuery.trim())
    ? myResas.filter(r => {
        const cal = calendars.find(c => c.id === r.calendar_id);
        // Cherche dans nom_usuel ET name pour ne rien rater
        const haystack = `${cal?.nom_usuel || ""} ${cal?.name || ""}`.toLowerCase();
        return haystack.includes(searchQuery.toLowerCase().trim());
      })
    : myResas;

  // Charge les saisies depuis l'API quand la femme change
  const loadEntries = async (staffName) => {
    if (!staffName) return;
    setLoadingEntries(true);
    try {
      const data = await api.get(`/cleaning-entries?staff_name=${encodeURIComponent(staffName)}`);
      setEntries(data);
    } catch { setEntries([]); }
    finally { setLoadingEntries(false); }
  };

  useEffect(() => { loadEntries(selectedFemme); }, [selectedFemme]);

  // Pré-remplit la date de ménage quand on choisit une réservation
  const handleResaChange = (resaId) => {
    const resa = reservations.find(r => r.id === parseInt(resaId));
    const cal = resa ? calendars.find(c => c.id === resa.calendar_id) : null;
    setCodeEntreeLocal(cal?.code_entree || "");
    setForm(f => ({
      ...f,
      reservation_id: resaId,
      cleaning_date: resa ? toHtmlDate(resa.end_date) : f.cleaning_date,
    }));
  };

  const validateCode = (code) => {
    if (!code || code.trim().length === 0) return "Le code boîte à clés est obligatoire";
    const c = code.trim();
    if (c.length < 4 || c.length > 5) return "Le code doit faire 4 ou 5 caractères";
    const trivial = ["0000","1111","2222","3333","4444","5555","6666","7777","8888","9999",
                     "1234","2345","3456","4567","5678","6789","0123","9876","8765","7654",
                     "1230","00000","11111","12345","54321","aaaa","abcd"];
    if (trivial.some(t => c.toLowerCase() === t)) return "Ce code est trop simple (séquence évidente)";
    return null;
  };

  const submit = async () => {
    if (!form.reservation_id) { showToast("Choisissez une réservation", "error"); return; }
    if (!form.start_time || !form.end_time) { showToast("Renseignez l'heure de début et de fin", "error"); return; }
    // ── Validation code boîte à clés ──
    const codeErr = validateCode(codeEntreeLocal);
    if (codeErr) { showToast(codeErr, "error"); return; }
    // Vérifier que le code est différent du précédent
    const selResaForCode = reservations.find(r => r.id === parseInt(form.reservation_id));
    const selCalForCode = selResaForCode ? calendars.find(c => c.id === selResaForCode.calendar_id) : null;
    if (selCalForCode?.code_entree && codeEntreeLocal.trim().toLowerCase() === selCalForCode.code_entree.trim().toLowerCase()) {
      showToast("Le nouveau code doit être différent du code précédent", "error"); return;
    }
    // ── Blocage femme de ménage : saisie uniquement le jour J ──
    if (isLocked) {
      const selResa = reservations.find(r => r.id === parseInt(form.reservation_id));
      if (selResa) {
        const dateReelle = datesMenage[selResa.id] || toHtmlDate(selResa.end_date);
        if (dateReelle !== todayISO) {
          showToast("Vous ne pouvez saisir un ménage que le jour prévu (" + formatDate(dateReelle) + ")", "error");
          return;
        }
      }
    }
    // ── Doublon : même appartement + même date ──
    if (!editingId) {
      const selResa = reservations.find(r => r.id === parseInt(form.reservation_id));
      if (selResa) {
        const existingDup = entries.find(e => {
          const eResa = reservations.find(r => r.id === e.reservation_id);
          return eResa && eResa.calendar_id === selResa.calendar_id && e.cleaning_date === form.cleaning_date;
        });
        if (existingDup) {
          showToast(`Un ménage est déjà saisi pour cet appartement le ${form.cleaning_date}`, "error");
          return;
        }
      }
    }
    setSaving(true);
    try {
      const payload = { ...form, reservation_id: parseInt(form.reservation_id), staff_name: selectedFemme };
      if (editingId) {
        await api.patch(`/cleaning-entries/${editingId}`, payload);
        showToast("Saisie mise à jour", "success");
      } else {
        await api.post("/cleaning-entries", payload);
        showToast("Saisie enregistrée", "success");
      }

      // Upload photos si présentes
      if (photos.length > 0) {
        const resa = reservations.find(r => r.id === parseInt(form.reservation_id));
        const cal = calendars.find(c => c.id === resa?.calendar_id);
        const calName = cal?.name || `logement_${resa?.calendar_id || "?"}`;
        const cleanDate = form.cleaning_date || new Date().toISOString().slice(0, 10);
        const fd = new FormData();
        fd.append("reservation_id", form.reservation_id);
        fd.append("calendar_name", calName);
        fd.append("cleaning_date", cleanDate);
        photos.forEach(p => fd.append("files", p.file, p.name));
        const token = localStorage.getItem("synclean_token");
        const res = await fetch(`${API}/photos/upload`, {
          method: "POST",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          body: fd,
        });
        if (res.ok) {
          const data = await res.json();
          showToast(` ${data.count} photo(s) sauvegardée(s) dans "${data.folder}"`, "success");
        } else {
          showToast("Saisie enregistrée mais erreur upload photos", "error");
        }
        photos.forEach(p => URL.revokeObjectURL(p.url));
        setPhotos([]);
      }

      setForm({ reservation_id: "", cleaning_date: new Date().toISOString().slice(0, 10), start_time: "", end_time: "", notes: "" });
      setEditingId(null);
      await loadEntries(selectedFemme);
    } catch (e) { showToast("Erreur lors de l'enregistrement : " + e.message, "error"); }
    finally { setSaving(false); }
  };

  const startEdit = (entry) => {
    setEditingId(entry.id);
    setForm({
      reservation_id: String(entry.reservation_id),
      cleaning_date: entry.cleaning_date || "",
      start_time: entry.start_time || "",
      end_time: entry.end_time || "",
      notes: entry.notes || "",
    });
    setTimeout(() => document.getElementById("saisie-menage-form")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };

  const deleteEntry = async (id) => {
    if (!confirm("Supprimer cette saisie ?")) return;
    try {
      await api.delete(`/cleaning-entries/${id}`);
      showToast("Supprimé", "success");
      await loadEntries(selectedFemme);
    } catch { showToast("Erreur suppression", "error"); }
  };

  const totalMinutes = entries.reduce((s, e) => s + (e.duration_minutes || 0), 0);
  const fmtDuration = (m) => {
    if (!m) return "—";
    const h = Math.floor(m / 60);
    const min = m % 60;
    return h > 0 ? `${h}h${min > 0 ? String(min).padStart(2, "0") : ""}` : `${min}min`;
  };

  const inp = { width: "100%", padding: "10px 14px", borderRadius: 9, border: "0.5px solid #e8e8e8", background: "#f8fafc", color: "#1e293b", fontSize: 13, outline: "none", boxSizing: "border-box" };
  const lbl = { display: "block", fontSize: 11, fontWeight: 500, color: "#64748b", marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.07em" };

  const resaLabel = (r) => {
    const cal = calendars.find(c => c.id === r.calendar_id);
    return `${cal?.name || "?"} — départ ${formatDate(r.end_date)}`;
  };

  const resaForEntry = (resaId) => reservations.find(r => r.id === resaId);

  return (
    <main style={{ padding: "32px 36px", maxWidth: 900, margin: "0 auto" }}>
      {/* Header */}
      <div style={{ marginBottom: 32 }}>
        <h1 style={{ fontFamily: "'Playfair Display', serif", fontSize: 22, fontWeight: 500, color: "#1a1a1a" }}><Timer size="1em" /> Saisie ménage</h1>
        <p style={{ marginTop: 6, fontSize: 13, color: "#9a9a9a" }}>Enregistrez les heures réelles de chaque intervention</p>
      </div>

      {/* Sélection femme de ménage */}
      <div style={{ background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, padding: 24, marginBottom: 28, boxShadow: "none" }}>
        <label style={lbl}><UserCircle size="1em" /> Femme de ménage</label>
        {isLocked ? (
          /* Mode femme_menage : affiche juste son nom, pas de sélection */
          <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 18px", background: "#5B5FE9", borderRadius: 24, width: "fit-content" }}>
            <span style={{ fontSize: 18 }}><UserCircle size="1em" /></span>
            <span style={{ color: "#fff", fontWeight: 500, fontSize: 15 }}>{selectedFemme}</span>
            <span style={{ fontSize: 11, color: "#FFB99F", fontWeight: 600, background: "rgba(255,255,255,0.15)", padding: "1px 8px", borderRadius: 20 }}>Mon espace</span>
          </div>
        ) : femmes.length === 0 ? (
          <div style={{ padding: "14px 18px", background: "#fef3c7", border: "1px solid #FFB99F", borderRadius: 9, fontSize: 13, color: "#78350f" }}>
            Aucune femme de ménage configurée — ajoutez-en dans <strong>Administration</strong>.
          </div>
        ) : (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {femmes.map(f => (
              <button key={f} onClick={() => { setSelectedFemme(f); setEditingId(null); setForm({ reservation_id: "", cleaning_date: new Date().toISOString().slice(0, 10), start_time: "", end_time: "", notes: "" }); }}
                style={{ padding: "10px 22px", borderRadius: 24, border: `2px solid ${selectedFemme === f ? "#5B5FE9" : "#e2e8f0"}`, background: selectedFemme === f ? "#5B5FE9" : "#f8fafc", color: selectedFemme === f ? "#fff" : "#475569", fontWeight: 600, fontSize: 14, cursor: "pointer", transition: "all 0.15s" }}>
                <UserCircle size="1em" /> {f}
              </button>
            ))}
          </div>
        )}
      </div>

      {selectedFemme && (
        <>
          {/* ── Planning des cartes — uniquement pour admin/gestionnaire ── */}
          {!isLocked && myResas.length > 0 && (
            <div style={{ marginBottom: 28 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, marginBottom: 16, flexWrap: "wrap" }}>
                <h2 style={{ fontFamily: "'Playfair Display', serif", fontSize: 20, fontWeight: 500, color: "#0f172a", margin: 0 }}>
                  <Calendar size="1em" /> Planning de {selectedFemme} — {searchedResas.length} intervention{searchedResas.length > 1 ? "s" : ""}
                  {searchQuery.trim() && (myResas.length !== searchedResas.length) && (
                    <span style={{ fontSize: 13, color: "#94a3b8", fontWeight: 400, marginLeft: 8 }}>sur {myResas.length}</span>
                  )}
                </h2>
                <div style={{ position: "relative", minWidth: 260 }}>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="Rechercher un appartement…"
                    style={{ ...inp, paddingRight: searchQuery ? 32 : 12, width: "100%" }}
                  />
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery("")}
                      style={{ position: "absolute", right: 6, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "#94a3b8", fontSize: 16, padding: 4, lineHeight: 1 }}
                      title="Effacer la recherche"
                    ><X size="1em" /></button>
                  )}
                </div>
              </div>
              {searchedResas.length === 0 ? (
                <div style={{ padding: 32, textAlign: "center", color: "#94a3b8", fontSize: 14, background: "#f8fafc", borderRadius: 12, border: "0.5px dashed #e8e8e8" }}>
                  Aucun appartement ne correspond à « {searchQuery} »
                </div>
              ) : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 14 }}>
                {searchedResas.map(r => {
                  const cal = calendars.find(c => c.id === r.calendar_id);
                  const isDirecte = r.uid && r.uid.startsWith("DIRECT-");
                  const dateReelle = datesMenage[r.id] || toHtmlDate(r.end_date);
                  const todayStr = new Date().toISOString().slice(0, 10);
                  const isPast = dateReelle < todayStr;
                  const isToday = dateReelle === todayStr;
                  const hasEntry = entries.some(e => e.reservation_id === r.id);
                  const nights = (() => {
                    if (!r.start_date || !r.end_date) return 0;
                    const d1 = new Date(toHtmlDate(r.start_date)), d2 = new Date(toHtmlDate(r.end_date));
                    const n = Math.round((d2 - d1) / 86400000);
                    return isNaN(n) ? 0 : n;
                  })();
                  return (
                    <div key={r.id}
                      onClick={() => {
                        const dateMenage = datesMenage[r.id] || r.end_date || new Date().toISOString().slice(0, 10);
                        const existingEntry = entries.find(e => e.reservation_id === r.id);
                        if (existingEntry) {
                          startEdit(existingEntry);
                        } else {
                          setEditingId(null);
                          setForm(f => ({ ...f, reservation_id: String(r.id), cleaning_date: dateMenage }));
                        }
                        setAchatForm(f => ({ ...f, calendar_id: String(r.calendar_id || ""), date_achat: dateMenage }));
                        setTimeout(() => document.getElementById("saisie-menage-form")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
                      }}
                      style={{
                        background: hasEntry ? "linear-gradient(135deg, #f0fdf4, #dcfce7)" : isToday ? "linear-gradient(135deg, #EEF2FF, #fef3c7)" : isPast ? "#f8fafc" : "#fff",
                        border: `2px solid ${hasEntry ? "#86efac" : isToday ? "#FFB99F" : "#e2e8f0"}`,
                        borderRadius: 12, padding: 20, cursor: "pointer",
                        boxShadow: "none",
                        transition: "transform 0.15s, box-shadow 0.15s",
                        opacity: (isPast && !hasEntry) ? 0.5 : 1,
                      }}
                      onMouseEnter={e => { e.currentTarget.style.transform = "translateY(-2px)"; e.currentTarget.style.boxShadow = "0 6px 18px rgba(0,0,0,0.1)"; }}
                      onMouseLeave={e => { e.currentTarget.style.transform = "translateY(0)"; e.currentTarget.style.boxShadow = "0 1px 4px rgba(0,0,0,0.05)"; }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
                        <span style={{
                          fontSize: 11, fontWeight: 500, padding: "3px 10px", borderRadius: 20,
                          background: hasEntry ? "#dcfce7" : isToday ? "#fef3c7" : isPast ? "#f1f5f9" : "#ede9fe",
                          color: hasEntry ? "#16a34a" : isToday ? "#3730A3" : isPast ? "#64748b" : "#7c3aed",
                          letterSpacing: "0.05em", textTransform: "uppercase",
                        }}>
                          {hasEntry ? "Saisie" : isToday ? "Aujourd'hui" : isPast ? "En retard" : "À venir"}
                        </span>
                        <span style={{ fontSize: 11, color: "#94a3b8", fontWeight: 500 }}>{nights} nuit{nights > 1 ? "s" : ""}</span>
                      </div>
                      <div style={{ fontSize: 15, fontWeight: 500, color: "#0f172a", marginBottom: 6 }}>
                        <Home size="1em" /> {cal?.nom_usuel || cal?.name || "Logement inconnu"}
                        {cal?.nom_usuel && cal?.name && cal.nom_usuel !== cal.name && (
                          <span style={{ fontSize: 11, color: "#94a3b8", fontWeight: 400, marginLeft: 6 }}>· {cal.name}</span>
                        )}
                      </div>
                      <div style={{ fontSize: 12, color: "#64748b", marginBottom: 10 }}>
                        {isDirecte ? "Directe" : cal?.platform === "airbnb" ? "Airbnb" : "Booking.com"}
                      </div>
                      <div style={{ display: "flex", gap: 8, fontSize: 12 }}>
                        <div style={{ flex: 1, padding: "6px 10px", borderRadius: 8, background: "rgba(0,0,0,0.04)", textAlign: "center" }}>
                          <div style={{ color: "#94a3b8", fontSize: 10, fontWeight: 600, textTransform: "uppercase", marginBottom: 2 }}>Arrivée</div>
                          <div style={{ fontWeight: 500, color: "#0f172a" }}>{formatDate(r.start_date)}</div>
                        </div>
                        <div style={{ flex: 1, padding: "6px 10px", borderRadius: 8, background: isToday ? "rgba(217,119,6,0.1)" : "rgba(0,0,0,0.04)", textAlign: "center" }}>
                          <div style={{ color: "#94a3b8", fontSize: 10, fontWeight: 600, textTransform: "uppercase", marginBottom: 2 }}>Ménage</div>
                          <div style={{ fontWeight: 500, color: isToday ? "#5B5FE9" : "#0f172a" }}>{formatDate(dateReelle)}</div>
                        </div>
                      </div>
                      {!hasEntry && (
                        <div style={{ marginTop: 12, textAlign: "center", fontSize: 12, color: "#7c3aed", fontWeight: 600 }}>Cliquer pour saisir les heures →</div>
                      )}
                    </div>
                  );
                })}
              </div>
              )}
            </div>
          )}

          {/* Formulaire de saisie */}
          {(() => {
            // Femme de ménage : auto-sélection de la réservation du jour
            if (isLocked && !form.reservation_id) {
              const todayResa = myResas.find(r => {
                const dateReelle = datesMenage[r.id] || toHtmlDate(r.end_date);
                return dateReelle === todayISO;
              });
              if (todayResa) {
                setTimeout(() => {
                  const dateMenage = datesMenage[todayResa.id] || todayResa.end_date || todayISO;
                  const existingEntry = entries.find(e => e.reservation_id === todayResa.id);
                  if (existingEntry) {
                    startEdit(existingEntry);
                  } else {
                    setForm(f => f.reservation_id ? f : ({ ...f, reservation_id: String(todayResa.id), cleaning_date: dateMenage }));
                  }
                  setAchatForm(f => ({ ...f, calendar_id: String(todayResa.calendar_id || ""), date_achat: dateMenage }));
                }, 0);
              }
            }
            // Afficher le formulaire : admin toujours, femme_menage si resa du jour
            const showForm = !isLocked || form.reservation_id;
            if (!showForm) {
              // Femme de ménage sans ménage aujourd'hui
              return (
                <div style={{ textAlign: "center", padding: 48, background: "#fff", borderRadius: 12, border: "0.5px solid #e8e8e8", marginBottom: 28 }}>
                  <div style={{ fontSize: 48, marginBottom: 10 }}><ClipboardList size="1em" /></div>
                  <p style={{ fontSize: 15, color: "#64748b", fontWeight: 600 }}>Aucun ménage à saisir aujourd'hui</p>
                  <p style={{ fontSize: 12, color: "#94a3b8", marginTop: 4 }}>Consultez votre planning pour voir les prochains ménages</p>
                </div>
              );
            }
            return null;
          })()}
          {(!isLocked || form.reservation_id) && (
          <div id="saisie-menage-form" style={{ background: "#fff", border: `2px solid ${editingId ? "#5B5FE9" : "#e2e8f0"}`, borderRadius: 12, padding: 24, marginBottom: 28, boxShadow: "none" }}>
            <h2 style={{ fontFamily: "'Playfair Display', serif", fontSize: 20, fontWeight: 500, color: "#0f172a", marginBottom: 20 }}>
              {editingId ? "Modifier la saisie" : ` Nouvelle saisie pour ${selectedFemme}`}
            </h2>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 16 }}>
              {/* Réservation */}
              <div style={{ gridColumn: "1 / -1" }}>
                <label style={lbl}>Réservation</label>
                {isLocked ? (
                  // Femme de ménage : affichage en lecture seule, pas de select
                  (() => {
                    const r = reservations.find(r => r.id === parseInt(form.reservation_id));
                    const cal = r ? calendars.find(c => c.id === r.calendar_id) : null;
                    return (
                      <div style={{ padding: "12px 16px", background: "#f1f5f9", border: "0.5px solid #e8e8e8", borderRadius: 9, fontSize: 14, color: "#0f172a", fontWeight: 600 }}>
                        <Home size="1em" /> {cal?.name || "—"} <span style={{ color: "#64748b", fontWeight: 400 }}>· {r ? formatDate(toHtmlDate(r.end_date)) : ""}</span>
                      </div>
                    );
                  })()
                ) : myResas.length === 0 ? (
                  <div style={{ padding: "12px 16px", background: "#f8fafc", border: "0.5px solid #e8e8e8", borderRadius: 9, fontSize: 13, color: "#9a9a9a" }}>
                    Aucune réservation affectée à {selectedFemme} — assignez-la dans le planning ménage.
                  </div>
                ) : (
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <select
                      value={form.reservation_id}
                      onChange={e => handleResaChange(e.target.value)}
                      style={{ ...inp, flex: 1 }}
                    >
                      <option value="">— Choisir une réservation —</option>
                      {myResas.map(r => (
                        <option key={r.id} value={r.id}>{resaLabel(r)}</option>
                      ))}
                    </select>
                    {form.reservation_id && (
                      <button
                        onClick={() => setForm(f => ({ ...f, reservation_id: "" }))}
                        title="Changer de réservation"
                        style={{ padding: "9px 12px", borderRadius: 8, border: "0.5px solid #e8e8e8", background: "#fff", color: "#64748b", cursor: "pointer", fontSize: 13, fontWeight: 500, whiteSpace: "nowrap" }}>
                        <X size="1em" /> Changer
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Date du ménage */}
              <div style={{ gridColumn: "1 / -1" }}>
                <label style={lbl}>Date du ménage</label>
                <input
                  type="date"
                  value={form.cleaning_date}
                  onChange={e => setForm(f => ({ ...f, cleaning_date: e.target.value }))}
                  disabled={isLocked && !!form.cleaning_date}
                  style={{
                    ...inp,
                    background: (isLocked && form.cleaning_date) ? "#f1f5f9" : inp.background,
                    color: (isLocked && form.cleaning_date) ? "#475569" : inp.color,
                    cursor: (isLocked && form.cleaning_date) ? "not-allowed" : "pointer",
                    opacity: (isLocked && form.cleaning_date) ? 0.85 : 1,
                  }}
                />
              </div>

              {/* Code boîte à clés + Adresse — affiché si la réservation est sélectionnée */}
              {form.reservation_id && (() => {
                const selResa = myResas.find(r => r.id === parseInt(form.reservation_id));
                const selCal = selResa ? calendars.find(c => c.id === selResa.calendar_id) : null;
                const adresse = selCal?.adresse;
                const prevCode = selCal?.code_entree || "";
                const updatedAt = selCal?.code_entree_updated_at;
                const isSameAsPrev = codeEntreeLocal && prevCode && codeEntreeLocal.trim().toLowerCase() === prevCode.trim().toLowerCase();
                const fmtGMT = (iso) => {
                  if (!iso) return null;
                  try {
                    const d = new Date(iso);
                    return d.toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" })
                      + " à " + d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " GMT";
                  } catch { return null; }
                };
                const codeError = codeEntreeLocal
                  ? (validateCode(codeEntreeLocal) || (isSameAsPrev ? "Le nouveau code doit être différent du précédent" : null))
                  : null;
                const codeValid = codeEntreeLocal && !codeError;
                return (
                  <div style={{ gridColumn: "1 / -1", display: "grid", gridTemplateColumns: adresse ? "1fr 1fr" : "1fr", gap: 12 }}>
                    {adresse && (
                      <div>
                        <label style={lbl}><MapPin size="1em" /> Adresse</label>
                        <input readOnly value={adresse} style={{ ...inp, background: "#f1f5f9", color: "#475569", cursor: "default" }} />
                      </div>
                    )}
                    <div>
                      <label style={lbl}><Key size="1em" /> Code boîte à clés <span style={{ color: "#ef4444" }}>*</span></label>
                      <input
                        value={codeEntreeLocal}
                        onChange={e => setCodeEntreeLocal(e.target.value)}
                        onBlur={async () => {
                          const selResa = myResas.find(r => r.id === parseInt(form.reservation_id));
                          const selCal = selResa ? calendars.find(c => c.id === selResa.calendar_id) : null;
                          if (!selCal || codeError) return;
                          try {
                            await api.patch(`/calendars/${selCal.id}`, { code_entree: codeEntreeLocal });
                            showToast("Code boîte à clés enregistré", "success");
                          } catch { showToast("Erreur sauvegarde code", "error"); }
                        }}
                        placeholder={prevCode ? `Ancien code : ${prevCode.slice(0,1)}${"·".repeat(prevCode.length - 1)}` : "Ex : A45B ou 8C3F2"}
                        maxLength={5}
                        style={{ ...inp,
                          background: codeValid ? "#f0fdf4" : codeError ? "#fef2f2" : "#f5f5f5",
                          color: codeValid ? "#059669" : "#0891b2",
                          fontWeight: 500, fontSize: 15, letterSpacing: "0.1em",
                          border: codeError ? "1px solid #fca5a5" : codeValid ? "1px solid #86efac" : "1px solid #bae6fd" }}
                      />
                      <div style={{ fontSize: 11, marginTop: 4, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                        <span style={{ color: codeError ? "#ef4444" : "#94a3b8" }}>
                          {codeError || "4-5 caractères · différent du précédent · pas de séquence simple"}
                        </span>
                        {updatedAt && fmtGMT(updatedAt) && (
                          <span style={{ color: "#94a3b8", whiteSpace: "nowrap", fontSize: 10 }}>
                            Modifié le {fmtGMT(updatedAt)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Heure arrivée + Heure départ + Durée — même ligne */}
              <div style={{ gridColumn: "1 / -1", display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 16 }}>
                <div>
                  <label style={lbl}>Heure d'arrivée</label>
                  <input type="time" value={form.start_time} onChange={e => setForm(f => ({ ...f, start_time: e.target.value }))} style={inp} />
                </div>
                <div>
                  <label style={lbl}>Heure de départ</label>
                  <input type="time" value={form.end_time} onChange={e => setForm(f => ({ ...f, end_time: e.target.value }))} style={inp} />
                </div>
                <div>
                  <label style={lbl}>Durée calculée</label>
                  <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 9, padding: "10px 18px", display: "flex", alignItems: "center" }}>
                    <span style={{ fontSize: 22, fontWeight: 500, color: "#16a34a", fontFamily: "monospace" }}>
                      {fmtDuration((() => {
                        if (!form.start_time || !form.end_time) return 0;
                        const [sh, sm] = form.start_time.split(":").map(Number);
                        const [eh, em] = form.end_time.split(":").map(Number);
                        return Math.max(0, (eh * 60 + em) - (sh * 60 + sm));
                      })())}
                    </span>
                  </div>
                </div>
              </div>

              {/* Notes */}
              <div style={{ gridColumn: "1 / -1" }}>
                <label style={lbl}>Notes (optionnel)</label>
                <textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={2} placeholder="Observations, difficultés rencontrées…" style={{ ...inp, resize: "vertical", fontFamily: "inherit" }} />
              </div>

              {/* Photos */}
              <div style={{ gridColumn: "1 / -1" }}>
                <label style={lbl}><Camera size="1em" /> Photos <span style={{ fontWeight: 400, textTransform: "none", letterSpacing: 0, color: "#94a3b8" }}>(max 10)</span></label>

                {/* Camera + Gallery buttons */}
                <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
                  {/* Bouton Appareil Photo — ouvre la caméra directement */}
                  <label style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "14px 16px", borderRadius: 12, border: "1px solid #5B5FE9", background: "linear-gradient(135deg, #fef3c7, #EEF2FF)", cursor: "pointer", transition: "all 0.2s" }}>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      style={{ display: "none" }}
                      onChange={e => {
                        const files = Array.from(e.target.files).filter(f => f.type.startsWith("image/"));
                        const remaining = 10 - photos.length;
                        const toAdd = files.slice(0, remaining).map(f => ({ file: f, url: URL.createObjectURL(f), name: f.name }));
                        if (photos.length + files.length > 10) showToast("Maximum 10 photos", "error");
                        setPhotos(p => [...p, ...toAdd]);
                        e.target.value = "";
                      }}
                    />
                    <span style={{ fontSize: 22 }}><Camera size="1em" /></span>
                    <span style={{ fontSize: 14, fontWeight: 500, color: "#3730A3" }}>Prendre une photo</span>
                  </label>

                  {/* Bouton Galerie — sélectionne depuis les fichiers */}
                  <label style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "14px 16px", borderRadius: 12, border: "2px dashed #e2e8f0", background: "#f8fafc", cursor: "pointer", transition: "all 0.2s" }}>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      style={{ display: "none" }}
                      onChange={e => {
                        const files = Array.from(e.target.files).filter(f => f.type.startsWith("image/"));
                        const remaining = 10 - photos.length;
                        const toAdd = files.slice(0, remaining).map(f => ({ file: f, url: URL.createObjectURL(f), name: f.name }));
                        if (photos.length + files.length > 10) showToast("Maximum 10 photos", "error");
                        setPhotos(p => [...p, ...toAdd]);
                        e.target.value = "";
                      }}
                    />
                    <span style={{ fontSize: 22 }}><ImageIcon size="1em" /></span>
                    <span style={{ fontSize: 14, fontWeight: 600, color: "#64748b" }}>Galerie</span>
                  </label>
                </div>

                {/* Zone drag & drop desktop */}
                <div
                  onClick={() => document.getElementById("photo-upload-input").click()}
                  onDragOver={e => { e.preventDefault(); e.currentTarget.style.borderColor = "#5B5FE9"; e.currentTarget.style.background = "#EEF2FF"; }}
                  onDragLeave={e => { e.currentTarget.style.borderColor = "#e2e8f0"; e.currentTarget.style.background = "#f8fafc"; }}
                  onDrop={e => {
                    e.preventDefault();
                    e.currentTarget.style.borderColor = "#e2e8f0";
                    e.currentTarget.style.background = "#f8fafc";
                    const files = Array.from(e.dataTransfer.files).filter(f => f.type.startsWith("image/"));
                    const remaining = 10 - photos.length;
                    const toAdd = files.slice(0, remaining).map(f => ({ file: f, url: URL.createObjectURL(f), name: f.name }));
                    if (toAdd.length < files.length) showToast("Maximum 10 photos", "error");
                    setPhotos(p => [...p, ...toAdd]);
                  }}
                  style={{ border: "2px dashed #e2e8f0", borderRadius: 10, padding: "12px 20px", background: "#f8fafc", cursor: "pointer", textAlign: "center", transition: "all 0.2s" }}
                >
                  <input
                    id="photo-upload-input"
                    type="file"
                    accept="image/*"
                    multiple
                    style={{ display: "none" }}
                    onChange={e => {
                      const files = Array.from(e.target.files).filter(f => f.type.startsWith("image/"));
                      const remaining = 10 - photos.length;
                      const toAdd = files.slice(0, remaining).map(f => ({ file: f, url: URL.createObjectURL(f), name: f.name }));
                      if (photos.length + files.length > 10) showToast("Maximum 10 photos", "error");
                      setPhotos(p => [...p, ...toAdd]);
                      e.target.value = "";
                    }}
                  />
                  <span style={{ fontSize: 13, color: "#9a9a9a" }}>{photos.length}/10 photo{photos.length > 1 ? "s" : ""}{photos.length > 0 ? " sélectionnée" + (photos.length > 1 ? "s" : "") : ""} · Glissez-déposez ou cliquez</span>
                </div>

                {/* Aperçu des photos */}
                {photos.length > 0 && (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(90px, 1fr))", gap: 8, marginTop: 12 }}>
                    {photos.map((p, i) => (
                      <div key={i} style={{ position: "relative", borderRadius: 8, overflow: "hidden", aspectRatio: "1", background: "#f1f5f9" }}>
                        <img src={p.url} alt={p.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                        <button
                          onClick={e => { e.stopPropagation(); URL.revokeObjectURL(p.url); setPhotos(prev => prev.filter((_, j) => j !== i)); }}
                          style={{ position: "absolute", top: 4, right: 4, width: 20, height: 20, borderRadius: "50%", border: "none", background: "rgba(0,0,0,0.6)", color: "#fff", cursor: "pointer", fontSize: 11, display: "flex", alignItems: "center", justifyContent: "center", lineHeight: 1 }}>
                          <X size="1em" />
                        </button>
                        <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, background: "linear-gradient(transparent, rgba(0,0,0,0.5))", padding: "4px 5px" }}>
                          <div style={{ fontSize: 9, color: "#fff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button onClick={() => { setEditingId(null); setPhotos([]); setForm({ reservation_id: "", cleaning_date: new Date().toISOString().slice(0, 10), start_time: "", end_time: "", notes: "" }); }}
                style={{ padding: "10px 20px", borderRadius: 9, border: "0.5px solid #e8e8e8", background: "#f8fafc", color: "#64748b", fontWeight: 500, fontSize: 13, cursor: "pointer" }}>
                Annuler
              </button>
              <button onClick={submit} disabled={saving || myResas.length === 0 || (isLocked && (() => { const r = reservations.find(r => r.id === parseInt(form.reservation_id)); const dr = r ? (datesMenage[r.id] || toHtmlDate(r.end_date)) : null; return dr && dr !== todayISO; })())}
                style={{ padding: "10px 28px", borderRadius: 9, border: "none", background: saving ? "#e2e8f0" : "#5B5FE9", color: saving ? "#94a3b8" : "#fff", fontWeight: 500, fontSize: 14, cursor: saving ? "not-allowed" : "pointer", display: "flex", alignItems: "center", gap: 8, boxShadow: saving ? "none" : "0 4px 14px rgba(184,92,42,0.2)" }}>
                {saving ? <><Spinner size={14} color="#94a3b8" /> Enregistrement…</> : editingId ? "Mettre à jour" : "Enregistrer"}
              </button>
            </div>
          </div>
          )}

          {/* ── Saisie achat ── */}
          {!achatForm.calendar_id && !form.reservation_id ? (
            <div style={{ background: "#fff", border: "2px dashed #e2e8f0", borderRadius: 16, padding: "28px 24px", marginBottom: 28, textAlign: "center" }}>
              <div style={{ fontSize: 36, marginBottom: 10 }}><ShoppingCart size="1em" /></div>
              <div style={{ fontSize: 15, fontWeight: 600, color: "#374151", marginBottom: 4 }}>Ajouter un achat</div>
              <div style={{ fontSize: 13, color: "#9ca3af", marginBottom: 0 }}>
                Sélectionnez d'abord une réservation ci-dessus pour enregistrer un achat
              </div>
            </div>
          ) : (
          <div style={{ background: "#fff", border: "1px solid #e0f2fe", borderRadius: 16, marginBottom: 28, overflow: "hidden" }}>

            {/* Header achat */}
            <div style={{ padding: "16px 24px", background: "linear-gradient(135deg, #eff6ff, #dbeafe)", borderBottom: "1px solid #bfdbfe", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div style={{ width: 36, height: 36, borderRadius: 10, background: "#2563eb", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <span style={{ fontSize: 18 }}><ShoppingCart size="1em" /></span>
                </div>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: "#1e40af" }}>Saisir un achat</div>
                  <div style={{ fontSize: 11, color: "#3b82f6", marginTop: 1 }}>
                    {achatForm.calendar_id ? `Appartement : ${(() => { const c = calendars.find(c => String(c.id) === String(achatForm.calendar_id)); return c?.nom_usuel || c?.name || "—"; })()}` : "Liez cet achat à un appartement"}
                  </div>
                </div>
              </div>
              {achatSaved && (
                <span style={{ background: "#dcfce7", color: "#16a34a", fontWeight: 700, fontSize: 13, padding: "6px 14px", borderRadius: 20 }}>
                  <Check size="1em" /> Enregistré !
                </span>
              )}
            </div>

            <div style={{ padding: 24 }}>
              {/* Logement */}
              <div style={{ marginBottom: 16 }}>
                <label style={lbl}><Home size="1em" /> Appartement</label>
                {achatForm.calendar_id ? (
                  <div style={{ display: "flex", alignItems: "center", gap: 8, background: "#f0fdf4", border: "1.5px solid #86efac", borderRadius: 9, padding: "10px 14px" }}>
                    <span style={{ fontSize: 16 }}><Check size="1em" /></span>
                    <span style={{ fontWeight: 600, color: "#15803d", flex: 1 }}>
                      {(() => { const c = calendars.find(c => String(c.id) === String(achatForm.calendar_id)); return c?.nom_usuel || c?.name || "—"; })()}
                    </span>
                    {!isLocked && (
                      <button onClick={() => setAchatForm(f => ({ ...f, calendar_id: "" }))} style={{ background: "none", border: "none", cursor: "pointer", color: "#94a3b8", fontSize: 16, padding: 0 }}><X size="1em" /></button>
                    )}
                  </div>
                ) : (
                  <select value={achatForm.calendar_id} onChange={e => setAchatForm(f => ({ ...f, calendar_id: e.target.value }))} style={inp}>
                    <option value="">— Choisir un appartement —</option>
                    {calendars.filter(c => c.active).map(c => (
                      <option key={c.id} value={c.id}>{c.nom_usuel || c.name}</option>
                    ))}
                  </select>
                )}
              </div>

              {/* Catégorie + Montant + Date */}
              <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr", gap: 12, marginBottom: 16 }}>
                <div>
                  <label style={lbl}>Catégorie *</label>
                  <select value={achatForm.description} onChange={e => setAchatForm(f => ({ ...f, description: e.target.value }))} style={inp}>
                    <option value="">— Choisir —</option>
                    {(()=>{ try{ return JSON.parse(localStorage.getItem("liste_achats")||'["Produits ménagers","Produits de toilette","Épicerie","Laverie machine","Autre"]'); }catch{ return ["Produits ménagers","Produits de toilette","Épicerie","Laverie machine","Autre"]; } })().map(o=><option key={o}>{o}</option>)}
                  </select>
                </div>
                <div>
                  <label style={lbl}>Montant (€) *</label>
                  <input type="number" min="0" step="0.01" value={achatForm.montant}
                    onChange={e => setAchatForm(f => ({ ...f, montant: e.target.value }))}
                    placeholder="0,00" style={{ ...inp, textAlign: "right" }} />
                </div>
                <div>
                  <label style={lbl}>Date</label>
                  <input type="date" value={achatForm.date_achat}
                    onChange={e => setAchatForm(f => ({ ...f, date_achat: e.target.value }))}
                    style={{ ...inp, background: isLocked ? "#f1f5f9" : inp.background }}
                    disabled={isLocked} />
                </div>
              </div>

              {/* Photo ticket */}
              <div style={{ marginBottom: 20 }}>
                <label style={{ ...lbl, display: "flex", alignItems: "center", gap: 6 }}>
                  <Camera size="1em" /> Photo / Ticket <span style={{ color: "#ef4444" }}>*</span>
                  {!achatPhoto && <span style={{ fontSize: 11, color: "#ef4444", fontWeight: 400 }}>— obligatoire</span>}
                  {achatPhoto && <span style={{ fontSize: 11, color: "#16a34a", fontWeight: 400 }}>— ajouté <Check size="1em" /></span>}
                </label>
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 16px", borderRadius: 9, border: "1px solid #e2e8f0", background: achatPhoto ? "#f0fdf4" : "#f8fafc", cursor: "pointer", fontSize: 13, fontWeight: 500, color: achatPhoto ? "#16a34a" : "#374151" }}>
                    <span><Camera size="1em" /></span> {achatPhoto ? "Changer" : "Prendre une photo"}
                    <input type="file" accept="image/*" capture="environment" style={{ display: "none" }}
                      onChange={e => { const f = e.target.files[0]; if (f) { const r = new FileReader(); r.onload = ev => { setAchatPhoto(ev.target.result); setAchatPhotoPreview(ev.target.result); }; r.readAsDataURL(f); } e.target.value = ""; }} />
                  </label>
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 16px", borderRadius: 9, border: "1px solid #e2e8f0", background: achatPhoto ? "#f0fdf4" : "#EEF2FF", cursor: "pointer", fontSize: 13, fontWeight: 500, color: achatPhoto ? "#16a34a" : "#92400e" }}>
                    <span><Folder size="1em" /></span> Importer (photo ou PDF)
                    <input type="file" accept="image/*,application/pdf,.pdf" style={{ display: "none" }}
                      onChange={e => {
                        const f = e.target.files[0];
                        if (!f) return;
                        const r = new FileReader();
                        r.onload = ev => {
                          setAchatPhoto(ev.target.result);
                          if (f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf")) {
                            setAchatPhotoPreview("PDF:" + f.name);
                          } else {
                            setAchatPhotoPreview(ev.target.result);
                          }
                        };
                        r.readAsDataURL(f);
                        e.target.value = "";
                      }} />
                  </label>
                  {achatPhotoPreview && (
                    <div style={{ position: "relative" }}>
                      {achatPhotoPreview.startsWith("PDF:") ? (
                        <div style={{ width: 56, height: 56, borderRadius: 8, border: "2px solid #86efac", background: "#fef2f2", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 2 }}>
                          <span style={{ fontSize: 20 }}><FileText size="1em" /></span>
                          <span style={{ fontSize: 8, color: "#dc2626", fontWeight: 700 }}>PDF</span>
                        </div>
                      ) : (
                        <img src={achatPhotoPreview} alt="ticket" style={{ width: 56, height: 56, objectFit: "cover", borderRadius: 8, border: "2px solid #86efac" }} />
                      )}
                      <button onClick={() => { setAchatPhoto(null); setAchatPhotoPreview(null); }}
                        style={{ position: "absolute", top: -6, right: -6, width: 18, height: 18, borderRadius: "50%", border: "none", background: "#ef4444", color: "#fff", fontSize: 10, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}><X size="1em" /></button>
                    </div>
                  )}
                </div>
              </div>

              {/* Bouton enregistrer */}
              <button disabled={savingAchat} onClick={async () => {
                  if (!achatForm.description.trim() || !achatForm.montant || !achatForm.calendar_id) {
                    showToast("Description, montant et logement sont requis", "error"); return;
                  }
                  if (!achatPhoto) {
                    showToast("Un ticket (photo) est obligatoire pour enregistrer un achat", "error"); return;
                  }
                  setSavingAchat(true);
                  try {
                    await api.post("/achats", {
                      calendar_id: parseInt(achatForm.calendar_id),
                      description: achatForm.description.trim(),
                      montant: achatForm.montant,
                      date_achat: achatForm.date_achat,
                      staff_name: selectedFemme,
                      photo: achatPhoto || null,
                    });
                    showToast("Achat enregistré", "success");
                    setAchatSaved(true);
                    // Garder le logement pour permettre plusieurs achats sur le même appartement
                    setAchatForm(f => ({ description: "", montant: "", date_achat: new Date().toISOString().slice(0, 10), calendar_id: f.calendar_id }));
                    setAchatPhoto(null);
                    setAchatPhotoPreview(null);
                    setTimeout(() => setAchatSaved(false), 2000);
                    await loadAchats(selectedFemme);
                  } catch (e) {
                    showToast("Erreur : " + e.message, "error");
                  } finally {
                    setSavingAchat(false);
                  }
                }}
                style={{
                  width: "100%", padding: "13px", borderRadius: 10, border: "none",
                  cursor: savingAchat ? "not-allowed" : "pointer",
                  background: achatSaved ? "#16a34a" : savingAchat ? "#e2e8f0" : "#2563eb",
                  color: savingAchat ? "#94a3b8" : "#fff",
                  fontWeight: 700, fontSize: 15,
                  display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
                  transition: "background 0.3s",
                }}>
                {savingAchat ? <><Spinner size={15} color="#94a3b8" /> Enregistrement…</> : achatSaved ? "Enregistré — Saisir un autre achat →" : "Enregistrer l'achat"}
              </button>
            </div>
          </div>
          )}



          {/* ── Historique des achats ── */}
          {myAchats.length > 0 && (
            <div style={{ background: "#fff", border: "1px solid #e0f2fe", borderRadius: 12, overflow: "hidden", boxShadow: "none", marginBottom: 28 }}>
              <div style={{ padding: "14px 24px", borderBottom: "1px solid #e0f2fe", background: "#f0f9ff" }}>
                <h3 style={{ fontSize: 15, fontWeight: 500, color: "#0369a1" }}>
                  <ShoppingCart size="1em" /> Achats de {selectedFemme}
                  <span style={{ fontWeight: 400, fontSize: 13, color: "#64748b", marginLeft: 10 }}>
                    {myAchats.filter(a => !a.cancelled).length} achat{myAchats.filter(a => !a.cancelled).length > 1 ? "s" : ""} · Total : <strong style={{ color: "#0369a1" }}>{myAchats.filter(a => !a.cancelled).reduce((s, a) => s + (parseFloat(a.montant) || 0), 0).toFixed(2).replace(".", ",")} €</strong>
                    {myAchats.some(a => a.cancelled) && (
                      <span style={{ marginLeft: 8, fontSize: 11, color: "#dc2626" }}>({myAchats.filter(a => a.cancelled).length} annulé{myAchats.filter(a => a.cancelled).length > 1 ? "s" : ""})</span>
                    )}
                  </span>
                </h3>
              </div>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ background: "#f9f8f6", borderBottom: "0.5px solid #e8e8e8" }}>
                    {[["date_achat","Date"],["description","Catégorie"],["logement","Logement"],["montant","Montant"],["","Ticket"], ...(isLocked ? [] : [["",""]])].map(([k, h]) => (
                      <th key={k||h||"actions"} onClick={() => k && setSortAchats(s => ({ key: k, dir: s.key === k && s.dir === "asc" ? "desc" : "asc" }))}
                        style={{ padding: "10px 16px", textAlign: h === "Montant" ? "right" : "center", fontSize: 11, fontWeight: 500, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.07em", cursor: k ? "pointer" : "default", userSelect: "none" }}>
                        {h}{sortAchats.key === k ? (sortAchats.dir === "asc" ? " ▲" : " ▼") : ""}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[...myAchats].sort((a, b) => {
                    const k = sortAchats.key;
                    let va, vb;
                    if (k === "montant") {
                      va = parseFloat(a.montant || 0); vb = parseFloat(b.montant || 0);
                      return sortAchats.dir === "asc" ? va - vb : vb - va;
                    } else if (k === "logement") {
                      const ca = calendars.find(c => c.id === a.calendar_id);
                      const cb = calendars.find(c => c.id === b.calendar_id);
                      va = ca?.name || ""; vb = cb?.name || "";
                    } else {
                      va = a[k] || ""; vb = b[k] || "";
                    }
                    return sortAchats.dir === "asc" ? (va > vb ? 1 : -1) : (va < vb ? 1 : -1);
                  }).map((a, i) => {
                    const cal = calendars.find(c => c.id === a.calendar_id);
                    const isCancelled = !!a.cancelled;
                    return (
                      <tr key={a.id} style={{ borderBottom: i < myAchats.length - 1 ? "1px solid #f1f5f9" : "none", background: isCancelled ? "#fef2f2" : "transparent", opacity: isCancelled ? 0.6 : 1 }}>
                        <td style={{ padding: "12px 16px", fontFamily: "monospace", fontSize: 12, fontWeight: 600, color: "#1e293b", whiteSpace: "nowrap", textDecoration: isCancelled ? "line-through" : "none" }}>
                          {a.date_achat ? new Date(a.date_achat + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : "—"}
                        </td>
                        <td style={{ padding: "12px 16px", fontSize: 13, color: "#334155", textDecoration: isCancelled ? "line-through" : "none" }}>
                          {a.description}
                          {isCancelled && <span style={{ marginLeft: 8, fontSize: 10, fontWeight: 600, color: "#dc2626", background: "#fee2e2", padding: "2px 8px", borderRadius: 10, textDecoration: "none", display: "inline-block" }}>ANNULÉ</span>}
                        </td>
                        <td style={{ padding: "12px 16px", fontSize: 13, color: "#64748b", textDecoration: isCancelled ? "line-through" : "none" }}>{cal?.name || "—"}</td>
                        <td style={{ padding: "12px 16px", fontSize: 13, fontWeight: 500, color: isCancelled ? "#dc2626" : "#0369a1", textAlign: "right", fontFamily: "monospace", textDecoration: isCancelled ? "line-through" : "none" }}>
                          {parseFloat(a.montant || 0).toFixed(2).replace(".", ",")} €
                        </td>
                        <td style={{ padding: "12px 16px", textAlign: "center" }}>
                          {a.photo ? (
                            <button onClick={() => setAchatLightbox(a.photo)}
                              style={{ background: "none", border: "1px solid #bae6fd", borderRadius: 7, cursor: "pointer", padding: "4px 8px", display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, color: "#0284c7", fontWeight: 600 }}>
                              <Receipt size="1em" /> Voir
                            </button>
                          ) : (
                            <span style={{ fontSize: 18, opacity: 0.2 }}><Receipt size="1em" /></span>
                          )}
                        </td>
                        {!isLocked && (
                          <td style={{ padding: "12px 8px", textAlign: "center", whiteSpace: "nowrap" }}>
                            <div style={{ display: "flex", gap: 4, justifyContent: "center" }}>
                              <button onClick={async () => {
                                try {
                                  const res = await api.patch("/achats/" + a.id + "/cancel");
                                  setMyAchats(prev => prev.map(x => x.id === a.id ? { ...x, cancelled: res.cancelled } : x));
                                  showToast(res.cancelled ? "Achat annulé" : "Achat réactivé", "success");
                                } catch { showToast("Erreur", "error"); }
                              }}
                                title={isCancelled ? "Réactiver cet achat" : "Annuler cet achat"}
                                style={{ background: "none", border: `1px solid ${isCancelled ? "#bbf7d0" : "#fef3c7"}`, borderRadius: 7, cursor: "pointer", padding: "4px 7px", fontSize: 12, color: isCancelled ? "#16a34a" : "#92400e", fontWeight: 600 }}>
                                {isCancelled ? "↩ Réactiver" : "⊘ Annuler"}
                              </button>
                              <button onClick={async () => {
                                if (!confirm("Supprimer définitivement cet achat ?")) return;
                                try {
                                  await api.delete("/achats/" + a.id);
                                  setMyAchats(prev => prev.filter(x => x.id !== a.id));
                                  showToast("Achat supprimé", "success");
                                } catch { showToast("Erreur suppression", "error"); }
                              }}
                                title="Supprimer définitivement"
                                style={{ background: "none", border: "1px solid #fee2e2", borderRadius: 7, cursor: "pointer", padding: "4px 7px", fontSize: 13 }}>
                                <Trash2 size="1em" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {/* Lightbox ticket */}
              {achatLightbox && (
                <div onClick={() => setAchatLightbox(null)}
                  style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center", cursor: "zoom-out" }}>
                  <img src={achatLightbox} alt="ticket" style={{ maxWidth: "90vw", maxHeight: "90vh", borderRadius: 12, boxShadow: "0 8px 40px rgba(0,0,0,0.5)" }} />
                </div>
              )}
            </div>
          )}

          {/* Historique des saisies */}
          <div style={{ background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, overflow: "hidden", boxShadow: "none" }}>
            <div style={{ padding: "18px 24px", borderBottom: "1px solid #f1f5f9", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div>
                <h2 style={{ fontSize: 16, fontWeight: 500, color: "#0f172a" }}>Historique de {selectedFemme}</h2>
                <p style={{ fontSize: 12, color: "#94a3b8", marginTop: 2 }}>
                  {entries.length} intervention(s) · Total : <strong style={{ color: "#16a34a" }}>{fmtDuration(totalMinutes)}</strong>
                  {tarifHoraire > 0 && (
                    <span style={{ marginLeft: 12, background: "#ECFDF5", color: "#059669", fontWeight: 500, padding: "1px 10px", borderRadius: 20, border: "1px solid #bbf7d0" }}>
                      {((totalMinutes / 60) * tarifHoraire).toFixed(2)} €
                    </span>
                  )}
                </p>
              </div>
              {loadingEntries && <Spinner size={16} />}
            </div>

            {entries.length === 0 ? (
              <div style={{ padding: 48, textAlign: "center", color: "#94a3b8" }}>
                <div style={{ fontSize: 36, marginBottom: 12 }}><ClipboardList size="1em" /></div>
                <p>Aucune saisie pour {selectedFemme} — utilisez le formulaire ci-dessus.</p>
              </div>
            ) : (
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ background: "#f9f8f6", borderBottom: "0.5px solid #e8e8e8" }}>
                    {[["cleaning_date","Date"],["logement","Logement"],["start_time","Arrivée"],["end_time","Départ"],["duration_minutes","Durée"],["notes","Notes"],["",""]].map(([k, h]) => (
                      <th key={k||"actions"} onClick={() => k && setSortEntries(s => ({ key: k, dir: s.key === k && s.dir === "asc" ? "desc" : "asc" }))}
                        style={{ padding: "10px 16px", textAlign: "left", fontSize: 11, fontWeight: 500, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.07em", whiteSpace: "nowrap", cursor: k ? "pointer" : "default", userSelect: "none" }}>
                        {h}{sortEntries.key === k ? (sortEntries.dir === "asc" ? " ▲" : " ▼") : ""}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[...entries].sort((a, b) => {
                    const k = sortEntries.key;
                    let va, vb;
                    if (k === "logement") {
                      const ra = resaForEntry(a.reservation_id), rb = resaForEntry(b.reservation_id);
                      const ca = ra ? calendars.find(c => c.id === ra.calendar_id) : null;
                      const cb = rb ? calendars.find(c => c.id === rb.calendar_id) : null;
                      va = ca?.name || ""; vb = cb?.name || "";
                    } else if (k === "duration_minutes") {
                      va = a.duration_minutes || 0; vb = b.duration_minutes || 0;
                      return sortEntries.dir === "asc" ? va - vb : vb - va;
                    } else {
                      va = a[k] || ""; vb = b[k] || "";
                    }
                    return sortEntries.dir === "asc" ? (va > vb ? 1 : -1) : (va < vb ? 1 : -1);
                  }).map((entry, i) => {
                    const resa = resaForEntry(entry.reservation_id);
                    const cal = resa ? calendars.find(c => c.id === resa.calendar_id) : null;
                    const isEditing = editingId === entry.id;
                    return (
                      <tr key={entry.id} style={{ borderBottom: i < entries.length - 1 ? "1px solid #f1f5f9" : "none", background: isEditing ? "#fffbeb" : "transparent" }}>
                        <td style={{ padding: "14px 16px", fontFamily: "monospace", fontSize: 12, fontWeight: 600, color: "#1e293b", whiteSpace: "nowrap" }}>
                          {entry.cleaning_date ? new Date(entry.cleaning_date + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : "—"}
                        </td>
                        <td style={{ padding: "14px 16px" }}>
                          <div style={{ fontSize: 12, fontWeight: 600, color: "#1e293b" }}>{cal?.name || `Résa #${entry.reservation_id}`}</div>
                          {resa && <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 2 }}>départ {formatDate(resa.end_date)}</div>}
                        </td>
                        <td style={{ padding: "14px 16px", fontFamily: "monospace", fontSize: 13, color: "#475569" }}>{entry.start_time || "—"}</td>
                        <td style={{ padding: "14px 16px", fontFamily: "monospace", fontSize: 13, color: "#475569" }}>{entry.end_time || "—"}</td>
                        <td style={{ padding: "14px 16px" }}>
                          <span style={{ background: entry.duration_minutes ? "#f0fdf4" : "#f8fafc", color: entry.duration_minutes ? "#16a34a" : "#94a3b8", fontFamily: "monospace", fontSize: 13, fontWeight: 500, padding: "3px 10px", borderRadius: 20 }}>
                            {fmtDuration(entry.duration_minutes)}
                          </span>
                        </td>
                        <td style={{ padding: "14px 16px", fontSize: 12, color: "#64748b", maxWidth: 180, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {entry.notes || <span style={{ color: "#cbd5e1", fontStyle: "italic" }}>—</span>}
                        </td>
                        <td style={{ padding: "14px 16px", whiteSpace: "nowrap" }}>
                          <div style={{ display: "flex", gap: 6 }}>
                            <button onClick={() => viewPhotos(entry)} title="Voir les photos" style={{ background: "none", border: "1px solid #e0f2fe", borderRadius: 6, cursor: "pointer", padding: "4px 8px", fontSize: 13 }}><Camera size="1em" /></button>
                            <button onClick={() => startEdit(entry)} title="Modifier" style={{ background: "none", border: "0.5px solid #e8e8e8", borderRadius: 6, cursor: "pointer", padding: "4px 8px", fontSize: 13 }}><Pencil size="1em" /></button>
                            <button onClick={() => deleteEntry(entry.id)} title="Supprimer" style={{ background: "none", border: "1px solid #fee2e2", borderRadius: 6, cursor: "pointer", padding: "4px 8px", fontSize: 13 }}><Trash2 size="1em" /></button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr style={{ background: "#f8fafc", borderTop: "2px solid #e2e8f0" }}>
                    <td colSpan={4} style={{ padding: "12px 16px", fontSize: 12, fontWeight: 500, color: "#475569", textAlign: "right" }}>Total</td>
                    <td style={{ padding: "12px 16px" }}>
                      <span style={{ background: "#ECFDF5", color: "#059669", fontFamily: "monospace", fontSize: 14, fontWeight: 500, padding: "4px 12px", borderRadius: 20 }}>{fmtDuration(totalMinutes)}</span>
                    </td>
                    <td style={{ padding: "12px 16px" }}>
                      {tarifHoraire > 0 ? (
                        <span style={{ background: "#ECFDF5", color: "#059669", fontFamily: "monospace", fontSize: 14, fontWeight: 500, padding: "4px 12px", borderRadius: 20, border: "1px solid #bbf7d0", whiteSpace: "nowrap" }}>
                          {`${((totalMinutes / 60) * tarifHoraire).toFixed(2)} €`}
                        </span>
                      ) : <span style={{ color: "#cbd5e1", fontSize: 12 }}>Tarif non renseigné</span>}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            )}
          </div>

        </>
      )}

      {/* ── Modale Photos ── */}
      {photoModal && (
        <div onClick={() => setPhotoModal(null)} style={{
          position: "fixed", inset: 0, background: "rgba(0,0,0,0.7)", zIndex: 1000,
          display: "flex", alignItems: "center", justifyContent: "center", padding: 20,
        }}>
          <div onClick={e => e.stopPropagation()} style={{
            background: "#fff", borderRadius: 12, maxWidth: 900, width: "100%",
            maxHeight: "90vh", overflow: "hidden", display: "flex", flexDirection: "column",
            boxShadow: "0 2px 16px rgba(0,0,0,0.08)",
          }}>
            {/* Header */}
            <div style={{ padding: "18px 24px", borderBottom: "1px solid #e2e8f0", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div>
                <h3 style={{ fontSize: 18, fontWeight: 500, color: "#0f172a" }}><Camera size="1em" /> Photos du ménage</h3>
                <p style={{ fontSize: 13, color: "#9a9a9a", marginTop: 2 }}>{photoModal.entryLabel} · {photoModal.files.length} photo{photoModal.files.length > 1 ? "s" : ""}</p>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                {photoModal.files.length > 0 && (
                  <button onClick={async () => {
                    try {
                      const res = await fetch(`${API}/photos/${photoModal.folder}/download/zip`, { headers: authHeaders() });
                      if (!res.ok) throw new Error("Erreur téléchargement");
                      const blob = await res.blob();
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement("a");
                      a.href = url;
                      a.download = `${photoModal.folder}.zip`;
                      document.body.appendChild(a);
                      a.click();
                      a.remove();
                      URL.revokeObjectURL(url);
                    } catch (e) { showToast("Erreur : " + e.message, "error"); }
                  }}
                    style={{ padding: "8px 16px", borderRadius: 8, border: "none", background: "#5B5FE9", color: "#fff", fontWeight: 500, fontSize: 13, cursor: "pointer", display: "flex", alignItems: "center", gap: 6, whiteSpace: "nowrap" }}>
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
                    Tout télécharger
                  </button>
                )}
                <button onClick={() => setPhotoModal(null)} style={{
                  background: "#f1f5f9", border: "none", borderRadius: 8, cursor: "pointer",
                  width: 36, height: 36, display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: 18, color: "#64748b",
                }}><X size="1em" /></button>
              </div>
            </div>
            {/* Photos grid */}
            <div style={{ padding: 20, overflowY: "auto", display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 14 }}>
              {photoModal.files.map((file, idx) => (
                <a key={idx} href={`${API}/photos/${photoModal.folder}/${file}`} target="_blank" rel="noopener noreferrer"
                  style={{ display: "block", borderRadius: 10, overflow: "hidden", border: "0.5px solid #e8e8e8", cursor: "zoom-in", transition: "border-color 0.2s, transform 0.2s" }}
                  onMouseEnter={e => { e.currentTarget.style.borderColor = "#5B5FE9"; e.currentTarget.style.transform = "scale(1.02)"; }}
                  onMouseLeave={e => { e.currentTarget.style.borderColor = "#e2e8f0"; e.currentTarget.style.transform = "scale(1)"; }}
                >
                  <img
                    src={`${API}/photos/${photoModal.folder}/${file}`}
                    alt={file}
                    style={{ width: "100%", height: 180, objectFit: "cover", display: "block" }}
                    onError={e => { e.target.style.display = "none"; }}
                  />
                  <div style={{ padding: "6px 10px", fontSize: 11, color: "#64748b", background: "#f8fafc", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {file}
                  </div>
                </a>
              ))}
            </div>
          </div>
        </div>
      )}

    </main>
  );
}


// ─── Décomptes Propriétaire ───────────────────────────────────────────────────

function DecomptesProprioView({ staffList, calendars, reservations, showToast }) {
  const now = new Date();
  const [mois, setMois] = useState(now.getMonth());
  const [annee, setAnnee] = useState(now.getFullYear());
  const [entries, setEntries] = useState([]);
  const [achats, setAchats] = useState([]);
  const [avances, setAvances] = useState([]);
  const [proprios, setProprios] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expandedCal, setExpandedCal] = useState(null);
  const [sending, setSending] = useState({});
  const [sent, setSent] = useState({});
  const [validated, setValidated] = useState({});
  const [previewProprio, setPreviewProprio] = useState(null);

  const moisLabels = ["Janvier","Février","Mars","Avril","Mai","Juin","Juillet","Août","Septembre","Octobre","Novembre","Décembre"];

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const [e, a, p] = await Promise.all([
          api.get("/cleaning-entries"),
          api.get("/achats"),
          api.get("/proprietaires"),
        ]);
        setEntries(e); setAchats(a); setProprios(p);
        try { const av = await api.get("/avances"); setAvances(av || []); } catch { setAvances([]); }
      } catch { setEntries([]); setAchats([]); setProprios([]); }
      finally { setLoading(false); }
    };
    load();
  }, []);

  const inMonth = (dateStr) => {
    if (!dateStr) return false;
    const nd = toHtmlDate(dateStr);
    if (!nd) return false;
    const d = new Date(nd + "T12:00:00");
    return d.getMonth() === mois && d.getFullYear() === annee;
  };

  const inMonthRaw = (dateStr) => {
    if (!dateStr) return false;
    const parts = dateStr.split("-");
    return parseInt(parts[0]) === annee && parseInt(parts[1]) === mois + 1;
  };

  const fmtDateRaw = (d) => { if (!d) return "—"; const p = d.split("-"); return p[2] + "/" + p[1] + "/" + p[0]; };

  // Tarifs par femme
  const femmesTarifs = (() => {
    const map = {};
    (staffList || []).forEach(f => { if (typeof f !== "string" && f.name) map[f.name] = parseFloat(f.tarifHoraire) || 0; });
    return map;
  })();

  const calById = {};
  calendars.forEach(c => { calById[c.id] = c; });

  // Résoudre le nom du proprio pour un calendrier
  const getProprioName = (cal) => {
    if (!cal.proprietaire_id) return "Sans propriétaire";
    const p = proprios.find(u => u.id === parseInt(cal.proprietaire_id));
    return p ? `${p.prenom || ""} ${p.full_name || p.username}`.trim() : "Sans propriétaire";
  };

  const getProprioObj = (cal) => {
    if (!cal.proprietaire_id) return null;
    return proprios.find(u => u.id === parseInt(cal.proprietaire_id)) || null;
  };

  // Construire la structure par proprio → logement
  const buildData = () => {
    const result = {};

    // Initialiser tous les calendriers par proprio
    calendars.forEach(cal => {
      const pName = getProprioName(cal);
      const pObj = getProprioObj(cal);
      if (!result[pName]) result[pName] = { propName: pName, propEmail: pObj?.email || "", propId: cal.proprietaire_id || "", logements: {} };
      result[pName].logements[cal.id] = { cal, resas: [], entries: [], achats: [], avances: [], totalLoc: 0, totalMenage: 0, totalMenageMin: 0, totalAchats: 0, totalAvances: 0 };
    });

    // Réservations du mois (par start_date dans le mois)
    reservations.forEach(r => {
      if (r.resa_status === "cancelled") return;
      // Inclure si la résa chevauche le mois (start <= fin du mois ET end >= début du mois)
      const sStr = toHtmlDate(r.start_date);
      const eStr = toHtmlDate(r.end_date);
      if (!sStr || !eStr) return;
      const mStart = `${annee}-${String(mois + 1).padStart(2, "0")}-01`;
      const mEndDay = new Date(annee, mois + 1, 0).getDate();
      const mEnd = `${annee}-${String(mois + 1).padStart(2, "0")}-${String(mEndDay).padStart(2, "0")}`;
      if (sStr > mEnd || eStr < mStart) return;

      const cal = calById[r.calendar_id];
      if (!cal) return;
      const pName = getProprioName(cal);
      if (result[pName]?.logements[cal.id]) {
        result[pName].logements[cal.id].resas.push(r);
        result[pName].logements[cal.id].totalLoc += parseFloat(r.montant_location || 0);
      }
    });

    // Ménages du mois
    entries.forEach(e => {
      if (!inMonth(e.cleaning_date)) return;
      const cal = calById[e.calendar_id] || (e.logement_name ? calendars.find(c => c.name === e.logement_name) : null);
      if (!cal) return;
      const pName = getProprioName(cal);
      if (result[pName]?.logements[cal.id]) {
        result[pName].logements[cal.id].entries.push(e);
        const tarif = femmesTarifs[e.staff_name] || 0;
        result[pName].logements[cal.id].totalMenage += ((e.duration_minutes || 0) / 60) * tarif;
        result[pName].logements[cal.id].totalMenageMin += (e.duration_minutes || 0);
      }
    });

    // Achats du mois
    achats.forEach(a => {
      if (!inMonth(a.date_achat)) return;
      const cal = calById[a.calendar_id];
      if (!cal) return;
      const pName = getProprioName(cal);
      if (result[pName]?.logements[cal.id]) {
        result[pName].logements[cal.id].achats.push(a);
        if (!a.cancelled) result[pName].logements[cal.id].totalAchats += parseFloat(a.montant || 0);
      }
    });

    // Avances du mois
    avances.forEach(av => {
      if (!inMonthRaw(av.date_avance)) return;
      const cal = calById[av.calendar_id];
      if (!cal) return;
      const pName = getProprioName(cal);
      if (result[pName]?.logements[cal.id]) {
        result[pName].logements[cal.id].avances.push(av);
        result[pName].logements[cal.id].totalAvances += parseFloat(av.montant || 0);
      }
    });

    return result;
  };

  const data = buildData();

  // Filtrer les proprios/logements avec activité
  const proprioList = Object.values(data)
    .map(p => ({
      ...p,
      logementsArr: Object.values(p.logements).filter(l => l.resas.length > 0 || l.entries.length > 0 || l.achats.length > 0 || l.avances.length > 0),
    }))
    .filter(p => p.logementsArr.length > 0);

  const prevMois = () => { if (mois === 0) { setMois(11); setAnnee(a => a - 1); } else setMois(m => m - 1); };
  const nextMois = () => { if (mois === 11) { setMois(0); setAnnee(a => a + 1); } else setMois(m => m + 1); };

  const fmtMontant = (v) => (v || 0).toFixed(2).replace(".", ",") + " €";
  const fmtDate = (d) => {
    if (!d) return "—";
    const nd = toHtmlDate(d);
    return nd ? new Date(nd + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) : "—";
  };
  const fmtDuration = (m) => {
    if (!m) return "0h";
    const h = Math.floor(m / 60), mn = m % 60;
    return h > 0 ? `${h}h${mn > 0 ? String(mn).padStart(2, "0") : ""}` : `${mn}min`;
  };

  // Reset sent when month changes
  useEffect(() => { setSent({}); setValidated({}); }, [mois, annee]);

  // Build email body for a proprio
  const buildEmailBody = (propName, logementsArr, totalLoc, totalAch, totalBrut, totalCommEden, totalAv, net) => {
    let lines = [];
    lines.push("Bonjour " + propName + ",");
    lines.push("");
    lines.push("Veuillez trouver ci-dessous votre d\u00e9compte pour le mois de " + moisLabels[mois] + " " + annee + ".");
    lines.push("");

    logementsArr.forEach(lg => {
      const lgPct = parseFloat(lg.cal.pct_eden_flat) || 0;
      const deduc = lg.cal.deduction_charges !== false;
      // Oui : brut = revenu - charges, eden sur brut, solde = brut - eden - avances
      // Non : brut = revenu, eden sur brut, solde = brut - charges - eden - avances
      const lgBrut = deduc ? (lg.totalLoc - lg.totalAchats - lg.totalMenage) : lg.totalLoc;
      const lgComm = lgPct > 0 ? (lgBrut * lgPct / 100) : 0;
      const lgNet = deduc ? (lgBrut - lgComm - lg.totalAvances) : (lgBrut - lg.totalAchats - lg.totalMenage - lgComm - lg.totalAvances);

      lines.push("\u2550\u2550\u2550 " + lg.cal.name + " \u2550\u2550\u2550");
      lines.push("");

      if (lg.resas.length > 0) {
        lines.push("Locations :" + lg.resas.length + " r\u00e9servation(s)");
        lg.resas.forEach(function(r) {
          lines.push("   \u2022 " + (r.summary || "Client") + " : " + fmtDate(r.start_date) + " \u2192 " + fmtDate(r.end_date) + " \u2014 " + fmtMontant(parseFloat(r.montant_location || 0)));
        });
        lines.push("   Total locations : " + fmtMontant(lg.totalLoc));
        lines.push("");
      }

      if (lg.entries && lg.entries.length > 0) {
        lines.push("Ménages :" + fmtMontant(lg.totalMenage));
        lg.entries.forEach(function(e) {
          const cost = ((e.duration_minutes || 0) / 60) * (femmesTarifs[e.staff_name] || 0);
          lines.push("   \u2022 " + fmtDate(e.cleaning_date) + " \u2014 " + (e.staff_name || "?") + " \u2014 " + fmtMontant(cost));
        });
        lines.push("");
      }

      if (lg.achats.length > 0) {
        lines.push("Charges (achats) :" + fmtMontant(lg.totalAchats));
        lg.achats.forEach(function(a) {
          lines.push("   \u2022 " + fmtDate(a.date_achat) + " \u2014 " + (a.description || "?") + " \u2014 " + fmtMontant(parseFloat(a.montant || 0)));
        });
        lines.push("");
      }

      if (lg.avances.length > 0) {
        lines.push("Avances propriétaire :" + fmtMontant(lg.totalAvances));
        lg.avances.forEach(function(av) {
          lines.push("   \u2022 " + fmtDateRaw(av.date_avance) + " \u2014 " + av.categorie + " \u2014 " + fmtMontant(parseFloat(av.montant || 0)));
        });
        lines.push("");
      }

      lines.push("\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500");
      lines.push("   Revenus          : +" + fmtMontant(lg.totalLoc));
      if (lg.totalMenage > 0) lines.push("   Ménages          : -" + fmtMontant(lg.totalMenage));
      if (lg.totalAchats > 0) lines.push("   Charges (achats) : -" + fmtMontant(lg.totalAchats));
      lines.push("   Total brut       : " + fmtMontant(lgBrut));
      if (lgComm > 0) lines.push("   Commission EDEN (" + lgPct + "%) : -" + fmtMontant(lgComm));
      if (lg.totalAvances > 0) lines.push("   Avances          : -" + fmtMontant(lg.totalAvances));
      lines.push("   SOLDE            : " + fmtMontant(lgNet));
      lines.push("");
    });

    if (logementsArr.length > 1) {
      lines.push("\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550");
      lines.push("SOLDE PROPRI\u00c9TAIRE : " + fmtMontant(net));
      lines.push("\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550");
      lines.push("");
    }

    lines.push("Cordialement,");
    lines.push("SYNCLEAN Planning");
    return lines.join("\n");
  };

  const sendEmail = async (propName, propEmail, logementsArr, totalLoc, totalAch, totalBrut, totalCommEden, totalAv, net) => {
    if (!propEmail) { showToast("Ce propri\u00e9taire n'a pas d'adresse email", "error"); return; }
    setSending(function(s) { var n = Object.assign({}, s); n[propName] = true; return n; });
    try {
      var subject = "SYNCLEAN \u2014 D\u00e9compte " + moisLabels[mois] + " " + annee + " \u2014 " + propName;
      var body = buildEmailBody(propName, logementsArr, totalLoc, totalAch, totalBrut, totalCommEden, totalAv, net);
      await api.post("/email-send", { to_email: propEmail, to_name: propName, subject: subject, body: body });
      setSent(function(s) { var n = Object.assign({}, s); n[propName] = true; return n; });
      showToast("D\u00e9compte envoy\u00e9 \u00e0 " + propEmail, "success");
    } catch (err) {
      showToast("Erreur envoi : " + (err.message || "erreur"), "error");
    } finally {
      setSending(function(s) { var n = Object.assign({}, s); n[propName] = false; return n; });
    }
  };

  const sendAllValidated = async () => {
    var toSend = proprioList.filter(function(p) {
      return validated[p.propName] && p.propEmail && !sent[p.propName];
    });
    if (toSend.length === 0) { showToast("Aucun d\u00e9compte valid\u00e9 \u00e0 envoyer", "error"); return; }
    for (var i = 0; i < toSend.length; i++) {
      var p = toSend[i];
      var totalLoc = p.logementsArr.reduce(function(s, l) { return s + l.totalLoc; }, 0);
      var totalAch = p.logementsArr.reduce(function(s, l) { return s + l.totalAchats; }, 0);
      var totalMen = p.logementsArr.reduce(function(s, l) { return s + l.totalMenage; }, 0);
      var totalAv = p.logementsArr.reduce(function(s, l) { return s + l.totalAvances; }, 0);
      var totalBrut = totalLoc - totalAch - totalMen;
      var totalCommEden = p.logementsArr.reduce(function(s, l) {
        var pct = parseFloat(l.cal.pct_eden_flat) || 0;
        var deduc = l.cal.deduction_charges !== false;
        var base = deduc ? (l.totalLoc - l.totalAchats - l.totalMenage) : l.totalLoc;
        return s + (pct > 0 ? (base * pct / 100) : 0);
      }, 0);
      var net = totalLoc - totalAch - totalMen - totalCommEden - totalAv;
      await sendEmail(p.propName, p.propEmail, p.logementsArr, totalLoc, totalAch, totalBrut, totalCommEden, totalAv, net);
      await new Promise(function(r) { setTimeout(r, 500); });
    }
  };

  var nbValidated = proprioList.filter(function(p) { return validated[p.propName] && p.propEmail; }).length;
  var nbSent = proprioList.filter(function(p) { return sent[p.propName]; }).length;
  var nbSendable = proprioList.filter(function(p) { return validated[p.propName] && p.propEmail && !sent[p.propName]; }).length;

  return (
    <main style={{ padding: "40px", maxWidth: 1060, margin: "0 auto" }}>
      <div style={{ marginBottom: 32 }}>
        <h1 style={{ fontFamily: "'Playfair Display', serif", fontSize: 22, fontWeight: 500, color: "#1a1a1a" }}><Home size="1em" /> Décomptes propriétaires</h1>
        <p style={{ marginTop: 6, fontSize: 13, color: "#9a9a9a" }}>Récapitulatif mensuel : locations, ménages et achats par propriétaire et logement</p>
      </div>

      {/* Nav mois */}
      <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 16, background: "#fff", padding: "14px 20px", borderRadius: 12, border: "0.5px solid #e8e8e8", boxShadow: "0 1px 4px rgba(0,0,0,0.04)" }}>
        <button onClick={prevMois} style={{ background: "none", border: "0.5px solid #e8e8e8", borderRadius: 8, padding: "6px 14px", cursor: "pointer", fontSize: 16, color: "#475569" }}>◀</button>
        <div style={{ flex: 1, textAlign: "center" }}>
          <span style={{ fontFamily: "'Playfair Display', serif", fontSize: 20, fontWeight: 500, color: "#1a1a1a" }}>{moisLabels[mois]} {annee}</span>
        </div>
        <button onClick={nextMois} style={{ background: "none", border: "0.5px solid #e8e8e8", borderRadius: 8, padding: "6px 14px", cursor: "pointer", fontSize: 16, color: "#475569" }}>▶</button>
      </div>

      {/* Barre envoi global */}
      {!loading && proprioList.length > 0 && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 16, marginBottom: 20, padding: "12px 20px", background: "#fff", borderRadius: 12, border: "0.5px solid #e8e8e8", boxShadow: "0 1px 4px rgba(0,0,0,0.04)" }}>
          <div style={{ flex: 1, display: "flex", gap: 16, alignItems: "center", fontSize: 12, color: "#64748b" }}>
            <span>{""} <strong style={{ color: "#16a34a" }}>{nbValidated}</strong> valid{"\u00e9"}{nbValidated > 1 ? "s" : ""}</span>
            <span>{""} <strong style={{ color: "#0891b2" }}>{nbSent}</strong> envoy{"\u00e9"}{nbSent > 1 ? "s" : ""}</span>
            <span>sur <strong>{proprioList.length}</strong> propri{"\u00e9"}taire{proprioList.length > 1 ? "s" : ""}</span>
          </div>
          <button
            onClick={sendAllValidated}
            disabled={nbSendable === 0}
            style={{ padding: "10px 28px", borderRadius: 10, border: "none", cursor: nbSendable === 0 ? "default" : "pointer", background: nbSendable === 0 ? "#e2e8f0" : "linear-gradient(135deg, #16a34a, #15803d)", color: nbSendable === 0 ? "#94a3b8" : "#fff", fontWeight: 500, fontSize: 14, boxShadow: nbSendable === 0 ? "none" : "0 2px 8px rgba(22,163,74,0.3)", display: "flex", alignItems: "center", gap: 8 }}>
            {""} Envoyer tous les valid{"\u00e9"}s ({nbSendable})
          </button>
        </div>
      )}

      {loading ? (
        <div style={{ textAlign: "center", padding: 60, color: "#94a3b8" }}><Spinner size={20} /> Chargement…</div>
      ) : proprioList.length === 0 ? (
        <div style={{ textAlign: "center", padding: 60, background: "#fff", borderRadius: 12, border: "0.5px solid #e8e8e8", color: "#94a3b8" }}>
          <div style={{ fontSize: 48, marginBottom: 12 }}><ClipboardList size="1em" /></div>
          <p style={{ fontSize: 15 }}>Aucune donnée pour {moisLabels[mois]} {annee}</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 32 }}>
          {proprioList.map(({ propName, propEmail, logementsArr }) => {
            const totalLoc = logementsArr.reduce((s, l) => s + l.totalLoc, 0);
            const totalMen = logementsArr.reduce((s, l) => s + l.totalMenage, 0);
            const totalAch = logementsArr.reduce((s, l) => s + l.totalAchats, 0);
            const totalAv = logementsArr.reduce((s, l) => s + l.totalAvances, 0);
            const totalCommEden = logementsArr.reduce((s, l) => {
              const pct = parseFloat(l.cal.pct_eden_flat) || 0;
              const deduc = l.cal.deduction_charges !== false;
              const base = deduc ? (l.totalLoc - l.totalAchats - l.totalMenage) : l.totalLoc;
              return s + (pct > 0 ? (base * pct / 100) : 0);
            }, 0);
            const totalBrut = totalLoc - totalAch - totalMen;
            const net = totalLoc - totalAch - totalMen - totalCommEden - totalAv;
            const isSending = sending[propName];
            const isSent = sent[propName];

            return (
              <div key={propName} style={{ background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, overflow: "hidden", boxShadow: "0 2px 8px rgba(0,0,0,0.05)" }}>

                {/* ── Header proprio ── */}
                <div style={{ padding: "18px 24px", background: "linear-gradient(135deg, #EEF2FF, #fef3c7)", borderBottom: "2px solid #FFB99F" }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
                    <div>
                      <h2 style={{ fontSize: 20, fontWeight: 500, color: "#3730A3" }}><User size="1em" /> {propName}</h2>
                      <p style={{ fontSize: 12, color: "#3730A3", opacity: 0.7, marginTop: 2 }}>
                        {logementsArr.length} logement{logementsArr.length > 1 ? "s" : ""} · {moisLabels[mois]} {annee}
                        {propEmail ? <span style={{ marginLeft: 10, color: "#3b82f6", opacity: 1 }}><Mail size="1em" /> {propEmail}</span> : <span style={{ marginLeft: 10, color: "#ef4444", fontStyle: "italic", opacity: 1 }}><AlertTriangle size="1em" /> Pas d'email</span>}
                      </p>
                    </div>
                    <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "center" }}>
                      {[
                        ["Revenu", totalLoc, "#16a34a"],
                        ["Charges", totalAch + totalMen, "#5B5FE9"],
                        ["Brut", totalBrut, "#0891b2"],
                        ["EDEN", totalCommEden, "#7c3aed"],
                        ["Avances", totalAv, "#dc2626"],
                      ].map(([lab, val, col]) => (
                        <div key={lab} style={{ textAlign: "center", minWidth: 70 }}>
                          <div style={{ fontSize: 10, fontWeight: 500, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.06em" }}>{lab}</div>
                          <div style={{ fontSize: 14, fontWeight: 500, color: col, fontFamily: "monospace" }}>{fmtMontant(val)}</div>
                        </div>
                      ))}
                      <div style={{ textAlign: "center", minWidth: 90, borderLeft: "2px solid #FFB99F", paddingLeft: 16 }}>
                        <div style={{ fontSize: 10, fontWeight: 500, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.06em" }}>Solde</div>
                        <div style={{ fontSize: 17, fontWeight: 600, color: net >= 0 ? "#16a34a" : "#dc2626", fontFamily: "monospace" }}>{fmtMontant(net)}</div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* ── Logements ── */}
                {logementsArr.map((lg, idx) => {
                  const lgPct = parseFloat(lg.cal.pct_eden_flat) || 0;
                  const deduc = lg.cal.deduction_charges !== false;
                  const lgBrut = deduc ? (lg.totalLoc - lg.totalAchats - lg.totalMenage) : lg.totalLoc;
                  const lgComm = lgPct > 0 ? (lgBrut * lgPct / 100) : 0;
                  const lgNet = deduc ? (lgBrut - lgComm - lg.totalAvances) : (lgBrut - lg.totalAchats - lg.totalMenage - lgComm - lg.totalAvances);
                  const isOpen = expandedCal === `${propName}-${lg.cal.id}`;
                  const key = `${propName}-${lg.cal.id}`;

                  return (
                    <div key={lg.cal.id} style={{ borderTop: "1px solid #e2e8f0" }}>
                      {/* Logement header (cliquable) */}
                      <div
                        onClick={() => setExpandedCal(isOpen ? null : key)}
                        style={{ padding: "14px 24px", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "space-between", background: isOpen ? "#f8fafc" : "#fff", transition: "background 0.15s" }}
                        onMouseEnter={e => { if (!isOpen) e.currentTarget.style.background = "#fafafa"; }}
                        onMouseLeave={e => { if (!isOpen) e.currentTarget.style.background = "#fff"; }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <span style={{ fontSize: 18 }}><Home size="1em" /></span>
                          <div>
                            <span style={{ fontSize: 14, fontWeight: 500, color: "#0f172a" }}>{lg.cal.name}</span>
                            {lgPct > 0 && <span style={{ fontSize: 11, fontWeight: 600, color: "#7c3aed", background: "#faf5ff", padding: "2px 8px", borderRadius: 12, marginLeft: 8 }}>EDEN {lgPct}%</span>}
                            <span style={{ fontSize: 11, color: "#94a3b8", marginLeft: 10 }}>
                              {lg.resas.length > 0 && `${lg.resas.length} loc. `}
                              {lg.entries.length > 0 && `· ${lg.entries.length} mén. `}
                              {lg.achats.length > 0 && `· ${lg.achats.length} ach.`}
                              {lg.avances.length > 0 && ` · ${lg.avances.length} av.`}
                            </span>
                          </div>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                          <span style={{ fontSize: 13, fontWeight: 600, color: lgNet >= 0 ? "#16a34a" : "#dc2626", fontFamily: "monospace", background: lgNet >= 0 ? "#f0fdf4" : "#fef2f2", padding: "2px 10px", borderRadius: 20 }}>
                            {fmtMontant(lgNet)}
                          </span>
                          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" style={{ transform: isOpen ? "rotate(180deg)" : "none", transition: "transform 0.2s", color: "#94a3b8" }}>
                            <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
                          </svg>
                        </div>
                      </div>

                      {/* Détail déplié */}
                      {isOpen && (
                        <div style={{ borderTop: "1px solid #f1f5f9" }}>

                          {/* 📅 Locations */}
                          {lg.resas.length > 0 && (
                            <>
                              <div style={{ padding: "8px 24px", background: "#f0fdf4", fontSize: 11, fontWeight: 500, color: "#16a34a", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                                <Calendar size="1em" /> Locations — {lg.resas.length} résa{lg.resas.length > 1 ? "s" : ""} · {fmtMontant(lg.totalLoc)}
                              </div>
                              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                                <thead>
                                  <tr>
                                    {["Client", "Arrivée", "Départ", "Nuits", "Plateforme", "Montant"].map(h => (
                                      <th key={h} style={{ padding: "6px 16px", textAlign: h === "Montant" ? "right" : "left", fontSize: 10, fontWeight: 500, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.06em", borderBottom: "1px solid #f1f5f9" }}>{h}</th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody>
                                  {lg.resas.map((r, i) => {
                                    const nights = nightsBetween(r.start_date, r.end_date);
                                    const pf = r.platform || lg.cal.platform || "";
                                    const pfCol = pf.toLowerCase().includes("booking") ? "#003580" : pf.toLowerCase().includes("airbnb") ? "#FF5A5F" : "#64748b";
                                    return (
                                      <tr key={r.id} style={{ borderBottom: i < lg.resas.length - 1 ? "1px solid #f8fafc" : "none" }}>
                                        <td style={{ padding: "8px 16px", fontSize: 12, fontWeight: 600, color: "#1e293b" }}>{r.summary || "—"}</td>
                                        <td style={{ padding: "8px 16px", fontSize: 12, fontFamily: "monospace", color: "#475569" }}>{fmtDate(r.start_date)}</td>
                                        <td style={{ padding: "8px 16px", fontSize: 12, fontFamily: "monospace", color: "#475569" }}>{fmtDate(r.end_date)}</td>
                                        <td style={{ padding: "8px 16px", fontSize: 12, color: "#475569" }}>{nights}</td>
                                        <td style={{ padding: "8px 16px" }}><span style={{ fontSize: 11, fontWeight: 600, color: pfCol, background: pfCol + "15", padding: "2px 8px", borderRadius: 12 }}>{pf || "—"}</span></td>
                                        <td style={{ padding: "8px 16px", textAlign: "right", fontFamily: "monospace", fontSize: 12, fontWeight: 500, color: "#16a34a" }}>{fmtMontant(parseFloat(r.montant_location || 0))}</td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </>
                          )}

                          {/* 🧹 Ménages */}
                          {lg.entries.length > 0 && (
                            <>
                              <div style={{ padding: "8px 24px", background: "#faf5ff", fontSize: 11, fontWeight: 500, color: "#7c3aed", textTransform: "uppercase", letterSpacing: "0.06em", borderTop: lg.resas.length > 0 ? "1px solid #e2e8f0" : "none" }}>
                                <Sparkles size="1em" /> Ménages — {fmtDuration(lg.totalMenageMin)} · {fmtMontant(lg.totalMenage)}
                              </div>
                              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                                <thead>
                                  <tr>
                                    {["Date", "Intervenant", "Arrivée", "Départ", "Durée", "Coût"].map(h => (
                                      <th key={h} style={{ padding: "6px 16px", textAlign: h === "Coût" ? "right" : "left", fontSize: 10, fontWeight: 500, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.06em", borderBottom: "1px solid #f1f5f9" }}>{h}</th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody>
                                  {lg.entries.map((e, i) => {
                                    const tarif = femmesTarifs[e.staff_name] || 0;
                                    const cost = ((e.duration_minutes || 0) / 60) * tarif;
                                    return (
                                      <tr key={e.id} style={{ borderBottom: i < lg.entries.length - 1 ? "1px solid #f8fafc" : "none" }}>
                                        <td style={{ padding: "8px 16px", fontFamily: "monospace", fontSize: 12, fontWeight: 600, color: "#1e293b" }}>{fmtDate(e.cleaning_date)}</td>
                                        <td style={{ padding: "8px 16px", fontSize: 12, color: "#475569" }}>{e.staff_name || "—"}</td>
                                        <td style={{ padding: "8px 16px", fontFamily: "monospace", fontSize: 12, color: "#475569" }}>{e.start_time || "—"}</td>
                                        <td style={{ padding: "8px 16px", fontFamily: "monospace", fontSize: 12, color: "#475569" }}>{e.end_time || "—"}</td>
                                        <td style={{ padding: "8px 16px" }}><span style={{ background: "#faf5ff", color: "#7c3aed", fontFamily: "monospace", fontSize: 12, fontWeight: 500, padding: "2px 8px", borderRadius: 12 }}>{fmtDuration(e.duration_minutes)}</span></td>
                                        <td style={{ padding: "8px 16px", textAlign: "right", fontFamily: "monospace", fontSize: 12, fontWeight: 500, color: "#7c3aed" }}>{fmtMontant(cost)}</td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </>
                          )}

                          {/* 🛒 Achats */}
                          {lg.achats.filter(a => !a.cancelled).length > 0 && (
                            <>
                              <div style={{ padding: "8px 24px", background: "#EEF2FF", fontSize: 11, fontWeight: 500, color: "#5B5FE9", textTransform: "uppercase", letterSpacing: "0.06em", borderTop: (lg.resas.length > 0 || lg.entries.length > 0) ? "1px solid #e2e8f0" : "none" }}>
                                <ShoppingCart size="1em" /> Charges (achats) — {lg.achats.filter(a => !a.cancelled).length} achat{lg.achats.filter(a => !a.cancelled).length > 1 ? "s" : ""} · {fmtMontant(lg.totalAchats)}
                              </div>
                              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                                <thead>
                                  <tr>
                                    {["Date", "Description", "Par", "Montant"].map(h => (
                                      <th key={h} style={{ padding: "6px 16px", textAlign: h === "Montant" ? "right" : "left", fontSize: 10, fontWeight: 500, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.06em", borderBottom: "1px solid #f1f5f9" }}>{h}</th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody>
                                  {lg.achats.filter(a => !a.cancelled).map((a, i) => (
                                    <tr key={a.id} style={{ borderBottom: i < lg.achats.filter(x => !x.cancelled).length - 1 ? "1px solid #f8fafc" : "none" }}>
                                      <td style={{ padding: "8px 16px", fontFamily: "monospace", fontSize: 12, fontWeight: 600, color: "#1e293b" }}>{fmtDate(a.date_achat)}</td>
                                      <td style={{ padding: "8px 16px", fontSize: 12, color: "#78350f" }}>{a.description || "—"}</td>
                                      <td style={{ padding: "8px 16px", fontSize: 12, color: "#475569" }}>{a.staff_name || "—"}</td>
                                      <td style={{ padding: "8px 16px", textAlign: "right", fontFamily: "monospace", fontSize: 12, fontWeight: 500, color: "#5B5FE9" }}>{fmtMontant(parseFloat(a.montant || 0))}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </>
                          )}

                          {/* 💰 Avances propriétaire */}
                          {lg.avances.length > 0 && (
                            <>
                              <div style={{ padding: "8px 24px", background: "#fef2f2", fontSize: 11, fontWeight: 500, color: "#dc2626", textTransform: "uppercase", letterSpacing: "0.06em", borderTop: "1px solid #e2e8f0" }}>
                                <Banknote size="1em" /> Avances propriétaire — {lg.avances.length} avance{lg.avances.length > 1 ? "s" : ""} · {fmtMontant(lg.totalAvances)}
                              </div>
                              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                                <thead>
                                  <tr>
                                    {["Date", "Catégorie", "Montant"].map(h => (
                                      <th key={h} style={{ padding: "6px 16px", textAlign: h === "Montant" ? "right" : "left", fontSize: 10, fontWeight: 500, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.06em", borderBottom: "1px solid #f1f5f9" }}>{h}</th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody>
                                  {lg.avances.map((av, i) => (
                                    <tr key={av.id} style={{ borderBottom: i < lg.avances.length - 1 ? "1px solid #f8fafc" : "none" }}>
                                      <td style={{ padding: "8px 16px", fontFamily: "monospace", fontSize: 12, fontWeight: 600, color: "#1e293b" }}>{fmtDateRaw(av.date_avance)}</td>
                                      <td style={{ padding: "8px 16px", fontSize: 12, color: "#991b1b" }}>{av.categorie}</td>
                                      <td style={{ padding: "8px 16px", textAlign: "right", fontFamily: "monospace", fontSize: 12, fontWeight: 500, color: "#dc2626" }}>{fmtMontant(parseFloat(av.montant || 0))}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </>
                          )}

                          {/* Récap logement */}
                          <div style={{ padding: "10px 24px", background: "#f8fafc", borderTop: "2px solid #e2e8f0", display: "flex", justifyContent: "flex-end", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                            <span style={{ fontSize: 11, color: "#16a34a", fontWeight: 600 }}>Rev. +{fmtMontant(lg.totalLoc)}</span>
                            <span style={{ fontSize: 11, color: "#5B5FE9", fontWeight: 600 }}>Ch. -{fmtMontant(lg.totalAchats + lg.totalMenage)}</span>
                            <span style={{ fontSize: 11, color: "#0891b2", fontWeight: 500 }}>Brut {fmtMontant(lgBrut)}</span>
                            {lgComm > 0 && <span style={{ fontSize: 11, color: "#7c3aed", fontWeight: 600 }}>EDEN -{fmtMontant(lgComm)}</span>}
                            {lg.totalAvances > 0 && <span style={{ fontSize: 11, color: "#dc2626", fontWeight: 600 }}>Av. -{fmtMontant(lg.totalAvances)}</span>}
                            <span style={{ fontSize: 13, fontWeight: 600, color: lgNet >= 0 ? "#16a34a" : "#dc2626", fontFamily: "monospace", background: lgNet >= 0 ? "#f0fdf4" : "#fef2f2", padding: "3px 14px", borderRadius: 20, border: `1px solid ${lgNet >= 0 ? "#bbf7d0" : "#fecaca"}` }}>
                              = {fmtMontant(lgNet)}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* ── Total proprio ── */}
                <div style={{ padding: "14px 24px", background: "#0f172a", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                  <span style={{ fontSize: 13, fontWeight: 500, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.06em" }}>Solde {propName}</span>
                  <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
                    <span style={{ fontSize: 12, color: "#86efac" }}>Rev. +{fmtMontant(totalLoc)}</span>
                    <span style={{ fontSize: 12, color: "#FFB99F" }}>Ch. -{fmtMontant(totalAch + totalMen)}</span>
                    <span style={{ fontSize: 12, color: "#67e8f9", fontWeight: 500 }}>Brut {fmtMontant(totalBrut)}</span>
                    {totalCommEden > 0 && <span style={{ fontSize: 12, color: "#c4b5fd" }}>EDEN -{fmtMontant(totalCommEden)}</span>}
                    {totalAv > 0 && <span style={{ fontSize: 12, color: "#fca5a5" }}>Av. -{fmtMontant(totalAv)}</span>}
                    <span style={{ fontSize: 20, fontWeight: 600, color: "#fff", fontFamily: "monospace" }}>= {fmtMontant(net)}</span>
                    {validated[propName] && <span style={{ fontSize: 11, color: "#86efac", fontWeight: 500, background: "#166534", padding: "3px 10px", borderRadius: 20 }}>{""} Valid{"\u00e9"}</span>}
                    <button
                      onClick={function() { setPreviewProprio({ propName: propName, propEmail: propEmail, logementsArr: logementsArr, totalLoc: totalLoc, totalAch: totalAch, totalBrut: totalBrut, totalCommEden: totalCommEden, totalAv: totalAv, net: net }); }}
                      style={{ padding: "6px 16px", borderRadius: 8, border: "1px solid #475569", cursor: "pointer", background: "transparent", color: "#cbd5e1", fontWeight: 500, fontSize: 12, display: "flex", alignItems: "center", gap: 6 }}>
                      {""} Voir
                    </button>
                    {isSent ? (
                      <span style={{ padding: "6px 16px", borderRadius: 8, background: "#166534", color: "#86efac", fontWeight: 500, fontSize: 12, display: "flex", alignItems: "center", gap: 6 }}>
                        {""} Envoy{"\u00e9"}
                      </span>
                    ) : !validated[propName] ? (
                      <span style={{ padding: "6px 16px", borderRadius: 8, background: "#334155", color: "#64748b", fontWeight: 600, fontSize: 12 }}>
                        {""} Valider d'abord
                      </span>
                    ) : (
                      <button
                        onClick={function() { sendEmail(propName, propEmail, logementsArr, totalLoc, totalAch, totalBrut, totalCommEden, totalAv, net); }}
                        disabled={isSending || !propEmail}
                        style={{ padding: "6px 16px", borderRadius: 8, border: "none", cursor: !propEmail || isSending ? "default" : "pointer", background: !propEmail ? "#334155" : isSending ? "#fef3c7" : "#5B5FE9", color: !propEmail ? "#64748b" : isSending ? "#3730A3" : "#fff", fontWeight: 500, fontSize: 12 }}>
                        {isSending ? "\u23f3 Envoi\u2026" : !propEmail ? "Pas d'email" : "Envoyer"}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── Modal aperçu PDF ── */}
      {previewProprio && (
        <div onClick={function() { setPreviewProprio(null); }} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div onClick={function(e) { e.stopPropagation(); }} style={{ background: "#fff", borderRadius: 8, width: "100%", maxWidth: 720, maxHeight: "90vh", overflow: "auto", boxShadow: "0 25px 60px rgba(0,0,0,0.3)" }}>
            {/* Header modale */}
            <div style={{ padding: "20px 32px", borderBottom: "3px solid #5B5FE9", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <h2 style={{ fontSize: 20, fontWeight: 500, color: "#0f172a", margin: 0 }}>SYNCLEAN</h2>
                <p style={{ fontSize: 12, color: "#64748b", margin: "4px 0 0" }}>D{"\u00e9"}compte {moisLabels[mois]} {annee}</p>
              </div>
              <button onClick={function() { setPreviewProprio(null); }} style={{ background: "none", border: "none", fontSize: 24, cursor: "pointer", color: "#94a3b8", padding: "4px 8px" }}>{""}</button>
            </div>

            {/* Infos proprio */}
            <div style={{ padding: "20px 32px", borderBottom: "1px solid #e2e8f0", background: "#faf8f5" }}>
              <div style={{ fontSize: 16, fontWeight: 500, color: "#0f172a" }}>{previewProprio.propName}</div>
              {previewProprio.propEmail && <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>{previewProprio.propEmail}</div>}
              <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 2 }}>P{"\u00e9"}riode : {moisLabels[mois]} {annee}</div>
            </div>

            {/* Détail par logement */}
            {previewProprio.logementsArr.map(function(lg) {
              var lgPct = parseFloat(lg.cal.pct_eden_flat) || 0;
              var deduc = lg.cal.deduction_charges !== false;
              var lgBrut = deduc ? (lg.totalLoc - lg.totalAchats) : lg.totalLoc;
              var lgComm = lgPct > 0 ? (lgBrut * lgPct / 100) : 0;
              var lgSolde = deduc ? (lgBrut - lgComm - lg.totalAvances) : (lgBrut - lg.totalAchats - lgComm - lg.totalAvances);

              return (
                <div key={lg.cal.id} style={{ padding: "20px 32px", borderBottom: "1px solid #e2e8f0" }}>
                  <div style={{ fontSize: 14, fontWeight: 500, color: "#0f172a", marginBottom: 12, display: "flex", alignItems: "center", gap: 8 }}>
                    <span>{""}</span> {lg.cal.name}
                    {lgPct > 0 && <span style={{ fontSize: 11, color: "#7c3aed", background: "#faf5ff", padding: "2px 8px", borderRadius: 12 }}>EDEN {lgPct}%</span>}
                  </div>

                  {lg.resas.length > 0 && (
                    <div style={{ marginBottom: 12 }}>
                      <div style={{ fontSize: 11, fontWeight: 500, color: "#16a34a", textTransform: "uppercase", marginBottom: 6 }}>{""} Locations</div>
                      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                        <thead><tr style={{ borderBottom: "1px solid #e2e8f0" }}>
                          <th style={{ padding: "4px 8px", textAlign: "left", color: "#64748b", fontWeight: 600 }}>Client</th>
                          <th style={{ padding: "4px 8px", textAlign: "left", color: "#64748b", fontWeight: 600 }}>Arriv{"\u00e9"}e</th>
                          <th style={{ padding: "4px 8px", textAlign: "left", color: "#64748b", fontWeight: 600 }}>D{"\u00e9"}part</th>
                          <th style={{ padding: "4px 8px", textAlign: "right", color: "#64748b", fontWeight: 600 }}>Montant</th>
                        </tr></thead>
                        <tbody>
                          {lg.resas.map(function(r) {
                            return (
                              <tr key={r.id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                                <td style={{ padding: "4px 8px", color: "#1e293b" }}>{r.summary || "\u2014"}</td>
                                <td style={{ padding: "4px 8px", fontFamily: "monospace", color: "#475569" }}>{fmtDate(r.start_date)}</td>
                                <td style={{ padding: "4px 8px", fontFamily: "monospace", color: "#475569" }}>{fmtDate(r.end_date)}</td>
                                <td style={{ padding: "4px 8px", textAlign: "right", fontFamily: "monospace", fontWeight: 600, color: "#16a34a" }}>{fmtMontant(parseFloat(r.montant_location || 0))}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {lg.achats.length > 0 && (
                    <div style={{ marginBottom: 12 }}>
                      <div style={{ fontSize: 11, fontWeight: 500, color: "#5B5FE9", textTransform: "uppercase", marginBottom: 6 }}>{""} Charges</div>
                      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                        <tbody>
                          {lg.achats.map(function(a) {
                            return (
                              <tr key={a.id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                                <td style={{ padding: "4px 8px", fontFamily: "monospace", color: "#475569" }}>{fmtDate(a.date_achat)}</td>
                                <td style={{ padding: "4px 8px", color: "#78350f" }}>{a.description || "\u2014"}</td>
                                <td style={{ padding: "4px 8px", textAlign: "right", fontFamily: "monospace", fontWeight: 600, color: "#5B5FE9" }}>{fmtMontant(parseFloat(a.montant || 0))}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {lg.avances.length > 0 && (
                    <div style={{ marginBottom: 12 }}>
                      <div style={{ fontSize: 11, fontWeight: 500, color: "#dc2626", textTransform: "uppercase", marginBottom: 6 }}>{""} Avances</div>
                      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                        <tbody>
                          {lg.avances.map(function(av) {
                            return (
                              <tr key={av.id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                                <td style={{ padding: "4px 8px", fontFamily: "monospace", color: "#475569" }}>{fmtDateRaw(av.date_avance)}</td>
                                <td style={{ padding: "4px 8px", color: "#991b1b" }}>{av.categorie}</td>
                                <td style={{ padding: "4px 8px", textAlign: "right", fontFamily: "monospace", fontWeight: 600, color: "#dc2626" }}>{fmtMontant(parseFloat(av.montant || 0))}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* Récap logement */}
                  <div style={{ background: "#f8fafc", border: "0.5px solid #e8e8e8", borderRadius: 8, padding: "10px 14px", marginTop: 8 }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                      <tbody>
                        <tr><td style={{ padding: "3px 0", color: "#475569" }}>Revenus</td><td style={{ padding: "3px 0", textAlign: "right", fontFamily: "monospace", fontWeight: 600, color: "#16a34a" }}>+{fmtMontant(lg.totalLoc)}</td></tr>
                        {lg.totalAchats > 0 && <tr><td style={{ padding: "3px 0", color: "#475569" }}>Charges</td><td style={{ padding: "3px 0", textAlign: "right", fontFamily: "monospace", fontWeight: 600, color: "#5B5FE9" }}>-{fmtMontant(lg.totalAchats)}</td></tr>}
                        <tr style={{ borderTop: "1px solid #e2e8f0" }}><td style={{ padding: "4px 0", fontWeight: 500, color: "#0891b2" }}>Total brut</td><td style={{ padding: "4px 0", textAlign: "right", fontFamily: "monospace", fontWeight: 500, color: "#0891b2" }}>{fmtMontant(lgBrut)}</td></tr>
                        {lgComm > 0 && <tr><td style={{ padding: "3px 0", color: "#475569" }}>Commission EDEN ({lgPct}%)</td><td style={{ padding: "3px 0", textAlign: "right", fontFamily: "monospace", fontWeight: 600, color: "#7c3aed" }}>-{fmtMontant(lgComm)}</td></tr>}
                        {lg.totalAvances > 0 && <tr><td style={{ padding: "3px 0", color: "#475569" }}>Avances</td><td style={{ padding: "3px 0", textAlign: "right", fontFamily: "monospace", fontWeight: 600, color: "#dc2626" }}>-{fmtMontant(lg.totalAvances)}</td></tr>}
                        <tr style={{ borderTop: "2px solid #0f172a" }}><td style={{ padding: "6px 0", fontWeight: 600, color: "#0f172a", fontSize: 13 }}>SOLDE</td><td style={{ padding: "6px 0", textAlign: "right", fontFamily: "monospace", fontWeight: 600, fontSize: 15, color: lgSolde >= 0 ? "#16a34a" : "#dc2626" }}>{fmtMontant(lgSolde)}</td></tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}

            {/* Total global */}
            <div style={{ padding: "20px 32px", background: "#0f172a", borderRadius: "0 0 8px 8px" }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <tbody>
                  <tr><td style={{ padding: "3px 0", fontSize: 13, color: "#cbd5e1" }}>Revenus</td><td style={{ textAlign: "right", fontFamily: "monospace", fontSize: 13, fontWeight: 600, color: "#86efac" }}>+{fmtMontant(previewProprio.totalLoc)}</td></tr>
                  {previewProprio.totalAch > 0 && <tr><td style={{ padding: "3px 0", fontSize: 13, color: "#cbd5e1" }}>Charges</td><td style={{ textAlign: "right", fontFamily: "monospace", fontSize: 13, fontWeight: 600, color: "#FFB99F" }}>-{fmtMontant(previewProprio.totalAch)}</td></tr>}
                  <tr style={{ borderTop: "1px solid #334155" }}><td style={{ padding: "4px 0", fontSize: 13, fontWeight: 500, color: "#67e8f9" }}>Total brut</td><td style={{ textAlign: "right", fontFamily: "monospace", fontSize: 13, fontWeight: 500, color: "#67e8f9" }}>{fmtMontant(previewProprio.totalBrut)}</td></tr>
                  {previewProprio.totalCommEden > 0 && <tr><td style={{ padding: "3px 0", fontSize: 13, color: "#cbd5e1" }}>Commission EDEN</td><td style={{ textAlign: "right", fontFamily: "monospace", fontSize: 13, fontWeight: 600, color: "#c4b5fd" }}>-{fmtMontant(previewProprio.totalCommEden)}</td></tr>}
                  {previewProprio.totalAv > 0 && <tr><td style={{ padding: "3px 0", fontSize: 13, color: "#cbd5e1" }}>Avances</td><td style={{ textAlign: "right", fontFamily: "monospace", fontSize: 13, fontWeight: 600, color: "#fca5a5" }}>-{fmtMontant(previewProprio.totalAv)}</td></tr>}
                  <tr style={{ borderTop: "2px solid #475569" }}>
                    <td style={{ paddingTop: 10, fontSize: 16, fontWeight: 600, color: "#fff" }}>SOLDE PROPRI{"\u00c9"}TAIRE</td>
                    <td style={{ paddingTop: 10, textAlign: "right", fontFamily: "monospace", fontSize: 24, fontWeight: 600, color: previewProprio.net >= 0 ? "#4ade80" : "#f87171" }}>{fmtMontant(previewProprio.net)}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Actions modale */}
            <div style={{ padding: "16px 32px", background: "#fff", borderTop: "1px solid #e2e8f0", display: "flex", justifyContent: "flex-end", gap: 12, alignItems: "center", borderRadius: "0 0 8px 8px" }}>
              {validated[previewProprio.propName] ? (
                <span style={{ fontSize: 13, fontWeight: 500, color: "#16a34a", display: "flex", alignItems: "center", gap: 6 }}>{""} D{"\u00e9"}compte valid{"\u00e9"}</span>
              ) : (
                <button
                  onClick={function() { setValidated(function(v) { var n = Object.assign({}, v); n[previewProprio.propName] = true; return n; }); showToast("D\u00e9compte valid\u00e9 pour " + previewProprio.propName, "success"); }}
                  style={{ padding: "10px 28px", borderRadius: 10, border: "none", background: "linear-gradient(135deg, #16a34a, #15803d)", color: "#fff", fontWeight: 500, fontSize: 14, cursor: "pointer", boxShadow: "0 2px 8px rgba(22,163,74,0.3)" }}>
                  {""} Valider ce d{"\u00e9"}compte
                </button>
              )}
              <button onClick={function() { setPreviewProprio(null); }} style={{ padding: "10px 20px", borderRadius: 10, border: "0.5px solid #e8e8e8", background: "#f8fafc", color: "#64748b", fontWeight: 600, fontSize: 13, cursor: "pointer" }}>
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}




// ─── Avances pour propriétaires ──────────────────────────────────────────────

function AvancesProprioView({ calendars, showToast }) {
  const [avances, setAvances] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null);
  const [filterCal, setFilterCal] = useState("all");
  const [filterCat, setFilterCat] = useState("all");
  const [sortAvances, setSortAvances] = useState({ key: "date_avance", dir: "desc" });
  const [form, setForm] = useState({ calendar_id: "", date_avance: new Date().toISOString().slice(0, 10), montant: "", categorie: "" });

  const CATEGORIES = (() => { try { return JSON.parse(localStorage.getItem("liste_avances") || '["Ménage","Laverie machine","Épicerie","Achats divers"]'); } catch { return ["Ménage","Laverie machine","Épicerie","Achats divers"]; } })();

  const load = async () => {
    setLoading(true);
    try { setAvances(await api.get("/avances")); }
    catch { showToast("Erreur chargement avances", "error"); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);
  const resetForm = () => setForm({ calendar_id: "", date_avance: new Date().toISOString().slice(0, 10), montant: "", categorie: "" });

  const save = async () => {
    if (!form.calendar_id || !form.date_avance || !form.montant.trim() || !form.categorie) { showToast("Remplissez tous les champs", "error"); return; }
    const payload = { calendar_id: parseInt(form.calendar_id), date_avance: form.date_avance, montant: form.montant.trim(), categorie: form.categorie };
    try {
      if (editing) { await api.patch(`/avances/${editing}`, payload); showToast("Avance modifiée", "success"); }
      else { await api.post("/avances", payload); showToast("Avance ajoutée", "success"); }
      setEditing(null); resetForm(); await load();
    } catch (e) { showToast(e.message || "Erreur", "error"); }
  };

  const remove = async (id) => {
    if (!confirm("Supprimer cette avance ?")) return;
    try { await api.delete(`/avances/${id}`); showToast("Supprimé", "success"); await load(); }
    catch (e) { showToast(e.message || "Erreur", "error"); }
  };
  const startEdit = (a) => { setEditing(a.id); setForm({ calendar_id: String(a.calendar_id), date_avance: a.date_avance, montant: a.montant, categorie: a.categorie }); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const cancelEdit = () => { setEditing(null); resetForm(); };

  const fmtMontant = (m) => { const n = parseFloat(m); return isNaN(n) ? m : n.toFixed(2).replace(".", ",") + " €"; };
  const fmtDate = (d) => { if (!d) return "—"; const [y, mo, day] = d.split("-"); return `${day}/${mo}/${y}`; };
  const calName = (id) => { if (!id) return "—"; const c = calendars.find(c => c.id === parseInt(id)); return c ? c.name : `#${id}`; };

  const filtered = avances.filter(a => { if (filterCal !== "all" && String(a.calendar_id) !== filterCal) return false; if (filterCat !== "all" && a.categorie !== filterCat) return false; return true; });
  const total = filtered.reduce((s, a) => s + (parseFloat(a.montant) || 0), 0);
  const totauxCat = {}; filtered.forEach(a => { totauxCat[a.categorie] = (totauxCat[a.categorie] || 0) + (parseFloat(a.montant) || 0); });
  const PALETTE = ["#7c3aed","#0891b2","#16a34a","#5B5FE9","#e11d48","#0369a1","#059669","#3730A3"];
  const catColors = Object.fromEntries(CATEGORIES.map((c, i) => [c, PALETTE[i % PALETTE.length]]));
  const inp = { width: "100%", padding: "10px 14px", borderRadius: 9, border: "0.5px solid #e8e8e8", background: "#f8fafc", color: "#1e293b", fontSize: 14, outline: "none", boxSizing: "border-box", fontFamily: "inherit" };
  const lbl = { display: "block", fontSize: 11, fontWeight: 500, color: "#64748b", marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.07em" };

  return (
    <main style={{ padding: "28px 32px 60px", maxWidth: 1280, margin: "0 auto" }}>
      <PageHeader
        title="Dépenses exceptionnelles"
        subtitle="Avances effectuées pour le compte des propriétaires (ménage, laverie, épicerie, achats divers)"
      />
      {/* KPI categories */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 14, marginBottom: 20 }}>
        {CATEGORIES.map(cat => {
          const active = filterCat === cat;
          return (
            <div key={cat} onClick={() => setFilterCat(active ? "all" : cat)} style={{
              background: T.surface, border: `1px solid ${active ? catColors[cat] : T.border}`, borderRadius: T.radius,
              padding: "16px 18px", cursor: "pointer", transition: "all 0.15s",
              boxShadow: active ? `0 4px 14px ${catColors[cat]}22` : T.shadowCard,
              display: "flex", alignItems: "center", gap: 14,
            }}>
              <div style={{ width: 44, height: 44, borderRadius: 11, background: catColors[cat] + "1A", color: catColors[cat], display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <Banknote size={22}/>
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 10, color: T.textMuted, textTransform: "uppercase", letterSpacing: ".08em", fontWeight: 700 }}>{cat}</div>
                <div style={{ fontSize: 19, fontWeight: 800, color: T.text, lineHeight: 1.15, marginTop: 3, letterSpacing: "-0.01em" }}>{fmtMontant(totauxCat[cat] || 0)}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Form */}
      <div style={{ background: T.surface, border: `1px solid ${editing ? T.brand : T.border}`, borderRadius: T.radius, padding: 22, marginBottom: 20, boxShadow: editing ? "0 4px 16px rgba(184,92,42,0.12)" : T.shadowCard, transition: "all .2s" }}>
        <h3 style={{ fontSize: 15, fontWeight: 700, color: editing ? T.brandDark : T.text, marginBottom: 16, display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 32, height: 32, borderRadius: 8, background: T.brandLight, color: T.brand, display: "flex", alignItems: "center", justifyContent: "center" }}>
            {editing ? <Pencil size={15}/> : <Plus size={16} strokeWidth={2.4}/>}
          </div>
          {editing ? "Modifier l'avance" : "Nouvelle avance"}
          {editing && <button onClick={cancelEdit} style={{ marginLeft: "auto", padding: "6px 12px", borderRadius: 8, border: `1px solid ${T.border}`, background: T.surface, color: T.textMuted, fontSize: 12, cursor: "pointer", fontWeight: 600 }}>Annuler</button>}
        </h3>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 14, marginBottom: 16 }}>
          <div><label style={{ display: "block", fontSize: 12, fontWeight: 600, color: T.text, marginBottom: 6 }}>Appartement *</label><select value={form.calendar_id} onChange={e => setForm(f => ({ ...f, calendar_id: e.target.value }))} style={{ width: "100%", padding: "10px 14px", borderRadius: T.radiusBtn, border: `1px solid ${T.border}`, background: T.bg, color: T.text, fontSize: 14, outline: "none", boxSizing: "border-box", fontFamily: "inherit" }}><option value="">— Choisir —</option>{calendars.filter(c => c.active).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
          <div><label style={{ display: "block", fontSize: 12, fontWeight: 600, color: T.text, marginBottom: 6 }}>Date *</label><input type="date" value={form.date_avance} onChange={e => setForm(f => ({ ...f, date_avance: e.target.value }))} style={{ width: "100%", padding: "10px 14px", borderRadius: T.radiusBtn, border: `1px solid ${T.border}`, background: T.bg, color: T.text, fontSize: 14, outline: "none", boxSizing: "border-box", fontFamily: "inherit" }} /></div>
          <div><label style={{ display: "block", fontSize: 12, fontWeight: 600, color: T.text, marginBottom: 6 }}>Montant (€) *</label><input value={form.montant} onChange={e => setForm(f => ({ ...f, montant: e.target.value }))} style={{ width: "100%", padding: "10px 14px", borderRadius: T.radiusBtn, border: `1px solid ${T.border}`, background: T.bg, color: T.text, fontSize: 14, outline: "none", boxSizing: "border-box", fontFamily: "inherit" }} placeholder="0,00" type="number" step="0.01" min="0" /></div>
          <div><label style={{ display: "block", fontSize: 12, fontWeight: 600, color: T.text, marginBottom: 6 }}>Catégorie *</label><select value={form.categorie} onChange={e => setForm(f => ({ ...f, categorie: e.target.value }))} style={{ width: "100%", padding: "10px 14px", borderRadius: T.radiusBtn, border: `1px solid ${T.border}`, background: T.bg, color: T.text, fontSize: 14, outline: "none", boxSizing: "border-box", fontFamily: "inherit" }}><option value="">— Choisir —</option>{CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}</select></div>
        </div>
        <div style={{ textAlign: "right" }}>
          <PrimaryButton onClick={save} icon={editing ? <Check/> : <Plus/>}>
            {editing ? "Mettre à jour" : "Ajouter l'avance"}
          </PrimaryButton>
        </div>
      </div>

      {/* Filter bar */}
      <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radius, boxShadow: T.shadowCard, padding: "12px 16px", marginBottom: 16, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: T.textMuted, fontWeight: 600 }}>
          <Search size={14}/> Filtrer :
        </div>
        <select value={filterCal} onChange={e => setFilterCal(e.target.value)} style={{ padding: "7px 12px", borderRadius: T.radiusBtn, border: `1px solid ${T.border}`, fontSize: 13, background: T.surface, color: T.text, fontFamily: "inherit" }}>
          <option value="all">Tous les appartements</option>
          {calendars.filter(c => c.active).map(c => <option key={c.id} value={String(c.id)}>{c.name}</option>)}
        </select>
        {(filterCal !== "all" || filterCat !== "all") && <button onClick={() => { setFilterCal("all"); setFilterCat("all"); }} style={{ padding: "7px 12px", borderRadius: T.radiusBtn, border: `1px solid ${T.border}`, background: T.surface, fontSize: 12, cursor: "pointer", color: T.textMuted, fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 5 }}><X size={13}/> Réinitialiser</button>}
        <div style={{ marginLeft: "auto", fontSize: 13, fontWeight: 600, color: T.text }}>
          Total : <span style={{ color: T.brand, fontWeight: 800 }}>{fmtMontant(total)}</span> <span style={{ color: T.textMuted, fontWeight: 500, marginLeft: 6 }}>({filtered.length} avance{filtered.length > 1 ? "s" : ""})</span>
        </div>
      </div>

      {/* Table */}
      <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radius, overflow: "hidden", boxShadow: T.shadowCard }}>
        {loading ? <div style={{ padding: 50, textAlign: "center", color: T.textMuted, display: "flex", alignItems: "center", justifyContent: "center", gap: 10 }}><Spinner size={16}/> Chargement…</div>
        : filtered.length === 0 ? <div style={{ padding: 56, textAlign: "center" }}>
            <div style={{ display: "inline-flex", width: 56, height: 56, borderRadius: 14, background: T.brandLight, color: T.brand, alignItems: "center", justifyContent: "center", marginBottom: 14 }}><Banknote size={26}/></div>
            <div style={{ fontSize: 14, color: T.text, fontWeight: 600 }}>Aucune avance enregistrée</div>
          </div>
        : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr>{[["date_avance","Date","left"],["calendar_id","Appartement","left"],["categorie","Catégorie","left"],["montant","Montant","right"],["","Actions","right"]].map(([k,h,al]) => <th key={k||"actions"} onClick={() => k && setSortAvances(s => ({ key: k, dir: s.key === k && s.dir === "asc" ? "desc" : "asc" }))} style={{ padding: "12px 16px", textAlign: al, fontSize: 10.5, fontWeight: 700, color: T.textMuted, textTransform: "uppercase", letterSpacing: "0.08em", background: T.bg, borderBottom: `1px solid ${T.border}`, cursor: k ? "pointer" : "default", userSelect: "none" }}>{h}{sortAvances.key === k ? (sortAvances.dir === "asc" ? " ▲" : " ▼") : ""}</th>)}</tr></thead>
              <tbody>
                {[...filtered].sort((a, b) => {
                  const k = sortAvances.key;
                  let va, vb;
                  if (k === "montant") { va = parseFloat(a.montant || 0); vb = parseFloat(b.montant || 0); return sortAvances.dir === "asc" ? va - vb : vb - va; }
                  if (k === "calendar_id") { va = calName(a.calendar_id); vb = calName(b.calendar_id); }
                  else { va = a[k] || ""; vb = b[k] || ""; }
                  return sortAvances.dir === "asc" ? (va > vb ? 1 : -1) : (va < vb ? 1 : -1);
                }).map((a, i) => (
                  <tr key={a.id} style={{ borderBottom: i < filtered.length - 1 ? `1px solid ${T.borderSoft}` : "none", transition: "background .1s" }} onMouseEnter={e => e.currentTarget.style.background = T.bg} onMouseLeave={e => e.currentTarget.style.background = "transparent"}>
                    <td style={{ padding: "13px 16px", fontSize: 12.5, color: T.textMuted, fontVariantNumeric: "tabular-nums" }}>{fmtDate(a.date_avance)}</td>
                    <td style={{ padding: "13px 16px", fontSize: 13, color: T.text }}>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 11px", borderRadius: 999, background: T.brandLight, color: T.brandDark, fontWeight: 600 }}>
                        <Building2 size={12}/> {calName(a.calendar_id)}
                      </span>
                    </td>
                    <td style={{ padding: "13px 16px" }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: catColors[a.categorie] || T.textMuted, background: (catColors[a.categorie] || T.textMuted) + "1A", padding: "4px 11px", borderRadius: 999, display: "inline-block" }}>{a.categorie}</span>
                    </td>
                    <td style={{ padding: "13px 16px", textAlign: "right", fontSize: 14.5, fontWeight: 700, color: T.brand, fontVariantNumeric: "tabular-nums" }}>{fmtMontant(a.montant)}</td>
                    <td style={{ padding: "13px 16px", textAlign: "right" }}>
                      <div style={{ display: "inline-flex", gap: 6 }}>
                        <button onClick={() => startEdit(a)} title="Modifier" style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: 7, cursor: "pointer", padding: "6px 8px", color: T.textMuted, display: "flex", alignItems: "center" }}
                          onMouseEnter={e => { e.currentTarget.style.background = T.brandLight; e.currentTarget.style.color = T.brand; }}
                          onMouseLeave={e => { e.currentTarget.style.background = T.surface; e.currentTarget.style.color = T.textMuted; }}><Pencil size={14}/></button>
                        <button onClick={() => remove(a.id)} title="Supprimer" style={{ background: T.surface, border: `1px solid ${T.red.bg}`, borderRadius: 7, cursor: "pointer", padding: "6px 8px", color: T.red.fg, display: "flex", alignItems: "center" }}
                          onMouseEnter={e => { e.currentTarget.style.background = T.red.bg; }}
                          onMouseLeave={e => { e.currentTarget.style.background = T.surface; }}><Trash2 size={14}/></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr style={{ background: T.bg, borderTop: `1px solid ${T.border}` }}>
                <td colSpan={3} style={{ padding: "13px 16px", fontSize: 11, fontWeight: 700, color: T.textMuted, textTransform: "uppercase", letterSpacing: "0.08em" }}>Total</td>
                <td style={{ padding: "13px 16px", textAlign: "right", fontSize: 17, fontWeight: 800, color: T.brand, fontVariantNumeric: "tabular-nums" }}>{fmtMontant(total)}</td>
                <td/>
              </tr></tfoot>
            </table>
          </div>
        )}
      </div>
    </main>
  );
}


// ─── Décomptes Proprio — Envoi par email ─────────────────────────────────────
function DecomptesEnvoiView({ calendars, reservations, showToast }) {
  const now = new Date();
  const [mois, setMois] = useState(now.getMonth());
  const [annee, setAnnee] = useState(now.getFullYear());
  const [entries, setEntries] = useState([]);
  const [achats, setAchats] = useState([]);
  const [avances, setAvances] = useState([]);
  const [proprios, setProprios] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState({});
  const [sent, setSent] = useState({});
  const [previewKey, setPreviewKey] = useState(null);

  const moisLabels = ["Janvier","Février","Mars","Avril","Mai","Juin","Juillet","Août","Septembre","Octobre","Novembre","Décembre"];

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const [e, a, p] = await Promise.all([api.get("/cleaning-entries"), api.get("/achats"), api.get("/proprietaires")]);
        setEntries(e || []); setAchats(a || []); setProprios(p || []);
        try { const av = await api.get("/avances"); setAvances(av || []); } catch { setAvances([]); }
      } catch { setEntries([]); setAchats([]); setProprios([]); }
      finally { setLoading(false); }
    };
    load();
  }, []);

  useEffect(() => { setSent({}); setPreviewKey(null); }, [mois, annee]);

  const inMonth = (dateStr) => { if (!dateStr) return false; const nd = toHtmlDate(dateStr); if (!nd) return false; const d = new Date(nd + "T12:00:00"); return d.getMonth() === mois && d.getFullYear() === annee; };
  const inMonthRaw = (dateStr) => { if (!dateStr) return false; const parts = dateStr.split("-"); return parseInt(parts[0]) === annee && parseInt(parts[1]) === mois + 1; };

  const calById = {}; calendars.forEach(c => { calById[c.id] = c; });
  const getProprioObj = (cal) => { if (!cal.proprietaire_id) return null; return proprios.find(u => u.id === parseInt(cal.proprietaire_id)) || null; };
  const getProprioName = (cal) => { const p = getProprioObj(cal); return p ? `${p.prenom || ""} ${p.full_name || p.username}`.trim() : "Sans propriétaire"; };
  const getProprioKey = (cal) => cal.proprietaire_id ? String(cal.proprietaire_id) : "_none_";

  const fmtM = (v) => (v || 0).toFixed(2).replace(".", ",") + " €";
  const fmtD = (d) => { if (!d) return "—"; const nd = toHtmlDate(d); return nd ? new Date(nd + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) : "—"; };

  const buildData = () => {
    const result = {};
    calendars.forEach(cal => {
      const pKey = getProprioKey(cal); const pName = getProprioName(cal); const pObj = getProprioObj(cal);
      if (!result[pKey]) result[pKey] = { propName: pName, propKey: pKey, propEmail: pObj?.email || "", logements: {} };
      result[pKey].logements[cal.id] = { cal, resas: [], achats: [], avances: [], totalLoc: 0, totalAchats: 0, totalAvances: 0, totalNuits: 0 };
    });
    reservations.forEach(r => {
      if (r.resa_status === "cancelled") return;
      const sStr = toHtmlDate(r.start_date), eStr = toHtmlDate(r.end_date); if (!sStr || !eStr) return;
      const mStart = `${annee}-${String(mois + 1).padStart(2, "0")}-01`;
      const mEndDay = new Date(annee, mois + 1, 0).getDate();
      const mEnd = `${annee}-${String(mois + 1).padStart(2, "0")}-${String(mEndDay).padStart(2, "0")}`;
      if (sStr > mEnd || eStr < mStart) return;
      const cal = calById[r.calendar_id]; if (!cal) return;
      const pKey = getProprioKey(cal);
      if (result[pKey]?.logements[cal.id]) { const lg = result[pKey].logements[cal.id]; lg.resas.push(r); lg.totalLoc += parseFloat(r.montant_location || 0); lg.totalNuits += nightsBetween(r.start_date, r.end_date); }
    });
    achats.forEach(a => {
      if (!inMonth(a.date_achat)) return; const cal = calById[a.calendar_id]; if (!cal) return; const pKey = getProprioKey(cal);
      if (result[pKey]?.logements[cal.id]) { result[pKey].logements[cal.id].achats.push(a); if (!a.cancelled) result[pKey].logements[cal.id].totalAchats += parseFloat(a.montant || 0); }
    });
    avances.forEach(av => {
      if (!inMonthRaw(av.date_avance)) return; const cal = calById[av.calendar_id]; if (!cal) return; const pKey = getProprioKey(cal);
      if (result[pKey]?.logements[cal.id]) { result[pKey].logements[cal.id].avances.push(av); result[pKey].logements[cal.id].totalAvances += parseFloat(av.montant || 0); }
    });
    return result;
  };

  const data = buildData();
  const proprioList = Object.values(data)
    .map(p => ({ ...p, logementsArr: Object.values(p.logements).filter(l => l.resas.length > 0 || l.achats.length > 0 || l.avances.length > 0) }))
    .filter(p => p.logementsArr.length > 0 && p.propKey !== "_none_")
    .sort((a, b) => a.propName.localeCompare(b.propName));

  const calcLg = (lg) => {
    const pct = parseFloat(lg.cal.pct_eden_flat) || 0;
    const deduc = lg.cal.deduction_charges !== false;
    const brut = deduc ? (lg.totalLoc - lg.totalAchats) : lg.totalLoc;
    const comm = pct > 0 ? (brut * pct / 100) : 0;
    const solde = deduc ? (brut - comm - lg.totalAvances) : (brut - lg.totalAchats - comm - lg.totalAvances);
    return { brut, pct, comm, solde };
  };

  const buildEmailBody = (proprio) => {
    const { propName, logementsArr } = proprio;
    let lines = [`Bonjour ${propName},`, "", `Veuillez trouver ci-dessous votre décompte pour le mois de ${moisLabels[mois]} ${annee}.`, ""];
    logementsArr.forEach(lg => {
      const c = calcLg(lg);
      lines.push(`═══ ${lg.cal.name} ═══`, "");
      if (lg.resas.length > 0) { lines.push(` Locations : ${lg.resas.length} réservation(s) — ${lg.totalNuits} nuit(s)`); lg.resas.forEach(r => { lines.push(`   • ${r.summary || "Client"} : ${fmtD(r.start_date)} → ${fmtD(r.end_date)} — ${fmtM(parseFloat(r.montant_location || 0))}`); }); lines.push(`   Total locations : ${fmtM(lg.totalLoc)}`, ""); }
      if (lg.achats.length > 0) { lines.push(` Charges : ${fmtM(lg.totalAchats)}`); lg.achats.forEach(a => { lines.push(`   • ${fmtD(a.date_achat)} — ${a.description || "?"} — ${fmtM(parseFloat(a.montant || 0))}`); }); lines.push(""); }
      if (lg.avances.length > 0) { lines.push(` Avances : ${fmtM(lg.totalAvances)}`); lg.avances.forEach(av => { lines.push(`   • ${av.date_avance} — ${av.categorie} — ${fmtM(parseFloat(av.montant || 0))}`); }); lines.push(""); }
      lines.push("──────────────────────────────");
      lines.push(`   Revenus          : +${fmtM(lg.totalLoc)}`);
      if (lg.totalAchats > 0) lines.push(`   Charges          : -${fmtM(lg.totalAchats)}`);
      lines.push(`   Total brut       : ${fmtM(c.brut)}`);
      if (c.comm > 0) lines.push(`   EDEN Flat (${c.pct}%) : -${fmtM(c.comm)}`);
      if (lg.totalAvances > 0) lines.push(`   Avances          : -${fmtM(lg.totalAvances)}`);
      lines.push(`   SOLDE            : ${fmtM(c.solde)}`, "");
    });
    if (logementsArr.length > 1) {
      const net = logementsArr.reduce((s, l) => s + calcLg(l).solde, 0);
      lines.push("═══════════════════════════════", `TOTAL GLOBAL : ${fmtM(net)}`, "═══════════════════════════════", "");
    }
    lines.push("Cordialement,", "SYNCLEAN Planning");
    return lines.join("\n");
  };

  const sendEmail = async (proprio) => {
    if (!proprio.propEmail) { showToast("Ce propriétaire n'a pas d'adresse email", "error"); return; }
    const key = proprio.propKey; setSending(s => ({ ...s, [key]: true }));
    try {
      const subject = `SYNCLEAN — Décompte ${moisLabels[mois]} ${annee} — ${proprio.propName}`;
      await api.post("/email-send", { to_email: proprio.propEmail, to_name: proprio.propName, subject, body: buildEmailBody(proprio) });
      setSent(s => ({ ...s, [key]: true })); showToast(`Décompte envoyé à ${proprio.propEmail}`, "success");
    } catch (err) { showToast(`Erreur envoi : ${err.message || "erreur"}`, "error"); }
    finally { setSending(s => ({ ...s, [key]: false })); }
  };
  const sendAll = async () => { const toSend = proprioList.filter(p => p.propEmail && !sent[p.propKey]); for (const p of toSend) { await sendEmail(p); await new Promise(r => setTimeout(r, 500)); } };

  const prevMois = () => { if (mois === 0) { setMois(11); setAnnee(a => a - 1); } else setMois(m => m - 1); };
  const nextMois = () => { if (mois === 11) { setMois(0); setAnnee(a => a + 1); } else setMois(m => m + 1); };
  const nbWithEmail = proprioList.filter(p => p.propEmail).length;
  const nbSent = Object.keys(sent).length;

  return (
    <main style={{ padding: "40px", maxWidth: 1100, margin: "0 auto" }}>
      <div style={{ marginBottom: 32 }}>
        <h1 style={{ fontFamily: "'Playfair Display', serif", fontSize: 22, fontWeight: 500, color: "#1a1a1a" }}><Send size="1em" /> Décompte proprio — envoi</h1>
        <p style={{ marginTop: 6, fontSize: 13, color: "#9a9a9a" }}>Envoyer les décomptes mensuels par email à chaque propriétaire</p>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 24, background: "#fff", padding: "14px 20px", borderRadius: 12, border: "0.5px solid #e8e8e8", boxShadow: "0 1px 4px rgba(0,0,0,0.04)" }}>
        <button onClick={prevMois} style={{ background: "none", border: "0.5px solid #e8e8e8", borderRadius: 8, padding: "6px 14px", cursor: "pointer", fontSize: 16, color: "#475569" }}>◀</button>
        <div style={{ flex: 1, textAlign: "center" }}><span style={{ fontFamily: "'Playfair Display', serif", fontSize: 20, fontWeight: 500, color: "#1a1a1a" }}>{moisLabels[mois]} {annee}</span></div>
        <button onClick={nextMois} style={{ background: "none", border: "0.5px solid #e8e8e8", borderRadius: 8, padding: "6px 14px", cursor: "pointer", fontSize: 16, color: "#475569" }}>▶</button>
      </div>
      {loading ? <div style={{ textAlign: "center", padding: 60, color: "#94a3b8" }}><Spinner size={20} /> Chargement…</div>
      : proprioList.length === 0 ? <div style={{ textAlign: "center", padding: 60, background: "#fff", borderRadius: 12, border: "0.5px solid #e8e8e8", color: "#94a3b8" }}><div style={{ fontSize: 48, marginBottom: 12 }}><ClipboardList size="1em" /></div><p style={{ fontSize: 15 }}>Aucun propriétaire avec des données pour {moisLabels[mois]} {annee}</p></div>
      : (
        <>
          <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 16, gap: 12, alignItems: "center" }}>
            <span style={{ fontSize: 12, color: "#94a3b8" }}>{nbSent}/{nbWithEmail} envoyé{nbSent > 1 ? "s" : ""}</span>
            <button onClick={sendAll} disabled={nbSent >= nbWithEmail} style={{ padding: "10px 24px", borderRadius: 10, border: "none", cursor: nbSent >= nbWithEmail ? "default" : "pointer", background: nbSent >= nbWithEmail ? "#e2e8f0" : "linear-gradient(135deg, #16a34a, #15803d)", color: nbSent >= nbWithEmail ? "#94a3b8" : "#fff", fontWeight: 500, fontSize: 14, boxShadow: nbSent >= nbWithEmail ? "none" : "0 2px 8px rgba(22,163,74,0.3)" }}><Send size="1em" /> Tout envoyer ({nbWithEmail})</button>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {proprioList.map(proprio => {
              const { propName, propKey, propEmail, logementsArr } = proprio;
              const totalSolde = logementsArr.reduce((s, l) => s + calcLg(l).solde, 0);
              const totalResas = logementsArr.reduce((s, l) => s + l.resas.length, 0);
              const totalNuits = logementsArr.reduce((s, l) => s + l.totalNuits, 0);
              const totalLoc = logementsArr.reduce((s, l) => s + l.totalLoc, 0);
              const isSending = sending[propKey]; const isSent = sent[propKey]; const isPreview = previewKey === propKey;
              return (
                <div key={propKey} style={{ background: "#fff", border: `1px solid ${isSent ? "#bbf7d0" : "#e2e8f0"}`, borderRadius: 12, overflow: "hidden", boxShadow: "0 1px 4px rgba(0,0,0,0.04)" }}>
                  <div style={{ padding: "18px 24px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
                    <div style={{ flex: 1, minWidth: 200 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
                        <span style={{ fontSize: 22 }}><User size="1em" /></span>
                        <div>
                          <div style={{ fontSize: 16, fontWeight: 500, color: "#0f172a" }}>{propName}</div>
                          {propEmail ? <div style={{ fontSize: 12, color: "#3b82f6" }}><Mail size="1em" /> {propEmail}</div> : <div style={{ fontSize: 12, color: "#ef4444", fontStyle: "italic" }}><AlertTriangle size="1em" /> Aucun email renseigné</div>}
                        </div>
                      </div>
                      <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 4 }}>{logementsArr.length} logement{logementsArr.length > 1 ? "s" : ""} · {totalResas} résa{totalResas > 1 ? "s" : ""} · {totalNuits} nuit{totalNuits > 1 ? "s" : ""}</div>
                    </div>
                    <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
                      <div style={{ textAlign: "center" }}><div style={{ fontSize: 9, fontWeight: 500, color: "#64748b", textTransform: "uppercase" }}>Revenus</div><div style={{ fontSize: 14, fontWeight: 500, color: "#16a34a", fontFamily: "monospace" }}>{fmtM(totalLoc)}</div></div>
                      <div style={{ borderLeft: "2px solid #e2e8f0", paddingLeft: 14, textAlign: "center" }}><div style={{ fontSize: 9, fontWeight: 500, color: "#64748b", textTransform: "uppercase" }}>Solde</div><div style={{ fontSize: 18, fontWeight: 600, color: totalSolde >= 0 ? "#16a34a" : "#dc2626", fontFamily: "monospace" }}>{fmtM(totalSolde)}</div></div>
                    </div>
                    <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                      <button onClick={() => setPreviewKey(isPreview ? null : propKey)} style={{ padding: "8px 16px", borderRadius: 8, border: "0.5px solid #e8e8e8", background: isPreview ? "#f1f5f9" : "#fff", cursor: "pointer", fontSize: 12, fontWeight: 600, color: "#475569" }}>{isPreview ? "Masquer" : "Aperçu"}</button>
                      {isSent ? <span style={{ padding: "8px 16px", borderRadius: 8, background: "#ECFDF5", color: "#059669", fontWeight: 500, fontSize: 12, border: "1px solid #bbf7d0", display: "flex", alignItems: "center", gap: 6 }}><CheckCircle2 size="1em" /> Envoyé</span>
                      : <button onClick={() => sendEmail(proprio)} disabled={isSending || !propEmail} style={{ padding: "8px 16px", borderRadius: 8, border: "none", cursor: !propEmail || isSending ? "default" : "pointer", background: !propEmail ? "#f1f5f9" : isSending ? "#fef3c7" : "#5B5FE9", color: !propEmail ? "#94a3b8" : isSending ? "#3730A3" : "#fff", fontWeight: 500, fontSize: 12 }}>{isSending ? "Envoi…" : !propEmail ? "Pas d'email" : "Envoyer"}</button>}
                    </div>
                  </div>
                  <div style={{ padding: "0 24px 12px", display: "flex", flexWrap: "wrap", gap: 8 }}>
                    {logementsArr.map(lg => {
                      const c = calcLg(lg);
                      return (
                        <div key={lg.cal.id} style={{ background: "#f8fafc", border: "0.5px solid #e8e8e8", borderRadius: 8, padding: "8px 14px", fontSize: 11 }}>
                          <span style={{ fontWeight: 500, color: "#0f172a" }}><Home size="1em" /> {lg.cal.name}</span>
                          <span style={{ color: "#64748b", marginLeft: 8 }}>{lg.resas.length} résa · {fmtM(lg.totalLoc)}</span>
                          {c.pct > 0 && <span style={{ color: "#7c3aed", marginLeft: 6 }}>EDEN {c.pct}%</span>}
                          <span style={{ fontWeight: 500, color: c.solde >= 0 ? "#16a34a" : "#dc2626", marginLeft: 8 }}>= {fmtM(c.solde)}</span>
                        </div>
                      );
                    })}
                  </div>
                  {isPreview && (
                    <div style={{ borderTop: "1px solid #e2e8f0", padding: "20px 24px", background: "#fefce8" }}>
                      <div style={{ fontSize: 12, fontWeight: 500, color: "#3730A3", marginBottom: 8 }}><Mail size="1em" /> Aperçu du mail :</div>
                      <div style={{ fontSize: 11, fontWeight: 600, color: "#64748b", marginBottom: 4 }}>Objet : SYNCLEAN — Décompte {moisLabels[mois]} {annee} — {propName}</div>
                      <div style={{ fontSize: 11, fontWeight: 600, color: "#64748b", marginBottom: 10 }}>À : {propEmail || "(pas d'email)"}</div>
                      <pre style={{ background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 10, padding: 16, fontSize: 11, lineHeight: 1.6, fontFamily: "monospace", color: "#1e293b", whiteSpace: "pre-wrap", wordBreak: "break-word", maxHeight: 400, overflowY: "auto" }}>{buildEmailBody(proprio)}</pre>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </main>
  );
}
// ─── Facturation Femme de Ménage ──────────────────────────────────────────────

function FacturationFemmeView({ staffList, staffName, calendars, showToast }) {
  const isMobile = useIsMobile();
  const now = new Date();
  const [mois, setMois] = useState(now.getMonth());
  const [annee, setAnnee] = useState(now.getFullYear());
  const [entries, setEntries] = useState([]);
  const [achats, setAchats] = useState([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [factureModal, setFactureModal] = useState(false);
  const [pdfUrl, setPdfUrl] = useState(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [subView, setSubView] = useState("generer"); // "generer" | "historique"
  const [factures, setFactures] = useState([]);
  const [facturesLoading, setFacturesLoading] = useState(false);
  const [histoPdf, setHistoPdf] = useState(null); // { url, name }

  const moisLabels = ["Janvier","Février","Mars","Avril","Mai","Juin","Juillet","Août","Septembre","Octobre","Novembre","Décembre"];

  const staffInfo = (() => {
    const obj = (staffList || []).find(f => (typeof f === "string" ? f : f.name) === staffName);
    return obj && typeof obj !== "string" ? obj : null;
  })();
  const tarifHoraire = parseFloat(staffInfo?.tarifHoraire) || 0;
  const staffEmail   = staffInfo?.email || "";

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const [e, a] = await Promise.all([
          api.get(`/cleaning-entries?staff_name=${encodeURIComponent(staffName)}`),
          api.get(`/achats?staff_name=${encodeURIComponent(staffName)}`),
        ]);
        setEntries(e); setAchats(a);
      } catch { setEntries([]); setAchats([]); }
      finally { setLoading(false); }
    };
    load();
  }, [staffName]);

  // Filtrer par mois
  const inMonth = (dateStr) => {
    if (!dateStr) return false;
    const d = new Date(dateStr + "T12:00:00");
    return d.getMonth() === mois && d.getFullYear() === annee;
  };

  const entriesDuMois = entries.filter(e => inMonth(e.cleaning_date));
  const achatsDuMois = achats.filter(a => inMonth(a.date_achat));

  // Grouper ménages par appartement (calendar_id)
  const parAppart = {};
  entriesDuMois.forEach(e => {
    const key = e.logement_name || `Logement #${e.reservation_id}`;
    if (!parAppart[key]) parAppart[key] = { entries: [], achats: [], totalMin: 0 };
    parAppart[key].entries.push(e);
    parAppart[key].totalMin += (e.duration_minutes || 0);
  });

  // Grouper achats par logement (exclure annulés)
  achatsDuMois.filter(a => !a.cancelled).forEach(a => {
    const cal = calendars.find(c => c.id === a.calendar_id);
    const key = cal?.name || `Logement #${a.calendar_id}`;
    if (!parAppart[key]) parAppart[key] = { entries: [], achats: [], totalMin: 0 };
    parAppart[key].achats.push(a);
  });

  const totalMinutes = entriesDuMois.reduce((s, e) => s + (e.duration_minutes || 0), 0);
  const totalMenage = tarifHoraire > 0 ? (totalMinutes / 60) * tarifHoraire : 0;
  const totalAchats = achatsDuMois.filter(a => !a.cancelled).reduce((s, a) => s + (parseFloat(a.montant) || 0), 0);
  const totalGeneral = totalMenage + totalAchats;

  const fmtDuration = (m) => {
    if (!m) return "0h";
    const h = Math.floor(m / 60);
    const mn = m % 60;
    return h > 0 ? `${h}h${mn > 0 ? String(mn).padStart(2, "0") : ""}` : `${mn}min`;
  };

  const fmtDate = (d) => d ? new Date(d + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) : "—";

  // Navigation mois
  const prevMois = () => { if (mois === 0) { setMois(11); setAnnee(a => a - 1); } else setMois(m => m - 1); };
  const nextMois = () => { if (mois === 11) { setMois(0); setAnnee(a => a + 1); } else setMois(m => m + 1); };

  const factureNum = `FA_${staffName.replace(/\s/g, "_")}_${annee}${String(mois + 1).padStart(2, "0")}`;
  const pdfApiUrl = `${API}/facture/${encodeURIComponent(staffName)}/${annee}/${mois + 1}`;

  const openFacture = async () => {
    setFactureModal(true);
    setPdfLoading(true);
    setPdfUrl(null);
    try {
      const res = await fetch(pdfApiUrl, { headers: authHeaders() });
      if (!res.ok) throw new Error("Erreur génération PDF");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      setPdfUrl(url);
    } catch (e) { showToast("Erreur : " + e.message, "error"); }
    finally { setPdfLoading(false); }
  };

  const closeFacture = () => {
    setFactureModal(false);
    if (pdfUrl) { URL.revokeObjectURL(pdfUrl); setPdfUrl(null); }
  };

  const downloadPdf = () => {
    if (!pdfUrl) return;
    const a = document.createElement("a");
    a.href = pdfUrl;
    a.download = `${factureNum}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast("PDF téléchargé", "success");
  };

  const savePdf = async () => {
    setSaving(true);
    try {
      const res = await fetch(pdfApiUrl, { headers: authHeaders() });
      if (!res.ok) throw new Error("Erreur sauvegarde");
      await res.blob(); // Le backend sauvegarde automatiquement sur disque
      showToast(`Facture ${factureNum} sauvegardée sur le serveur `, "success");
    } catch (e) { showToast("Erreur : " + e.message, "error"); }
    finally { setSaving(false); }
  };

  const envoyerFacture = async () => {
    if (!staffEmail) {
      showToast("Aucun email renseigné pour " + staffName + " — configurez-le dans Administration", "error");
      return;
    }
    setGenerating(true);
    try {
      const res = await fetch(`${API}/facture/${encodeURIComponent(staffName)}/${annee}/${mois + 1}/send`, {
        method: "POST",
        headers: authHeaders(),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Erreur envoi");
      }
      const data = await res.json();
      showToast(`Facture ${data.facture_num} envoyée à ${data.email} avec PDF `, "success");
      setFactureModal(false);
    } catch (e) {
      showToast("Erreur envoi : " + e.message, "error");
    } finally {
      setGenerating(false);
    }
  };

  const loadFactures = async () => {
    setFacturesLoading(true);
    try {
      const data = await api.get(`/factures?staff_name=${encodeURIComponent(staffName)}`);
      setFactures(data || []);
    } catch { setFactures([]); }
    finally { setFacturesLoading(false); }
  };

  useEffect(() => {
    if (subView === "historique") loadFactures();
  }, [subView]);

  const lbl = { fontSize: 11, fontWeight: 500, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.07em", marginBottom: 4 };

  return (
    <main style={{ padding: isMobile ? "20px 16px" : "32px 36px", maxWidth: 900, margin: "0 auto" }}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 16, flexWrap: "wrap", gap: 16 }}>
        <div>
          <h1 style={{ fontFamily: "'Playfair Display', serif", fontSize: isMobile ? 18 : 22, fontWeight: 500, color: "#1a1a1a" }}><Euro size="1em" /> Ma facturation</h1>
          <p style={{ marginTop: 6, fontSize: 13, color: "#9a9a9a" }}>Décompte mensuel — {staffName}</p>
        </div>
      </div>

      {/* Sous-menu */}
      <div style={{ display: "flex", gap: 8, marginBottom: isMobile ? 20 : 28, background: "#f8fafc", padding: "6px", borderRadius: 10, border: "0.5px solid #e8e8e8" }}>
        {[["generer", "Générer une facture"], ["historique", "Historique des factures"]].map(([key, label]) => (
          <button key={key} onClick={() => setSubView(key)}
            style={{
              flex: 1, padding: "10px 16px", borderRadius: 8, border: "none", cursor: "pointer",
              background: subView === key ? "#5B5FE9" : "transparent",
              color: subView === key ? "#fff" : "#64748b",
              fontWeight: subView === key ? 600 : 500,
              fontSize: 13, transition: "all 0.15s",
            }}>
            {label}
          </button>
        ))}
      </div>

      {subView === "generer" ? (
      <>
      {/* Navigation mois */}
      <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 10 : 16, marginBottom: isMobile ? 20 : 28, background: "#fff", padding: isMobile ? "10px 14px" : "14px 20px", borderRadius: 12, border: "0.5px solid #e8e8e8", boxShadow: "0 1px 4px rgba(0,0,0,0.04)" }}>
        <button onClick={prevMois} style={{ background: "none", border: "0.5px solid #e8e8e8", borderRadius: 8, padding: "6px 14px", cursor: "pointer", fontSize: 16, color: "#475569" }}>◀</button>
        <div style={{ flex: 1, textAlign: "center" }}>
          <span style={{ fontFamily: "'Playfair Display', serif", fontSize: isMobile ? 16 : 20, fontWeight: 500, color: "#1a1a1a" }}>
            {moisLabels[mois]} {annee}
          </span>
        </div>
        <button onClick={nextMois} style={{ background: "none", border: "0.5px solid #e8e8e8", borderRadius: 8, padding: "6px 14px", cursor: "pointer", fontSize: 16, color: "#475569" }}>▶</button>
      </div>

      {loading ? (
        <div style={{ textAlign: "center", padding: 60, color: "#94a3b8" }}><Spinner size={20} /> Chargement…</div>
      ) : (
        <>
          {/* Résumé du mois */}
          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "repeat(2, 1fr)" : "repeat(4, 1fr)", gap: isMobile ? 10 : 14, marginBottom: isMobile ? 20 : 28 }}>
            {[
              ["Interventions", entriesDuMois.length, "#7c3aed"],
              ["Durée totale", fmtDuration(totalMinutes), "#0891b2"],
              ["Ménages", `${totalMenage.toFixed(2).replace(".",",")} €`, "#16a34a"],
              ["Achats", `${totalAchats.toFixed(2).replace(".",",")} €`, "#5B5FE9"],
            ].map(([label, val, color]) => (
              <div key={label} style={{ background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, padding: isMobile ? "12px 10px" : "16px 20px", textAlign: "center", boxShadow: "0 1px 4px rgba(0,0,0,0.04)" }}>
                <div style={{ fontSize: isMobile ? 18 : 22, fontWeight: 500, color, fontFamily: "monospace" }}>{val}</div>
                <div style={{ fontSize: isMobile ? 10 : 11, color: "#94a3b8", marginTop: 4, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em" }}>{label}</div>
              </div>
            ))}
          </div>

          {/* Détail par appartement */}
          {Object.keys(parAppart).length === 0 ? (
            <div style={{ textAlign: "center", padding: 60, background: "#fff", borderRadius: 12, border: "0.5px solid #e8e8e8", color: "#94a3b8" }}>
              <div style={{ fontSize: 48, marginBottom: 12 }}><ClipboardList size="1em" /></div>
              <p style={{ fontSize: 15 }}>Aucune intervention ni achat pour {moisLabels[mois]} {annee}</p>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 20, marginBottom: 28 }}>
              {Object.entries(parAppart).map(([logement, data]) => {
                const menageMontant = tarifHoraire > 0 ? (data.totalMin / 60) * tarifHoraire : 0;
                const achatMontant = data.achats.filter(a => !a.cancelled).reduce((s, a) => s + (parseFloat(a.montant) || 0), 0);
                return (
                  <div key={logement} style={{ background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, overflow: "hidden", boxShadow: "none" }}>
                    {/* Header logement */}
                    <div style={{ padding: isMobile ? "12px 14px" : "14px 20px", borderBottom: "1px solid #f1f5f9", display: "flex", alignItems: isMobile ? "flex-start" : "center", justifyContent: "space-between", background: "linear-gradient(135deg, #faf5ff, #f5f3ff)", flexDirection: isMobile ? "column" : "row", gap: isMobile ? 8 : 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <span style={{ fontSize: 18 }}><Home size="1em" /></span>
                        <span style={{ fontSize: isMobile ? 13 : 15, fontWeight: 500, color: "#0f172a" }}>{logement}</span>
                      </div>
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                        {data.entries.length > 0 && (
                          <span style={{ fontSize: 11, fontWeight: 600, color: "#16a34a", background: "#f0fdf4", padding: "3px 10px", borderRadius: 20 }}>
                            {data.entries.length} ménage{data.entries.length > 1 ? "s" : ""} · {fmtDuration(data.totalMin)}
                            {menageMontant > 0 && ` · ${menageMontant.toFixed(2).replace(".",",")} €`}
                          </span>
                        )}
                        {data.achats.filter(a => !a.cancelled).length > 0 && (
                          <span style={{ fontSize: 11, fontWeight: 600, color: "#5B5FE9", background: "#EEF2FF", padding: "3px 10px", borderRadius: 20 }}>
                            {data.achats.filter(a => !a.cancelled).length} achat{data.achats.length > 1 ? "s" : ""} · {achatMontant.toFixed(2).replace(".",",")} €
                          </span>
                        )}
                      </div>
                    </div>

                    <div style={{ padding: "0" }}>
                      {/* Lignes ménages */}
                      {data.entries.length > 0 && (
                        <table style={{ width: "100%", borderCollapse: "collapse" }}>
                          <thead>
                            <tr style={{ background: "#f8fafc" }}>
                              {["Date", "Arrivée", "Départ", "Durée", tarifHoraire > 0 ? "Montant" : null].filter(Boolean).map(h => (
                                <th key={h} style={{ padding: "8px 16px", textAlign: h === "Montant" ? "right" : "left", fontSize: 10, fontWeight: 500, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.07em" }}>{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {data.entries.map((e, i) => (
                              <tr key={e.id} style={{ borderBottom: i < data.entries.length - 1 ? "1px solid #f1f5f9" : "none" }}>
                                <td style={{ padding: "10px 16px", fontFamily: "monospace", fontSize: 12, fontWeight: 600, color: "#1e293b" }}>{fmtDate(e.cleaning_date)}</td>
                                <td style={{ padding: "10px 16px", fontFamily: "monospace", fontSize: 12, color: "#475569" }}>{e.start_time || "—"}</td>
                                <td style={{ padding: "10px 16px", fontFamily: "monospace", fontSize: 12, color: "#475569" }}>{e.end_time || "—"}</td>
                                <td style={{ padding: "10px 16px" }}>
                                  <span style={{ background: "#ECFDF5", color: "#059669", fontFamily: "monospace", fontSize: 12, fontWeight: 500, padding: "2px 8px", borderRadius: 12 }}>{fmtDuration(e.duration_minutes)}</span>
                                </td>
                                {tarifHoraire > 0 && (
                                  <td style={{ padding: "10px 16px", textAlign: "right", fontFamily: "monospace", fontSize: 12, fontWeight: 500, color: "#16a34a" }}>
                                    {((e.duration_minutes || 0) / 60 * tarifHoraire).toFixed(2).replace(".",",")} €
                                  </td>
                                )}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}

                      {/* Lignes achats */}
                      {data.achats.filter(a => !a.cancelled).length > 0 && (
                        <>
                          {data.entries.length > 0 && <div style={{ borderTop: "2px dashed #e2e8f0" }} />}
                          <table style={{ width: "100%", borderCollapse: "collapse" }}>
                            <thead>
                              <tr style={{ background: "#fffbeb" }}>
                                {["Date", "Catégorie", "", "Montant"].map((h, i) => (
                                  <th key={i} style={{ padding: "8px 16px", textAlign: h === "Montant" ? "right" : "left", fontSize: 10, fontWeight: 500, color: "#3730A3", textTransform: "uppercase", letterSpacing: "0.07em" }}>{h}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {data.achats.filter(a => !a.cancelled).map((a, i) => (
                                <tr key={a.id} style={{ borderBottom: i < data.achats.length - 1 ? "1px solid #fef3c7" : "none" }}>
                                  <td style={{ padding: "10px 16px", fontFamily: "monospace", fontSize: 12, fontWeight: 600, color: "#1e293b" }}>{fmtDate(a.date_achat)}</td>
                                  <td style={{ padding: "10px 16px", fontSize: 12, color: "#78350f" }}>{a.description}</td>
                                  <td />
                                  <td style={{ padding: "10px 16px", textAlign: "right", fontFamily: "monospace", fontSize: 12, fontWeight: 500, color: "#5B5FE9" }}>
                                    {parseFloat(a.montant || 0).toFixed(2).replace(".",",")} €
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Total général + bouton facture */}
          <div style={{ background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, overflow: "hidden", boxShadow: "0 1px 4px rgba(0,0,0,0.04)" }}>
            {/* Bandeau total */}
            <div style={{ background: "linear-gradient(135deg, #1e293b, #0f172a)", padding: isMobile ? "16px" : "20px 24px" }}>
              <div style={{ fontSize: 11, fontWeight: 500, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 8 }}>
                Total {moisLabels[mois]} {annee}
              </div>
              <div style={{ fontSize: isMobile ? 28 : 32, fontWeight: 600, color: "#fff", fontFamily: "monospace", marginBottom: 12 }}>
                {totalGeneral.toFixed(2).replace(".",",")} €
              </div>
              {/* Détail lignes séparées */}
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "rgba(255,255,255,0.08)", borderRadius: 8, padding: "8px 12px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 14 }}><Sparkles size="1em" /></span>
                    <span style={{ fontSize: 12, color: "#cbd5e1" }}>Ménages · {fmtDuration(totalMinutes)}</span>
                  </div>
                  <span style={{ fontSize: 13, fontWeight: 600, color: "#4ade80", fontFamily: "monospace" }}>
                    {totalMenage.toFixed(2).replace(".",",")} €
                  </span>
                </div>
                {totalAchats > 0 && (
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "rgba(255,255,255,0.08)", borderRadius: 8, padding: "8px 12px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ fontSize: 14 }}><ShoppingCart size="1em" /></span>
                      <span style={{ fontSize: 12, color: "#cbd5e1" }}>Achats</span>
                    </div>
                    <span style={{ fontSize: 13, fontWeight: 600, color: "#fbbf24", fontFamily: "monospace" }}>
                      {totalAchats.toFixed(2).replace(".",",")} €
                    </span>
                  </div>
                )}
              </div>
            </div>
            {/* Bouton facture */}
            <div style={{ padding: isMobile ? "12px" : "16px 24px" }}>
              <button
                onClick={openFacture}
                disabled={entriesDuMois.length === 0 && achatsDuMois.length === 0}
                style={{
                  width: "100%", padding: "14px 24px", borderRadius: 10, border: "none", cursor: "pointer",
                  background: "#5B5FE9",
                  color: "#fff", fontWeight: 600, fontSize: 14,
                  display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
                  boxShadow: "0 4px 14px rgba(184,92,42,0.2)",
                  opacity: (entriesDuMois.length === 0 && achatsDuMois.length === 0) ? 0.5 : 1,
                }}
              >
                <FileText size="1em" /> Voir ma facture
              </button>
            </div>
          </div>

          {/* ── Modale Facture ── */}
          {factureModal && (
            <div onClick={closeFacture} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)", zIndex: 2000, display: "flex", alignItems: isMobile ? "flex-end" : "center", justifyContent: "center", padding: isMobile ? 0 : 20 }}>
              <div onClick={e => e.stopPropagation()} style={{ background: "#fff", borderRadius: isMobile ? "16px 16px 0 0" : 12, maxWidth: 800, width: "100%", height: isMobile ? "92vh" : "85vh", overflow: "hidden", display: "flex", flexDirection: "column", boxShadow: "0 2px 16px rgba(0,0,0,0.08)" }}>

                {/* Header */}
                <div style={{ padding: "14px 20px", background: "#5B5FE9", display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0 }}>
                  <div>
                    <h3 style={{ fontSize: 16, fontWeight: 500, color: "#fff" }}><FileText size="1em" /> Facture — {staffName}</h3>
                    <p style={{ fontSize: 11, color: "#FFB99F", marginTop: 2, fontFamily: "monospace" }}>N° {factureNum} · <span style={{ textTransform: "capitalize" }}>{moisLabels[mois]} {annee}</span></p>
                  </div>
                  <button onClick={closeFacture} style={{ background: "rgba(255,255,255,0.2)", border: "none", borderRadius: 8, cursor: "pointer", width: 36, height: 36, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18, color: "#fff", flexShrink: 0 }}><X size="1em" /></button>
                </div>

                {/* Boutons d'action */}
                <div style={{ padding: "10px 20px", background: "#f8fafc", borderBottom: "1px solid #e2e8f0", display: "flex", gap: 8, flexWrap: "wrap", flexShrink: 0 }}>
                  <button onClick={savePdf} disabled={saving || pdfLoading}
                    style={{ padding: "8px 16px", borderRadius: 8, border: "1px solid #bbf7d0", background: "#f0fdf4", color: "#16a34a", fontWeight: 600, fontSize: 12, cursor: saving ? "not-allowed" : "pointer", display: "flex", alignItems: "center", gap: 6, opacity: saving ? 0.6 : 1 }}>
                    {saving ? "Sauvegarde…" : "Sauvegarder"}
                  </button>
                  <button onClick={downloadPdf} disabled={!pdfUrl}
                    style={{ padding: "8px 16px", borderRadius: 8, border: "1px solid #e2e8f0", background: "#fff", color: "#475569", fontWeight: 600, fontSize: 12, cursor: pdfUrl ? "pointer" : "not-allowed", display: "flex", alignItems: "center", gap: 6, opacity: pdfUrl ? 1 : 0.5 }}>
                    <svg viewBox="0 0 24 24" width="13" height="13" fill="none"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
                    Télécharger
                  </button>
                  <button onClick={envoyerFacture} disabled={generating || !staffEmail}
                    style={{ padding: "8px 16px", borderRadius: 8, border: "1px solid #bfdbfe", background: "#eff6ff", color: "#2563eb", fontWeight: 600, fontSize: 12, cursor: (generating || !staffEmail) ? "not-allowed" : "pointer", display: "flex", alignItems: "center", gap: 6, opacity: (generating || !staffEmail) ? 0.5 : 1 }}>
                    {generating ? <><Spinner size={12} color="#2563eb" /> Envoi…</> : ` Envoyer${staffEmail ? " → " + staffEmail : ""}`}
                  </button>
                </div>

                {/* PDF Viewer */}
                <div style={{ flex: 1, overflow: "hidden", background: "#e2e8f0" }}>
                  {pdfLoading ? (
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", color: "#64748b", flexDirection: "column", gap: 12 }}>
                      <Spinner size={24} color="#5B5FE9" />
                      <p style={{ fontSize: 14 }}>Génération du PDF…</p>
                    </div>
                  ) : pdfUrl ? (
                    <iframe
                      src={pdfUrl}
                      style={{ width: "100%", height: "100%", border: "none" }}
                      title="Aperçu facture"
                    />
                  ) : (
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", color: "#94a3b8" }}>
                      <p>Erreur de chargement du PDF</p>
                    </div>
                  )}
                </div>

              </div>
            </div>
          )}
        </>
      )}
      </>) : (
        <div>
          {facturesLoading ? (
            <div style={{ textAlign: "center", padding: 60, color: "#94a3b8" }}><Spinner size={20} /> Chargement…</div>
          ) : factures.length === 0 ? (
            <div style={{ textAlign: "center", padding: 60, background: "#fff", borderRadius: 12, border: "0.5px solid #e8e8e8", color: "#94a3b8" }}>
              <div style={{ fontSize: 48, marginBottom: 12 }}><FolderOpen size="1em" /></div>
              <p style={{ fontSize: 15 }}>Aucune facture générée pour le moment</p>
              <p style={{ fontSize: 12, marginTop: 8 }}>Générez votre première facture depuis l'onglet "Générer une facture"</p>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {factures.map(f => {
                // Parse date: YYYY-MM-DD or YYYY-MM (6 chars after prefix)
                const dateParts = (f.date || "").split("-");
                let dateLabel = "—";
                if (dateParts.length === 3 && dateParts[2] !== "un") {
                  dateLabel = new Date(f.date + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
                } else if (dateParts.length >= 2) {
                  const moisNames = ["Janvier","Février","Mars","Avril","Mai","Juin","Juillet","Août","Septembre","Octobre","Novembre","Décembre"];
                  const mi = parseInt(dateParts[1]) - 1;
                  dateLabel = (mi >= 0 && mi < 12 ? moisNames[mi] : "") + " " + dateParts[0];
                }
                return (
                <div key={f.filename} style={{ background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, padding: "16px 20px", display: "flex", alignItems: "center", justifyContent: "space-between", boxShadow: "0 1px 4px rgba(0,0,0,0.04)" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                    <div style={{ width: 42, height: 42, borderRadius: 10, background: "linear-gradient(135deg, #EEF2FF, #fef3c7)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20, flexShrink: 0 }}><FileText size="1em" /></div>
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 600, color: "#0f172a", fontFamily: "monospace" }}>{f.facture_num}</div>
                      <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
                        {dateLabel}
                        {f.size > 0 && <span style={{ marginLeft: 10, color: "#94a3b8" }}>{(f.size / 1024).toFixed(0)} Ko</span>}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                    <button onClick={async () => {
                      try {
                        const res = await fetch(`${API}/factures/${encodeURIComponent(f.filename)}`, { headers: authHeaders() });
                        if (!res.ok) throw new Error("Erreur");
                        const blob = await res.blob();
                        const url = URL.createObjectURL(blob);
                        setHistoPdf({ url, name: f.facture_num });
                      } catch (e) { showToast("Erreur : " + e.message, "error"); }
                    }}
                      style={{ padding: "8px 14px", borderRadius: 8, border: "1px solid #bfdbfe", background: "#eff6ff", color: "#2563eb", fontWeight: 600, fontSize: 12, cursor: "pointer", display: "flex", alignItems: "center", gap: 5 }}>
                      <svg viewBox="0 0 24 24" width="13" height="13" fill="none"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" stroke="currentColor" strokeWidth="1.8"/><circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.8"/></svg>
                      Voir
                    </button>
                    <button onClick={async () => {
                      try {
                        const res = await fetch(`${API}/factures/${encodeURIComponent(f.filename)}`, { headers: authHeaders() });
                        if (!res.ok) throw new Error("Erreur");
                        const blob = await res.blob();
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement("a");
                        a.href = url; a.download = f.filename;
                        document.body.appendChild(a); a.click(); a.remove();
                        URL.revokeObjectURL(url);
                      } catch (e) { showToast("Erreur : " + e.message, "error"); }
                    }}
                      style={{ padding: "8px 14px", borderRadius: 8, border: "1px solid #e2e8f0", background: "#f8fafc", color: "#475569", fontWeight: 600, fontSize: 12, cursor: "pointer", display: "flex", alignItems: "center", gap: 5 }}>
                      <svg viewBox="0 0 24 24" width="13" height="13" fill="none"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
                      Télécharger
                    </button>
                  </div>
                </div>
                );
              })}
            </div>
          )}

          {/* Modale visualisation PDF historique */}
          {histoPdf && (
            <div onClick={() => { URL.revokeObjectURL(histoPdf.url); setHistoPdf(null); }} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)", zIndex: 2000, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
              <div onClick={e => e.stopPropagation()} style={{ background: "#fff", borderRadius: 12, maxWidth: 800, width: "100%", height: "85vh", overflow: "hidden", display: "flex", flexDirection: "column" }}>
                <div style={{ padding: "14px 20px", background: "#1e293b", display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 500, color: "#fff", fontFamily: "monospace" }}><FileText size="1em" /> {histoPdf.name}</div>
                  <button onClick={() => { URL.revokeObjectURL(histoPdf.url); setHistoPdf(null); }} style={{ background: "rgba(255,255,255,0.15)", border: "none", borderRadius: 8, cursor: "pointer", width: 32, height: 32, fontSize: 16, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}><X size="1em" /></button>
                </div>
                <iframe src={histoPdf.url} style={{ flex: 1, width: "100%", border: "none" }} title="Facture PDF" />
              </div>
            </div>
          )}
        </div>
      )}
    </main>
  );
}


// ─── Factures ménages (admin) ─────────────────────────────────────────────────

function FacturesMenageAdminView({ showToast, staffList }) {
  const [factures, setFactures] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterStaff, setFilterStaff] = useState("all");
  const [histoPdf, setHistoPdf] = useState(null);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const data = await api.get("/factures");
        setFactures(data || []);
      } catch { setFactures([]); }
      finally { setLoading(false); }
    };
    load();
  }, []);

  const staffNames = [...new Set(factures.map(f => {
    const parts = f.facture_num.replace("FA_", "").split("_");
    parts.pop(); // remove date
    return parts.join("_").replace(/_/g, " ");
  }))].sort();

  const filtered = filterStaff === "all" ? factures : factures.filter(f => {
    const parts = f.facture_num.replace("FA_", "").split("_");
    parts.pop();
    return parts.join("_").replace(/_/g, " ") === filterStaff;
  });

  const moisNames = ["Janvier","Février","Mars","Avril","Mai","Juin","Juillet","Août","Septembre","Octobre","Novembre","Décembre"];
  const fmtDate = (d) => {
    if (!d) return "—";
    const parts = d.split("-");
    if (parts.length === 3) return new Date(d + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
    if (parts.length === 2) { const mi = parseInt(parts[1]) - 1; return (mi >= 0 && mi < 12 ? moisNames[mi] : "") + " " + parts[0]; }
    return d;
  };

  const getStaffName = (f) => {
    const parts = f.facture_num.replace("FA_", "").split("_");
    parts.pop();
    return parts.join("_").replace(/_/g, " ");
  };

  return (
    <main style={{ padding: "32px 36px", maxWidth: 1000, margin: "0 auto" }}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 24 }}>
        <div>
          <h1 style={{ fontFamily: "'Playfair Display', serif", fontSize: 22, fontWeight: 500, color: "#1a1a1a" }}><Receipt size="1em" /> Factures ménages</h1>
          <p style={{ marginTop: 6, fontSize: 13, color: "#9a9a9a" }}>Historique de toutes les factures générées</p>
        </div>
        <select value={filterStaff} onChange={e => setFilterStaff(e.target.value)}
          style={{ padding: "8px 14px", borderRadius: 8, border: "0.5px solid #e8e8e8", background: "#f8fafc", fontSize: 13, color: "#1e293b", cursor: "pointer" }}>
          <option value="all">Toutes les intervenantes</option>
          {staffNames.map(n => <option key={n} value={n}>{n}</option>)}
        </select>
      </div>

      {loading ? (
        <div style={{ textAlign: "center", padding: 60, color: "#94a3b8" }}><Spinner size={20} /> Chargement…</div>
      ) : filtered.length === 0 ? (
        <div style={{ textAlign: "center", padding: 60, background: "#fff", borderRadius: 12, border: "0.5px solid #e8e8e8", color: "#94a3b8" }}>
          <div style={{ fontSize: 48, marginBottom: 12 }}><Receipt size="1em" /></div>
          <p style={{ fontSize: 15 }}>Aucune facture générée</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {filtered.map(f => (
            <div key={f.filename} style={{ background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, padding: "16px 20px", display: "flex", alignItems: "center", justifyContent: "space-between", boxShadow: "0 1px 4px rgba(0,0,0,0.04)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                <div style={{ width: 42, height: 42, borderRadius: 10, background: "linear-gradient(135deg, #EEF2FF, #fef3c7)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20, flexShrink: 0 }}><FileText size="1em" /></div>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: "#0f172a", fontFamily: "monospace" }}>{f.facture_num}</div>
                  <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
                    <span style={{ background: "#f0fdf4", color: "#16a34a", padding: "1px 8px", borderRadius: 10, fontSize: 11, fontWeight: 500, marginRight: 8 }}>{getStaffName(f)}</span>
                    {fmtDate(f.date)}
                    {f.size > 0 && <span style={{ marginLeft: 10, color: "#94a3b8" }}>{(f.size / 1024).toFixed(0)} Ko</span>}
                  </div>
                </div>
              </div>
              <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                <button onClick={async () => {
                  try {
                    const res = await fetch(`${API}/factures/${encodeURIComponent(f.filename)}`, { headers: authHeaders() });
                    if (!res.ok) throw new Error("Erreur");
                    const blob = await res.blob();
                    setHistoPdf({ url: URL.createObjectURL(blob), name: f.facture_num });
                  } catch (e) { showToast("Erreur : " + e.message, "error"); }
                }}
                  style={{ padding: "8px 14px", borderRadius: 8, border: "1px solid #bfdbfe", background: "#eff6ff", color: "#2563eb", fontWeight: 600, fontSize: 12, cursor: "pointer", display: "flex", alignItems: "center", gap: 5 }}>
                  <svg viewBox="0 0 24 24" width="13" height="13" fill="none"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" stroke="currentColor" strokeWidth="1.8"/><circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.8"/></svg>
                  Voir
                </button>
                <button onClick={async () => {
                  try {
                    const res = await fetch(`${API}/factures/${encodeURIComponent(f.filename)}`, { headers: authHeaders() });
                    if (!res.ok) throw new Error("Erreur");
                    const blob = await res.blob();
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a"); a.href = url; a.download = f.filename;
                    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
                  } catch (e) { showToast("Erreur : " + e.message, "error"); }
                }}
                  style={{ padding: "8px 14px", borderRadius: 8, border: "1px solid #e2e8f0", background: "#f8fafc", color: "#475569", fontWeight: 600, fontSize: 12, cursor: "pointer", display: "flex", alignItems: "center", gap: 5 }}>
                  <svg viewBox="0 0 24 24" width="13" height="13" fill="none"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
                  Télécharger
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {histoPdf && (
        <div onClick={() => { URL.revokeObjectURL(histoPdf.url); setHistoPdf(null); }} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)", zIndex: 2000, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div onClick={e => e.stopPropagation()} style={{ background: "#fff", borderRadius: 12, maxWidth: 800, width: "100%", height: "85vh", overflow: "hidden", display: "flex", flexDirection: "column" }}>
            <div style={{ padding: "14px 20px", background: "#1e293b", display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 500, color: "#fff", fontFamily: "monospace" }}><FileText size="1em" /> {histoPdf.name}</div>
              <button onClick={() => { URL.revokeObjectURL(histoPdf.url); setHistoPdf(null); }} style={{ background: "rgba(255,255,255,0.15)", border: "none", borderRadius: 8, cursor: "pointer", width: 32, height: 32, fontSize: 16, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}><X size="1em" /></button>
            </div>
            <iframe src={histoPdf.url} style={{ flex: 1, width: "100%", border: "none" }} title="Facture PDF" />
          </div>
        </div>
      )}
    </main>
  );
}


// ─── Pré-facturation ménage ───────────────────────────────────────────────────

function PreFacturationView({ staffList, calendars = [] }) {
  const now = new Date();
  const [mois, setMois] = useState(now.getMonth());       // 0-11
  const [annee, setAnnee] = useState(now.getFullYear());
  const [entries, setEntries] = useState([]);
  const [achats, setAchats]   = useState([]);
  const [loading, setLoading] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  // Femmes de ménage avec leurs infos complètes
  const femmes = (staffList || []).map(f => typeof f === "string" ? { name: f, email: "", tarifHoraire: "" } : f);

  const moisLabels = ["Janvier","Février","Mars","Avril","Mai","Juin","Juillet","Août","Septembre","Octobre","Novembre","Décembre"];

  const loadEntries = async () => {
    setLoading(true);
    try {
      const [entriesData, achatsData] = await Promise.all([
        api.get("/cleaning-entries"),
        api.get("/achats"),
      ]);
      setEntries(entriesData);
      setAchats(achatsData);
    } catch { setEntries([]); setAchats([]); }
    finally { setLoading(false); }
  };

  useEffect(() => { loadEntries(); }, []);

  const fmtDuration = (m) => {
    if (!m) return "0h";
    const h = Math.floor(m / 60);
    const mn = m % 60;
    return h > 0 ? `${h}h${mn > 0 ? String(mn).padStart(2,"0") : ""}` : `${mn}min`;
  };

  // Filtre les entrées sur le mois/année sélectionné
  const entriesDuMois = entries.filter(e => {
    if (!e.cleaning_date) return false;
    const d = new Date(e.cleaning_date + "T12:00:00");
    return d.getMonth() === mois && d.getFullYear() === annee;
  });

  const achatsDuMois = achats.filter(a => {
    if (!a.date_achat) return false;
    const d = new Date(a.date_achat + "T12:00:00");
    return d.getMonth() === mois && d.getFullYear() === annee;
  });

  // Calcule les lignes par femme de ménage
  const lignes = femmes.map(femme => {
    const myEntries = entriesDuMois.filter(e => e.staff_name === femme.name);
    const myAchats  = achatsDuMois.filter(a => a.staff_name === femme.name);
    const totalMin  = myEntries.reduce((s, e) => s + (e.duration_minutes || 0), 0);
    const tarif     = parseFloat(femme.tarifHoraire) || 0;
    const montant   = parseFloat(((totalMin / 60) * tarif).toFixed(2));
    const totalAchats = myAchats.filter(a => !a.cancelled).reduce((s, a) => s + (parseFloat(a.montant) || 0), 0);
    // Grouper les achats par logement
    const achatsParLogement = {};
    myAchats.filter(a => !a.cancelled).forEach(a => {
      const key = a.calendar_id || "general";
      if (!achatsParLogement[key]) achatsParLogement[key] = [];
      achatsParLogement[key].push(a);
    });
    return { femme, entries: myEntries, achats: myAchats, achatsParLogement, totalMin, tarif, montant, totalAchats, nbInterventions: myEntries.length };
  }).filter(l => l.nbInterventions > 0 || true);

  const totalGeneral = lignes.reduce((s, l) => s + l.montant, 0);
  const totalHeures  = lignes.reduce((s, l) => s + l.totalMin, 0);

  // Navigation mois précédent / suivant
  const prevMois = () => { if (mois === 0) { setMois(11); setAnnee(a => a-1); } else setMois(m => m-1); };
  const nextMois = () => { if (mois === 11) { setMois(0); setAnnee(a => a+1); } else setMois(m => m+1); };
  const isCurrentMonth = mois === now.getMonth() && annee === now.getFullYear();

  // Couleur d'avatar par index
  const avatarColor = (i) => `hsl(${(i * 67) % 360}, 60%, 88%)`;

  // Export impression / PDF
  const printPage = () => window.print();

  return (
    <main style={{ padding: "32px 36px", maxWidth: 980, margin: "0 auto" }}>

      {/* ── Header ── */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 32, flexWrap: "wrap", gap: 16 }}>
        <div>
          <h1 style={{ fontFamily: "'Playfair Display', serif", fontSize: 22, fontWeight: 500, color: "#1a1a1a" }}><Euro size="1em" /> Pré-facturation ménage</h1>
          <p style={{ marginTop: 6, fontSize: 13, color: "#9a9a9a" }}>Récapitulatif mensuel des heures et montants par femme de ménage</p>
        </div>
        <button onClick={printPage}
          style={{ padding: "10px 20px", borderRadius: 10, border: "0.5px solid #e8e8e8", cursor: "pointer", background: "#fff", color: "#475569", fontWeight: 600, fontSize: 13, display: "flex", alignItems: "center", gap: 8, boxShadow: "0 1px 3px rgba(0,0,0,0.06)" }}>
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none"><path d="M6 9V2h12v7M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2M6 14h12v8H6v-8z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
          Imprimer / PDF
        </button>
      </div>

      {/* ── Sélecteur de mois ── */}
      <div style={{ display: "flex", alignItems: "center", gap: 0, marginBottom: 32, background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, padding: "6px 8px", width: "fit-content", boxShadow: "0 1px 3px rgba(0,0,0,0.05)" }}>
        <button onClick={prevMois} style={{ width: 36, height: 36, borderRadius: 8, border: "none", background: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: "#475569" }}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none"><path d="M15 18l-6-6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
        </button>
        <div style={{ padding: "6px 24px", fontWeight: 500, fontSize: 16, color: "#0f172a", minWidth: 180, textAlign: "center", letterSpacing: "0.02em" }}>
          {moisLabels[mois]} {annee}
          {isCurrentMonth && <span style={{ marginLeft: 8, fontSize: 11, background: "#fef3c7", color: "#3730A3", padding: "1px 8px", borderRadius: 20, fontWeight: 600 }}>Mois en cours</span>}
        </div>
        <button onClick={nextMois} style={{ width: 36, height: 36, borderRadius: 8, border: "none", background: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: "#475569" }}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none"><path d="M9 18l6-6-6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
        </button>
      </div>

      {loading ? (
        <div style={{ display: "flex", alignItems: "center", gap: 10, color: "#94a3b8", padding: 40 }}><Spinner size={18}/> Chargement…</div>
      ) : (
        <>
          {/* ── Cartes récap par femme ── */}
          {femmes.length === 0 ? (
            <div style={{ textAlign: "center", padding: 48, background: "#fff", borderRadius: 12, border: "1px dashed #e2e8f0", color: "#94a3b8" }}>
              <div style={{ fontSize: 40, marginBottom: 12 }}><UserCircle size="1em" /></div>
              <p>Aucune femme de ménage configurée — ajoutez-en dans Administration.</p>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 16, marginBottom: 32 }}>
              {lignes.map((ligne, i) => (
                <div key={ligne.femme.name} style={{ background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, overflow: "hidden", boxShadow: "none" }}>

                  {/* En-tête de ligne */}
                  <div style={{ display: "flex", alignItems: "center", gap: 16, padding: "18px 24px", borderBottom: ligne.nbInterventions > 0 ? "1px solid #f1f5f9" : "none", background: ligne.nbInterventions === 0 ? "#fafafa" : "#fff" }}>
                    <div style={{ width: 44, height: 44, borderRadius: "50%", background: avatarColor(i), display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      <span style={{ fontSize: 20 }}><UserCircle size="1em" /></span>
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 500, fontSize: 15, color: "#0f172a" }}>{ligne.femme.name}</div>
                      <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 2 }}>
                        {ligne.femme.tarifHoraire ? `${parseFloat(ligne.femme.tarifHoraire).toFixed(2)} €/h` : <span style={{ fontStyle:"italic" }}>Tarif non renseigné</span>}
                        {ligne.femme.email && <span style={{ marginLeft: 12 }}>· {ligne.femme.email}</span>}
                      </div>
                    </div>
                    {/* KPIs */}
                    <div style={{ display: "flex", gap: 12, flexShrink: 0 }}>
                      <div style={{ textAlign: "center", padding: "8px 18px", borderRadius: 10, background: "#f8fafc", border: "0.5px solid #e8e8e8" }}>
                        <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 2 }}>Interventions</div>
                        <div style={{ fontSize: 20, fontWeight: 500, color: "#1a1a1a", fontFamily: "monospace" }}>{ligne.nbInterventions}</div>
                      </div>
                      <div style={{ textAlign: "center", padding: "8px 18px", borderRadius: 10, background: "#f8fafc", border: "0.5px solid #e8e8e8" }}>
                        <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 2 }}>Total heures</div>
                        <div style={{ fontSize: 22, fontWeight: 500, color: "#2563eb", fontFamily: "monospace" }}>{fmtDuration(ligne.totalMin)}</div>
                      </div>
                      <div style={{ textAlign: "center", padding: "8px 22px", borderRadius: 10, background: ligne.montant > 0 ? "linear-gradient(135deg, #f0fdf4, #dcfce7)" : "#f8fafc", border: `1px solid ${ligne.montant > 0 ? "#bbf7d0" : "#e2e8f0"}` }}>
                        <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 2 }}>Montant</div>
                        <div style={{ fontSize: 22, fontWeight: 500, color: ligne.montant > 0 ? "#16a34a" : "#94a3b8", fontFamily: "monospace" }}>
                          {ligne.tarif > 0 ? ligne.montant.toFixed(2) + " €" : "—"}
                        </div>
                      </div>
                      {ligne.totalAchats > 0 && (
                        <div style={{ textAlign: "center", padding: "8px 22px", borderRadius: 10, background: "linear-gradient(135deg, #EEF2FF, #fef3c7)", border: "1px solid #FFB99F" }}>
                          <div style={{ fontSize: 11, color: "#3730A3", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 2 }}>Achats</div>
                          <div style={{ fontSize: 22, fontWeight: 500, color: "#5B5FE9", fontFamily: "monospace" }}>{ligne.totalAchats.toFixed(2)} €</div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Détail par appartement : ménages + achats groupés */}
                  {ligne.nbInterventions === 0 && ligne.achats.length === 0 && (
                    <div style={{ padding: "16px 24px", fontSize: 12, color: "#cbd5e1", fontStyle: "italic" }}>
                      Aucune activité enregistrée ce mois-ci.
                    </div>
                  )}
                  {(() => {
                    // Construire la liste des appartements (union entries + achats)
                    const apparts = {};
                    ligne.entries.forEach(e => {
                      const key = e.logement_name || `Logement #${e.reservation_id}`;
                      if (!apparts[key]) apparts[key] = { entries: [], achats: [] };
                      apparts[key].entries.push(e);
                    });
                    ligne.achats.forEach(a => {
                      const cal = calendars.find(c => c.id === a.calendar_id);
                      const key = cal?.name || `Logement #${a.calendar_id}`;
                      if (!apparts[key]) apparts[key] = { entries: [], achats: [] };
                      apparts[key].achats.push(a);
                    });
                    return Object.entries(apparts).map(([appart, data], apIdx) => (
                      <div key={appart} style={{ borderTop: apIdx > 0 ? "2px solid #f1f5f9" : "1px solid #f1f5f9" }}>
                        {/* Header appartement */}
                        <div style={{ padding: "10px 16px", background: "#f8fafc", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                          <span style={{ fontSize: 13, fontWeight: 500, color: "#0f172a" }}><Home size="1em" /> {appart}</span>
                          <div style={{ display: "flex", gap: 10 }}>
                            {data.entries.length > 0 && (
                              <span style={{ fontSize: 11, fontWeight: 600, color: "#16a34a", background: "#f0fdf4", padding: "2px 10px", borderRadius: 20 }}>
                                {data.entries.length} ménage{data.entries.length > 1 ? "s" : ""} · {fmtDuration(data.entries.reduce((s, e) => s + (e.duration_minutes || 0), 0))}
                                {ligne.tarif > 0 && ` · ${(data.entries.reduce((s, e) => s + (e.duration_minutes || 0), 0) / 60 * ligne.tarif).toFixed(2)} €`}
                              </span>
                            )}
                            {data.achats.filter(a => !a.cancelled).length > 0 && (
                              <span style={{ fontSize: 11, fontWeight: 600, color: "#5B5FE9", background: "#EEF2FF", padding: "2px 10px", borderRadius: 20 }}>
                                {data.achats.filter(a => !a.cancelled).length} achat{data.achats.filter(a => !a.cancelled).length > 1 ? "s" : ""} · {data.achats.filter(a => !a.cancelled).reduce((s, a) => s + (parseFloat(a.montant) || 0), 0).toFixed(2)} €
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Ménages */}
                        {data.entries.length > 0 && (
                          <table style={{ width: "100%", borderCollapse: "collapse" }}>
                            <thead>
                              <tr style={{ background: "#f8fafc" }}>
                                {["Date","Arrivée","Départ","Durée","Montant","Notes"].map(h => (
                                  <th key={h} style={{ padding: "7px 16px", fontSize: 10, fontWeight: 500, color: "#94a3b8", textAlign: h === "Montant" ? "right" : "left", textTransform: "uppercase", letterSpacing: "0.06em", whiteSpace: "nowrap" }}>{h}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {data.entries.map((e, j) => {
                                const dureeMin = e.duration_minutes || 0;
                                const montantLigne = ligne.tarif > 0 ? ((dureeMin / 60) * ligne.tarif).toFixed(2) : null;
                                const dateStr = e.cleaning_date ? new Date(e.cleaning_date + "T12:00:00").toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" }) : "—";
                                return (
                                  <tr key={e.id} style={{ borderTop: "1px solid #f1f5f9", background: "#fff" }}>
                                    <td style={{ padding: "9px 16px", fontSize: 12, fontWeight: 600, color: "#1e293b", whiteSpace: "nowrap" }}>{dateStr}</td>
                                    <td style={{ padding: "9px 16px", fontFamily: "monospace", fontSize: 12, color: "#475569" }}>{e.start_time || "—"}</td>
                                    <td style={{ padding: "9px 16px", fontFamily: "monospace", fontSize: 12, color: "#475569" }}>{e.end_time || "—"}</td>
                                    <td style={{ padding: "9px 16px" }}>
                                      <span style={{ background: "#EEF2FF", color: "#3B5BDB", fontFamily: "monospace", fontSize: 12, fontWeight: 500, padding: "2px 8px", borderRadius: 20 }}>{fmtDuration(dureeMin)}</span>
                                    </td>
                                    <td style={{ padding: "9px 16px", textAlign: "right" }}>
                                      {montantLigne ? <span style={{ background: "#ECFDF5", color: "#059669", fontFamily: "monospace", fontSize: 12, fontWeight: 500, padding: "2px 8px", borderRadius: 20 }}>{montantLigne} €</span> : <span style={{ color: "#cbd5e1", fontSize: 12 }}>—</span>}
                                    </td>
                                    <td style={{ padding: "9px 16px", fontSize: 12, color: "#64748b", maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{e.notes || <span style={{ color: "#e2e8f0" }}>—</span>}</td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        )}

                        {/* Achats de cet appartement */}
                        {data.achats.filter(a => !a.cancelled).length > 0 && (
                          <table style={{ width: "100%", borderCollapse: "collapse", borderTop: data.entries.length > 0 ? "1px dashed #e2e8f0" : "none" }}>
                            <thead>
                              <tr style={{ background: "#fffbeb" }}>
                                {["Date","Catégorie","Montant"].map(h => (
                                  <th key={h} style={{ padding: "7px 16px", fontSize: 10, fontWeight: 500, color: "#3730A3", textAlign: h === "Montant" ? "right" : "left", textTransform: "uppercase", letterSpacing: "0.06em" }}>{h}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {data.achats.map((a, j) => (
                                <tr key={a.id} style={{ borderTop: "1px solid #EEF2FF", background: j % 2 === 0 ? "#fffdf5" : "#fffbeb" }}>
                                  <td style={{ padding: "9px 16px", fontSize: 12, fontWeight: 600, color: "#1e293b", whiteSpace: "nowrap" }}>
                                    {a.date_achat ? new Date(a.date_achat + "T12:00:00").toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" }) : "—"}
                                  </td>
                                  <td style={{ padding: "9px 16px", fontSize: 12, color: "#78350f" }}>{a.description || "—"}</td>
                                  <td style={{ padding: "9px 16px", textAlign: "right" }}>
                                    <span style={{ background: "#fef3c7", color: "#5B5FE9", fontFamily: "monospace", fontSize: 12, fontWeight: 500, padding: "2px 8px", borderRadius: 20 }}>{parseFloat(a.montant || 0).toFixed(2)} €</span>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}
                      </div>
                    ));
                  })()}
                </div>
              ))}
            </div>
          )}

          {/* ── Tableau récapitulatif total ── */}
          {femmes.length > 0 && (
            <div style={{ background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, overflow: "hidden", boxShadow: "0 2px 8px rgba(0,0,0,0.07)" }}>
              {/* Header */}
              <div style={{ background: "#1e293b", padding: "16px 28px", display: "flex", alignItems: "center", gap: 10 }}>
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none"><path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" stroke="white" strokeWidth="2" strokeLinecap="round"/></svg>
                <span style={{ color: "#fff", fontWeight: 500, fontSize: 15 }}>Récapitulatif — {moisLabels[mois]} {annee}</span>
              </div>

              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ background: "#f9f8f6", borderBottom: "0.5px solid #e8e8e8" }}>
                    {["Femme de ménage","Tarif/h","Interventions","Total heures","Montant HT"].map(h => (
                      <th key={h} style={{ padding: "12px 20px", fontSize: 11, fontWeight: 500, color: "#64748b", textAlign: "left", textTransform: "uppercase", letterSpacing: "0.07em" }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {lignes.filter(l => l.nbInterventions > 0).map((ligne, i) => (
                    <tr key={ligne.femme.name} style={{ borderBottom: "1px solid #f1f5f9" }}>
                      <td style={{ padding: "14px 20px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <div style={{ width: 32, height: 32, borderRadius: "50%", background: avatarColor(i), display: "flex", alignItems: "center", justifyContent: "center" }}>
                            <span style={{ fontSize: 14 }}><UserCircle size="1em" /></span>
                          </div>
                          <span style={{ fontWeight: 600, fontSize: 14, color: "#0f172a" }}>{ligne.femme.name}</span>
                        </div>
                      </td>
                      <td style={{ padding: "14px 20px", fontSize: 13, color: "#475569", fontFamily: "monospace" }}>
                        {ligne.tarif > 0 ? `${ligne.tarif.toFixed(2)} €/h` : <span style={{ color: "#cbd5e1", fontStyle: "italic" }}>Non renseigné</span>}
                      </td>
                      <td style={{ padding: "14px 20px", textAlign: "center" }}>
                        <span style={{ background: "#f1f5f9", color: "#475569", fontWeight: 500, fontSize: 13, padding: "2px 12px", borderRadius: 20, fontFamily: "monospace" }}>{ligne.nbInterventions}</span>
                      </td>
                      <td style={{ padding: "14px 20px" }}>
                        <span style={{ background: "#EEF2FF", color: "#3B5BDB", fontWeight: 500, fontSize: 14, padding: "3px 14px", borderRadius: 20, fontFamily: "monospace" }}>{fmtDuration(ligne.totalMin)}</span>
                      </td>
                      <td style={{ padding: "14px 20px" }}>
                        <span style={{ background: ligne.montant > 0 ? "#f0fdf4" : "#f8fafc", color: ligne.montant > 0 ? "#16a34a" : "#94a3b8", fontWeight: 500, fontSize: 15, padding: "3px 16px", borderRadius: 20, fontFamily: "monospace", border: ligne.montant > 0 ? "1px solid #bbf7d0" : "1px solid #e2e8f0" }}>
                          {ligne.tarif > 0 ? ligne.montant.toFixed(2) + " €" : "—"}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {lignes.filter(l => l.nbInterventions > 0).length === 0 && (
                    <tr>
                      <td colSpan={5} style={{ padding: "32px", textAlign: "center", color: "#94a3b8", fontSize: 13, fontStyle: "italic" }}>
                        Aucune intervention enregistrée pour {moisLabels[mois]} {annee}
                      </td>
                    </tr>
                  )}
                </tbody>
                {lignes.some(l => l.nbInterventions > 0) && (
                  <tfoot>
                    <tr style={{ background: "#1e293b" }}>
                      <td colSpan={2} style={{ padding: "16px 20px" }}>
                        <span style={{ color: "#94a3b8", fontSize: 12, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.07em" }}>TOTAL DU MOIS</span>
                      </td>
                      <td style={{ padding: "16px 20px", textAlign: "center" }}>
                        <span style={{ color: "#e2e8f0", fontWeight: 500, fontSize: 14, fontFamily: "monospace" }}>
                          {lignes.reduce((s,l) => s + l.nbInterventions, 0)} interventions
                        </span>
                      </td>
                      <td style={{ padding: "16px 20px" }}>
                        <span style={{ background: "#1e40af", color: "#bfdbfe", fontWeight: 500, fontSize: 16, padding: "4px 16px", borderRadius: 20, fontFamily: "monospace" }}>
                          {fmtDuration(totalHeures)}
                        </span>
                      </td>
                      <td style={{ padding: "16px 20px" }}>
                        <span style={{ background: "#14532d", color: "#86efac", fontWeight: 600, fontSize: 18, padding: "4px 18px", borderRadius: 20, fontFamily: "monospace" }}>
                          {totalGeneral.toFixed(2)} €
                        </span>
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          )}
        </>
      )}
    </main>
  );
}


// ─── Reporting ─────────────────────────────────────────────────────────────────

function ReportingView({ calendars, reservations }) {
  const now = new Date();
  const [annee, setAnnee] = useState(now.getFullYear());
  const moisLabels = ["Jan","Fév","Mar","Avr","Mai","Jun","Jul","Aoû","Sep","Oct","Nov","Déc"];
  const moisLabelsFull = ["Janvier","Février","Mars","Avril","Mai","Juin","Juillet","Août","Septembre","Octobre","Novembre","Décembre"];

  const COLORS = ["#5B5FE9","#16a34a","#3b82f6","#dc2626","#7c3aed","#0891b2","#e11d48","#84cc16","#f97316","#6366f1","#14b8a6","#ec4899","#eab308","#8b5cf6","#06b6d4"];

  const activeCals = calendars.filter(function(c) { return c.active; });

  // Calculer revenus par mois et par appartement
  var dataByMonth = [];
  var dataByCalMonth = {};
  var detailsByCalMonth = {}; // { calId: [ [résas mois 0], [résas mois 1], ... ] }
  activeCals.forEach(function(c) {
    dataByCalMonth[c.id] = [];
    detailsByCalMonth[c.id] = [];
  });

  for (var m = 0; m < 12; m++) {
    var mStart = annee + "-" + String(m + 1).padStart(2, "0") + "-01";
    var mEndDay = new Date(annee, m + 1, 0).getDate();
    var mEnd = annee + "-" + String(m + 1).padStart(2, "0") + "-" + String(mEndDay).padStart(2, "0");

    var totalMois = 0;
    var perCal = {};
    var perCalDetails = {};
    activeCals.forEach(function(c) { perCal[c.id] = 0; perCalDetails[c.id] = []; });

    var _isBlocked2 = function(r) {
      var noMontant = !r.montant_location || parseFloat(r.montant_location) === 0;
      var noName = !r.summary || !r.summary.trim() || /not avail/i.test(r.summary) || /^closed/i.test(r.summary);
      return noMontant && noName;
    };
    reservations.forEach(function(r) {
      if (r.resa_status === "cancelled" || r.resa_status === "pending") return;
      if (_isBlocked2(r)) return;
      var montant = parseFloat(r.montant_location || 0);
      var sStr = toHtmlDate(r.start_date);
      var eStr = toHtmlDate(r.end_date);
      if (!sStr || !eStr) return;
      if (sStr > mEnd || eStr < mStart) return;

      // Calcul du prorata par nuits réellement passées dans le mois
      var totalNights = Math.max(1, Math.round((new Date(eStr) - new Date(sStr)) / 86400000));
      var overlapStart = sStr < mStart ? mStart : sStr;
      var nextMStart = m === 11 ? (annee + 1) + "-01-01" : (annee + "-" + String(m + 2).padStart(2, "0") + "-01");
      var overlapEnd = eStr > nextMStart ? nextMStart : eStr;
      var nightsInMonth = Math.max(0, Math.round((new Date(overlapEnd) - new Date(overlapStart)) / 86400000));
      if (nightsInMonth === 0) return;

      var montant = parseFloat(r.montant_location || 0);
      var prorata = (montant * nightsInMonth) / totalNights;
      totalMois += prorata;
      if (perCal[r.calendar_id] !== undefined) {
        perCal[r.calendar_id] += prorata;
        perCalDetails[r.calendar_id].push({
          id: r.id, summary: r.summary, start: r.start_date, end: r.end_date,
          totalNights: totalNights, nightsInMonth: nightsInMonth,
          montantTotal: montant, prorata: prorata, booking_ref: r.booking_ref,
        });
      }
    });

    dataByMonth.push({ month: m, total: totalMois });
    activeCals.forEach(function(c) {
      dataByCalMonth[c.id].push(perCal[c.id] || 0);
      detailsByCalMonth[c.id].push(perCalDetails[c.id]);
    });
  }

  var maxTotal = Math.max.apply(null, dataByMonth.map(function(d) { return d.total; })) || 1;
  var maxPerCal = 0;
  activeCals.forEach(function(c) {
    dataByCalMonth[c.id].forEach(function(v) { if (v > maxPerCal) maxPerCal = v; });
  });
  if (maxPerCal === 0) maxPerCal = 1;

  var grandTotal = dataByMonth.reduce(function(s, d) { return s + d.total; }, 0);
  var fmtM = function(v) { return (v || 0).toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, " ") + " \u20ac"; };
  var fmtM2 = function(v) { return (v || 0).toFixed(2).replace(".", ",") + " \u20ac"; };

  // ── Calcul taux d'occupation par appartement ──
  // Taux = (nb nuits réservées dans l'année) / (nb jours dans l'année)
  var daysInYear = ((annee % 4 === 0 && annee % 100 !== 0) || annee % 400 === 0) ? 366 : 365;
  var yearStart = annee + "-01-01";
  var yearEnd = annee + "-12-31";
  var todayStr = new Date().toISOString().slice(0, 10);

  var occupancyData = activeCals.map(function(c) {
    var totalNights = 0;
    var totalRevenue = 0;
    var nbResas = 0;
    var _isBlocked = function(r) {
      var noMontant = !r.montant_location || parseFloat(r.montant_location) === 0;
      var noName = !r.summary || !r.summary.trim() || /not avail/i.test(r.summary) || /^closed/i.test(r.summary);
      return noMontant && noName;
    };
    reservations.forEach(function(r) {
      if (r.calendar_id !== c.id) return;
      if (r.resa_status === "cancelled" || r.resa_status === "pending") return;
      if (_isBlocked(r)) return;
      var montant = parseFloat(r.montant_location || 0);
      if (!montant || montant <= 0) return;
      var sStr = toHtmlDate(r.start_date);
      var eStr = toHtmlDate(r.end_date);
      if (!sStr || !eStr) return;
      // Limiter au périmètre de l'année
      var s = sStr < yearStart ? yearStart : sStr;
      var e = eStr > yearEnd ? yearEnd : eStr;
      if (s > e) return;
      var nights = Math.max(0, Math.round((new Date(e) - new Date(s)) / 86400000));
      if (nights <= 0) return;
      totalNights += nights;
      totalRevenue += montant;
      nbResas += 1;
    });
    return {
      id: c.id,
      name: c.name,
      nights: totalNights,
      revenue: totalRevenue,
      nbResas: nbResas,
      // Référence : jours écoulés dans l'année jusqu'à aujourd'hui (pour année en cours)
      // Pour années passées : année complète
      occupancyRate: (function() {
        var refDays = daysInYear;
        if (annee === now.getFullYear()) {
          var dayOfYear = Math.ceil((new Date(todayStr) - new Date(yearStart)) / 86400000) + 1;
          refDays = Math.min(dayOfYear, daysInYear);
        } else if (annee > now.getFullYear()) {
          refDays = daysInYear; // année future : taux sur l'année complète
        }
        return refDays > 0 ? Math.min(100, (totalNights / refDays) * 100) : 0;
      })(),
    };
  }).filter(function(d) { return d.nights > 0; });

  var top5 = occupancyData.slice().sort(function(a, b) { return b.occupancyRate - a.occupancyRate; }).slice(0, 5);
  var bottom5 = occupancyData.slice().sort(function(a, b) { return a.occupancyRate - b.occupancyRate; }).slice(0, 5);
  var top5Rev = occupancyData.slice().sort(function(a, b) { return b.revenue - a.revenue; }).slice(0, 5);
  var bottom5Rev = occupancyData.slice().sort(function(a, b) { return a.revenue - b.revenue; }).slice(0, 5);
  var maxRevenue = top5Rev.length > 0 ? top5Rev[0].revenue : 1;

  var chartW = 900;
  var chartH = 280;
  var barW = 56;
  var gap = 18;
  var padL = 60;
  var padB = 40;

  // Tooltip state
  var [tooltip, setTooltip] = useState(null);
  var [detailModal, setDetailModal] = useState(null); // {calId, mi, cal, month, resas}

  return (
    <main style={{ padding: "40px", maxWidth: 1100, margin: "0 auto" }}>
      <div style={{ marginBottom: 32 }}>
        <h1 style={{ fontFamily: "'Playfair Display', serif", fontSize: 22, fontWeight: 500, color: "#1a1a1a" }}>{""} Reporting</h1>
        <p style={{ marginTop: 6, fontSize: 13, color: "#9a9a9a" }}>Vue d'ensemble des revenus par mois et par appartement</p>
      </div>

      {/* Nav année */}
      <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 28, background: "#fff", padding: "14px 20px", borderRadius: 12, border: "0.5px solid #e8e8e8", boxShadow: "0 1px 4px rgba(0,0,0,0.04)" }}>
        <button onClick={function() { setAnnee(function(a) { return a - 1; }); }} style={{ background: "none", border: "0.5px solid #e8e8e8", borderRadius: 8, padding: "6px 14px", cursor: "pointer", fontSize: 16, color: "#475569" }}>{"\u25c0"}</button>
        <div style={{ flex: 1, textAlign: "center" }}>
          <span style={{ fontFamily: "'Playfair Display', serif", fontSize: 20, fontWeight: 500, color: "#1a1a1a" }}>{annee}</span>
          <span style={{ marginLeft: 16, fontSize: 14, color: "#16a34a", fontWeight: 500, fontFamily: "monospace" }}>{fmtM2(grandTotal)}</span>
        </div>
        <button onClick={function() { setAnnee(function(a) { return a + 1; }); }} style={{ background: "none", border: "0.5px solid #e8e8e8", borderRadius: 8, padding: "6px 14px", cursor: "pointer", fontSize: 16, color: "#475569" }}>{"\u25b6"}</button>
      </div>

      {/* KPI cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 14, marginBottom: 32 }}>
        <div style={{ background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, padding: "18px 20px", textAlign: "center" }}>
          <div style={{ fontSize: 22, fontWeight: 500, color: "#16a34a", fontFamily: "monospace" }}>{fmtM2(grandTotal)}</div>
          <div style={{ fontSize: 11, color: "#64748b", marginTop: 4, fontWeight: 600, textTransform: "uppercase" }}>Revenu annuel</div>
        </div>
        <div style={{ background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, padding: "18px 20px", textAlign: "center" }}>
          <div style={{ fontSize: 22, fontWeight: 500, color: "#0891b2", fontFamily: "monospace" }}>{fmtM2(grandTotal / 12)}</div>
          <div style={{ fontSize: 11, color: "#64748b", marginTop: 4, fontWeight: 600, textTransform: "uppercase" }}>Moyenne / mois</div>
        </div>
        <div style={{ background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, padding: "18px 20px", textAlign: "center" }}>
          <div style={{ fontSize: 22, fontWeight: 500, color: "#5B5FE9", fontFamily: "monospace" }}>{fmtM2(maxTotal)}</div>
          <div style={{ fontSize: 11, color: "#64748b", marginTop: 4, fontWeight: 600, textTransform: "uppercase" }}>Meilleur mois</div>
        </div>
        <div style={{ background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, padding: "18px 20px", textAlign: "center" }}>
          <div style={{ fontSize: 22, fontWeight: 500, color: "#7c3aed", fontFamily: "monospace" }}>{activeCals.length}</div>
          <div style={{ fontSize: 11, color: "#64748b", marginTop: 4, fontWeight: 600, textTransform: "uppercase" }}>Appartements actifs</div>
        </div>
      </div>

      {/* ── Graphique 1 : Revenu total par mois ── */}
      <div style={{ background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, padding: 28, marginBottom: 32, boxShadow: "0 2px 8px rgba(0,0,0,0.04)" }}>
        <h2 style={{ fontSize: 17, fontWeight: 500, color: "#0f172a", marginBottom: 20 }}>{""} Revenu total par mois</h2>
        <div style={{ overflowX: "auto" }}>
          <svg width={padL + 12 * (barW + gap)} height={chartH + padB} style={{ display: "block" }}>
            {/* Y axis lines */}
            {[0, 0.25, 0.5, 0.75, 1].map(function(pct) {
              var y = chartH - pct * chartH;
              return (
                <g key={pct}>
                  <line x1={padL} y1={y} x2={padL + 12 * (barW + gap)} y2={y} stroke="#f1f5f9" strokeWidth={1} />
                  <text x={padL - 8} y={y + 4} textAnchor="end" fontSize={10} fill="#94a3b8" fontFamily="monospace">{fmtM(maxTotal * pct)}</text>
                </g>
              );
            })}
            {/* Bars */}
            {dataByMonth.map(function(d, i) {
              var barH = maxTotal > 0 ? (d.total / maxTotal) * chartH : 0;
              var x = padL + i * (barW + gap) + gap / 2;
              var y = chartH - barH;
              var isCurrent = i === now.getMonth() && annee === now.getFullYear();
              return (
                <g key={i}
                  onMouseEnter={function() { setTooltip({ type: "total", month: i, val: d.total }); }}
                  onMouseLeave={function() { setTooltip(null); }}
                  style={{ cursor: "pointer" }}>
                  <rect x={x} y={y} width={barW} height={barH} rx={6} fill={isCurrent ? "#5B5FE9" : "#f59e0b"} opacity={d.total > 0 ? 1 : 0.2} />
                  {d.total > 0 && <text x={x + barW / 2} y={y - 6} textAnchor="middle" fontSize={10} fontWeight={700} fill="#3730A3" fontFamily="monospace">{fmtM(d.total)}</text>}
                  <text x={x + barW / 2} y={chartH + 18} textAnchor="middle" fontSize={11} fontWeight={isCurrent ? 700 : 500} fill={isCurrent ? "#5B5FE9" : "#64748b"}>{moisLabels[i]}</text>
                  {isCurrent && <rect x={x} y={chartH + 24} width={barW} height={3} rx={1.5} fill="#5B5FE9" />}
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* ── Top 5 / Bottom 5 : Occupation + Revenus ── */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20, marginBottom: 32 }}>
        {/* Top 5 les plus loués */}
        <div style={{ background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, padding: 24, boxShadow: "0 2px 8px rgba(0,0,0,0.04)" }}>
          <h2 style={{ fontSize: 16, fontWeight: 500, color: "#0f172a", marginBottom: 4 }}><Trophy size="1em" /> Top 5 des plus loués</h2>
          <p style={{ fontSize: 12, color: "#9a9a9a", marginBottom: 20 }}>Taux d'occupation {annee}</p>
          {top5.length === 0 ? (
            <div style={{ textAlign: "center", padding: 30, color: "#94a3b8", fontSize: 13 }}>Aucune donnée</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {top5.map(function(d, i) {
                const medal = i === 0 ? "" : i === 1 ? "" : i === 2 ? "" : `#${i + 1}`;
                return (
                  <div key={d.id}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flex: 1, minWidth: 0 }}>
                        <span style={{ fontSize: 14, fontWeight: 600, width: 24, textAlign: "center" }}>{medal}</span>
                        <span style={{ fontSize: 13, color: "#1e293b", fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={d.name}>{d.name}</span>
                      </div>
                      <span style={{ fontSize: 14, fontWeight: 600, color: "#16a34a", fontFamily: "monospace", flexShrink: 0, marginLeft: 12 }}>{d.occupancyRate.toFixed(1)} %</span>
                    </div>
                    <div style={{ background: "#f1f5f9", borderRadius: 6, height: 8, overflow: "hidden" }}>
                      <div style={{ width: d.occupancyRate + "%", height: "100%", background: "linear-gradient(90deg, #16a34a, #22c55e)", borderRadius: 6, transition: "width 0.3s" }} />
                    </div>
                    <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 4, display: "flex", justifyContent: "space-between" }}>
                      <span>{d.nights} nuits · {d.nbResas} résa{d.nbResas > 1 ? "s" : ""}</span>
                      <span style={{ fontFamily: "monospace" }}>{fmtM(d.revenue)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Top 5 meilleurs revenus */}
        <div style={{ background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, padding: 24, boxShadow: "0 2px 8px rgba(0,0,0,0.04)" }}>
          <h2 style={{ fontSize: 16, fontWeight: 500, color: "#0f172a", marginBottom: 4 }}><Banknote size="1em" /> Top 5 meilleurs revenus</h2>
          <p style={{ fontSize: 12, color: "#9a9a9a", marginBottom: 20 }}>Chiffre d'affaires {annee}</p>
          {top5Rev.length === 0 ? (
            <div style={{ textAlign: "center", padding: 30, color: "#94a3b8", fontSize: 13 }}>Aucune donnée</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {top5Rev.map(function(d, i) {
                const medal = i === 0 ? "" : i === 1 ? "" : i === 2 ? "" : `#${i + 1}`;
                const pct = maxRevenue > 0 ? (d.revenue / maxRevenue) * 100 : 0;
                return (
                  <div key={d.id}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flex: 1, minWidth: 0 }}>
                        <span style={{ fontSize: 14, fontWeight: 600, width: 24, textAlign: "center" }}>{medal}</span>
                        <span style={{ fontSize: 13, color: "#1e293b", fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={d.name}>{d.name}</span>
                      </div>
                      <span style={{ fontSize: 14, fontWeight: 600, color: "#5B5FE9", fontFamily: "monospace", flexShrink: 0, marginLeft: 12 }}>{fmtM(d.revenue)}</span>
                    </div>
                    <div style={{ background: "#f1f5f9", borderRadius: 6, height: 8, overflow: "hidden" }}>
                      <div style={{ width: pct + "%", height: "100%", background: "linear-gradient(90deg, #5B5FE9, #f59e0b)", borderRadius: 6, transition: "width 0.3s" }} />
                    </div>
                    <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 4, display: "flex", justifyContent: "space-between" }}>
                      <span>{d.nights} nuits · {d.nbResas} résa{d.nbResas > 1 ? "s" : ""}</span>
                      <span style={{ fontFamily: "monospace" }}>{d.occupancyRate.toFixed(1)} %</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20, marginBottom: 32 }}>
        {/* Bottom 5 les moins loués */}
        <div style={{ background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, padding: 24, boxShadow: "0 2px 8px rgba(0,0,0,0.04)" }}>
          <h2 style={{ fontSize: 16, fontWeight: 500, color: "#0f172a", marginBottom: 4 }}><TrendingDown size="1em" /> Top 5 des moins loués</h2>
          <p style={{ fontSize: 12, color: "#9a9a9a", marginBottom: 20 }}>Taux d'occupation {annee}</p>
          {bottom5.length === 0 ? (
            <div style={{ textAlign: "center", padding: 30, color: "#94a3b8", fontSize: 13 }}>Aucune donnée</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {bottom5.map(function(d, i) {
                return (
                  <div key={d.id}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flex: 1, minWidth: 0 }}>
                        <span style={{ fontSize: 12, fontWeight: 600, color: "#94a3b8", width: 24, textAlign: "center" }}>#{i + 1}</span>
                        <span style={{ fontSize: 13, color: "#1e293b", fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={d.name}>{d.name}</span>
                      </div>
                      <span style={{ fontSize: 14, fontWeight: 600, color: "#dc2626", fontFamily: "monospace", flexShrink: 0, marginLeft: 12 }}>{d.occupancyRate.toFixed(1)} %</span>
                    </div>
                    <div style={{ background: "#f1f5f9", borderRadius: 6, height: 8, overflow: "hidden" }}>
                      <div style={{ width: d.occupancyRate + "%", height: "100%", background: "linear-gradient(90deg, #dc2626, #f87171)", borderRadius: 6, transition: "width 0.3s" }} />
                    </div>
                    <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 4, display: "flex", justifyContent: "space-between" }}>
                      <span>{d.nights} nuits · {d.nbResas} résa{d.nbResas > 1 ? "s" : ""}</span>
                      <span style={{ fontFamily: "monospace" }}>{fmtM(d.revenue)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Bottom 5 moins rentables */}
        <div style={{ background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, padding: 24, boxShadow: "0 2px 8px rgba(0,0,0,0.04)" }}>
          <h2 style={{ fontSize: 16, fontWeight: 500, color: "#0f172a", marginBottom: 4 }}><BarChart3 size="1em" /> Top 5 des moins rentables</h2>
          <p style={{ fontSize: 12, color: "#9a9a9a", marginBottom: 20 }}>Chiffre d'affaires {annee}</p>
          {bottom5Rev.length === 0 ? (
            <div style={{ textAlign: "center", padding: 30, color: "#94a3b8", fontSize: 13 }}>Aucune donnée</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {bottom5Rev.map(function(d, i) {
                const pct = maxRevenue > 0 ? (d.revenue / maxRevenue) * 100 : 0;
                return (
                  <div key={d.id}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flex: 1, minWidth: 0 }}>
                        <span style={{ fontSize: 12, fontWeight: 600, color: "#94a3b8", width: 24, textAlign: "center" }}>#{i + 1}</span>
                        <span style={{ fontSize: 13, color: "#1e293b", fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={d.name}>{d.name}</span>
                      </div>
                      <span style={{ fontSize: 14, fontWeight: 600, color: "#dc2626", fontFamily: "monospace", flexShrink: 0, marginLeft: 12 }}>{fmtM(d.revenue)}</span>
                    </div>
                    <div style={{ background: "#f1f5f9", borderRadius: 6, height: 8, overflow: "hidden" }}>
                      <div style={{ width: Math.max(pct, 2) + "%", height: "100%", background: "linear-gradient(90deg, #f87171, #fca5a5)", borderRadius: 6, transition: "width 0.3s" }} />
                    </div>
                    <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 4, display: "flex", justifyContent: "space-between" }}>
                      <span>{d.nights} nuits · {d.nbResas} résa{d.nbResas > 1 ? "s" : ""}</span>
                      <span style={{ fontFamily: "monospace" }}>{d.occupancyRate.toFixed(1)} %</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* ── Graphique 2 : Revenu par appartement par mois ── */}
      <div style={{ background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, padding: 28, marginBottom: 32, boxShadow: "0 2px 8px rgba(0,0,0,0.04)" }}>
        <h2 style={{ fontSize: 17, fontWeight: 500, color: "#0f172a", marginBottom: 16 }}>{""} Revenu par appartement par mois</h2>

        {/* Légende */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginBottom: 20 }}>
          {activeCals.map(function(c, ci) {
            var total = dataByCalMonth[c.id].reduce(function(s, v) { return s + v; }, 0);
            return (
              <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "#475569" }}>
                <span style={{ width: 12, height: 12, borderRadius: 3, background: COLORS[ci % COLORS.length], flexShrink: 0 }}></span>
                <span style={{ fontWeight: 600 }}>{c.name}</span>
                <span style={{ fontFamily: "monospace", color: COLORS[ci % COLORS.length], fontWeight: 500 }}>{fmtM2(total)}</span>
              </div>
            );
          })}
        </div>

        <div style={{ overflowX: "auto" }}>
          {activeCals.length === 0 ? (
            <div style={{ padding: 40, textAlign: "center", color: "#94a3b8" }}>Aucun appartement actif</div>
          ) : (
            <svg width={padL + 12 * (barW * activeCals.length / Math.min(activeCals.length, 4) + gap)} height={chartH + padB + 10} style={{ display: "block" }}>
              {/* Y axis */}
              {[0, 0.25, 0.5, 0.75, 1].map(function(pct) {
                var y = chartH - pct * chartH;
                var svgW = padL + 12 * (barW * activeCals.length / Math.min(activeCals.length, 4) + gap);
                return (
                  <g key={pct}>
                    <line x1={padL} y1={y} x2={svgW} y2={y} stroke="#f1f5f9" strokeWidth={1} />
                    <text x={padL - 8} y={y + 4} textAnchor="end" fontSize={10} fill="#94a3b8" fontFamily="monospace">{fmtM(maxPerCal * pct)}</text>
                  </g>
                );
              })}
              {/* Grouped bars per month */}
              {Array.from({ length: 12 }).map(function(_, mi) {
                var nCals = activeCals.length;
                var subBarW = Math.min(barW / Math.min(nCals, 4), 20);
                var groupW = nCals * subBarW + (nCals - 1) * 2;
                var groupGap = Math.max(gap, 10);
                var groupX = padL + mi * (groupW + groupGap) + groupGap / 2;
                var isCurrent = mi === now.getMonth() && annee === now.getFullYear();

                return (
                  <g key={mi}>
                    {activeCals.map(function(c, ci) {
                      var val = dataByCalMonth[c.id][mi] || 0;
                      var barH = maxPerCal > 0 ? (val / maxPerCal) * chartH : 0;
                      var x = groupX + ci * (subBarW + 2);
                      var y = chartH - barH;
                      return (
                        <g key={c.id}
                          onMouseEnter={function() { setTooltip({ type: "cal", month: mi, cal: c.name, val: val }); }}
                          onMouseLeave={function() { setTooltip(null); }}
                          style={{ cursor: "pointer" }}>
                          <rect x={x} y={y} width={subBarW} height={barH} rx={2} fill={COLORS[ci % COLORS.length]} opacity={val > 0 ? 0.85 : 0.15} />
                        </g>
                      );
                    })}
                    <text x={groupX + groupW / 2} y={chartH + 18} textAnchor="middle" fontSize={11} fontWeight={isCurrent ? 700 : 500} fill={isCurrent ? "#5B5FE9" : "#64748b"}>{moisLabels[mi]}</text>
                  </g>
                );
              })}
            </svg>
          )}
        </div>
      </div>

      {/* Tooltip */}
      {tooltip && (
        <div style={{ position: "fixed", top: 20, right: 20, background: "#0f172a", color: "#fff", padding: "10px 16px", borderRadius: 10, fontSize: 13, boxShadow: "0 4px 16px rgba(0,0,0,0.2)", zIndex: 100 }}>
          <div style={{ fontWeight: 500 }}>{moisLabelsFull[tooltip.month]} {annee}</div>
          {tooltip.type === "total" ? (
            <div style={{ fontFamily: "monospace", color: "#FFB99F", fontSize: 16, fontWeight: 500 }}>{fmtM2(tooltip.val)}</div>
          ) : (
            <div><span style={{ color: "#94a3b8" }}>{tooltip.cal} :</span> <span style={{ fontFamily: "monospace", color: "#FFB99F", fontWeight: 500 }}>{fmtM2(tooltip.val)}</span></div>
          )}
        </div>
      )}

      {/* Tableau récapitulatif */}
      <div style={{ background: "#fff", border: "0.5px solid #eaeaea", borderRadius: 12, overflow: "hidden", boxShadow: "0 2px 8px rgba(0,0,0,0.04)" }}>
        <div style={{ padding: "16px 24px", borderBottom: "2px solid #e2e8f0" }}>
          <h2 style={{ fontSize: 17, fontWeight: 500, color: "#0f172a" }}>{""} D{"\u00e9"}tail mensuel</h2>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 700 }}>
            <thead>
              <tr style={{ background: "#f8fafc" }}>
                <th style={{ padding: "10px 16px", textAlign: "left", fontSize: 11, fontWeight: 500, color: "#64748b", textTransform: "uppercase", borderBottom: "1px solid #e2e8f0" }}>Mois</th>
                {activeCals.map(function(c, ci) {
                  return <th key={c.id} style={{ padding: "10px 12px", textAlign: "right", fontSize: 11, fontWeight: 500, color: COLORS[ci % COLORS.length], textTransform: "uppercase", borderBottom: "1px solid #e2e8f0", whiteSpace: "nowrap" }}>{c.name}</th>;
                })}
                <th style={{ padding: "10px 16px", textAlign: "right", fontSize: 11, fontWeight: 500, color: "#0f172a", textTransform: "uppercase", borderBottom: "1px solid #e2e8f0" }}>Total</th>
              </tr>
            </thead>
            <tbody>
              {dataByMonth.map(function(d, mi) {
                var isCurrent = mi === now.getMonth() && annee === now.getFullYear();
                return (
                  <tr key={mi} style={{ borderBottom: "1px solid #f1f5f9", background: isCurrent ? "#EEF2FF" : "transparent" }}>
                    <td style={{ padding: "8px 16px", fontSize: 13, fontWeight: isCurrent ? 700 : 500, color: isCurrent ? "#3730A3" : "#1e293b" }}>{moisLabelsFull[mi]}</td>
                    {activeCals.map(function(c, ci) {
                      var val = dataByCalMonth[c.id][mi] || 0;
                      var resas = detailsByCalMonth[c.id][mi] || [];
                      return (
                        <td key={c.id}
                          onClick={val > 0 ? function() { setDetailModal({ cal: c, month: moisLabelsFull[mi], resas: resas, total: val }); } : undefined}
                          style={{ padding: "8px 12px", textAlign: "right", fontFamily: "monospace", fontSize: 12, fontWeight: 600, color: val > 0 ? COLORS[ci % COLORS.length] : "#e2e8f0", cursor: val > 0 ? "pointer" : "default", textDecoration: val > 0 ? "underline dotted" : "none", textDecorationColor: "#cbd5e1" }}
                          title={val > 0 ? "Cliquer pour voir le détail" : ""}>
                          {val > 0 ? fmtM2(val) : "\u2014"}
                        </td>
                      );
                    })}
                    <td style={{ padding: "8px 16px", textAlign: "right", fontFamily: "monospace", fontSize: 13, fontWeight: 500, color: d.total > 0 ? "#0f172a" : "#e2e8f0" }}>{d.total > 0 ? fmtM2(d.total) : "\u2014"}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr style={{ background: "#0f172a" }}>
                <td style={{ padding: "12px 16px", fontSize: 13, fontWeight: 500, color: "#fff" }}>TOTAL {annee}</td>
                {activeCals.map(function(c, ci) {
                  var total = dataByCalMonth[c.id].reduce(function(s, v) { return s + v; }, 0);
                  return <td key={c.id} style={{ padding: "12px 12px", textAlign: "right", fontFamily: "monospace", fontSize: 13, fontWeight: 500, color: COLORS[ci % COLORS.length] }}>{fmtM2(total)}</td>;
                })}
                <td style={{ padding: "12px 16px", textAlign: "right", fontFamily: "monospace", fontSize: 16, fontWeight: 600, color: "#FFB99F" }}>{fmtM2(grandTotal)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* ── Modale détail d'une cellule ── */}
      {detailModal && (
        <div onClick={function() { setDetailModal(null); }} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 2000, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div onClick={function(e) { e.stopPropagation(); }} style={{ background: "#fff", borderRadius: 14, maxWidth: 680, width: "100%", maxHeight: "85vh", overflow: "auto", boxShadow: "0 16px 48px rgba(0,0,0,0.15)" }}>
            <div style={{ padding: "18px 24px", background: "linear-gradient(135deg, #0f172a, #1e293b)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div>
                <h3 style={{ fontSize: 17, fontWeight: 500 }}><Search size="1em" /> {detailModal.cal.name}</h3>
                <p style={{ fontSize: 12, color: "#94a3b8", marginTop: 2 }}>{detailModal.month} {annee} · {fmtM2(detailModal.total)}</p>
              </div>
              <button onClick={function() { setDetailModal(null); }} style={{ background: "rgba(255,255,255,0.15)", border: "none", borderRadius: 8, cursor: "pointer", width: 32, height: 32, fontSize: 18, color: "#fff" }}><X size="1em" /></button>
            </div>
            <div style={{ padding: 20 }}>
              {detailModal.resas.length === 0 ? (
                <p style={{ color: "#94a3b8", textAlign: "center", padding: 20 }}>Aucune réservation</p>
              ) : (
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                  <thead>
                    <tr style={{ background: "#f8fafc", borderBottom: "1px solid #e2e8f0" }}>
                      <th style={{ padding: "8px 10px", textAlign: "left", fontSize: 10, fontWeight: 600, color: "#64748b", textTransform: "uppercase" }}>N° Résa</th>
                      <th style={{ padding: "8px 10px", textAlign: "left", fontSize: 10, fontWeight: 600, color: "#64748b", textTransform: "uppercase" }}>Arrivée → Départ</th>
                      <th style={{ padding: "8px 10px", textAlign: "center", fontSize: 10, fontWeight: 600, color: "#64748b", textTransform: "uppercase" }}>Nuits mois / Total</th>
                      <th style={{ padding: "8px 10px", textAlign: "right", fontSize: 10, fontWeight: 600, color: "#64748b", textTransform: "uppercase" }}>Montant résa</th>
                      <th style={{ padding: "8px 10px", textAlign: "right", fontSize: 10, fontWeight: 600, color: "#64748b", textTransform: "uppercase" }}>Part {detailModal.month}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detailModal.resas.map(function(r) {
                      return (
                        <tr key={r.id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                          <td style={{ padding: "8px 10px", fontFamily: "monospace", color: "#64748b" }}>{r.booking_ref ? String(r.booking_ref).replace(/\.0+$/, "") : "—"}</td>
                          <td style={{ padding: "8px 10px", fontFamily: "monospace", color: "#1e293b" }}>{formatDate(r.start)} → {formatDate(r.end)}</td>
                          <td style={{ padding: "8px 10px", textAlign: "center", fontFamily: "monospace", color: "#475569" }}>{r.nightsInMonth} / {r.totalNights}</td>
                          <td style={{ padding: "8px 10px", textAlign: "right", fontFamily: "monospace", color: "#475569" }}>{fmtM2(r.montantTotal)}</td>
                          <td style={{ padding: "8px 10px", textAlign: "right", fontFamily: "monospace", fontWeight: 600, color: "#16a34a" }}>{fmtM2(r.prorata)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr style={{ background: "#0f172a" }}>
                      <td colSpan={4} style={{ padding: "10px", color: "#fff", fontSize: 12, fontWeight: 500 }}>TOTAL {detailModal.month}</td>
                      <td style={{ padding: "10px", textAlign: "right", fontFamily: "monospace", fontSize: 13, fontWeight: 600, color: "#FFB99F" }}>{fmtM2(detailModal.total)}</td>
                    </tr>
                  </tfoot>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}


function LogsView({ logs, calendars }) {
  const calName = (id) => calendars.find(c => c.id === id)?.name || `#${id}`;
  const [tab, setTab] = React.useState("sync");
  const [auditLogs, setAuditLogs] = React.useState([]);
  const [loadingAudit, setLoadingAudit] = React.useState(false);
  const [filterUser, setFilterUser] = React.useState("");
  const [filterEntity, setFilterEntity] = React.useState("");

  React.useEffect(() => {
    if (tab === "audit") {
      setLoadingAudit(true);
      api.get("/audit?limit=200").then(data => setAuditLogs(data || [])).catch(() => setAuditLogs([])).finally(() => setLoadingAudit(false));
    }
  }, [tab]);

  const actionColor = { create: "#16a34a", update: "#5B5FE9", delete: "#dc2626", login: "#2563eb", sync: "#7c3aed" };
  const actionLabel = { create: "Création", update: "Modification", delete: "Suppression", login: "Connexion", sync: "Sync" };
  const entityLabel = { reservation: "Réservation", calendar: "Logement", user: "Utilisateur", cleaning_entry: "Saisie ménage", achat: "Achat", avance: "Avance" };
  const entityIcon  = { reservation: "", calendar: "", user: "", cleaning_entry: "", achat: "", avance: "" };

  const filteredAudit = auditLogs.filter(l =>
    (!filterUser   || l.username.toLowerCase().includes(filterUser.toLowerCase())) &&
    (!filterEntity || l.entity === filterEntity)
  );

  const fmtDate = (d) => {
    if (!d) return "—";
    try {
      return new Date(d + (d.includes("T") ? "" : "T00:00:00")).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
    } catch { return d; }
  };

  return (
    <main style={{ padding: "28px 32px 60px", maxWidth: 1280, margin: "0 auto" }}>
      <PageHeader
        title="Journaux"
        subtitle="Synchronisations iCal et traçabilité des actions utilisateurs"
      />

      {/* Tabs */}
      <div style={{ display: "inline-flex", background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusBtn, padding: 4, marginBottom: 20, gap: 2 }}>
        {[["sync", "Synchronisations", <RefreshCw/>], ["audit", "Journal d'activité", <Eye/>]].map(([key, label, icon]) => (
          <button key={key} onClick={() => setTab(key)} style={{
            padding: "8px 16px", borderRadius: 7, border: "none", cursor: "pointer", fontSize: 13, fontWeight: 600,
            background: tab === key ? T.brand : "transparent",
            color: tab === key ? "#fff" : T.text,
            display: "inline-flex", alignItems: "center", gap: 7, transition: "background .15s",
          }}>{React.cloneElement(icon, { size: 14 })}{label}</button>
        ))}
      </div>

      {tab === "sync" && (
        <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radius, boxShadow: T.shadowCard, overflow: "hidden" }}>
          <div style={{ padding: "14px 22px", borderBottom: `1px solid ${T.borderSoft}`, display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ width: 32, height: 32, borderRadius: 8, background: T.brandLight, color: T.brand, display: "flex", alignItems: "center", justifyContent: "center" }}><RefreshCw size={15}/></div>
            <h2 style={{ fontSize: 15, fontWeight: 700, color: T.text, margin: 0 }}>{logs.length} dernières synchronisations</h2>
          </div>
          {logs.length === 0 ? (
            <div style={{ textAlign: "center", padding: 56 }}>
              <div style={{ display: "inline-flex", width: 56, height: 56, borderRadius: 14, background: T.brandLight, color: T.brand, alignItems: "center", justifyContent: "center", marginBottom: 14 }}><RefreshCw size={26}/></div>
              <div style={{ fontSize: 14, color: T.text, fontWeight: 600 }}>Aucun journal — lancez une synchronisation</div>
            </div>
          ) : (
            <div>
              {logs.map((log, i) => {
                const statusColor = { success: T.green, error: T.red, running: T.blue }[log.status] || { fg: T.textMuted, bg: T.borderSoft };
                return (
                  <div key={log.id} style={{ padding: "13px 22px", borderBottom: i < logs.length - 1 ? `1px solid ${T.borderSoft}` : "none", display: "flex", alignItems: "center", gap: 14 }}>
                    <div style={{ width: 32, height: 32, borderRadius: 8, background: statusColor.bg, color: statusColor.fg, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      {log.status === "success" ? <Check size={15}/> : log.status === "error" ? <X size={15}/> : <Spinner size={14} color={statusColor.fg}/>}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 600, color: T.text }}>
                        {log.calendar_id ? calName(log.calendar_id) : "Sync globale"}
                        {log.message && <span style={{ color: T.textMuted, fontWeight: 500 }}> — {log.message}</span>}
                      </div>
                      <div style={{ fontSize: 11.5, color: T.textMuted, marginTop: 2 }}>
                        {log.events_found} trouvé(s) · {log.events_saved} sauvegardé(s) · {timeAgo(log.started_at)}
                      </div>
                    </div>
                    <span style={{ fontSize: 10.5, fontWeight: 700, color: statusColor.fg, textTransform: "uppercase", letterSpacing: ".08em", background: statusColor.bg, padding: "3px 9px", borderRadius: 999 }}>{log.status}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === "audit" && (
        <>
          {/* Filtres */}
          <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radius, boxShadow: T.shadowCard, padding: "12px 16px", marginBottom: 16, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: T.textMuted, fontWeight: 600 }}>
              <Search size={14}/> Filtrer :
            </div>
            <input value={filterUser} onChange={e => setFilterUser(e.target.value)} placeholder="Utilisateur…"
              style={{ padding: "7px 12px", borderRadius: T.radiusBtn, border: `1px solid ${T.border}`, background: T.bg, fontSize: 13, outline: "none", minWidth: 200 }} />
            <select value={filterEntity} onChange={e => setFilterEntity(e.target.value)}
              style={{ padding: "7px 12px", borderRadius: T.radiusBtn, border: `1px solid ${T.border}`, background: T.bg, fontSize: 13, outline: "none" }}>
              <option value="">Tous les types</option>
              {Object.entries(entityLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <span style={{ marginLeft: "auto", fontSize: 12, color: T.textMuted, fontWeight: 600 }}>{filteredAudit.length} entrée{filteredAudit.length > 1 ? "s" : ""}</span>
          </div>

          {loadingAudit ? (
            <div style={{ textAlign: "center", padding: 48, color: T.textMuted, display: "flex", alignItems: "center", justifyContent: "center", gap: 10 }}><Spinner size={16}/> Chargement…</div>
          ) : filteredAudit.length === 0 ? (
            <div style={{ textAlign: "center", padding: 56, background: T.surface, borderRadius: T.radius, border: `1px solid ${T.border}`, boxShadow: T.shadowCard }}>
              <div style={{ display: "inline-flex", width: 56, height: 56, borderRadius: 14, background: T.brandLight, color: T.brand, alignItems: "center", justifyContent: "center", marginBottom: 14 }}><Eye size={26}/></div>
              <div style={{ fontSize: 14, color: T.text, fontWeight: 600 }}>Aucune activité enregistrée</div>
            </div>
          ) : (
            <div style={{ background: T.surface, borderRadius: T.radius, border: `1px solid ${T.border}`, overflow: "hidden", boxShadow: T.shadowCard }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr>
                    {["Date", "Utilisateur", "Action", "Type", "Détail"].map(h => (
                      <th key={h} style={{ padding: "12px 16px", textAlign: "left", fontSize: 10.5, fontWeight: 700, color: T.textMuted, textTransform: "uppercase", letterSpacing: "0.08em", background: T.bg, borderBottom: `1px solid ${T.border}` }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredAudit.map((l, i) => {
                    const ac = actionColor[l.action] || T.textMuted;
                    return (
                      <tr key={l.id} style={{ borderBottom: i < filteredAudit.length - 1 ? `1px solid ${T.borderSoft}` : "none", transition: "background .1s" }}
                        onMouseEnter={e => e.currentTarget.style.background = T.bg}
                        onMouseLeave={e => e.currentTarget.style.background = "transparent"}>
                        <td style={{ padding: "12px 16px", fontSize: 12, color: T.textMuted, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{fmtDate(l.created_at)}</td>
                        <td style={{ padding: "12px 16px" }}>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                            <span style={{ width: 26, height: 26, borderRadius: "50%", background: T.brand, color: "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: 11 }}>
                              {l.username.slice(0,2).toUpperCase()}
                            </span>
                            <span style={{ fontSize: 13, fontWeight: 600, color: T.text }}>{l.username}</span>
                          </span>
                        </td>
                        <td style={{ padding: "12px 16px" }}>
                          <span style={{ fontSize: 11, fontWeight: 700, color: ac, background: ac + "1A", padding: "4px 11px", borderRadius: 999, textTransform: "uppercase", letterSpacing: "0.05em", display: "inline-block" }}>
                            {actionLabel[l.action] || l.action}
                          </span>
                        </td>
                        <td style={{ padding: "12px 16px", fontSize: 12.5, color: T.textMuted }}>
                          {entityLabel[l.entity] || l.entity}
                        </td>
                        <td style={{ padding: "12px 16px", fontSize: 12.5, color: T.text, maxWidth: 360 }}>{l.description || "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </main>
  );
}
