import { useState, useEffect, useCallback } from "react";

const API = "http://localhost:8000/api";

// ─── API helpers ──────────────────────────────────────────────────────────────

const api = {
  get: (path) => fetch(`${API}${path}`).then(r => { if (!r.ok) throw new Error(r.statusText); return r.json(); }),
  post: (path, body) => fetch(`${API}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined }).then(r => { if (!r.ok) throw new Error(r.statusText); return r.json(); }),
  patch: (path, body) => fetch(`${API}${path}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(r => { if (!r.ok) throw new Error(r.statusText); return r.json(); }),
  delete: (path) => fetch(`${API}${path}`, { method: "DELETE" }).then(r => { if (!r.ok && r.status !== 204) throw new Error(r.statusText); }),
};

// ─── Utilities ────────────────────────────────────────────────────────────────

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

// ─── Sub-components ───────────────────────────────────────────────────────────

const PlatformBadge = ({ platform }) => {
  const isBook = platform === "booking";
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 5,
      padding: "3px 10px", borderRadius: 20,
      background: isBook ? "#003580" : "#FF5A5F",
      color: "#fff", fontSize: 10, fontWeight: 700,
      letterSpacing: "0.06em", textTransform: "uppercase",
      fontFamily: "'DM Mono', monospace",
    }}>
      {isBook ? "Booking" : "Airbnb"}
    </span>
  );
};

const Pill = ({ status }) => {
  const map = {
    success: ["#0d2e1a", "#22c55e", "Synchronisé"],
    error:   ["#2e0d0d", "#ef4444", "Erreur"],
    running: ["#0d1a2e", "#3b82f6", "En cours…"],
    idle:    ["#162840", "#888", "En attente"],
  };
  const [bg, color, label] = map[status] || map.idle;
  return (
    <span style={{
      background: bg, color, border: `1px solid ${color}44`,
      padding: "2px 10px", borderRadius: 20,
      fontSize: 11, fontWeight: 600,
      fontFamily: "'DM Mono', monospace",
    }}>{label}</span>
  );
};

const Spinner = ({ size = 16, color = "#c8a97e" }) => (
  <>
    <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
      style={{ animation: "spin 0.8s linear infinite", flexShrink: 0 }}>
      <circle cx="12" cy="12" r="10" stroke={color} strokeWidth="2" strokeOpacity="0.2"/>
      <path d="M12 2a10 10 0 0110 10" stroke={color} strokeWidth="2" strokeLinecap="round"/>
    </svg>
  </>
);

const Toast = ({ message, type, onClose }) => {
  useEffect(() => { const t = setTimeout(onClose, 3500); return () => clearTimeout(t); }, []);
  const color = type === "success" ? "#22c55e" : type === "error" ? "#ef4444" : "#c8a97e";
  return (
    <div style={{
      position: "fixed", bottom: 24, right: 24, zIndex: 9999,
      background: "#112040", border: `1px solid ${color}55`,
      borderLeft: `3px solid ${color}`,
      padding: "14px 20px", borderRadius: 10,
      display: "flex", alignItems: "center", gap: 12,
      boxShadow: "0 8px 32px rgba(0,0,0,0.5)",
      animation: "slideIn 0.2s ease",
      maxWidth: 360,
    }}>
      <style>{`@keyframes slideIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}`}</style>
      <span style={{ color, fontSize: 16 }}>{type === "success" ? "✓" : type === "error" ? "✕" : "ℹ"}</span>
      <span style={{ fontSize: 13, color: "#e8e6e0", flex: 1 }}>{message}</span>
      <button onClick={onClose} style={{ background: "none", border: "none", color: "#555", cursor: "pointer", fontSize: 16 }}>×</button>
    </div>
  );
};

// ─── Main App ─────────────────────────────────────────────────────────────────

