# Omnix — Launch Film Plan (v3, brag-slim)

**One-line:** A single continuous camera take through Omnix's real landing-page design language — the site's own black + emerald editorial system comes alive, and a cursor drives the product from headline → workspace → grounded chat → notebook → 0.874 payoff → 22 guides → CTA → logo lockup.

**Angle:** The site itself is the set. No generic tech-HUD cards, no crossfades, no Inter. Every pixel uses the live site's real design tokens, typography, components, icons, copy and logo.

**Hook (0–3.0s):** "The better way to build with your data." waterfall-slams in with Manrope display type over the site's tilted workspace collage and floating squircle tiles — then an oversized cursor clicks the workspace card and the card *is* the workspace.

**Highlights:**
1. **Shared-element morph** (3.0–3.9s): the tilted `Omnix Workspace` collage card un-tilts and expands into the full interactive workbench (Dataset → Chat → Notebook tabs driven by the cursor).
2. **Payoff with stillness-before-climax** (10.0–11.7s): `▶ Run` click → 0.4s music drop-out → `ROC-AUC: 0.874` detonates with ticker lock, shockwave and squircle particle burst.
3. **Zoom-through into 22 guides → cut-the-curve to CTA → logo ignition** (11.7–21.0s): push through the number into the floating squircle guide wall, whip left to "Your data deserves better than spreadsheets.", click **Get Started Free** → logo lockup + `omnix-ruby.vercel.app`.

**Punchline:** Your data deserves better than spreadsheets. — `omnix-ruby.vercel.app`

**Tone:** `chaotic × polished` freeform — editorial restraint in the design, relentless kinetic confidence in the motion. Dopamine through speed, scale and physics; never through cheap neon glow.

**Visual identity (from live site, dark theme):**
- Canvas `#000`; elevated `#0a0a0a`; cards `#0d0d0d`; muted `#141414`; borders `rgba(255,255,255,.08/.16)`; text `#f5f5f5` / `#a3a3a3` / `#737373`; primary emerald `oklch(0.82 0.18 149)` = `#60e380`.
- Type: **Manrope** (display + body, tracking `-0.048em`, line-height 0.96–0.97) and **JetBrains Mono** (labels, code, filenames). Real `logo.png` mark.
- Motifs: 25%-radius squircle tiles, tilted collage cards, device-frame bezel, laurel "22 ML & DL Guides" badge, mono filename chips, emerald pill CTA.

**Format:** landscape 1920×1080, 30 fps, **21.0 s** (42 beats @ 120 BPM). No bundled music/SFX — original score synthesized in-repo with numpy; single self-contained HTML composition.

## Storyboard (times are absolute, 120 BPM = 0.5 s/beat)

| Time | Beat | Scene / action | Motion & seam | Audio |
|---|---|---|---|---|
| 0.00–3.00 | Hero | Header, 3-line headline "The better way / to build with / your data.", subcopy, CTA buttons, laurel badge; tilted Omnix Workspace card, Omnix Run device card, 5 squircle tiles | Waterfall line masks (power4.out), collage spring-in (back.out 1.5), continuous camera push 1.00→1.045; cursor enters bottom (2.25) → tip on workspace card (2.85) | 0.0 impact + four-on-floor groove, bass, arp, pad (A minor) |
| 3.00–3.85 | Seam 1 | Cursor click → workspace card shell un-tilts and morphs to full-screen workbench | Shared-element morph (translate 230,-10 → 0; scale 0.41 → 1; rot -4° → 0°), hero text exits left -230 power4.in, side cards swept left; UI staggers in as frame lands | Click + morph whoosh + sub drop |
| 3.85–5.75 | Workspace · Dataset | Dataset tab active: schema & missing-values bars fill, rows counter 0→7,043 | Staged reveals + bar fills, counter ticker; cursor drifts to Chat tab (5.35→5.72) | Groove continues, soft UI ticks |
| 5.75–8.75 | Workspace · Chat | Tab click → Chat pane swaps; user bubble "Which metric should I optimize?" → grounded answer streams with `model_evaluation.txt` citation | Nudge-curve tab pill + pane swap (out left / in right); streaming typewriter 6.3–7.0; held 7.0–8.5; cursor glides to Notebook tab 8.35→8.72 | Tab click + tiny stream ticks |
| 8.75–10.00 | Workspace · Notebook | Notebook tab → code lines whip in (`RandomForestClassifier`, `model.fit`), `▶ Run` button; cursor glides to Run | Pane swap, code line stagger; cursor click at 10.00 | Tab click, riser into click |
| 10.00–10.40 | Stillness | Click lands — music drops, workspace dims, **0.4 s dramatic comma** | Button squash, backdrop blur 2 px, no other motion | Drop-out: filtered pad + short riser only |
| 10.40–11.75 | Payoff | stdout panel detonates: `ROC-AUC` ticker rolls 0.000 → **0.874**, lock punch, shockwave, squircle particle burst | Card scale 0.55→1 expo.out; ticker 10.45–10.95; lock punch 10.95–11.15; held to 11.7 | 10.4 impact + sub boom + chord stab, 10.95 lock chime |
| 11.75–12.30 | Seam 2 (Z push) | Push-through the payoff card into "Grounded in 22 ML & DL guides." | Outgoing grows 1→2.2 + blur 18 px; incoming world grows 0.82→1 expo.out (same Z sign) | Push whoosh + reverse swell |
| 12.30–14.60 | Guides | Giant `22` ticks 0→22; 6 guide squircle tiles cascade with names + `.txt` filenames; BM25 scan beam sweeps tiles left→right | Tile waterfall (stagger 0.125 s, back.out), scan-beam highlight pulse, staged note fade-in | 6 ascending plucks (A C D E G A) on tile lands, airy scan sweep |
| 14.60–15.35 | Seam 3 (Cut-the-Curve ←) | Guides content whips left; CTA enters from right with carried squircle tile marks | Outgoing x 0→−250 power4.in (fade done ~25% travel); incoming +250→0 power4.out, ignites at 0.35 | Leftward whip + snare roll |
| 15.35–16.50 | CTA | "Your data deserves / better than spreadsheets." waterfall entry, subcopy, Get Started Free / How it works; cursor enters, glides, hovers | Line masks power4.out, edge tiles slide in; cursor 15.65→16.15; click 16.50 | Groove peak, riser into 16.5 |
| 16.50–17.15 | Seam 4 (Z push) | Click → CTA pushes past camera; logo + "Omnix" wordmark ignite | CTA 1→1.32 + blur 12 fade; finale world 0.84→1 expo.out; logo back.out + ring burst | 16.5 big impact + final chord (Am9), logo chime |
| 17.15–18.30 | Finale | Tagline "The better way to build with your data.", emerald URL pill `omnix-ruby.vercel.app`, 4 feature chips, dim squircle marks | Mask-up tagline, pill back.out 17.72–18.08, chip stagger pops 18.22+ | Pill bell 17.72, chip ticks 18.22+, pad/arp resolve |
| 18.30–21.00 | Lockup hold | Settled final frame; URL pill light sweep 19.16–19.72; hold to 21.0 (poster at 19.85) | Single staged shine sweep, zero idle wobble | Sparkle chime 19.16–19.72, chord ring-out, fade 20.2–21.0 |

**Poster:** t = 19.85 s — settled lockup (logo, Omnix, tagline, URL pill, chips) baked as frame 0.
**Share copy:** 1–3 sentences naming the real workflow and `https://omnix-ruby.vercel.app`.
