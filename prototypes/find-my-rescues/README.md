# Find My Past Rescues (Prototype)

A clickable static prototype showing how a Roadside Assistance member could search across their past rescues using a single search box.

> **SPEC-2 notice:** This is a static HTML/CSS/JS prototype using **fake data only**. It makes no backend calls, contains no secrets or real personal data, and is never built, deployed, or imported by `services/`, `tests/`, or `deploy/`.

## What's in the prototype

- **Single search box** — Instant client-side search across **location**, **notes**, **driver**, service type, and request ID, with multi-word matching and highlighted matches.
- **Quick-try chips & type filters** — One-click sample queries (`I-80`, `Sam`, `alternator`, `parking garage`, `flatbed`) and service-type pills (`All`, `Tow`, `Battery`, `Flat tyre`, `Lockout`, `Fuel`).
- **Clickable rescue detail panel** — Select any matching rescue to view full location, driver & unit, notes, resolution, coverage, and demo receipt/copy actions.
- **Empty state & reset** — Clear feedback when no rescues match, with a one-click reset.

## How to view

Open `index.html` directly in any browser (no build step or server required).