export default function App() {
  const [view, setView] = useState("main");
  const [calendars, setCalendars] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [logs, setLogs] = useState([]);
  const [syncStatus, setSyncStatus] = useState({});
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [toast, setToast] = useState(null);

  const showToast = (message, type = "success") => setToast({ message, type });

  const loadAll = useCallback(async () => {
    try {
      const [cals, resas, lg] = await Promise.all([
        api.get("/calendars"),
        api.get("/reservations"),
        api.get("/logs?limit=20"),
      ]);
      setCalendars(cals);
      setReservations(resas);
      setLogs(lg);
    } catch {
      showToast("Impossible de joindre l'API — vérifiez que le serveur tourne.", "error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadAll(); }, [loadAll]);

  const syncAll = async () => {
    setSyncing(true);
    const active = calendars.filter(c => c.active && c.ical_url);
    active.forEach(c => setSyncStatus(s => ({ ...s, [c.id]: "running" })));
    try {
      const results = await api.post("/sync/all");
      results.forEach(r => setSyncStatus(s => ({ ...s, [r.calendar_id]: r.status })));
      const ok = results.filter(r => r.status === "success").length;
      showToast(`${ok}/${results.length} calendrier(s) synchronisé(s)`, ok === results.length ? "success" : "error");
      await loadAll();
    } catch {
      showToast("Erreur lors de la synchronisation globale", "error");
    } finally {
      setSyncing(false);
    }
  };

  const syncOne = async (cal) => {
    setSyncStatus(s => ({ ...s, [cal.id]: "running" }));
    try {
      const r = await api.post(`/sync/${cal.id}`);
      setSyncStatus(s => ({ ...s, [cal.id]: r.status }));
      showToast(`${r.events_saved} réservation(s) importée(s)`, r.status);
      await loadAll();
    } catch {
      setSyncStatus(s => ({ ...s, [cal.id]: "error" }));
      showToast("Erreur lors de la synchronisation", "error");
    }
  };

  const lastSuccessLog = logs.find(l => l.status === "success");

  return (
    <div style={{ minHeight: "100vh", width: "100%", background: "#0d1b2e", fontFamily: "'DM Sans', sans-serif", color: "#e8e6e0", margin: 0, padding: 0, boxSizing: "border-box" }}>
      <style>{`*, *::before, *::after { box-sizing: border-box; } body, #root { margin: 0; padding: 0; width: 100%; background: #0d1b2e; }`}</style>
      <link href="https://fonts.googleapis.com/css2?family=DM+Sans:ital,wght@0,300;0,400;0,500;0,600;1,300&family=DM+Mono:wght@400;500&family=Cormorant+Garamond:ital,wght@0,600;1,400&display=swap" rel="stylesheet"/>

      {/* Header */}
      <header style={{
        borderBottom: "1px solid #1a2e45",
        padding: "0 40px", height: 60,
        display: "flex", alignItems: "center", justifyContent: "space-between",
        position: "sticky", top: 0, zIndex: 100,
        background: "rgba(13,27,46,0.92)", backdropFilter: "blur(12px)",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{
            width: 28, height: 28, borderRadius: 6,
            background: "linear-gradient(135deg, #c8a97e 0%, #8b6840 100%)",
            display: "flex", alignItems: "center", justifyContent: "center",
          }}>
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none">
              <rect x="3" y="4" width="18" height="16" rx="2" stroke="white" strokeWidth="1.8"/>
              <path d="M3 9h18M8 4v2M16 4v2" stroke="white" strokeWidth="1.8" strokeLinecap="round"/>
              <rect x="6" y="13" width="5" height="3" rx="0.5" fill="white" opacity="0.7"/>
              <rect x="13" y="13" width="5" height="3" rx="0.5" fill="white"/>
            </svg>
          </div>
          <span style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: 20, fontWeight: 600, color: "#c8a97e", letterSpacing: "0.02em" }}>
            CalSync
          </span>
          <span style={{
            marginLeft: 8, fontSize: 10, fontFamily: "'DM Mono', monospace",
            color: "#3a3a4a", background: "#112040", padding: "2px 8px", borderRadius: 4,
            border: "1px solid #1c3050"
          }}>v1.0</span>
        </div>

        <nav style={{ display: "flex", gap: 2 }}>
          {[["main", "Tableau de bord"], ["admin", "Administration"], ["logs", "Journaux"]].map(([v, label]) => (
            <button key={v} onClick={() => setView(v)} style={{
              padding: "5px 14px", borderRadius: 6, border: "none", cursor: "pointer",
              fontSize: 12, fontWeight: 500, fontFamily: "'DM Sans', sans-serif",
              background: view === v ? "#162840" : "transparent",
              color: view === v ? "#c8a97e" : "#555",
              transition: "all 0.15s",
            }}>{label}</button>
          ))}
        </nav>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ width: 6, height: 6, borderRadius: "50%", background: "#22c55e", boxShadow: "0 0 6px #22c55e" }} />
          <span style={{ fontSize: 11, color: "#555", fontFamily: "'DM Mono', monospace" }}>API connectée</span>
        </div>
      </header>

      {loading ? (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "calc(100vh - 60px)", gap: 12, color: "#555" }}>
          <Spinner size={20} /> <span style={{ fontSize: 14 }}>Chargement…</span>
        </div>
      ) : view === "main" ? (
        <MainView
          calendars={calendars}
          reservations={reservations}
          syncStatus={syncStatus}
          syncing={syncing}
          lastSync={lastSuccessLog?.finished_at}
          onSyncAll={syncAll}
          onSyncOne={syncOne}
        />
      ) : view === "admin" ? (
        <AdminView
          calendars={calendars}
          onRefresh={loadAll}
          showToast={showToast}
        />
      ) : (
        <LogsView logs={logs} calendars={calendars} />
      )}

      {toast && <Toast {...toast} onClose={() => setToast(null)} />}
    </div>
  );
}

