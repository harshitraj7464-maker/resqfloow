# RESQFLOW (SW-01) — Smart SOS & Nearest Volunteer Response System

React 18 + TypeScript + Tailwind CSS + Vite + Leaflet + Supabase Realtime.
Supports three roles:
- **User (`/portal`)**: One-tap 2-second hold SOS button, live GPS tracking with manual fallback, real-time responder tracking map, status timeline, cancellation, and direct **112** emergency call option.
- **Volunteer (`/volunteer`)**: Availability toggle (`Available` / `Busy` / `Offline`), live GPS sharing, skill profile, incoming SOS alert cards with countdown window (`ACCEPT` / `DECLINE` / `VIEW LOCATION`), and step-by-step response workflow (`En Route` → `Arrived` → `Help in Progress` → `Resolved`) with Google Maps navigation fallback.
- **Admin (`/dashboard`)**: Disaster Operations Center with live map (SOS + verified volunteers), unassigned/escalated incident highlights, volunteer verification & suspension roster, manual assignment/reassignment, 112 escalation flag, analytics, and audit timeline.

## AI Auto-Dispatch (Admin)
Admin → **AI Dispatch** tab (or the **AI Auto-Dispatch: ON/OFF** switch in the top bar).
- When ON, every waiting SOS (most severe first, then oldest) is assigned to the **nearest eligible volunteer**: verified, available, live GPS, right skills, free capacity, and not someone who already declined that SOS.
- Search rings widen automatically (5 → 15 → 35 → 75 → 150 km) only when nobody is close enough.
- SOS with no GPS fix are never guessed; they stay in the queue for manual assignment.
- Pick mode: *Nearest* (default) or *Balanced* (distance + skills + workload + reliability).
- Option to take over SOS that are waiting on a volunteer's accept window.
- Every decision is written to the incident timeline (`AI_AUTO_ASSIGNED`) and the AI decision log, and each SOS modal shows an **AI recommendation** with a one-click *AI Assign* button.
- It runs in the admin's browser, so it only assigns while the admin dashboard is open.

## Production Backend Setup (Supabase)
1. Create a project at [supabase.com](https://supabase.com).
2. In **SQL Editor**, run [`supabase/schema.sql`](supabase/schema.sql) and then [`supabase/migrations/002_sos_dispatch.sql`](supabase/migrations/002_sos_dispatch.sql).
3. Copy `.env.example` to `.env` and fill `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (or fill `window.RF_CONFIG` in `public/config.js`).
4. Create an admin user via Supabase Auth and promote their profile in SQL Editor:
   `update public.profiles set role = 'admin' where email = 'your-admin@example.com';`
5. Verify volunteers from the Admin Dashboard → **Volunteer Teams** tab before they receive real SOS dispatches.

> **Important**: If Supabase credentials are not configured, the app runs in **Local Development Fallback Mode** (single-browser `localStorage` + `BroadcastChannel`). Cross-device dispatch requires Supabase to be configured.

## Web Push Notifications (Optional)
In-app realtime alerts, Web Notifications API, and `/sw.js` service worker registration are included. To enable background Web Push across closed tabs, set `VITE_VAPID_PUBLIC_KEY` and deploy a Supabase Edge Function with your VAPID private key.

## Run & Test
```bash
npm install
npm run test
npm run build
npm run dev
```

---
## v7 additions
- **Real road routing** (OSRM, no key): route optimizer + SOS tracking draw roads and show road distance/ETA; auto-fallback to the Haversine estimate when offline.
- **PWA**: `manifest.webmanifest`, offline app shell in `public/sw.js`, "Install app" button, offline banner. Test on HTTPS (Vercel/Netlify) or `npm run build && npm run preview`.
- **Analytics page** (Admin → Analytics): KPIs, severity/status/type charts, last-7-days, busiest hours, CSV export.
- **Security**: run `supabase/migrations/003_security_hardening.sql` once in the Supabase SQL editor (blocks pre-assigned fake SOS, spoofed events/notifications, SOS spam).
- **Push alerts (still to do)**: needs your VAPID keys → put the public key in `public/config.js` and send pushes from a Supabase Edge Function.
