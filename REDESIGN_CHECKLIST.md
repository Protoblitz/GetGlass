# Redesign checklist

Audit of `public/` (a no-build, hash-routed app: `public/index.html` holds all styles, `public/js/*` renders into `<main>`).
No type checker or linter is configured. Commands: `npm run build`, `npm test`, `node tests/*.browser.js`.

Not present in this app: registration (Google sign-in creates the account), pagination beyond the question bank, modal dialogs
and context menus (destructive actions use a second tap on the same button).

"Audited" means the screen and its code were reviewed for this list. "shot" means a screenshot was taken in Chromium (1440px and 390px)
with a placeholder question bank, since the real one is encrypted. "Render" means it was only displayed, not operated.

| Screen or component | Audited | Redesigned | Desktop verified | Mobile verified | Functionality verified |
|---|---|---|---|---|---|
| Homepage (approved earlier, unchanged layout) | yes | kept | shot | shot | Flow |
| Sign-in page | yes | spacing and size | shot | shot | Flow (fake Google) |
| Guest questions and guest home | yes | shell, tokens | shot | shot | Flow |
| App shell: grouped side bar | yes | yes | shot | n/a | shell.browser.js |
| Mobile drawer | yes | new | n/a | shot | shell.browser.js |
| Breadcrumbs | yes | new | shot | shot | shell.browser.js (Topic map only) |
| Home dashboard | yes | flatter | shot | shot | Render |
| Plan | yes | shared styles | shot | shot | Render |
| Practice setup, question, answered, results | yes | quieter confidence buttons | shot | shot | Flow |
| Mock test setup, active, results | yes | shared styles | shot | shot | Flow |
| Mock test "Hand it in?" screen, saved tests, edit test | yes | shared styles | no | no | audit.browser.js covers hand-in only |
| Question bank | yes | database-style columns | shot | shot | Filter, sort, search, open a row |
| Topic map | yes | shared styles | shot | shot | Render |
| Progress and Mistakes | yes | shared styles | shot | shot | Render after a set |
| Skill flashcards | yes | shared styles | shot | shot | Start and turn a card; grading not exercised |
| Key terms | yes | shared styles | shot | shot | Render |
| Roleplay: list, overview, plan, present, score, result | yes | shared styles | shot | shot | Flow without AI |
| Roleplay: add your own, AI scoring and AI quiz | yes | shared styles | no | no | Not verified (no AI service here) |
| Challenge a friend | yes | shared styles | shot | shot | Start screen only |
| Chapter: join/create and advisor | yes | shared styles | shot | shot | Create only; joining not verified |
| Account settings | yes | two-column sections | shot | shot | Theme, hotkeys, sign out; backup via audit.browser.js |
| People (site owner) | yes | shared styles | shot | shot | Render |
| Tutoring | yes | shared styles | shot | shot | Render only (external booking) |
| Loading skeleton | yes | new | no | no | Not verified visually |
| Toasts, inline "tap again" confirms, offline and locked-device screens | yes | shared styles | no | no | offline and device browser tests |

## Shared foundations
- Tokens: colors (unchanged palette), radii `--r-s/--r/--r-l`, transition `--t`, side bar widths. All styles stay in `public/index.html`.
- Shared pieces changed: side bar, drawer, breadcrumbs, type sizes, list and table rows, settings sections, loading skeleton.
- No modal dialogs, context menus or registration screen exist in the app.

## Checks
- `npm test`: 124 pass with a local Postgres (21 are skipped without one). `npm run build` passes. No type checker or linter is configured.
- Pass: audit, device, signedout, shell browser tests. offline is intermittent: a page reload times out at line 121 when its four parts run side by side, on the
  previous commit as well; the two parts that reach that line passed 5 of 5 when run alone.
- Fail, with the same first error as before the redesign: extras, guest, learning, social, tabs. They stop early, so their later steps are unverified.
- No sideways overflow at 375, 390, 768, 1024, 1440 (tour) and 1920px.
- Console: one `gis is not defined` error on the sign-in page, also present before (Google's script is blocked here).

## Second pass
Every screen was captured at 375, 390, 768, 1024, 1440 and 1920px with two weeks of seeded history and checked for broken words,
spilling content, sideways scroll, uneven control heights and title alignment. Signed out, guest, brand-new account, dark, open
drawer, empty search and blocked-API states were captured at 390 and 1440px.

| Issue found | Cause | Fix |
|---|---|---|
| Progress calendar crushed, words split | `.two` named both a two-column page and a roleplay question pair | Page layout renamed `.cols`; shell test checks day widths |
| Page titles jumped sideways between screens | Three different content widths | One width; shell test checks the left edge |
| Practice, Mock tests, Roleplay, Flashcards had no visible title | Heading was hidden | Visible title matching the menu entry |
| Trophy pushed Home's title down | Stacked above it | Moved to the top right |
| Drop-downs looked like browser defaults | Unstyled `select` | One shared style |
| Black blob in full-page captures | Hidden toast still painted | `visibility:hidden` when not shown |
| Bulleted list in test results | Default list style | Divided rows |
| "Change level" and "Answered this week" wrapped on phones | Narrow label column | Column and nowrap |
| Uneven button heights in test builder; misaligned roleplay labels and question-edit checkbox | Missing shared sizing | Sizing and baseline rules |

## Not done
- WCAG 2.2 AA has not been audited; no screen reader or real touch device was used.
- Keyboard-only use was checked for the drawer and answer hotkeys, not every screen.
- Screens share styles with little per-screen rework where the table says "shared styles".
- Error states other than a blocked API, and dark mode on every inner screen, were not reviewed.
- The Practice pages still show their mode tabs, which now repeat side bar entries.
- Gray text on a hovered row in light theme is about 4.3:1.