// ─── Main View ────────────────────────────────────────────────────────────────

function MainView({ calendars, reservations, syncStatus, syncing, lastSync, onSyncAll, onSyncOne }) {
  const activeWithUrl = calendars.filter(c => c.active && c.ical_url);
  const bookingResas = reservations.filter(r => {
    const cal = calendars.find(c => c.id === r.calendar_id);
    return cal?.platform === "booking";
  });
  const airbnbResas = reservations.filter(r => {
    const cal = calendars.find(c => c.id === r.calendar_id);
    return cal?.platform === "airbnb";
  });

  return (
    <main style={{ padding: "36px 40px", width: "100%" }}>

      {/* Top bar */}
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", marginBottom: 36, flexWrap: "wrap", gap: 20 }}>
        <div>
          <h1 style={{
            fontFamily: "'Cormorant Garamond', serif",
            fontSize: 38, fontWeight: 600, margin: 0,
            color: "#e8e6e0", lineHeight: 1.15,
          }}>
            Disponibilités<br />
            <em style={{ color: "#c8a97e", fontStyle: "italic", fontWeight: 400, fontSize: 34 }}>& Réservations</em>
          </h1>
          {lastSync ? (
            <p style={{ margin: "8px 0 0", fontSize: 12, color: "#444", fontFamily: "'DM Mono', monospace" }}>
              Dernière sync réussie · {timeAgo(lastSync)}
            </p>
          ) : (
            <p style={{ margin: "8px 0 0", fontSize: 12, color: "#444" }}>Aucune synchronisation effectuée</p>
          )}
        </div>

        <button onClick={onSyncAll} disabled={syncing || activeWithUrl.length === 0} style={{
          padding: "13px 28px",
          borderRadius: 10, border: "none",
          cursor: syncing || activeWithUrl.length === 0 ? "not-allowed" : "pointer",
          background: syncing ? "#162840" : "linear-gradient(135deg, #c8a97e, #9a7040)",
          color: syncing ? "#555" : "#0d1b2e",
          fontWeight: 700, fontSize: 14,
          fontFamily: "'DM Sans', sans-serif",
          display: "flex", alignItems: "center", gap: 8,
          boxShadow: syncing ? "none" : "0 4px 24px rgba(200,169,126,0.25)",
          transition: "all 0.2s",
        }}>
          {syncing ? <Spinner size={16} color="#555" /> : (
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none">
              <path d="M4 12a8 8 0 018-8V2M20 12a8 8 0 01-8 8v2m0 0l3-3m-3 3l-3-3M4 12l-3 3m3-3L7 9" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
            </svg>
          )}
          {syncing ? "Synchronisation…" : "Tout synchroniser"}
        </button>
      </div>

      {/* Stats row */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginBottom: 24 }}>
        {[
          ["Calendriers actifs", activeWithUrl.length, "#c8a97e"],
          ["Total réservations", reservations.length, "#22c55e"],
          ["Logements", [...new Set(calendars.map(c => c.name))].length, "#3b82f6"],
        ].map(([label, val, color]) => (
          <div key={label} style={{
            background: "#0f2035", border: "1px solid #1a2e45",
            borderRadius: 10, padding: "16px 20px",
          }}>
            <div style={{ fontSize: 28, fontWeight: 700, color, fontFamily: "'DM Mono', monospace" }}>{val}</div>
            <div style={{ fontSize: 12, color: "#555", marginTop: 4 }}>{label}</div>
          </div>
        ))}
      </div>

      {/* Empty state */}
      {activeWithUrl.length === 0 && (
        <div style={{
          background: "#0f2035", border: "1px dashed #222",
          borderRadius: 12, padding: 32, textAlign: "center", color: "#444", marginBottom: 24,
        }}>
          <div style={{ fontSize: 32, marginBottom: 12 }}>📅</div>
          <p style={{ margin: 0, fontSize: 13 }}>
            Aucun calendrier configuré.{" "}
            <span style={{ color: "#c8a97e", cursor: "pointer" }}>Rendez-vous dans Administration</span> pour ajouter vos liens iCal.
          </p>
        </div>
      )}

      {/* Calendar cards */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 32 }}>
        {calendars.map(cal => {
          const calResas = reservations.filter(r => r.calendar_id === cal.id);
          const status = syncStatus[cal.id] || (cal.ical_url ? "idle" : "idle");
          return (
            <CalCard key={cal.id} cal={cal} status={status} resaCount={calResas.length} onSync={() => onSyncOne(cal)} />
          );
        })}
      </div>

      {/* Reservations */}
      {reservations.length > 0 && (
        <>
          <h2 style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: 24, margin: "0 0 16px", color: "#e8e6e0" }}>
            Réservations importées
          </h2>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
            <ResaList title="Booking.com" color="#003580" accentColor="#4a9eff" reservations={bookingResas} />
            <ResaList title="Airbnb" color="#FF5A5F" accentColor="#ff8a8e" reservations={airbnbResas} />
          </div>
        </>
      )}
    </main>
  );
}

