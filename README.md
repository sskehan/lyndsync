# LyndSync

Lyndsey's app for dinner ideas, the weekly meal planner, items we need, and her wish list & inventory.

- Works offline on Android once installed (installable web app hosted on GitHub Pages).
- Data is stored on the phone (IndexedDB) and, from v1.07, shared through Firebase (project `lyndsync`) with Shaun's phone and the kitchen assistant. Photos stay on the phone that took them. Back up from **Settings → Save a backup file** or use Dropbox backup (Settings → Dropbox backup → Connect).

## Sync setup (v1.07)
1. Firebase › Firestore Database › **Rules**: paste your private copy of the rules, **Publish**. The rules aren't kept in this repo because they hold sign-in details.
2. Upload this version to GitHub. On **Lyndsey's phone first**: open LyndSync, tap **Update**, sign in, then Settings › Sync › **Share**. This uploads her lists.
3. Then on Shaun's phone: open `sskehan.github.io/lyndsync`, install, sign in. The shared lists appear.
4. Forgot password: on the sign-in screen, type the email and tap **Forgot password?**. Signed in: Settings › Sync › Change password.

## v1.10 notes
- No Firebase rules change. Home Assistant's installed bridge doesn't need updating.

## v1.09 notes
- Plan nights gain an optional `extra` list of meal ids. The main dinner stays in `mealId`, so v1.08 phones and the kitchen login still see the main dinner. No Firebase rules or bridge change.

## v1.08 notes
- No Firebase rules change needed. The new shared `family` collection is covered by the existing Lyndsey/Shaun rule; the kitchen login can't read it.
- Meals gain an optional `likes` field (read-only for the kitchen login). The Home Assistant bridge doesn't use meals, the plan or the family list, so it is unchanged (still v1.0.3).
- Add the family in Settings › Family & dinner rotation. For week-on/week-off, pick any day they arrive.

## Versions
| Version | Contents |
|---|---|
| 1.00 | App shell (Dark B theme), Home, Dinner Ideas, categories, recipes, Settings with backup file save/restore |
| 1.01 | Dropbox backup: auto on Wi-Fi, latest + 30 daily copies, restore |
| 1.02 | Meal Planner (Mon–Sun, pick/swap/notes, share by SMS or Messenger, plan from a recipe, Home "Tonight" card); dark in-app logo |
| 1.03 | Items We Need (sections & subcategories, Need/Have, share by SMS or Messenger, shopping done, add from a recipe or the week's plan) |
| 1.031 | Planner: type any dinner — add it to Dinner ideas and plan it, or plan it just this once |
| 1.04 | Wish List & Inventory (categories with types & details, tick off → Inventory, manual Inventory items, needs-a-type sorting, Categories & types manager); larger Home logo |
| 1.05 | Photos on meals and wish/inventory items (camera or gallery, rotate, crop, zoom, compressed to ~1000 px JPEG), full check of every screen and link |
| 1.051 | Brand shown first then Colour on wish/inventory items; reorder details; Edit/Delete buttons on item page; edit hint on Items we need |
| 1.06 | Share a list from Google Keep (or any app) to LyndSync, or paste a list — matches staples, adds new items |
| 1.07 | Sync through Firebase: sign in (with forgot/change password), share Lyndsey's lists once, live updates on every phone, "added by" on needed items, works offline and catches up; ready for the kitchen assistant |
| 1.08 | Dinner history & rotation (from the planner: last had, times had, sort by "Not had lately" / "Most had", suggestions in the dinner picker, Fill empty nights, record a past night via Last week); Family & "Who likes it" (likes / doesn't like per person, who likes what lists, week-on/week-off at home, warnings when someone home doesn't like the planned dinner); Clear week keeps past nights as history |
| 1.09 | More than one dish a night: the main dinner plus up to 4 more (sides, salads, a second main) — add, remove or make main on the planner; shown on Home, the week list and shared plans; ingredients and dinner history include every dish; Add to planner from a recipe asks to add as another dish or replace |
| 1.10 | Privacy: people are matched by Firebase User UID instead of email; database rules no longer kept in the repo |

## Folder layout
```
index.html  manifest.webmanifest  sw.js  .nojekyll  README.md
css/app.css
js/app.js  js/db.js  js/seed.js  js/dropbox.js  js/wishes.js  js/family.js  js/photos.js  js/sync.js
fonts/   (offline fonts)
icons/   (app icons from the LyndSync logo)
```
