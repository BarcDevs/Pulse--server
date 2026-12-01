# Corrections — Claude Behavior

⚠️ Load only when following a link from [[corrections/index]] for a specific entry, or scanning for a lesson in this topic — not routinely.

---

## 18/11/2026 — Don't present my own design as the user's decision

**Correct fact:** When listing which review findings conflict with the user's decisions, I said finding #4 (chat reading user context from Redis) conflicted with their decision. The user never decided Redis for chat: they only talked about prompt (token) caching and per-user context sent to chat. The "Shared user context for chat" Redis row was my own design.

**Lesson:** Before saying something conflicts with a decision, check that the user actually made that decision in their own words, not a design I proposed. Otherwise the user is blamed for a choice they never made and decisions get overstated.

**Source:** Terminal, 18 Nov 2026: "לא אמרתי redis לצאט. דיברתי רק על token cache והקשרים של היוזר"

## 18/11/2026 — OPEN means open for the user, not a check Claude carries out

**Correct fact:** In the plan page, the OPEN tag and the Open questions box list only what needs the user's decision or answer. Checks and tasks that Claude carries out are tagged "to check", and a decision that was made is removed from the open list.

**Lesson:** The user said an item that is open for Claude is not open for them, and that decided items should leave the open list.

**Source:** Terminal and artifact comments, 17 to 18 Nov 2026

## 19/11/2026 — rtl-fix mod works in remote-control sessions too

**Correct fact:** The rtl-fix mod runs in remote-control sessions as well as the desktop app and other chats. Do not assume it is inactive over remote control or add a manual RLM workaround on that assumption; check whether it loaded before concluding it is missing.

**Lesson:** The user saw rtl-fix working in the desktop app and other chats, and says it works the same over remote control.

**Source:** user, auto-recorded: "אבל זה לא נכון, אני אומר לך שאם מודים, המוד הזה ספציפית, RTLFix, עבד בקלוד דסקטופ, באפליקציה, בצ'אטים אחרים, כלומר שהוא עובד כמו שצריך גם ברימוט קונטרול"

## 19/11/2026 — rtl-fix mod only inserts an RLM mark, not a render hook

**Correct fact:** The rtl-fix mod's job is only to add the RLM mark before each Hebrew sentence or line. It does not render any UI, so a failure should not be diagnosed through UI render hooks such as `ui.render` on `AssistantMessage`. This refines D-2026-11-51.

**Source:** user, auto-recorded: "לא, זה לא משנה בגלל שהוא לא אמור לרנדר משהו, הוא רק אמור להוסיף את התו של ה-BD לפני כל משפט."
