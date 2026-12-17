---
name: Lattice
description: Find papers, check evidence and write a report in a single research workspace.
colors:
  ink: "#1c1e24"
  ink-soft: "#31333c"
  ink-body: "#454852"
  muted-strong: "#565a65"
  muted: "#666974"
  ornament: "#a1a4ae"
  card: "#ffffff"
  field: "#ffffff"
  raised: "#f7f8fa"
  paper: "#ffffff"
  sidebar-paper: "#f8f8f9"
  sunken: "#eff0f3"
  selected: "#e9edff"
  track: "#e6e8ed"
  cream: "#fff4d6"
  line-soft: "#edeef1"
  line: "#e4e5e9"
  line-strong: "#d3d5dc"
  line-bold: "#a1a4ae"
  hub-ink: "#202332"
  hub-ink-deep: "#151826"
  on-dark: "#ffffff"
  on-dark-accent: "#ff9ccb"
  on-dark-for: "#6fdc9a"
  on-dark-against: "#ff8f78"
  on-dark-note: "#ffd166"
  accent: "#3b58e4"
  accent-strong: "#304fdd"
  on-accent: "#ffffff"
  accent-soft: "#c4ceff"
  accent-ember: "#304fdd"
  accent-rust: "#203bb7"
  accent-line-strong: "#98a9fb"
  accent-line: "#d2dafe"
  accent-wash: "#e6ebff"
  accent-tint: "#f2f4ff"
  origin-external: "#6e56cf"
  origin-experiment: "#14ae5c"
  origin-hypothesis: "#e03e8c"
  external-line: "#d5cdf5"
  external-tint: "#f3f0fd"
  notice: "#f08c00"
  notice-text: "#9a5b00"
  notice-line: "#f7d6a6"
  notice-tint: "#fff6e8"
  relation-supports: "#14ae5c"
  relation-contradicts: "#f24822"
  relation-refines: "#8f8f8f"
  relation-same: "#9747ff"
  relation-explains: "#0f9fa8"
  for-text: "#0b7a3e"
  for-line: "#7fd1a3"
  for-line-soft: "#cdeedb"
  for-tint: "#e6f7ed"
  for-wash: "#f3fbf6"
  against-text: "#c4320a"
  against-tint: "#fdeeea"
  sage: "#07703a"
  sage-bright: "#14ae5c"
  project-terracotta: "#e5533d"
  project-amber: "#f08c00"
  project-olive: "#7a9a01"
  project-sage: "#14ae5c"
  project-teal: "#0f9fa8"
  project-blue: "#0c8ce9"
  project-plum: "#9747ff"
  project-rose: "#e03e8c"
  sticky-yellow: "#ffef9f"
  sticky-pink: "#ffc9e0"
  sticky-green: "#c5f2d4"
  sticky-blue: "#c7e4ff"
  scrim-light: "rgba(0, 0, 0, .32)"
  scrim: "rgba(0, 0, 0, .5)"
  sky: "#fdfbf4"
  night: "#171a24"
  ultramarine: "#244adf"
typography:
  display:
    fontFamily: "Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "28px"
    fontWeight: 650
    lineHeight: 1.25
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "28px"
    fontWeight: 650
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1.5
    letterSpacing: "-0.02em"
  claim:
    fontFamily: "Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "16px"
    fontWeight: 550
    lineHeight: 1.5
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
  body-ui:
    fontFamily: "Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "14px"
    fontWeight: 500
    lineHeight: 1.5
  control:
    fontFamily: "Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1.2
  label:
    fontFamily: "Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.5
  mono:
    fontFamily: "JetBrains Mono, ui-monospace, Cascadia Mono, Consolas, monospace"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.4
    fontFeature: "tnum"
  landing-hero:
    fontFamily: "Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "clamp(64px, 6.9vw, 96px)"
    fontWeight: 590
    lineHeight: 1.04
    letterSpacing: "-0.051em"
rounded:
  xs: "4px"
  sm: "6px"
  md: "8px"
  lg: "12px"
  xl: "16px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  2xl: "32px"
  canvas-inset: "16px"
  panel: "28px 32px"