function CalCard({ cal, status, resaCount, onSync }) {
  const isBook = cal.platform === "booking";
  const accent = isBook ? "#4a9eff" : "#ff7b7f";

  return (
    <div style={{
      background: "#0f2035",
      border: `1px solid ${status === "success" ? "#1a3a28" : status === "error" ? "#3a1a1a" : status === "running" ? "#1a2a3a" : "#1a2e45"}`,
      borderRadius: 12, padding: 22,
      display: "flex", flexDirection: "column", gap: 14,
      transition: "border-color 0.3s",
    }}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{
            width: 36, height: 36, borderRadius: 8,
            background: isBook ? "#003580" : "#FF5A5F",
            display: "flex", alignItems: "center", justifyContent: "center",
            flexShrink: 0,
          }}>
            <span style={{ color: "#fff", fontSize: 13, fontWeight: 700, fontFamily: "'DM Mono', monospace" }}>
              {isBook ? "B." : "Air"}
            </span>
          </div>
          <div>
            <div style={{ fontWeight: 600, fontSize: 14, color: cal.active ? "#e8e6e0" : "#555", lineHeight: 1.3 }}>{cal.name}</div>
            <PlatformBadge platform={cal.platform} />
          </div>
        </div>
        <Pill status={status === "running" ? "running" : cal.ical_url ? status : "idle"} />
      </div>

      <div style={{
        fontFamily: "'DM Mono', monospace", fontSize: 11, color: "#333",
        background: "#0d1b2e", borderRadius: 6, padding: "7px 10px",
        overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
      }}>
        {cal.ical_url || <span style={{ color: "#c8a97e66" }}>— URL iCal non renseignée —</span>}
      </div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        {status === "success" && (
          <span style={{ fontSize: 12, color: accent, fontFamily: "'DM Mono', monospace" }}>
            {resaCount} réservation{resaCount > 1 ? "s" : ""}
          </span>
        )}
        <div style={{ marginLeft: "auto" }}>
          {cal.ical_url && (
            <button onClick={onSync} disabled={status === "running"} style={{
              padding: "6px 14px", borderRadius: 6,
              border: `1px solid ${accent}44`,
              cursor: status === "running" ? "not-allowed" : "pointer",
              background: `${accent}11`, color: accent,
              fontWeight: 500, fontSize: 12,
              fontFamily: "'DM Sans', sans-serif",
              display: "flex", alignItems: "center", gap: 6,
              transition: "all 0.15s",
            }}>
              {status === "running" ? <Spinner size={12} color={accent} /> : null}
              {status === "running" ? "En cours…" : "Synchroniser"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function ResaList({ title, color, accentColor, reservations }) {
  if (!reservations.length) return null;
  return (
    <div style={{ background: "#0f2035", border: "1px solid #1a2e45", borderRadius: 12, overflow: "hidden" }}>
      <div style={{
        padding: "12px 18px", borderBottom: "1px solid #1a2e45",
        display: "flex", alignItems: "center", gap: 8,
        background: "#0d1b2e",
      }}>
        <div style={{ width: 8, height: 8, borderRadius: 2, background: color, flexShrink: 0 }} />
        <span style={{ fontWeight: 600, fontSize: 13 }}>{title}</span>
        <span style={{ marginLeft: "auto", fontSize: 11, color: "#555", fontFamily: "'DM Mono', monospace" }}>
          {reservations.length} événement{reservations.length > 1 ? "s" : ""}
        </span>
      </div>
      <div style={{ maxHeight: 280, overflowY: "auto" }}>
        {reservations.map((r, i) => (
          <div key={r.id} style={{
            padding: "11px 18px",
            borderBottom: i < reservations.length - 1 ? "1px solid #0e1f35" : "none",
            display: "flex", alignItems: "center", justifyContent: "space-between",
          }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 500, color: "#d8d6d0", marginBottom: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {r.summary || "Réservation"}
              </div>
              <div style={{ fontSize: 11, color: "#444", fontFamily: "'DM Mono', monospace" }}>
                {formatDate(r.start_date)} → {formatDate(r.end_date)}
              </div>
            </div>
            <div style={{
              width: 6, height: 6, borderRadius: "50%",
              background: accentColor, marginLeft: 12, flexShrink: 0,
            }} />
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Admin View ───────────────────────────────────────────────────────────────

function AdminView({ calendars, onRefresh, showToast }) {
  const [list, setList] = useState(calendars);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => { setList(calendars); }, [calendars]);

  const startEdit = (cal) => { setEditing(cal.id); setForm({ ...cal, ical_url: cal.ical_url || "" }); };

  const startCreate = () => {
    const tmp = { id: "new", name: "", platform: "airbnb", ical_url: "", active: true };
    setList(l => [...l, tmp]);
    setEditing("new");
    setForm(tmp);
  };

  const save = async () => {
    if (!form.name.trim()) { showToast("Le nom est requis", "error"); return; }
    setSaving(true);
    try {
      if (editing === "new") {
        await api.post("/calendars", { name: form.name, platform: form.platform, ical_url: form.ical_url || null, active: form.active });
        showToast("Calendrier créé", "success");
      } else {
        await api.patch(`/calendars/${editing}`, { name: form.name, platform: form.platform, ical_url: form.ical_url || null, active: form.active });
        showToast("Calendrier mis à jour", "success");
      }
      await onRefresh();
      setEditing(null);
    } catch {
      showToast("Erreur lors de l'enregistrement", "error");
    } finally {
      setSaving(false);
    }
  };

  const cancel = () => {
    setList(calendars);
    setEditing(null);
  };

  const remove = async (id) => {
    if (!confirm("Supprimer ce calendrier et toutes ses réservations ?")) return;
    try {
      await api.delete(`/calendars/${id}`);
      showToast("Calendrier supprimé", "success");
      await onRefresh();
    } catch { showToast("Erreur lors de la suppression", "error"); }
  };

  const toggle = async (cal) => {
    try {
      await api.patch(`/calendars/${cal.id}`, { active: !cal.active });
      await onRefresh();
    } catch { showToast("Erreur", "error"); }
  };

  return (
    <main style={{ padding: "36px 40px", maxWidth: 820, margin: "0 auto" }}>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", marginBottom: 28 }}>
        <div>
          <h1 style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: 34, fontWeight: 600, margin: 0 }}>Administration</h1>
          <p style={{ margin: "6px 0 0", fontSize: 13, color: "#555" }}>Gérez vos sources iCal Booking.com & Airbnb</p>
        </div>
        <button onClick={startCreate} style={{
          padding: "9px 18px", borderRadius: 8,
          border: "1px solid #c8a97e44", cursor: "pointer",
          background: "#c8a97e14", color: "#c8a97e",
          fontWeight: 600, fontSize: 13, fontFamily: "'DM Sans', sans-serif",
          display: "flex", alignItems: "center", gap: 6,
        }}>
          <span style={{ fontSize: 18, lineHeight: 1 }}>+</span> Ajouter
        </button>
      </div>

      {/* Help box */}
      <div style={{
        background: "#0f2035", border: "1px solid #1c3050", borderRadius: 10,
        padding: "16px 20px", marginBottom: 24, fontSize: 12, color: "#555", lineHeight: 1.8,
      }}>
        <strong style={{ color: "#c8a97e", display: "block", marginBottom: 4 }}>💡 Comment obtenir votre lien iCal ?</strong>
        <strong style={{ color: "#4a9eff" }}>Booking.com</strong> : Extranet → Calendrier → Exporter → Copier le lien iCal
        <br />
        <strong style={{ color: "#FF5A5F" }}>Airbnb</strong> : Tableau de bord hôte → Calendrier → Disponibilité → Exporter le calendrier
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {list.map(cal => (
          <div key={cal.id} style={{
            background: "#0f2035",
            border: `1px solid ${editing === cal.id ? "#c8a97e33" : "#1a2e45"}`,
            borderRadius: 12, padding: 20, transition: "border-color 0.2s",
          }}>
            {editing === cal.id ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <div style={{ display: "flex", gap: 12 }}>
                  <div style={{ flex: 1 }}>
                    <label style={lbl}>Nom du logement</label>
                    <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                      style={inp} placeholder="Ex : Appartement Paris Centre" autoFocus />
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
                  <input value={form.ical_url} onChange={e => setForm(f => ({ ...f, ical_url: e.target.value }))}
                    style={inp} placeholder="https://ical.booking.com/v1/export?t=…" />
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <label style={{ ...lbl, margin: 0 }}>Actif</label>
                  <Toggle checked={form.active} onChange={v => setForm(f => ({ ...f, active: v }))} />
                </div>
                <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                  <button onClick={cancel} style={{ ...btn, background: "#112030", color: "#666", border: "1px solid #222" }}>Annuler</button>
                  <button onClick={save} disabled={saving} style={{ ...btn, background: saving ? "#2a2a38" : "linear-gradient(135deg, #c8a97e, #9a7040)", color: saving ? "#666" : "#0d1b2e", border: "none" }}>
                    {saving ? "Enregistrement…" : "Enregistrer"}
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                <div style={{
                  width: 32, height: 32, borderRadius: 7, flexShrink: 0,
                  background: cal.platform === "booking" ? "#003580" : "#FF5A5F",
                  display: "flex", alignItems: "center", justifyContent: "center",
                }}>
                  <span style={{ color: "#fff", fontSize: 11, fontWeight: 700, fontFamily: "'DM Mono', monospace" }}>
                    {cal.platform === "booking" ? "B." : "Air"}
                  </span>
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 14, color: cal.active ? "#e8e6e0" : "#444" }}>{cal.name || "Sans nom"}</div>
                  <div style={{
                    fontSize: 11, fontFamily: "'DM Mono', monospace", color: "#333",
                    overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", marginTop: 2,
                  }}>
                    {cal.ical_url || <span style={{ color: "#c8a97e55" }}>URL non renseignée</span>}
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
                  <Toggle checked={cal.active} onChange={() => toggle(cal)} />
                  <button onClick={() => startEdit(cal)} style={iconBtn} title="Modifier">✏️</button>
                  <button onClick={() => remove(cal.id)} style={{ ...iconBtn, color: "#ef4444" }} title="Supprimer">🗑</button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </main>
  );
}

// ─── Logs View ────────────────────────────────────────────────────────────────

function LogsView({ logs, calendars }) {
  const calName = (id) => calendars.find(c => c.id === id)?.name || `#${id}`;

  return (
    <main style={{ padding: "36px 40px", maxWidth: 820, margin: "0 auto" }}>
      <h1 style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: 34, fontWeight: 600, margin: "0 0 6px" }}>Journaux</h1>
      <p style={{ margin: "0 0 24px", fontSize: 13, color: "#555" }}>Historique des 20 dernières synchronisations</p>

      {logs.length === 0 ? (
        <div style={{ textAlign: "center", color: "#444", padding: 48, fontSize: 14 }}>
          Aucun journal disponible — lancez une synchronisation.
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {logs.map(log => {
            const statusColor = { success: "#22c55e", error: "#ef4444", running: "#3b82f6" }[log.status] || "#555";
            return (
              <div key={log.id} style={{
                background: "#0f2035", border: "1px solid #1a2e45",
                borderLeft: `3px solid ${statusColor}`,
                borderRadius: "0 10px 10px 0", padding: "14px 18px",
                display: "flex", alignItems: "center", gap: 16,
              }}>
                <div style={{ width: 8, height: 8, borderRadius: "50%", background: statusColor, flexShrink: 0 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 500, color: "#d8d6d0" }}>
                    {log.calendar_id ? calName(log.calendar_id) : "Sync globale"}
                    {log.message && <span style={{ color: "#555", fontWeight: 400 }}> — {log.message}</span>}
                  </div>
                  <div style={{ fontSize: 11, color: "#444", fontFamily: "'DM Mono', monospace", marginTop: 3 }}>
                    {log.events_found} trouvé(s) · {log.events_saved} sauvegardé(s) · {timeAgo(log.started_at)}
                  </div>
                </div>
                <span style={{
                  fontSize: 10, fontWeight: 700, fontFamily: "'DM Mono', monospace",
                  color: statusColor, textTransform: "uppercase", letterSpacing: "0.06em", flexShrink: 0,
                }}>{log.status}</span>
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}

// ─── Micro-components ─────────────────────────────────────────────────────────

const Toggle = ({ checked, onChange }) => (
  <button onClick={() => onChange(!checked)} style={{
    width: 36, height: 20, borderRadius: 10, padding: 0,
    background: checked ? "#c8a97e" : "#1c3050",
    border: "none", cursor: "pointer", position: "relative",
    transition: "background 0.2s", flexShrink: 0,
  }}>
    <div style={{
      width: 14, height: 14, borderRadius: 7, background: "#fff",
      position: "absolute", top: 3, left: checked ? 19 : 3,
      transition: "left 0.2s",
    }} />
  </button>
);

const lbl = {
  display: "block", fontSize: 10, fontWeight: 600, color: "#555",
  marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.08em",
  fontFamily: "'DM Mono', monospace",
};

const inp = {
  width: "100%", padding: "9px 12px", borderRadius: 7,
  border: "1px solid #222", background: "#0d1b2e",
  color: "#e8e6e0", fontSize: 13, fontFamily: "'DM Mono', monospace",
  outline: "none", boxSizing: "border-box",
};

const btn = {
  padding: "8px 18px", borderRadius: 7, cursor: "pointer",
  fontSize: 13, fontWeight: 600, fontFamily: "'DM Sans', sans-serif",
};

const iconBtn = {
  background: "none", border: "none", cursor: "pointer",
  fontSize: 14, padding: "4px 6px", borderRadius: 4,
};
