# Design System: StreamDrill — Java Stream API Practice & Compiler
**Design Sources:** Synthesized from connected MCP references — **Awwwards** (`monolog`, `pp-neue-montreal`, `a-lign-studio`) and **21st.dev** (`MoonCalendar Theme`, `haassiib/tabs-roving-focus`).
**Access Model:** Local-first, zero sign-in, zero account friction — opens directly into reading and coding.

## 1. Visual Theme & Atmosphere
**Editorial Swiss Study & Calm Coding Desk** — inspired by the clean, flat, typography-led restraint of Awwwards Developer & Typography winners (`monolog`, `pp-neue-montreal`, `a-lign-studio`) paired with the neutral dual-polarity precision of 21st.dev's `MoonCalendar Theme`.

The interface rejects noisy SaaS chrome, neon glow, and authentication gates. It prioritizes two activities above everything else:
1. **Effortless Reading:** Generous whitespace, warm paper/ink contrast, comfortable `15px` prose rhythm (`1.7` line-height), and clearly framed method signatures and sample I/O.
2. **Focused Pure-Memory Coding:** A calm, flat split workspace pairing the problem brief beside a distraction-free, zero-autocomplete Java Monaco editor and an accessible keyboard-navigable test diff console.

Both **Warm Paper (Light)** and **Obsidian Ink (Dark)** themes are first-class citizens, switching both page surfaces and the Monaco Editor theme simultaneously.

## 2. Color Palette & Roles

### Warm Paper Mode (Daytime Editorial Reading)
* **Alabaster Paper** (`#F7F7F5`) — Primary page canvas (drawn from `a-lign-studio` `#F7F7F7` and `MoonCalendar` neutral light ground); eliminates sterile `#FFFFFF` glare during long study sessions.
* **Crisp Sheet White** (`#FFFFFF`) — Elevated reading specification pane, code editor canvas, problem cards, and table surfaces.
* **Warm Stone Well** (`#F0EFEA`) — Recessed code signature blocks, sample I/O frames, secondary button fills, and console chrome.
* **Parchment Hairline** (`#DDDDD5`) — Subtle `1px` architectural borders dividing panes, cards, and table rows (drawn from `monolog` `#DDDDD5`).
* **Editorial Charcoal** (`#1A1A1A`) — Primary headings, problem titles, active tabs, and high-contrast button fills (drawn from `pp-neue-montreal` `#1A1A1A`).
* **Graphite Ink** (`#4F4F4F`) — Problem description prose and secondary labels (drawn from `a-lign-studio` `#4F4F4F`).
* **Muted Stone** (`#73736C`) — Uppercase section kickers, metadata timestamps, and inactive tab labels.

### Obsidian Ink Mode (Low-Glare Nocturnal Coding)
* **Void Obsidian** (`#080807`) — Primary nocturnal backdrop (drawn from `monolog` `#080807`).
* **Carbon Sheet** (`#111110`) — Problem reading pane, editor surface, and dashboard cards.
* **Smoked Slate Well** (`#191917`) — Recessed code blocks, segmented controls, and console tabs.
* **Ash Hairline** (`#272724`) — Flat `1px` structural dividers.
* **Chalk Ivory** (`#F4F4F0`) — Primary headings and crisp monospace output text.
* **Warm Pewter** (`#A8A8A0`) — Body prose and secondary labels.
* **Dim Flint** (`#73736C`) — Section kickers and muted captions.

### Semantic Accents (Identical Discipline in Both Modes)
* **Editorial Vermilion** (`#D82F2F`) — Output mismatches, `javac` compiler diagnostics, Stream-Only Gate violations, overdue SM-2 reviews, and the zero-autocomplete indicator (drawn from `pp-neue-montreal` `#D82F2F`).
* **Forest Signal** (`#15803D` light / `#22C55E` dark) — Verified passing tests, exact Expected-vs-Actual matches, Submit Solution commit button, and `MASTERED` status.
* **Study Cobalt** (`#2563EB` light / `#60A5FA` dark) — Exploratory Run Code action, active focus rings, and accuracy bars.
* **Amber Bookmark** (`#B45309` light / `#F59E0B` dark) — Daily practice streak counter, toggleable operation hints, and predefined Java record callouts.

