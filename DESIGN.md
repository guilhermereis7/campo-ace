---
name: Campo ACE
description: Field notebook for endemic-control agents, read at the door under strong sun with one hand.
colors:
  enamel-blue: "#12407A"
  enamel-blue-pressed: "#0D3160"
  enamel-blue-wash: "#E7EEF7"
  header-caption: "#D3DEEC"
  ink: "#14181D"
  slate: "#4A535C"
  keyline-grey: "#C9CED4"
  off-white-ground: "#F7F7F5"
  white: "#FFFFFF"
  inspected-green: "#1E7A3C"
  closed-amber: "#E08A00"
  closed-amber-text: "#8A5A00"
  refused-red: "#B3261E"
  notice-cream: "#FFF4D6"
typography:
  display:
    fontFamily: "'Barlow Semi Condensed', system-ui, sans-serif"
    fontSize: "52px"
    fontWeight: 700
    lineHeight: 1
    fontFeature: "tnum"
  headline:
    fontFamily: "'Barlow Semi Condensed', system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 700
    lineHeight: 1.05
  figure:
    fontFamily: "'Barlow Semi Condensed', system-ui, sans-serif"
    fontSize: "26px"
    fontWeight: 700
    lineHeight: 1.15
    fontFeature: "tnum"
  title:
    fontFamily: "'Barlow Semi Condensed', system-ui, sans-serif"
    fontSize: "24px"
    fontWeight: 700
    lineHeight: 1.15
  action-large:
    fontFamily: "'Barlow Semi Condensed', system-ui, sans-serif"
    fontSize: "21px"
    fontWeight: 700
  title-small:
    fontFamily: "'Barlow Semi Condensed', system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 700
  body:
    fontFamily: "'Barlow Semi Condensed', system-ui, sans-serif"
    fontSize: "19px"
    fontWeight: 500
    lineHeight: 1.35
    fontFeature: "tnum"
  chrome:
    fontFamily: "'Barlow Semi Condensed', system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 500
  meta:
    fontFamily: "'Barlow Semi Condensed', system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 500
    lineHeight: 1.35
  label:
    fontFamily: "'Barlow Semi Condensed', system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 700
    letterSpacing: "0.08em"
  table-header:
    fontFamily: "'Barlow Semi Condensed', system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 700
rounded:
  xs: "4px"
  sm: "6px"
  md: "8px"
  plate: "12px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "14px"
  lg: "22px"
components:
  button-primary:
    backgroundColor: "{colors.enamel-blue}"
    textColor: "{colors.white}"
    rounded: "{rounded.md}"
    padding: "10px 14px"
    height: "52px"
  button-primary-active:
    backgroundColor: "{colors.enamel-blue-pressed}"
  button-secondary:
    backgroundColor: "{colors.white}"
    textColor: "{colors.enamel-blue}"
    rounded: "{rounded.md}"
    padding: "10px 14px"
    height: "52px"
  button-secondary-active:
    backgroundColor: "{colors.enamel-blue-wash}"
  button-danger:
    backgroundColor: "{colors.white}"
    textColor: "{colors.refused-red}"
    rounded: "{rounded.md}"
    height: "52px"
  button-large:
    typography: "{typography.action-large}"
    rounded: "{rounded.md}"
    height: "62px"
    width: "100%"
  input-field:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "10px 12px"
    height: "50px"
  street-plate:
    backgroundColor: "{colors.enamel-blue}"
    textColor: "{colors.white}"
    rounded: "{rounded.plate}"
    padding: "5px"
  segment-on:
    backgroundColor: "{colors.enamel-blue}"
    textColor: "{colors.white}"
    rounded: "{rounded.md}"
    height: "58px"
  deposit-stepper:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "4px 2px"
  header-bar:
    backgroundColor: "{colors.enamel-blue}"
    textColor: "{colors.white}"
    typography: "{typography.chrome}"
    padding: "10px 16px"
  card:
    backgroundColor: "{colors.white}"
    rounded: "{rounded.md}"
    padding: "12px 14px"
  stat-tile:
    textColor: "{colors.ink}"
    typography: "{typography.figure}"
    padding: "6px 0"
  tag:
    backgroundColor: "{colors.enamel-blue}"
    textColor: "{colors.white}"
    typography: "{typography.meta}"
    rounded: "{rounded.sm}"
    padding: "0 8px"
  tab-active:
    backgroundColor: "{colors.white}"
    textColor: "{colors.enamel-blue}"
