---
name: Solvo Home Services
description: Home maintenance, engineered. A calm, plain-spoken membership service for homes in and around Ericeira.
colors:
  atlantic-ink: "#14213d"
  atlantic-ink-hover: "#1d2f54"
  atlantic-ink-pressed: "#0f1a30"
  warm-cream: "#f4e8d3"
  wordmark-cream: "#f2e3c8"
  surface-cream: "#fffaf2"
  field-white: "#ffffff"
  hairline: "#e2d5bd"
  brass: "#b08d57"
  sintra-stone-text: "#6a6357"
  warm-grey-text: "#5a4e3e"
  urgent-brick: "#9e3b2f"
  plan-soon-ochre: "#b7862b"
  monitor-navy-tint: "#6e7f9e"
  good-sage: "#6f8a6a"
typography:
  display:
    fontFamily: "IBM Plex Sans, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "2rem"
    fontWeight: 600
    lineHeight: 1.25
  headline:
    fontFamily: "IBM Plex Sans, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.25
  title:
    fontFamily: "IBM Plex Sans, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "1.05rem"
    fontWeight: 600
    lineHeight: 1.25
  body:
    fontFamily: "IBM Plex Sans, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  small:
    fontFamily: "IBM Plex Sans, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "0.85rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "IBM Plex Sans, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "0.78rem"
    fontWeight: 600
    letterSpacing: "0.05em"
  reference:
    fontFamily: "IBM Plex Mono, ui-monospace, monospace"
    fontSize: "1rem"
    fontWeight: 400
rounded:
  control: "8px"
  card: "10px"
  pill: "999px"
spacing:
  xs: "0.35rem"
  sm: "0.5rem"
  md: "1rem"
  lg: "1.25rem"
components:
  button-primary:
    backgroundColor: "{colors.atlantic-ink}"
    textColor: "{colors.wordmark-cream}"
    rounded: "{rounded.control}"
    padding: "0.65rem 1.1rem"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.atlantic-ink-hover}"
  button-primary-pressed:
    backgroundColor: "{colors.atlantic-ink-pressed}"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.atlantic-ink}"
    rounded: "{rounded.control}"
    padding: "0.65rem 1.1rem"
    height: "44px"
  button-danger:
    backgroundColor: "{colors.urgent-brick}"
    textColor: "{colors.field-white}"
    rounded: "{rounded.control}"
    padding: "0.65rem 1.1rem"
    height: "44px"
  card:
    backgroundColor: "{colors.surface-cream}"
    rounded: "{rounded.card}"
    padding: "1.25rem"
  input:
    backgroundColor: "{colors.field-white}"
    textColor: "{colors.warm-grey-text}"
    rounded: "{rounded.control}"
    padding: "0.6rem 0.7rem"
    height: "44px"
  status-pill:
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "0.25rem 0.6rem"
  site-header:
    backgroundColor: "{colors.atlantic-ink}"
    textColor: "{colors.wordmark-cream}"
---

# Design System: Solvo Home Services

The source of truth for the brand is Steve's *Brand Guidelines* (24 Sep 2026, `docs/assets/brand-guidelines-2026-09-24.pdf`). This file records how the web app carries them out, so new screens stay on-brand. The tokens live in `app/src/app/globals.css` (`:root`). If the two disagree, the guidelines win and this file and the stylesheet are corrected together.

## Overview

**Creative North Star: "The Engineer's Notebook"** *(proposed; to be confirmed by Steve)*

Solvo looks the way its engineer behaves: calm, tidy, precise, and never in a hurry. Every screen is a clean page of warm cream with navy ink on it. Things are written down, rated and itemised, the way a good job report is. There is no decoration for its own sake. Confidence comes from order, plain words and exact numbers, not from size, colour or motion. Brass is the one flourish, used like a fine ruled line in a notebook.

The app is a working tool as much as a shop window. Most screens are short forms, lists and records read on a phone, often in a hallway or on site. Density is moderate: one clear task per screen, generous cream space between blocks, every tap target at least 44 px.

What it rejects, from the guidelines: anything rushed, cheap or disorganised. That rules out stock-photo tradespeople, dramatic disaster imagery, exclamation marks, gradients or shadows on the logo, and any medical or "health check" feel.

