---
version: 1
slug: "index-html"
primary_target: "index.html"
related_targets: ["src/styles.css"]
---

# Surface: Track&Tie app shell (all screens)

Mode: Operate. Mobile-first installed PWA, mostly iPhone home-screen. Screens: Bugün, Su, Kalori (+Hedefim), Ajanda, Daha, Rapor, Ayarlar.
Job: log water in one tap, glance at what's left today, add food via AI, tick todos, see next prayer time.
Constraints: no gamification clutter, not clinical, not childish/over-coloured; light + dark automatic; safe areas; 44px+ targets.

## Direction contract

THESIS: Every number of the day is a price card pinned on a semt pazarı stall: heavy condensed numerals on white card tags under a tarp-blue shell. Refuses the grey-card + blue-ring health-app default.

OWN-WORLD: Tarp blue #1f4fa3 header band with a scalloped awning edge; cool ground #eef0f3; white card tags (small top radius, larger bottom radius, punched hole); ink #141414; tomato #e0412b only for over-limit/late; lemon #f2c230 only for the "next up" strip. Barlow Condensed 700/800 numerals on a fixed 5-step ramp (78/54/36/24/18), system UI for text. Neutrals on a fixed 9-step ramp. Dark: night market, navy ground, tags one step lighter, same ink roles.

STORY: Glance at the big tags to see what's left today, tap a vessel, watch the tag re-price, move on.

FIRST VIEWPORT: Bugün: tarp header (date, Track&Tie), scalloped edge; wide water tag (78px numeral, meter, remaining + next reminder); kcal tag + one limit tag side by side; "Tek dokunuş" row of four vessels; lemon next-prayer strip; white bottom tab bar.
Signature interaction: tapping a vessel re-prices the water tag: numeral counts up to the new value and the tag swings once on its pin (instant under reduced motion).

FORM: Pazar Tezgâhı, grounded list position 7, seed:091f420a7d360686. Raises: one numeral face on a fixed 5-step size ramp (from bitmap specimen); preset grids repack in whole cells (from doujin catalog); remaining budget right-aligned in tabular figures (from cassette j-card); importance carried by numeral size, not colour (from star atlas); neutrals on a fixed step ramp (from exposure record).

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
