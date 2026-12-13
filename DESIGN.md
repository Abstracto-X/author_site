---
name: EvilArchives
description: Editorial fiction archive with a restrained interface and distinct reading and authoring surfaces.
colors:
  primary: "#e9c66c"
  on-primary: "#18140a"
  positive: "#75e7c7"
  dark-canvas: "#071014"
  dark-panel: "#0c161b"
  dark-text: "#f6f1e8"
  dark-muted: "#c1ccce"
  light-canvas: "#f3f3ed"
  light-panel: "#fffef9"
  light-text: "#1d302d"
  light-accent: "#765608"
typography:
  page-title:
    fontFamily: "Cinzel, Georgia, serif"
    fontWeight: 600
    lineHeight: 1.14
    letterSpacing: "-.035em"
  interface-body:
    fontFamily: "Manrope, system-ui, sans-serif"
    fontSize: "14px"
    lineHeight: 1.8
  gallery-ui:
    fontFamily: "Montserrat, Manrope, system-ui, sans-serif"
  archive-prose:
    fontFamily: "Lora, Georgia, serif"
  chapter-serif:
    fontFamily: "Georgia, Times New Roman, serif"
    lineHeight: 1.78
rounded:
  badge: "3px"
  control: "4px"
  panel: "5px"
  sheet: "8px"
spacing:
  inline: "8px"
  group: "12px"
  section: "24px"
  heading: "32px"
components:
  button-story:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.control}"
    padding: "10px 17px"
  button-primary:
    textColor: "{colors.on-primary}"
    rounded: "{rounded.control}"
    padding: "10px 17px"
  button-ghost:
    textColor: "{colors.dark-muted}"
    rounded: "{rounded.control}"
    padding: "10px 17px"
  input:
    textColor: "{colors.dark-text}"
    rounded: "{rounded.control}"
  nav-link:
    textColor: "{colors.dark-muted}"
    rounded: "{rounded.control}"
    padding: "12px"
  status-badge:
    textColor: "{colors.dark-muted}"
    rounded: "{rounded.badge}"
    padding: "7px 10px"
  reader-panel:
    backgroundColor: "{colors.dark-panel}"
    rounded: "{rounded.panel}"
---

# Design System: EvilArchives

## Overview

**Creative North Star: "An editorial archive"**

The public reader pairs serif headings and story artwork with a quieter interface. Navigation, access states, and forms stay compact and legible. Covers and gallery images carry the atmosphere; routine panels do not compete with them.

The tokens describe the source deployment's public archive in its default themes, not a single skin for the whole repository. The chapter reader has its own appearance controls. Admin and Writer use their own local styles. Read the active CSS cascade before using older screenshots or reference prototypes as specifications.

**Key Characteristics:**
- Serif titles and sans-serif controls.
- Tight corners and thin borders on routine UI.
- Distinct styling for discovery, chapter reading, and authoring.

## Colors

- **Primary:** Warm gold marks major actions, brand details, and selected mobile navigation. The light theme supplies its own darker accent. The story-action fill follows the theme; the generic primary button has a separate gold gradient in the base archive layer.
- **Semantic:** Mint marks positive access, the desktop active marker, and keyboard focus in the default dark theme. Light uses darker green. Expired status uses the theme's error color. Status includes readable text, not color alone.
- **Neutral:** Blue-green ink behind dark panels; warm paper behind light panels. Use the semantic text, surface, and border properties from [the archive layers](styles/reader-foundation.css), including their light overrides. Artwork can sit behind the shell, but the shell and panels retain a contrast-protecting surface.
- **Variants:** The Resident Evil theme is a separately gated source-deployment treatment, not the default palette or a universal theme for other deployments. Admin has a black/glass and bright-gold palette; Writer uses dark zinc with indigo actions. Their values live in [Admin](admin.html) and [Writer](writer.html), not these archive tokens.

**The Surface Scope Rule.** Use the local theme roles for the current surface; don't take a dark archive swatch as a fixed value for light, chapter, or authoring screens.

**Media Studio (`studio.html` / `styles/studio.css`):** uses a neutral obsidian/charcoal and crisp white palette (`#111113` canvas, `#0c0c0d` chrome, `#18181b` surfaces, `#ffffff` primary CTA, `#a3e635` live status) so the authoring UI never tints or competes with artwork colors. Artwork owns the All Posts mosaic and opened-post canvas; toolbars use sliding segmented pills, floating contextual bottom selection controls, and custom popovers rather than nested borders or native selects.