**Key characteristics:**
- Warm cream page, navy ink, brass only as a hairline accent.
- IBM Plex throughout: Sans for reading, Mono for references and data.
- Flat cards with a whisper of shadow; status shown by coloured word labels, never colour alone.
- Plain HTML forms, large touch targets, very little motion.

## Colors

A two-colour brand, deep Atlantic navy on warm cream, with brass as the premium accent and four severity colours reserved for status.

### Primary
- **Atlantic Ink** (atlantic-ink): headings, links, primary buttons, the header band, focus rings. The colour of authority on the page. Hover and pressed states darken or lighten it slightly (atlantic-ink-hover, atlantic-ink-pressed).
- **Wordmark Cream** (wordmark-cream): the logo and all text on navy.

### Secondary
- **Brass** (brass): the descriptor lines in the logo lockup, fine rules, the top rule on the home page principle cards, icons. Never body text, never a fill for large areas.

### Tertiary: severity and status
Taken from the job-report ratings and reused for job statuses:
- **Urgent Brick Red** (urgent-brick): urgent findings, destructive buttons (Decline, Cancel, Delete), errors.
- **Plan-soon Ochre** (plan-soon-ochre): "needs your approval", "awaiting payment", things to plan.
- **Monitor Navy Tint** (monitor-navy-tint): informational states, free time in calendars.
- **Good Sage** (good-sage): done, confirmed, saved. As a text colour on cream it reaches only 3.1:1, so text in this role needs a darker sage (fix planned in the Dec 2026 batch); the swatch itself stays.

Each status colour has a pale tint for banner and pill backgrounds. These tints are currently written as raw values in the stylesheet and should become tokens.

### Neutral
- **Warm Cream** (warm-cream): the page background everywhere.
- **Surface Cream** (surface-cream): cards and panels, one step lighter than the page.
- **Field White** (field-white): inside inputs only, so fields read as "type here".
- **Hairline** (hairline): card borders, table rules, dividers.
- **Warm Grey Text** (warm-grey-text): body text on cream.
- **Sintra Stone** (sintra-stone-text): hints, captions, secondary text. Darkened from the guidelines' #7D766A to #6A6357 so small text passes WCAG AA (Dec 2026 audit); the guidelines' value stays right for dividers and graphics.

### Named rules
**The Ten Percent Rule.** Brass covers under 10% of any screen, and is never used for text.

**The Word-and-Colour Rule.** A status colour never appears without its word ("Confirmed", "Needs your approval", "Urgent"), so every state still reads in greyscale and for colour-blind users.

**The Ink-for-Words Rule.** All readable text is navy, warm grey or stone on cream, or wordmark cream on navy. Nothing else carries words.

## Typography

**Display, headline, title and body:** IBM Plex Sans. **References and data:** IBM Plex Mono. Loaded with `next/font`; fallbacks are the system sans and monospace (Helvetica or Arial in email).

Plex is precise and technical yet warm, which suits an engineering approach explained in plain English.

### Hierarchy
- **Display** (600, 1.75rem on phones, 2rem from 768 px, line height 1.25): one per page, the page title. Sentence case.
- **Headline** (600, 1.25rem): card and section headings.
- **Title** (600, 1.05rem): sub-sections inside a card, field-group legends.
- **Body** (400, 1rem, line height 1.5): all running text, at most about 80 characters a line (60ch).
- **Small** (400, 0.85–0.9rem, stone): hints under labels, captions, "muted" notes.
- **Label** (600, 0.78rem, uppercase, 0.05em tracking): table headers and status pills.
- **Reference** (Mono): job and client references (TES02-001, CLI01), times on calendar rails, and other codes.

### Named rules
**The Sentence-Case Rule.** Headings and buttons are in sentence case. Capitals are only for the SOLVO wordmark, table headers and status pills.

**The Balanced-Lines Rule.** Headings balance their lines and paragraphs never leave one word alone on the last line (`text-wrap: balance` / `pretty`).

## Layout