components:
  button-primary:
    backgroundColor: "{colors.accent-strong}"
    textColor: "{colors.on-accent}"
    typography: "{typography.control}"
    rounded: "{rounded.md}"
    padding: "8px 14px"
  button-primary-hover:
    backgroundColor: "{colors.accent-rust}"
  button-ghost:
    backgroundColor: "{colors.field}"
    textColor: "{colors.ink-soft}"
    typography: "{typography.control}"
    rounded: "{rounded.sm}"
    padding: "7px 12px"
  button-ghost-hover:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.ink}"
  input:
    backgroundColor: "{colors.field}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "7px 10px"
  topbar:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    height: "56px"
  sidebar:
    backgroundColor: "{colors.sidebar-paper}"
    width: "224px"
  tabs-segmented:
    backgroundColor: "{colors.sunken}"
    textColor: "{colors.muted-strong}"
    typography: "{typography.control}"
    rounded: "{rounded.md}"
    padding: "3px"
  tab-active:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "6px 12px"
  nav-item-active:
    backgroundColor: "{colors.selected}"
    textColor: "{colors.accent-rust}"
    rounded: "{rounded.sm}"
    padding: "8px 10px"
  floating-panel:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink-soft}"
    rounded: "{rounded.lg}"
    padding: "10px"
  legend-chip:
    backgroundColor: "transparent"
    textColor: "{colors.ink-soft}"
    typography: "{typography.control}"
    rounded: "{rounded.sm}"
    padding: "6px 8px"
  zoom-button:
    backgroundColor: "transparent"
    textColor: "{colors.ink-soft}"
    rounded: "{rounded.sm}"
    size: "32px"
  web-card:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    width: "210px"
  web-card-hub:
    backgroundColor: "{colors.hub-ink}"
    textColor: "{colors.on-dark}"
    typography: "{typography.claim}"
    rounded: "{rounded.xl}"
    width: "300px"
  panel:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "28px 32px"
  toast:
    backgroundColor: "{colors.hub-ink}"
    textColor: "{colors.on-dark}"
    typography: "{typography.control}"
    rounded: "{rounded.md}"
---

# Lattice design system

Lattice follows one research question from the first paper to a report. Show readers what they can do with a source, then give them room to read it. Use the original navy mark with linked nodes, clear language and blue actions on the public page and in the workspace.

## Public page

The opening scene frames two lines of large type above a blue mountain valley. Keep the river and distant horizon visible below the actions. The paper plane follows its dashed path once. With reduced motion it starts in its final position. The headline, navigation, controls, birds and plane are live text or vectors. Only the landscape is a raster.

Use warm ivory for the sky, deep ink for the headline and ultramarine for the italic phrase. Inter carries the headline and controls. Newsreader italic marks the outcome in each major heading. Keep this pairing on the public page. At phone widths, recompose the illustration under the actions and tuck the secondary navigation into the menu.

The example follows the same fictional bean study through paper discovery, evidence review and writing. Each section links to the corresponding sample view. The guided tour opens on the same landscape and invites a prediction about the two seedlings. Allow a direct path to setup. Always start real projects with a blank question and fresh consent. Label fictional material where it appears. Keep the age guidance, data choices, safe use and licences easy to reach.

## Workspace

Use a white reading surface, a soft grey sidebar, fine dividers and charcoal text. Reserve cobalt for selected views, interactive links, the focus ring and primary actions. The project welcome screen echoes the landing illustration. Reading and editing screens keep the background clear.

- At 1024px and above, a 224px sidebar groups global destinations, six project views with their keyboard shortcuts, recent work and account settings. Collapse it to a 62px icon rail. Keep the project links in place across views and store the preference on the device.
- The 56px top bar holds project context, project actions and the account menu. Compact layouts move the same six controls to a horizontal row and show the global menu on demand. The offline preview also uses that row.
- Use Inter at 28px for page titles, 16px for sections and prominent findings, 14px for body text and 12px for metadata. Use medium weight for controls and semibold headings. Keep paragraphs regular and let claims and source titles wrap.
- Space related controls by 4–8px, rows by 8–16px and sections by 24–32px. Use compact rounded rectangles for actions. Reserve elevation for controls floating above the map, cards that can move and open overlays.
- Keep keyboard focus visible. Preserve the number shortcuts, Escape dismissal and native input behaviour. The map supports pointer, keyboard and touch interaction.

## Evidence and provenance

The idea map uses a dotted surface and charcoal hypothesis cards. White evidence cards are linked by labelled relationships. Pair origin colours with shapes and relation colours with line patterns. Preserve users’ project and note colours. A quote, its source and its relationship to the question should remain available together.

Use **Question** for the current working hypothesis and its previous versions. **Research** connects project gaps to papers. **Evidence** groups findings by source. **Idea map** shows relationships. **Insights** highlights disagreements and missing evidence. **Report** brings reviewed findings together with their citations, leaving methods and conclusions to the author.

## Implementation and assets

Shared colours, text sizes, corners and shadow values live in `tokens.css`. `shell.css` defines navigation and the workspace frame. `landing.css` owns the public composition. Keep origin, relation, project and sticky-note colours in sync with the JavaScript renderers through `test/tokens.test.js`.

The Lattice mark and paper plane are custom SVGs. The mountain panorama in `docs/images/research-valley.jpg` was generated for Lattice with OpenAI image generation. The Latin variable fonts Inter and Newsreader are served locally from `docs/fonts`. Their OFL notices are included in `THIRD_PARTY_NOTICES.txt`. The school preview embeds the assets to work offline.