---

# Design System: Campo ACE

## Overview

**Creative North Star: "The Enamel Street Plate"**

The address is the street sign. Every house the agent stands in front of is introduced the way the corner introduces it: a blue enamel plate with a white keyline, the street name in bold and the number large. Enamel blue is the app's own voice (the header, the active tab, the primary action, the plate, the quarteirão outlines on the map); everything else sits on an off-white ground in near-black ink so it reads under direct sun.

The system is dense but never small. One condensed face, Barlow Semi Condensed, carries every role at large sizes with tabular figures, so long Brazilian street names fit and counts line up. Running text is set at a sturdy medium weight so it holds up in glare. Targets are tall (50 to 62px) and full width where the thumb lands. Color is flat; borders and rules do the structural work; the plate is the only thing that casts a shadow.

Status color is earned, not decorative. Green, amber and red appear only to say what happened at a door (inspecionado, fechado, recusado), and the printed daily sheet drops to black ink and hairlines like the official paper form.

**Key Characteristics:**
- Enamel blue for everything that belongs to the app; off-white ground for reading.
- One condensed family in three weights (500 reads, 700 says, 400 only quiets), tabular figures everywhere.
- 2px borders and 8px corners; flat color; one shadow, on the plate.
- Large one-hand targets: 52px default, 58px segments, 62px full-width actions.
- Status hues reserved for visit outcomes.

## Colors

A sign-shop palette: one saturated enamel blue, a near-black ink, cool greys for structure, and three outcome colors held in reserve.