## 3. Typography Rules
* **UI & Reading Sans:** *Geist* / *Plus Jakarta Sans* (fallback: `Inter`, `-apple-system`, `sans-serif`)
  * **Problem Titles:** `22px`, Bold (`700`), tight negative tracking (`-0.025em`) for clear editorial presence.
  * **Problem Descriptions:** `15px`, Regular (`400`), relaxed line-height (`1.7`) constrained to comfortable reading measure so Java Stream requirements scan effortlessly in one pass.
  * **Section Kickers:** `10.5px`, SemiBold (`600`), uppercase with wide tracking (`+0.08em`) in Muted Stone (`#73736C`).
* **Code & Telemetry Monospace:** *Geist Mono* / *JetBrains Mono* (fallback: `ui-monospace`, `monospace`)
  * **Editor & Output:** `13.5px` (`22px` line-height) with ligatures enabled and `font-variant-numeric: tabular-nums` on every stopwatch, execution time, accuracy percentage, and SM-2 schedule date.

## 4. Component Stylings
* **Buttons:**
  * *Submit Solution (Primary Commit):* Crisp subtly rounded rectangle (`6px`), solid Forest Signal (`#15803D` / `#16A34A`) with pure white text and inline keyboard shortcut badge (`Ctrl+⇧+↵`).
  * *Run Code (Primary Exploratory):* Subtly rounded rectangle (`6px`), crisp flat outline (`1px` border) in Editorial Charcoal (`#1A1A1A`) / Chalk Ivory (`#F4F4F0`) with subtle fill on hover and inline shortcut badge (`Ctrl+↵`).
  * *Utility Controls (Hint, Reset, Theme, Focus):* Flat hairline bordered controls (`6px` corners) with quiet hover states and zero visual distraction.
* **Cards & Containers:**
  * *Flat Architectural Surfaces:* Medium rounded corners (`10px`) with `1px` Parchment (`#DDDDD5`) or Ash (`#272724`) hairlines and zero heavy drop shadows.
  * *Expected vs. Actual Comparison Boxes:* Subtly rounded (`8px`) cards with a `3px` semantic left rail (Forest Signal for exact match, Editorial Vermilion for mismatch) containing a clean 3-column monospace grid (**Input**, **Your Output**, **Expected Output**) with inline character-level diff underlining.
* **Accessible Roving-Focus Tabs (from 21st.dev `haassiib/tabs-roving-focus`):**
  * Underline-style tab bar supporting `ArrowLeft` / `ArrowRight` keyboard navigation, roving `tabIndex`, and full `aria-selected` / `aria-controls` linkage across **Test Results**, **Compiler / Runtime Errors**, and **Custom Input**.
* **Inputs & Forms:**
  * Recessed `6px` rounded fields in Warm Stone / Void Obsidian with clean `1px` strokes and accessible `2px` focus rings.

## 5. Layout Principles & Reduced Motion
* **Simple, Immediate Entry:** Opening the app lands directly in the Daily 5 practice workspace — zero splash screens, zero login modals, zero marketing fluff.
* **Balanced Reading-to-Coding Split:** Desktop viewport locks cleanly into an asymmetric **5 : 7** split (calm editorial problem reader on the left, Monaco editor + roving-focus console on the right), with a one-click **Focus Mode** toggle that hides the top drill strip when you want maximum vertical editor space.
* **Reduced Motion:** Respects `@media (prefers-reduced-motion: reduce)` globally — disabling transitions and spinner animations while preserving full visual feedback and keyboard reachability.
