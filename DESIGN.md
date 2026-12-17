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
    rounded: "{rounded.lg}"
    width: "240px"
  web-card-hub:
    backgroundColor: "{colors.hub-ink}"
    textColor: "{colors.on-dark}"
    typography: "{typography.claim}"
    rounded: "{rounded.lg}"
    width: "300px"
  connection-dialog:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.xl}"
    width: "534px"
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

<!-- impeccable:design-map -->
Name: Lattice
Colors: primary: selected #e9edff; secondary: origin-external #6e56cf; tertiary: relation-supports #14ae5c; neutral: ink #1c1e24; primary: accent #3b58e4; primary: accent-strong #304fdd (+70 more in the sidecar)
Fonts: Inter (display, headline, title, claim, body, body-ui, control, label, landing-hero); JetBrains Mono (mono)
Spacing: xs 4px, sm 8px, md 12px, lg 16px, xl 24px, 2xl 32px, canvas-inset 16px, panel 28px 32px
Radius: xs 4px, sm 6px, md 8px, lg 12px, xl 16px, pill 999px
Map: tokens.css
Map: shell.css
Map: map-ui.css
Map: src/web/connection-dialog.js
Map: landing.css
Map: test/tokens.test.js
Map: docs/images/research-valley.jpg
Map: docs/fonts
Map: THIRD_PARTY_NOTICES.txt
Full: .impeccable/design-full.md (read a section when you need its detail)
