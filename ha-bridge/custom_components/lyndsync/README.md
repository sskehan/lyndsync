# LyndSync bridge for Home Assistant (v1.0.4)

Connects Home Assistant (and the Tydus voice assistant) to LyndSync's **Items we need** list.

- Creates the to-do list **Shopping list** (`todo.lyndsync_shopping_list`) showing everything marked Need.
- "Add milk to the shopping list" → existing staples are ticked; new items are added in the best category
  (sorted by the Claude AI Task helper if available, otherwise by keywords, otherwise Food › Pantry).
- Several items at once ("eggs, bread and Spray n' Wipe"), "already on the list" checks, "added by Tydus" in LyndSync.
- Ticking off or removing an item marks it **Have** in LyndSync. The kitchen login can never delete items or see the wish list.
- Service `lyndsync.add_items` (items, added_by) for automations and later speaker recognition.
- Signs in with the kitchen login; keeps a sign-in token, not the password. Asks for the password again if it changes.

Requires LyndSync 1.07 with Lyndsey's lists shared, and the 1.07 database rules published.
Remove Home Assistant's built-in **Shopping list** integration so voice requests come here.

## Changes

- **1.0.4** – The kitchen login's email is no longer filled in during setup. No other change, so 1.0.3 doesn't need replacing.
- **1.0.3** – Uses far fewer Firebase reads, so the free plan (50,000 reads a day for the whole project) is never used up. 1.0.1 read the whole list every 30 seconds (about 2,880 times a day). Now it reads only the items marked Need every 5 minutes, reads the whole list every 6 hours (or before adding, if the copy is over an hour old), and reads an item fresh just before changing it. About 4,000–5,000 reads a day. Includes 1.0.2.
- **1.0.2** – Amounts: "add 2 x milk", "two bottles of milk" or "milk x 3" set the amount on the item (Size / quantity) instead of adding a new item. If the item is already on the list, only the amount changes. A size typed in the app is kept (for example "3 × 2 L"), and the count is cleared when the item is ticked off.
- **1.0.1** – "add X to the shopping list" now gets LyndSync's own reply (for example "Milk is already on the list") even when Home Assistant matches it as its general to-do command. Other to-do lists are not affected.
- **1.0.0** – First version.
