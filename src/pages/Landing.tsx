import { Link } from "react-router-dom";
import { MapPinned, Siren, Users, Zap } from "lucide-react";
import { Call112Button, InstallAppButton, Logo, ModeBanner } from "../components/ui";
import { useAuth, homeFor } from "../auth/AuthContext";

const FEATURES = [
  [
    "One-Tap Hold SOS",
    "2-second press-and-hold emergency activation with live GPS capture and 112 fallback.",
    Siren,
  ],
  [
    "Nearest Volunteer Dispatch",
    "Haversine matching selects verified, skilled, available responders and escalates automatically.",
    Users,
  ],
  [
    "Operations Command Center",
    "Realtime emergency state machine, volunteer roster verification, and a live map with Street View.",
    MapPinned,
  ],
] as const;

export default function Landing() {
  const { session } = useAuth();
  const cta = session ? (
    <Link className="btn" to={homeFor(session.role)}>
      {session.role === "admin"
        ? "Open Operations Dashboard"
        : session.role === "volunteer"
        ? "Open Volunteer Dashboard"
        : "Open Emergency SOS Portal"}
    </Link>
  ) : (
    <>
      <Link className="btn2" to="/login">
        Log in
      </Link>
      <Link className="btn" to="/signup">
        Sign up
      </Link>
    </>
  );

  return (
    <div className="min-h-screen">
      <nav className="mx-auto flex max-w-6xl items-center justify-between gap-2 p-4">
        <div className="flex items-center gap-3">
          <Logo />
          <ModeBanner />
        </div>
        <div className="flex items-center gap-2">
          <InstallAppButton />
            <Call112Button compact />
          {cta}
        </div>
      </nav>
      <section className="up relative mx-auto max-w-4xl px-4 pb-12 pt-16 text-center">
        <div className="hero-grid pointer-events-none absolute inset-x-0 -top-10 h-[420px]" aria-hidden />
        <img src="/logo.png" alt="" aria-hidden className="floaty relative mx-auto mb-6 h-20 w-20 rounded-3xl shadow-[0_18px_50px_-12px_rgba(21,112,239,.9)] ring-1 ring-white/20" />
        <span className="relative inline-flex items-center gap-1.5 rounded-full border border-blue-400/40 bg-blue-500/10 px-3 py-1 text-xs font-medium text-blue-200 backdrop-blur"><Zap className="h-3 w-3 text-cyan-300" />
          SW-01 · Smart SOS & Nearest Volunteer Response
        </span>
        <h1 className="relative mt-5 text-4xl font-extrabold tracking-tight text-white sm:text-6xl">
          Coordinating disaster relief.
          <br />
          <span className="text-gradient">Optimizing response.</span>
        </h1>
        <p className="relative mx-auto mt-5 max-w-xl text-lg text-slate-300">
          Saving time when every second matters — instant SOS activation, intelligent responder matching, and live operations tracking.
        </p>
        <div className="relative mt-8 flex flex-wrap justify-center gap-3">{cta}</div>
      </section>
      <section className="mx-auto grid max-w-6xl gap-4 px-4 pb-16 sm:grid-cols-3">
        {FEATURES.map(([t, d, Icon]) => (
          <div key={t} className="card group p-5 transition hover:-translate-y-1 hover:border-blue-400/50">
            <span className="mb-3 grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-blue-600 to-cyan-400 text-white shadow-[0_8px_20px_-8px_rgba(21,112,239,.9)]">
              <Icon className="h-5 w-5" />
            </span>
            <h3 className="font-semibold text-white">{t}</h3>
            <p className="mt-1 text-sm leading-relaxed text-slate-400">{d}</p>
          </div>
        ))}
      </section>
      <footer className="px-4 pb-8 text-center text-xs text-slate-500">
        RESQFLOW assists community volunteer coordination and does not replace government emergency services. In a life-threatening emergency, call 112.
      </footer>
    </div>
  );
}
