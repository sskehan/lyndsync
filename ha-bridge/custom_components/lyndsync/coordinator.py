"""Keeps a fresh copy of LyndSync's Items we need list and makes changes to it."""
from __future__ import annotations

import asyncio
import logging
import random
import re
import string
import time
from datetime import timedelta

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ConfigEntryAuthFailed
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed

from .api import LyndSyncApi, LyndSyncAuthError, LyndSyncError
from .const import (
    COLL_ITEMS, COLL_SECTIONS, CONF_AI_TASK, CONF_REFRESH_TOKEN, CONF_SPEAKER, DEFAULT_SPEAKER, DOMAIN, FULL_READ_BEFORE_ADD_SECONDS,
    FULL_READ_SECONDS, SCAN_SECONDS,
)

_LOGGER = logging.getLogger(__name__)

# Used only when the AI helper is unavailable: words that point to a subcategory name.
KEYWORDS = {
    "kitchen": ["dishwash", "detergent", "sponge", "paper towel", "bin liner", "bin bag", "cling", "foil", "baking paper", "chux", "scourer"],
    "laundry": ["laundry", "washing powder", "softener", "stain", "napisan", "pegs"],
    "toilet": ["toilet", "soap", "shampoo", "conditioner", "toothpaste", "toothbrush", "deodorant", "razor", "body wash", "tampon", "pads", "nappies"],
    "general": ["spray", "wipe", "glass cleaner", "floor cleaner", "tissue", "bleach", "battery", "batteries", "light globe"],
    "lunchbox": ["bread", "wrap", "muesli bar", "cracker", "fruit cup", "yoghurt pouch", "chip", "lunch", "popper", "le snack", "roll"],
}


def norm_name(name: str) -> str:
    """Same matching rule as the LyndSync app (normName)."""
    n = str(name).lower()
    n = re.sub(r"\(.*?\)", " ", n)
    n = re.sub(r"[^a-z0-9 ]+", " ", n)
    n = re.sub(r"\s+", " ", n).strip()
    return re.sub(r"(es|s)$", "", n)


NUMBER_WORDS = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8,
                "nine": 9, "ten": 10, "eleven": 11, "twelve": 12, "a couple of": 2, "a couple": 2, "a dozen": 12}
COUNT_UNITS = ("bottles", "bottle", "cartons", "carton", "packets", "packet", "packs", "pack", "bags", "bag",
               "boxes", "box", "cans", "can", "tins", "tin", "jars", "jar", "loaves", "loaf", "rolls", "roll",
               "tubs", "tub", "bunches", "bunch", "dozen", "kg", "kilos", "kilo", "grams", "g", "litres", "litre",
               "liters", "liter", "l", "ml")
PACK_UNITS = COUNT_UNITS[:COUNT_UNITS.index("dozen") + 1]
_NUM = r"(\d+(?:\.\d+)?|" + "|".join(sorted(NUMBER_WORDS, key=len, reverse=True)) + ")"
_UNIT = r"(?:\s*(" + "|".join(COUNT_UNITS) + r")\b(?:\s+of\b)?)?"
_LEAD = re.compile(r"^\s*" + _NUM + r"\s*(?:x|×|times)?" + _UNIT + r"\s+(.+)$", re.I)
_TAIL = re.compile(r"^(.+?)\s*(?:x|×|times)\s*(\d+)\s*$", re.I)
COUNT_SEP = " × "


def split_quantity(text: str) -> tuple[str, str]:
    """'2 x milks' -> ('milks', '2'); 'two bottles of milk' -> ('milk', '2 bottles'); 'milk x 3' -> ('milk', '3')."""
    t = re.sub(r"^\s*(?:some|more|another)\s+", "", str(text).strip(), flags=re.I)
    m = _LEAD.match(t)
    if m and m.group(3).strip():
        num = m.group(1).lower()
        count = str(NUMBER_WORDS.get(num, num))
        return m.group(3).strip(), f"{count} {m.group(2).lower()}" if m.group(2) else count
    m = _TAIL.match(t)
    if m:
        return m.group(1).strip(), m.group(2)
    return t, ""


def base_qty(qty: str) -> str:
    """The item's own size, without a count the bridge added ('2 × 2 L' -> '2 L'; '2' -> '')."""
    q = str(qty or "").strip()
    if COUNT_SEP in q:
        return q.split(COUNT_SEP, 1)[1].strip()
    # A plain count ('2', '2 bottles') is one the bridge added; a measure ('10 kg', '2 L') is the item's size
    return "" if re.fullmatch(r"\d+(?:\s+(?:" + "|".join(PACK_UNITS) + r"))?", q, re.I) else q


def with_count(count: str, qty: str) -> str:
    size = base_qty(qty)
    return f"{count}{COUNT_SEP}{size}" if size else count


def new_id() -> str:
    """Same style of id as the app: base-36 time plus 5 random characters."""
    digits = string.digits + string.ascii_lowercase
    t, out = int(time.time() * 1000), ""
    while t:
        t, r = divmod(t, 36)
        out = digits[r] + out
    return out + "".join(random.choice(digits) for _ in range(5))