### Primary
- **Enamel Blue** (`enamel-blue`): the header bar, the street plate, primary buttons, selected segments, the active tab marker, tags, links, focus rings, the map frame, quarteirão polygons and their edit handles, panel section rules and bar-chart fills. The app's voice.
- **Pressed Enamel** (`enamel-blue-pressed`): the active (pressed) state of primary buttons only.
- **Enamel Wash** (`enamel-blue-wash`): pressed state of outlined buttons, input focus halo, table headers and totals on the daily sheet, summary cards, bar-chart tracks, the indent rule of sub-sections.
- **Header Caption** (`header-caption`): secondary text on blue (the header's date, district, cycle and quarteirão).

### Tertiary (visit outcomes)
- **Inspected Green** (`inspected-green`): inspecionado / concluído only.
- **Closed Amber** (`closed-amber`): fechado fills and borders; text on amber is ink, never white. **Closed Amber Text** (`closed-amber-text`) is the legible amber for text on white.
- **Refused Red** (`refused-red`): recusado, and destructive buttons.
- **Notice Cream** (`notice-cream`): background of warning notices, framed in Closed Amber.

### Neutral
- **Ink** (`ink`): all body text, the toast, daily-sheet table rules.
- **Slate** (`slate`): meta lines, notes, section labels, stat captions, inactive tabs.
- **Keyline Grey** (`keyline-grey`): input, card and stepper borders, list dividers, tile rules, the tab bar's top rule.
- **Off-White Ground** (`off-white-ground`): page background.
- **White** (`white`): surfaces on the ground (cards, inputs, outlined buttons, tab bar) and text on blue.

### Named Rules
**The Earned Status Rule.** Green, amber and red mean a visit outcome and nothing else. Never use them for branding, emphasis or decoration.

**The One Voice Rule.** If it belongs to the app (navigation, the main action, the address, the map's own drawing), it is Enamel Blue. Content is ink on white or off-white.

## Typography

**Display Font:** Barlow Semi Condensed (self-hosted woff2, weights 400, 500 and 700, with system-ui, sans-serif)
**Body Font:** Barlow Semi Condensed
**Label Font:** Barlow Semi Condensed

**Character:** A single semi-condensed grotesque in the spirit of road and street signage: narrow enough for long street names on a phone, heavy enough to read at arm's length in sun.

### Hierarchy
- **Display** (700, 52px, 1): the house number on the street plate. Nowhere else.
- **Headline** (700, 28px, 1.05): the street name on the plate.
- **Figure** (700, 26px, 1.15): panel stat figures and the stepper +/− glyphs.
- **Title** (700, 24px, 1.15): screen headings (h2).
- **Action Large** (700, 21px): the full-width main action.
- **Title Small** (700, 20px): h3 and panel section titles (section titles in Enamel Blue).
- **Body** (500, 19px, 1.35): everything by default, including inputs; buttons and labels at 700.
- **Chrome** (17px): the header line, map popups and map edit hints; quarteirão numbers on the satellite map at 700.
- **Meta** (16px): notes, context lines under the plate, tab labels (700), tags, legends.
- **Label** (700, 15px, 0.08em, uppercase, Slate): the name of a control group, e.g. the situação buttons or the deposit steppers. It labels controls; it never sits above a heading. Stat captions use 15px without the caps.
- **Table Header** (700, 13px): daily-sheet column heads only; the sheet's cells run 15px.

### Named Rules
**The Tabular Rule.** Figures are always tabular (`font-variant-numeric: tabular-nums` on body). Counts, dates and numbers must line up.

**The Three Weights Rule.** 500 reads, 700 says, 400 only quiets a secondary line inside a control (a note under a segment label, a sample entry in a list of buttons). Nothing else is set in 400, and no other weight exists.

## Layout

Phone first, single column. Content sits in a centered column (max 760px) with a 14px gutter; the daily sheet (`folha`) drops the max width and scrolls horizontally inside its own wrapper. A sticky Enamel Blue header sits on top and names where the agent is (date, district, cycle, and "Quarteirão n" on the street, property and visit screens); a fixed white tab bar of five equal tabs sits at the bottom, padded for the safe area, and the body reserves 66px plus the safe-area inset beneath it.

Spacing runs on 4 / 8 / 14 / 22px: 4 to 8px gaps inside grids, segment rows and steppers; 14px page padding and grid column gaps; 22px above screen headings and around the action stack. Forms use two- and three-column grids for paired fields. Panel stats sit in two columns. Lists drop bullets and separate rows with 1px Keyline Grey rules. The map fills the viewport less 250px (minimum 320px).

**The Thumb Zone Rule.** The main action of a screen is full width, 62px tall, and near the bottom of the form flow.

## Elevation & Depth

Flat. Surfaces separate by color (white on off-white, wash on white), by 2px keylines and by 1px rules. The street plate is the single lifted object, because a real enamel plate stands proud of the wall.

### Shadow Vocabulary
- **Plate lift** (`box-shadow: 0 2px 6px rgb(18 64 122 / .25)`): the street plate only.
- **Input focus halo** (`box-shadow: 0 0 0 3px #E7EEF7`, with the border turning Enamel Blue): a focus state, not elevation.

### Named Rules
**The One Shadow Rule.** Only the plate casts a shadow. Cards, tiles, buttons and dialogs stay flat.

## Shapes

Gently rounded rectangles throughout: 8px on buttons, inputs, cards, steppers, notices, the toast and the map frame; 12px on the plate's outer enamel with an 8px inner keyline; 6px on tags; 4px on the small outcome badges in lists. Map edit handles are circles. Borders are 2px for anything you touch or read as a container and for panel section rules, 1px for list dividers, tile rules and table rules, 3px for the plate's white keyline and the focus outline, 4px for the active-tab marker.

## Components

### Buttons
Sturdy outlined slabs, made for a thumb.
- **Shape:** 8px corners, 2px border, minimum 52px tall, 700 weight.
- **Secondary (default):** white with Enamel Blue text and border; pressed fills with Enamel Wash.
- **Primary:** Enamel Blue fill, white text; pressed goes to Pressed Enamel.
- **Danger:** Refused Red text and border on white.
- **Large:** full width, 62px, Action Large type, for the screen's main action.
- **Link button:** no border, Enamel Blue underlined text (3px offset), for inline secondary actions.
- **Focus:** 3px Enamel Blue outline, 2px offset. Disabled at 45% opacity.

### Segmented choices
Rows of equal buttons (type, hour, pendency, situação) that wrap; each at least 56px wide and 58px tall. Selected is Enamel Blue fill with white text. In the situação row each option carries its outcome color as border and text when idle and as fill when selected (amber fill takes ink text).

### Deposit steppers
Deposits A1 to E sit in one row of seven equal columns (4px gap). Each column is a vertical stepper on white with a 2px Keyline Grey border and 8px corners: the deposit label, a 48px + button, the count (24px/700), a 48px − button. Other counters keep the horizontal `[−] n [+]` form.

### Cards / Containers
- **Corner Style:** 8px.
- **Background:** white; summary cards use Enamel Wash with no visible border.
- **Shadow Strategy:** none (see The One Shadow Rule).
- **Border:** 2px Keyline Grey.
- **Internal Padding:** 12px 14px.
- **Notices:** Notice Cream with a 2px Closed Amber border.

### Inputs / Fields
- **Style:** white, 2px Keyline Grey border, 8px corners, 50px minimum, 10px 12px padding, body type. Labels are bold and sit above the field.
- **Focus:** border turns Enamel Blue with a 3px Enamel Wash halo.
- **Checkboxes:** 28px, tinted Enamel Blue via `accent-color`.

### Lists and tags
Visit and street lists carry no bullets: each row is a full-width link with 12px vertical padding over a 1px Keyline Grey rule. Outcome badges (4px corners) fill with the outcome color. Status words such as "hoje" are a small Enamel Blue tag (6px corners, white Meta text), never a glyph.

### Navigation
- **Header:** sticky Enamel Blue bar in Chrome type: white bold app name, then the date, district, cycle and current quarteirão in Header Caption.
- **Tab bar:** fixed white bar with a Keyline Grey top rule; five equal tabs, 16px/700 Slate labels. The active tab turns Enamel Blue with a 4px Enamel Blue bar on its top edge.

### Panel sections
Each section is open, not boxed: a 2px Enamel Blue top rule, an Enamel Blue Title Small heading, then stats in two columns. Each stat is a row on the ground with a 1px Keyline Grey bottom rule: a 15px Slate caption over a Figure in ink. Horizontal bars are 12px Enamel Wash tracks filled in Enamel Blue.

### Street Plate (signature)
The address as the corner tells it. An Enamel Blue plate (12px corners, 5px padding, the plate lift) holding a 3px white keyline frame (8px corners, minimum 76px tall): the street name (Headline) on the left, the house number (Display, never wraps) on the right. The plate carries nothing else; context (quarteirão, property type, how many properties on the street) sits in a Meta note directly under it. It opens the property screen, the street screen and every mode of the visit form, new property included, and it updates live as the street and number are typed. Always built through the shared `placa()` helper; the street screen passes an empty number.

### Daily sheet (folha)
The official paper form: black ink on white, 1px Ink rules on every cell, Enamel Wash headers and totals row, faint zebra rows (#F2F3F1), 15px cells under Table Header heads. No other color.

## Do's and Don'ts

### Do:
- **Do** introduce every house or street with the Street Plate, built by the shared helper, with context in a note under it.
- **Do** use Enamel Blue for the app's own chrome, main actions and map drawing, and ink on white for content.
- **Do** keep touch targets at 52px minimum, 58px for segmented choices and 62px for the main full-width action.
- **Do** keep figures tabular and type on the ramp (body 19px/500; 13px only for daily-sheet column heads).
- **Do** put ink text on Closed Amber fills and use Closed Amber Text for amber words on white.
- **Do** say a status in words, in a tag or badge.

### Don't:
- **Don't** use green, amber or red for anything but a visit outcome (and red for destructive actions).
- **Don't** add shadows to cards, tiles, buttons or dialogs; the plate alone is lifted.
- **Don't** put a caption or any second line inside the plate.
- **Don't** introduce a second typeface or a fourth weight, or set running text in 400.
- **Don't** bring back the generic green health-app header over grey cards that this system replaced.
- **Don't** add color to the daily sheet beyond the Enamel Wash headers; it mirrors the black-ink paper form.
