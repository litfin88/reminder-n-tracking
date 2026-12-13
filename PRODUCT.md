# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

delegated: Vite + vanilla JS (no framework), installable PWA with a hand-written service worker. Chosen for a zero-runtime-dependency, static deploy (GitHub Pages / Netlify / Cloudflare Pages) and easy extension by module. Optional Cloudflare Worker + D1 push server in `push-server/`.

## Users

The owner and a handful of friends, Turkish speakers, using it on their own phones — mostly iPhone, installed to the home screen. Used many times a day in short bursts: logging a glass of water in a second, snapping a meal photo, checking the next prayer time, ticking a todo.

## Product Purpose

Track&Tie is a personal "superapp": one place for the small daily tracking and reminders a person otherwise spreads across several apps. The primary job is water: reminding the user to drink until the end of the day and making logging effortless. Around it: calorie and macro tracking (with AI estimation from a food photo or a short description), todos with timed reminders, prayer times with notifications, and short reports. Success means the user actually drinks enough and keeps logging because it costs almost nothing.

## Positioning

Not a store app with accounts, ads, or subscriptions: everything stays on the device, each user brings their own Anthropic API key, and modules are added to fit the owner's own day (prayer times, Turkish foods and drinks like çay and ayran counted correctly).

## Operating Context

- Phone in one hand, often mid-task; logging must be a single tap with undo.
- Notifications are the main entry point (water, todo due times, prayer times). On iPhone they only arrive through Web Push from the push server while the app is closed.
- AI calls go straight from the device to Anthropic with the user's own key; reports are kept to 2–3 short paragraphs, macro numbers from the model are stored as-is and editable.

## Capabilities and Constraints

- Phase 1 (built): Bugün dashboard, water (presets, drinks with hydration factors, weight-based goal, sport/hot-day bonus, streak, 7-day chart), calories (photo/text AI, manual, favorites, goals incl. fiber/sugar/sodium, "Hedefim" goal panel with BMR/TDEE and weight log), agenda (todos with reminders, prayer times by city, Diyanet method), report (1/7/30 days + short AI comment, share), settings (API key, model, reminders, push server, prayer, backup/restore).
- Phase 2 (built): medication/vitamin (doses by time and weekday, notification with "Aldım" action, today's doses on Bugün, 7-day adherence), shopping list (multi-add, frequent items, cart, share), qibla compass (great-circle bearing, device compass, distance). Water reminders now say how much to drink right now (remaining split over the reminders left in the window, 150–500 ml) with a one-tap "+N ml içtim" action.
- Phase 2 (approved, not built): habits, sleep, workouts, focus timer, tesbih counter, Ramadan/fasting mode, prayer/kaza tracking, fridge-photo recipes, cross-device encrypted sync.
- Data lives in IndexedDB on the device; no accounts.
- Default AI model Claude Haiku 5.5; Sonnet/Opus selectable.

## Brand Commitments

- Name: **Track&Tie**.
- UI language: Turkish.
- Must not feel gamified (no badge/confetti/points clutter), clinical or hospital-like, or childish/over-coloured. Dense numbers are acceptable where they serve the task.

## Evidence on Hand

No logo, imagery, or brand assets exist yet. No users beyond the owner and friends; no testimonials or metrics to show.

## Product Principles

1. One tap beats a form: the most frequent actions (water, todo tick) never need typing.
2. The device is the source of truth; nothing leaves it except what the user's own key or push server needs.
3. Short over thorough: reports and AI text stay brief; numbers are shown, not narrated.
4. Modules join one calm daily surface instead of competing tabs.

## Accessibility & Inclusion

Large touch targets for one-handed use, automatic light/dark mode, respect for iOS safe areas and reduced motion. No specific additional requirement established.
