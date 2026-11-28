import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bell, Download, PhoneCall, Radio, ShieldAlert, WifiOff } from "lucide-react";
import { AppNotification, EmergencySeverity, EmergencyStatus, Role } from "../types/sos";
import { isSupabaseConfigured } from "../lib/supabase";
import {
  getLocalNotifications,
  markAllLocalNotificationsRead,
  markLocalNotificationRead,
} from "../services/notifications";
import { subscribeLocalSync } from "../services/dispatchEngine";
import { statusLabel } from "../services/stateMachine";

export const Logo = () => (
  <Link to="/" className="group flex items-center gap-2.5 font-extrabold tracking-wide text-white">
    <img
      src="/logo.png"
      alt="RESQFLOW logo"
      width={36}
      height={36}
      className="h-9 w-9 rounded-xl shadow-[0_6px_18px_-6px_rgba(21,112,239,.8)] ring-1 ring-white/15 transition group-hover:scale-105"
    />
    <span className="text-[17px] leading-none">
      RESQ<span className="text-gradient">FLOW</span>
    </span>
  </Link>
);

export const SEVERITY_BADGE: Record<EmergencySeverity, string> = {
  CRITICAL: "text-red-200 border-red-500/60 bg-red-600/25",
  HIGH: "text-orange-200 border-orange-500/50 bg-orange-500/20",
  MEDIUM: "text-amber-200 border-amber-500/50 bg-amber-500/15",
  LOW: "text-blue-200 border-blue-500/50 bg-blue-500/15",
};

export const STATUS_BADGE: Record<EmergencyStatus, string> = {
  SOS_CREATED: "text-red-200 border-red-500/50 bg-red-500/20",
  SEARCHING_FOR_VOLUNTEER: "text-amber-200 border-amber-500/50 bg-amber-500/20",
  VOLUNTEER_ALERTED: "text-amber-100 border-amber-400/60 bg-amber-500/25",
  ASSIGNED: "text-blue-200 border-blue-500/50 bg-blue-500/20",
  VOLUNTEER_EN_ROUTE: "text-cyan-200 border-cyan-500/50 bg-cyan-500/20",
  VOLUNTEER_ARRIVED: "text-emerald-200 border-emerald-500/50 bg-emerald-500/20",
  HELP_IN_PROGRESS: "text-emerald-200 border-emerald-400/60 bg-emerald-600/25",
  RESOLVED: "text-emerald-300 border-emerald-500/40 bg-emerald-500/15",
  CANCELLED: "text-slate-300 border-slate-500/40 bg-slate-600/20",
  UNABLE_TO_ASSIGN: "text-red-200 border-red-500/60 bg-red-600/25",
};

export function StatusPill({ status }: { status: EmergencyStatus }) {
  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${STATUS_BADGE[status]}`}>
      {statusLabel(status)}
    </span>
  );
}

export function SeverityPill({ severity }: { severity: EmergencySeverity }) {
  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-bold tracking-wider ${SEVERITY_BADGE[severity]}`}>
      {severity}
    </span>
  );
}

export function ModeBanner() {
  const prod = isSupabaseConfigured();
  if (prod) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300">
        <Radio className="h-3 w-3 animate-pulse" />
        LIVE BACKEND
      </span>
    );
  }
  return (
    <span
      title="Supabase credentials are not configured. Running in single-browser local development fallback mode."
      className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-300"
    >
      <ShieldAlert className="h-3 w-3" />
      LOCAL DEV MODE (Single-Browser)
    </span>
  );
}

export function Call112Button({ compact = false }: { compact?: boolean }) {
  return (
    <a
      href="tel:112"
      className={
        compact
          ? "inline-flex items-center gap-1.5 rounded-lg border border-red-500/60 bg-red-600/20 px-3 py-1.5 text-xs font-bold text-red-200 transition hover:bg-red-600/35"
          : "inline-flex w-full items-center justify-center gap-2 rounded-xl border border-red-500/70 bg-red-950/60 px-4 py-3 text-sm font-bold text-red-100 transition hover:bg-red-900/70 focus:outline-none focus:ring-2 focus:ring-red-400"
      }
      aria-label="Call India National Emergency Services 112"
    >
      <PhoneCall className="h-4 w-4 text-red-400" />
      {compact ? "Call 112" : "Call Emergency Services (112)"}
    </a>
  );
}

export function NotificationBell({ userId, role }: { userId: string; role: Role }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[]>([]);

  useEffect(() => {
    const refresh = () => setItems(getLocalNotifications(userId, role));
    refresh();
    const unsub = subscribeLocalSync(refresh);
    const id = setInterval(refresh, 3000);
    return () => {
      unsub();
      clearInterval(id);
    };
  }, [userId, role]);

  const unread = items.filter((n) => !n.read).length;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="btn2 relative !px-2.5 !py-2"
        aria-label={`Notifications (${unread} unread)`}
      >
        <Bell className="h-4 w-4" />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 grid h-4 min-w-[16px] place-items-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
            {unread}
          </span>
        )}
      </button>

      {open && (
        <div className="card absolute right-0 z-50 mt-2 w-80 max-w-[90vw] p-3 text-xs shadow-2xl">
          <div className="mb-2 flex items-center justify-between border-b border-[#1b2a4f] pb-2">
            <span className="font-semibold text-white">Notifications</span>
            {items.length > 0 && (
              <button
                type="button"
                className="text-blue-400 hover:underline"
                onClick={() => {
                  markAllLocalNotificationsRead(userId, role);
                  setItems(getLocalNotifications(userId, role));
                }}
              >
                Mark all read
              </button>
            )}
          </div>
          {items.length === 0 ? (
            <p className="py-4 text-center text-slate-400">No notifications yet.</p>
          ) : (
            <ul className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {items.slice(0, 12).map((n) => (
                <li
                  key={n.id}
                  onClick={() => {
                    markLocalNotificationRead(n.id);
                    setItems(getLocalNotifications(userId, role));
                  }}
                  className={`cursor-pointer rounded-lg border p-2.5 transition ${
                    n.read
                      ? "border-[#16244a] bg-[#0a1124]/60 text-slate-400"
                      : "border-blue-500/40 bg-blue-500/10 text-slate-100"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{n.title}</span>
                    <span className="text-[10px] text-slate-500">
                      {new Date(n.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] leading-relaxed">{n.body}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** Shows an "Install app" button when the browser allows installing RESQFLOW to the home screen. */
export function InstallAppButton() {
  const [evt, setEvt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setEvt(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!evt) return null;
  return (
    <button
      type="button"
      className="btn2 !px-3 !py-1.5 text-xs"
      onClick={async () => {
        await evt.prompt();
        await evt.userChoice.catch(() => null);
        setEvt(null);
      }}
    >
      <Download className="mr-1.5 h-3.5 w-3.5" /> Install app
    </button>
  );
}

/** Thin banner shown when the device loses internet. */
export function OfflineBanner() {
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  if (online) return null;
  return (
    <div className="sticky top-0 z-[60] flex flex-wrap items-center justify-center gap-2 bg-amber-500 px-3 py-1.5 text-center text-xs font-semibold text-amber-950">
      <WifiOff className="h-3.5 w-3.5" />
      No internet connection. SOS cannot reach responders — call <a className="underline" href="tel:112">112</a> or send an SMS.
    </div>
  );
}