class LyndSyncCoordinator(DataUpdateCoordinator[dict]):
    """Keeps a copy of the list. Checks the needed items every 5 minutes and the whole list every 6 hours."""

    def __init__(self, hass: HomeAssistant, entry: ConfigEntry, api: LyndSyncApi) -> None:
        super().__init__(hass, _LOGGER, name=DOMAIN, update_interval=timedelta(seconds=SCAN_SECONDS), config_entry=entry)
        self.api = api
        self.entry = entry
        self._lock = asyncio.Lock()
        self._full_at = 0.0          # when the whole list was last read
        self._want_full = False

    @property
    def speaker(self) -> str:
        return self.entry.options.get(CONF_SPEAKER) or self.entry.data.get(CONF_SPEAKER) or DEFAULT_SPEAKER

    async def _async_update_data(self) -> dict:
        full = self._want_full or not self.data or time.monotonic() - self._full_at > FULL_READ_SECONDS
        self._want_full = False
        try:
            if full:
                items = await self.api.list_docs(COLL_ITEMS)
                sections = await self.api.list_docs(COLL_SECTIONS)
                self._full_at = time.monotonic()
                secs = sorted(sections.values(), key=lambda s: s.get("_o", 1e9))
            else:
                needed = await self.api.query_equal(COLL_ITEMS, "need", True)
                items = {k: dict(v) for k, v in self.data["items"].items()}
                for iid, it in items.items():
                    if it.get("need") and iid not in needed:      # ticked off somewhere else
                        it["need"] = False
                        it.pop("needBy", None)
                items.update(needed)
                secs = self.data["sections"]
        except LyndSyncAuthError as err:
            raise ConfigEntryAuthFailed(str(err)) from err
        except LyndSyncError as err:
            raise UpdateFailed(str(err)) from err
        self._save_token()
        return {"items": items, "sections": secs}

    def _save_token(self) -> None:
        if self.api.refresh_token != self.entry.data.get(CONF_REFRESH_TOKEN):
            self.hass.config_entries.async_update_entry(self.entry, data={**self.entry.data, CONF_REFRESH_TOKEN: self.api.refresh_token})

    # ---------- Helpers ----------
    def where(self, item: dict) -> str:
        for sec in (self.data or {}).get("sections", []):
            if sec.get("id") == item.get("section"):
                sub = next((b for b in sec.get("subs") or [] if b.get("id") == item.get("sub")), None)
                return f"{sec.get('name', '')} › {sub.get('name', '')}" if sub else sec.get("name", "")
        return ""

    def match(self, name: str) -> tuple[str, dict] | None:
        """Find an existing staple the same way the app does."""
        n = norm_name(name)
        if not n:
            return None
        items = (self.data or {}).get("items", {})
        for iid, it in items.items():
            if norm_name(it.get("name", "")) == n:
                return iid, it
        if len(n) >= 4:
            for iid, it in items.items():
                m = norm_name(it.get("name", ""))
                if len(m) >= 4 and (m.startswith(n + " ") or n.startswith(m + " ")):
                    return iid, it
        return None

    def _subs(self) -> list[tuple[str, str, str]]:
        """(section id, sub id, label) for every subcategory."""
        out = []
        for sec in (self.data or {}).get("sections", []):
            for b in sec.get("subs") or []:
                out.append((sec.get("id"), b.get("id"), f"{sec.get('name', '')} › {b.get('name', '')}"))
        return out

    async def _ai_pick(self, name: str, subs: list[tuple[str, str, str]]) -> tuple[str, str] | None:
        ent = self.entry.options.get(CONF_AI_TASK)
        if not ent:
            ent = next((s.entity_id for s in self.hass.states.async_all("ai_task")), None)
        if not ent or not self.hass.services.has_service("ai_task", "generate_data"):
            return None
        labels = [s[2] for s in subs]
        try:
            async with asyncio.timeout(20):
                res = await self.hass.services.async_call(
                    "ai_task", "generate_data",
                    {
                        "task_name": "LyndSync shopping category",
                        "entity_id": ent,
                        "instructions": (
                            f"A household shopping list item is '{name}'. Pick the single best category for it "
                            f"from this list, exactly as written: {', '.join(labels)}."
                        ),
                        "structure": {"category": {"description": "The chosen category", "required": True,
                                                   "selector": {"select": {"options": labels}}}},
                    },
                    blocking=True, return_response=True,
                )
            label = str(((res or {}).get("data") or {}).get("category", "")).strip()
        except Exception as err:  # noqa: BLE001 - the AI helper is optional
            _LOGGER.debug("AI category helper failed for %s: %s", name, err)
            return None
        for sec_id, sub_id, lab in subs:
            if lab.lower() == label.lower():
                return sec_id, sub_id
        return None

    def _keyword_pick(self, name: str, subs: list[tuple[str, str, str]]) -> tuple[str, str] | None:
        low = name.lower()
        for sub_word, words in KEYWORDS.items():
            if any(w in low for w in words):
                for sec_id, sub_id, lab in subs:
                    if sub_word in lab.lower():
                        return sec_id, sub_id
        for sec_id, sub_id, lab in subs:  # default: Food › Pantry, or the first Food subcategory
            if "pantry" in lab.lower():
                return sec_id, sub_id
        for sec_id, sub_id, lab in subs:
            if lab.lower().startswith("food"):
                return sec_id, sub_id
        return (subs[0][0], subs[0][1]) if subs else None

    # ---------- Changes ----------
    async def add_items(self, names: list[str], added_by: str | None = None) -> list[dict]:
        """Mark each item as needed: an existing staple is ticked, a new one is added in the best subcategory."""
        who = (added_by or self.speaker).strip() or DEFAULT_SPEAKER
        results = []
        async with self._lock:
            self._want_full = time.monotonic() - self._full_at > FULL_READ_BEFORE_ADD_SECONDS
            await self.async_refresh()
            subs = self._subs()
            next_o = max([it.get("_o", 0) for it in (self.data or {}).get("items", {}).values()] or [0]) + 1
            for raw in names:
                whole = str(raw).strip().strip(".,;")
                # A staple whose name starts with a number ("7 Up") is not a quantity
                exact = any(norm_name(it.get("name", "")) == norm_name(whole)
                            for it in (self.data or {}).get("items", {}).values())
                name, count = (whole, "") if exact else split_quantity(whole)
                if count and whole:
                    # Could still be a staple named with a number, added since the last full read (1 read)
                    found = {}
                    for variant in dict.fromkeys((whole[0].upper() + whole[1:], whole.title())):
                        found = await self.api.query_equal(COLL_ITEMS, "name", variant)
                        if found:
                            break
                    if found:
                        self.data["items"].update(found)
                        name, count = whole, ""
                name = name.strip(" .,;")
                if not name:
                    continue
                name = name[0].upper() + name[1:]
                hit = self.match(name)
                try:
                    if hit:
                        # Use the latest copy (Lyndsey may have changed its size or ticked it in the app)
                        fresh = await self.api.get_doc(COLL_ITEMS, hit[0])
                        if fresh is None:
                            self.data["items"].pop(hit[0], None)
                            hit = None
                        else:
                            self.data["items"][hit[0]] = fresh
                            hit = (hit[0], fresh)
                    if not hit:
                        # Lyndsey may have added it in the app since the last full read: check by name (1 read)
                        found = await self.api.query_equal(COLL_ITEMS, "name", name)
                        if found:
                            iid, it = next(iter(found.items()))
                            self.data["items"][iid] = it
                            hit = (iid, it)
                    if hit:
                        iid, it = hit
                        old_qty = it.get("qty") or ""
                        qty = with_count(count, old_qty) if count else (old_qty if it.get("need") else base_qty(old_qty))
                        base = {"name": it.get("name"), "where": self.where(it), "qty": qty}
                        if it.get("need"):
                            if qty != old_qty:
                                await self.api.update_fields(COLL_ITEMS, iid, {"qty": qty})
                                it["qty"] = qty
                                results.append({**base, "result": "quantity_changed", "added_by": it.get("needBy", "")})
                            else:
                                results.append({**base, "result": "already_on_list", "added_by": it.get("needBy", "")})
                            continue
                        fields = {"need": True, "needBy": who}
                        if qty != old_qty:
                            fields["qty"] = qty
                        await self.api.update_fields(COLL_ITEMS, iid, fields)
                        it.update(fields)
                        results.append({**base, "result": "marked_needed"})
                    else:
                        if not subs:
                            results.append({"name": name, "result": "error", "error": "LyndSync has no sections yet"})
                            continue
                        place = await self._ai_pick(name, subs) or self._keyword_pick(name, subs)
                        iid = "i" + new_id()
                        doc = {"id": iid, "name": name, "section": place[0], "sub": place[1], "need": True,
                               "qty": count, "note": "", "_o": next_o, "needBy": who}
                        next_o += 1
                        await self.api.create_doc(COLL_ITEMS, iid, doc)
                        self.data["items"][iid] = doc
                        results.append({"name": name, "result": "added_new", "where": self.where(doc), "qty": count})
                except LyndSyncAuthError as err:
                    self.entry.async_start_reauth(self.hass)
                    raise LyndSyncError(str(err)) from err
            self._save_token()
        self.async_set_updated_data(self.data)
        return results

    async def set_have(self, item_id: str) -> None:
        """Tick an item off (mark as Have) and drop any count the bridge added. Items are never deleted."""
        it = (self.data or {}).get("items", {}).get(item_id)
        fields = {"need": False}
        if it is not None and base_qty(it.get("qty")) != (it.get("qty") or ""):
            fields["qty"] = base_qty(it.get("qty"))
        await self.api.update_fields(COLL_ITEMS, item_id, fields, remove=["needBy"])
        if it is not None:
            it.update(fields)
            it.pop("needBy", None)
            self.async_set_updated_data(self.data)

    async def rename(self, item_id: str, name: str) -> None:
        await self.api.update_fields(COLL_ITEMS, item_id, {"name": name.strip()})
        it = (self.data or {}).get("items", {}).get(item_id)
        if it is not None:
            it["name"] = name.strip()
            self.async_set_updated_data(self.data)
