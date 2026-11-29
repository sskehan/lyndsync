# LyndSync

Lyndsey's app for dinner ideas, the weekly meal planner, items we need, and her wish list & inventory.

- Works offline on Android once installed (installable web app hosted on GitHub Pages).
- Data is stored on the phone (IndexedDB). Back up from **Settings → Save a backup file** or use Dropbox backup (Settings → Dropbox backup → Connect).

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

## Folder layout
```
index.html  manifest.webmanifest  sw.js  .nojekyll  README.md
css/app.css
js/app.js  js/db.js  js/seed.js  js/dropbox.js  js/wishes.js  js/photos.js
fonts/   (offline fonts)
icons/   (app icons from the LyndSync logo)
```
