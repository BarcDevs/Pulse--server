# Decisions — Design System

⚠️ Load only when following a link from [[decisions/index]] for a specific entry, or scanning for a lesson in this topic — not routinely.

---

## 02/12/2026 — pulse--client chat parts build on shadcn base elements

**Decision:** In pulse--client (branch feat/ai-elements-chat), chat parts are not kept as custom markup: each uses a shadcn element as its base and is then customized as a UI element. This includes Message Scroller, with the page-scrolling layout changed to a screen-tall chat column to fit it.

**Why over alternatives:** Bar asked for it after the first rebuild left several parts custom.

**Rejected:** Keeping page scroll without Message Scroller; keeping hand-built input, welcome and history markup.

**Source:** Bar, in the AI Elements chat side session, 2026-12-02

## 03/12/2026 — Use logical start/end CSS properties instead of left/right for RTL/LTR

**Decision:** In Pulse, never use left/right in styles or layout code, because the direction flips dynamically between RTL and LTR. Use start/end (logical) values instead. Charts stay LTR always, since they show numbers. Replace existing is-RTL-dependent left/right conditionals with start/end.

**Why over alternatives:** The layout direction is dynamic (RTL or LTR), so any hardcoded left/right ends up reversed in one of the two directions.

**Source:** user, auto-recorded: "יופי, עכשיו תגדיר בפרויקט עצמו בקלוד MD או משהו כזה ברולס נראה לי עדיף לא להשתמש בפרויקט אף פעם ב-right ו-left בגלל שאנחנו משתמשים בכיוון דינמי, RTL, LTR, ואז תמיד באחד הכיוונים זה יהיה הפוך. לכן חוץ "