## Typography

- **Titles:** Cinzel with Georgia fallback for the archive. Workspace page titles run from 30px to 48px with a viewport-based clamp and a 32px narrow-screen override. Section titles use a smaller, lighter Cinzel treatment (20–25px); task labels and card metadata use sans-serif.
- **Interface and synopsis:** Manrope is the archive UI family; the unified Gallery uses Montserrat with the archive UI stack as fallback. Lora is used for editorial accents such as story taglines. Workspace prose uses the interface body token, with notes set in muted text.
- **Chapter prose:** Georgia is the default serif option, not a forced font. The chapter renderer owns font choice, scale, line spacing, width, palette, and dyslexia mode. See [base reader CSS](styles.css) and [reader state](js/subscription/state.js).
- **Authoring:** Admin uses Cinzel headings, Lora body where called for, and Montserrat UI. Writer uses Inter and JetBrains Mono in its workspace; don't set the editor toolbar in the archive display face.

## Layout

The public archive uses a sticky top bar and fixed desktop rail (224px expanded, 76px collapsed). Standard workspace content caps at 1360px. Desktop workspace padding scales from 24px to 48px, with a 24px mid-desktop override. Page headings group title, short context, and actions above a divider.

At 920px and below, the rail gives way to five bottom destinations including More. Main content leaves room for the bar and device safe area. At 680px and below, task layouts such as Vault, Settings, Shelf, and Help stack. The story hub stacks at the larger breakpoint. Home has its own split layout and mobile switcher, not a template for every route. [Foundation CSS](styles/reader-foundation.css) owns the shell; [archive CSS](styles/reader-redesign.css) owns Home and Gallery specifics.

## Elevation & Depth

Ordinary workspace panels are border-defined rather than floating cards. Depth belongs to overlays, selected featured surfaces, and the artwork viewer; the sheet uses the theme shadow. The top bar in the foundation layer is nearly opaque, without blur. The [October design captures](design/reader-foundation-2026-10-29/) show why the distinction matters, but the current cascade wins where they differ.

## Shapes

The workspace uses small radii: badges (3px), controls (4px), panels (5px), and sheets (8px desktop, 10px top corners on narrow screens). Home corners tighten on hero framing, cover edges can be square, and gallery decks retain their own larger corners. Don't normalize every shape to one radius; these are scoped patterns.

## Components

- **Buttons:** Story actions use a solid theme accent; generic primary uses the archive gradient, and ghost actions start quieter with a light border. Default archive buttons use 44px minimum height; explicitly small variants differ. Ghost hover strengthens the border and surface. Keep the 2px `:focus-visible` outline and 4px offset from the archive layer.
- **Fields:** Inputs, selects, and text areas use an inset fill, a thin border, and small corners. Keep native behavior and visible keyboard focus; don't carry these field overrides onto range, checkbox, or color inputs.
- **Navigation:** Desktop active links use a soft fill and short green marker; mobile active links use the accent. The collapsed rail keeps accessible labels. The More control opens a sheet and the current route is exposed on links via `aria-current`.
- **Status badges:** Pair brief text with a bounded icon where appropriate. Active/admin uses positive styling, expired uses error text, and ordinary state stays muted. A source-profile membership banner is an optional variant, not the generic access indicator.
- **Panels and empty states:** Workspace panels use solid surfaces and a thin border. Empty views use a bounded icon, a short heading and explanation, and a useful next action when available. Keep empty states honest.
- **Chapter and artwork cards:** Curated chapter cards group number, title, and access action; the tier tint supports the label instead of replacing it. Gallery tiles put imagery first; use the existing lightbox for interaction. The in-progress Media Posts implementation is not the baseline for new patterns. See [project state](PROJECT_STATE.md) for release status.
- **Motion:** Follow the component's existing state transitions and reduced-motion rules. A hover lift or image reveal is optional feedback, not the only way to reach content or understand state.

## Do's and Don'ts

- **Do** keep artwork and titles expressive while using quieter framing for routine controls.
- **Do** check the same component in default dark, light, keyboard focus, and narrow layouts before reusing it.
- **Do** carry the archive's theme roles, spacing, and control treatment into related workspaces without copying its story heroes or gallery layouts.
- **Don't** apply discovery-shell styling to chapter prose, Admin, or Writer.
- **Don't** infer entitlement from a tier color, decorative frame, or existing screenshot.