- **Container:** centred, at most 68rem wide with 1rem side padding. Forms and single-task pages use a narrow 34rem column.
- **Rhythm:** blocks are stacked with 1rem gaps (`stack`); inside cards, 1.25rem padding; a heading that follows other content in a card gets 1.6rem above it.
- **Grids:** dashboard and count tiles use a responsive grid that falls to one column (or two for count tiles) on phones.
- **Breakpoints:** 600 px (phone layout), 768 px (larger headings), 900 px (two-column to one).
- **Phones first:** every screen must work at 390 px wide. Tables scroll inside their card rather than widening the page.

**The One-Task Rule.** Each screen leads with the one thing the person came to do (the primary button, the alert to answer, the total to pay). Everything else follows in lighter weight.

## Elevation & Depth

Nearly flat, with tonal layering: the cream page, a lighter cream card with a hairline border, and a white field inside it. One soft, two-layer navy-tinted shadow (1–2 px close, 4–12 px ambient, about 5–6% opacity) lifts cards just off the page. Nothing else casts a shadow: no raised buttons, no floating panels.

**The Single-Layer Rule.** One level of card only. Groups inside a card are separated by a heading and a hairline, not by another bordered card.

## Shapes

- **Gently rounded corners:** controls (buttons, inputs, messages) at 8 px; cards and fieldsets at 10 px, matching the 10-unit corner radius of the logo's letters.
- **Fully rounded** only for status pills and the step markers in multi-step forms.
- **Hairline borders** (1 px) on cards, inputs and secondary buttons; a 3 px brass top rule is the only thick line, used on the home page's principle cards.

## Components

### Buttons
Sturdy and unfussy: at least 44 px tall, 600 weight, 8 px corners.
- **Primary:** navy fill, cream text. One per screen or per card.
- **Secondary:** navy outline, transparent fill, faint navy wash on hover.
- **Danger:** brick-red fill, white text, for Decline, Cancel and Delete. Destructive actions that cannot be undone sit behind a "…" button that opens a confirming step.
- Labels say what happens ("Pay now", "Send request", "Go to my dashboard"), in sentence case.

### Status pills
Uppercase label type in a fully rounded outline, with a status colour, its pale tint and a small symbol (✓, !, €, ▲) before the word. Used for job statuses and plan names.

### Cards / containers
Surface-cream panels with a hairline border, 10 px corners, 1.25rem padding and the soft shadow. Each card has a headline, a sentence of context in body or small text, and at most one primary action.

### Inputs / fields
White fields with a hairline border and 8 px corners, at least 44 px tall. The label sits above in navy; an optional hint in small stone text sits between the label and the field. Hover darkens the border to stone; keyboard focus shows a 3 px navy ring 2 px outside. Password fields carry a Show button inside the field. Every input has a visible label.

### Navigation
A navy header band carries the horizontal lockup in wordmark cream, then text links in cream. Staff pages add a second row of admin links. Multi-step forms show numbered step pills (done, current, still to come) under the page title.

### Messages
Full-width notes with 8 px corners and a 1 px border in the status colour over its tint: success after an action, information, warnings and errors.

### Booking calendar (signature component)
A week grid with times on a Mono rail. Free times are labelled blocks to tap; the chosen time turns solid navy with a tick; unavailable times are grey. Proposed jobs are dashed, confirmed ones solid.

## Do's and Don'ts

### Do:
- **Do** put cream space between blocks rather than lines or boxes.
- **Do** show prices, times and references exactly, with the reference in Plex Mono.
- **Do** pair every status colour with its word.
- **Do** keep tap targets at least 44 px (never below 24 px).
- **Do** keep body text navy, warm grey or stone, and at least 4.5:1 against its background.
- **Do** use thin navy or brass line icons if icons are needed.

### Don't:
- **Don't** use brass for text, large fills, or more than about 10% of a screen.
- **Don't** add gradients, glows, heavy shadows or a second level of nested cards.
- **Don't** redraw, recolour, outline or shadow the SOLVO wordmark, or type it in a font.
- **Don't** use stock-photo tradespeople, disaster imagery, heavy filters or anything medical-looking.
- **Don't** use the severity colours for decoration; they mean something.
- **Don't** rely on browser-default blue for radio buttons, tick boxes or links; they take Atlantic Ink.
