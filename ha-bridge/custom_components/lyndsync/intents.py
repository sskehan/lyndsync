"""Voice sentences for the shopping list ("add milk to the shopping list") go to LyndSync.

Home Assistant's built-in sentences for the shopping list use these three intents. LyndSync answers
them when the built-in Shopping list integration is not installed (it should be removed).

Home Assistant's general to-do sentences ("add milk to the shopping list", "tick off milk on the
shopping list") use HassListAddItem / HassListCompleteItem. When those name the LyndSync list,
LyndSync answers them itself so the reply says what really happened ("Milk is already on the list").
Any other to-do list is passed straight back to Home Assistant's own handler.
"""
from __future__ import annotations

import logging
import re

from homeassistant.core import CALLBACK_TYPE, HomeAssistant, callback
from homeassistant.helpers import config_validation as cv, entity_registry as er, intent
from homeassistant.helpers.event import async_call_later
from homeassistant.helpers.start import async_at_started

from .api import LyndSyncError
from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)
INTENTS = ("HassShoppingListAddItem", "HassShoppingListCompleteItem", "HassShoppingListLastItems")


def split_items(text: str) -> list[str]:
    """'eggs, bread and Spray n' Wipe' -> ['eggs', 'bread', "Spray n' Wipe"]."""
    parts = re.split(r",|;|\band\b|&|\bplus\b", text, flags=re.I)
    return [p.strip(" .") for p in parts if p.strip(" .")]


def join_names(names: list[str]) -> str:
    names = [n for n in names if n]
    return names[0] if len(names) == 1 else ", ".join(names[:-1]) + " and " + names[-1] if names else ""


def _coordinator(hass: HomeAssistant):
    entries = hass.config_entries.async_loaded_entries(DOMAIN)
    if not entries:
        raise intent.IntentHandleError("LyndSync is not connected")
    return entries[0].runtime_data


def _label(r: dict) -> str:
    q = r.get("qty") or ""
    return f"{r['name']} ({q})" if q else r["name"]


def add_speech(results: list[dict]) -> str:
    added = [_label(r) for r in results if r["result"] in ("added_new", "marked_needed")]
    changed = [_label(r) for r in results if r["result"] == "quantity_changed"]
    already = [r["name"] for r in results if r["result"] == "already_on_list"]
    bits = []
    if added:
        bits.append(f"Added {join_names(added)}.")
    if changed:
        bits.append(f"Already on the list, so I changed the amount: {join_names(changed)}.")
    if already:
        bits.append(f"{join_names(already)} {'is' if len(already) == 1 else 'are'} already on the list.")
    return " ".join(bits) or "I didn't catch an item to add."


async def tick_off(coordinator, name: str, response: intent.IntentResponse) -> intent.IntentResponse:
    name = name.strip()
    hit = coordinator.match(name)
    if not hit or not hit[1].get("need"):
        response.async_set_speech(f"{name.capitalize()} isn't on the shopping list.")
        return response
    try:
        await coordinator.set_have(hit[0])
    except LyndSyncError as err:
        raise intent.IntentHandleError(f"LyndSync: {err}") from err
    response.async_set_speech(f"Ticked off {hit[1].get('name')}.")
    return response


class AddItems(intent.IntentHandler):
    intent_type = "HassShoppingListAddItem"
    description = ("Adds one or more items to the family's shopping list (LyndSync's Items we need). "
                   "Separate several items with commas. Keep any amount with its item, e.g. '2 x milk', "
                   "'3 bottles of milk'; an item already on the list just has its amount changed. "
                   "Reports any already on the list.")
    slot_schema = {"item": cv.string}
    platforms = {"todo"}

    async def async_handle(self, intent_obj: intent.Intent) -> intent.IntentResponse:
        slots = self.async_validate_slots(intent_obj.slots)
        coordinator = _coordinator(intent_obj.hass)
        try:
            results = await coordinator.add_items(split_items(slots["item"]["value"]))
        except LyndSyncError as err:
            raise intent.IntentHandleError(f"LyndSync: {err}") from err
        response = intent_obj.create_response()
        response.async_set_speech(add_speech(results))
        response.async_set_speech_slots({"results": results})
        return response


class CompleteItem(intent.IntentHandler):
    intent_type = "HassShoppingListCompleteItem"
    description = "Ticks an item off the family's shopping list (marks it as Have in LyndSync)"
    slot_schema = {"item": cv.string}
    platforms = {"todo"}

    async def async_handle(self, intent_obj: intent.Intent) -> intent.IntentResponse:
        slots = self.async_validate_slots(intent_obj.slots)
        coordinator = _coordinator(intent_obj.hass)
        return await tick_off(coordinator, slots["item"]["value"], intent_obj.create_response())


class ListItems(intent.IntentHandler):
    intent_type = "HassShoppingListLastItems"
    description = "Lists what is on the family's shopping list"
    platforms = {"todo"}

    async def async_handle(self, intent_obj: intent.Intent) -> intent.IntentResponse:
        coordinator = _coordinator(intent_obj.hass)
        await coordinator.async_refresh()
        names = sorted(it.get("name", "") for it in (coordinator.data or {}).get("items", {}).values() if it.get("need"))
        response = intent_obj.create_response()
        if not names:
            response.async_set_speech("The shopping list is empty.")
        elif len(names) <= 8:
            response.async_set_speech(f"On the list: {join_names(names)}.")
        else:
            response.async_set_speech(f"There are {len(names)} things on the list, including {join_names(names[:6])}.")
        return response


class ListWrapper(intent.IntentHandler):
    """Stands in front of Home Assistant's general to-do handler; answers only for the LyndSync list."""

    def __init__(self, original: intent.IntentHandler) -> None:
        self.original = original
        self.intent_type = original.intent_type
        self.description = original.description
        self.platforms = original.platforms

    @property
    def slot_schema(self) -> dict | None:
        return self.original.slot_schema

    @callback
    def async_can_handle(self, intent_obj: intent.Intent) -> bool:
        return self.original.async_can_handle(intent_obj)

    def _lyndsync_list(self, intent_obj: intent.Intent) -> intent.MatchTargetsResult | None:
        name = (intent_obj.slots.get("name") or {}).get("value")
        if not isinstance(name, str) or not name.strip():
            return None
        result = intent.async_match_targets(intent_obj.hass, intent.MatchTargetsConstraints(
            name=name, domains=["todo"], assistant=intent_obj.assistant))
        if not result.is_match or len(result.states) != 1:
            return None
        entry = er.async_get(intent_obj.hass).async_get(result.states[0].entity_id)
        return result if entry and entry.platform == DOMAIN else None

    async def async_handle(self, intent_obj: intent.Intent) -> intent.IntentResponse:
        match = self._lyndsync_list(intent_obj)
        if match is None:
            return await self.original.async_handle(intent_obj)
        slots = self.async_validate_slots(intent_obj.slots)
        coordinator = _coordinator(intent_obj.hass)
        response = intent_obj.create_response()
        response.async_set_results([intent.IntentResponseTarget(
            type=intent.IntentResponseTargetType.ENTITY, name=slots["name"]["value"],
            id=match.states[0].entity_id)])
        if self.intent_type == "HassListAddItem":
            try:
                results = await coordinator.add_items(split_items(slots["item"]["value"]))
            except LyndSyncError as err:
                raise intent.IntentHandleError(f"LyndSync: {err}") from err
            response.async_set_speech(add_speech(results))
            response.async_set_speech_slots({"results": results})
            return response
        return await tick_off(coordinator, slots["item"]["value"], response)


WRAPPED = ("HassListAddItem", "HassListCompleteItem")


@callback
def async_wrap_list_intents(hass: HomeAssistant) -> list[str]:
    """Put LyndSync in front of the general to-do handlers that exist now (safe to call again)."""
    handlers = {h.intent_type: h for h in intent.async_get(hass)}
    done = []
    for t in WRAPPED:
        current = handlers.get(t)
        if current is None:
            continue
        if not isinstance(current, ListWrapper):
            intent.async_remove(hass, t)
            intent.async_register(hass, ListWrapper(current))
        done.append(t)
    return done


@callback
def async_unwrap_list_intents(hass: HomeAssistant) -> None:
    """Give the general to-do handlers back to Home Assistant."""
    for h in list(intent.async_get(hass)):
        if isinstance(h, ListWrapper):
            intent.async_remove(hass, h.intent_type)
            intent.async_register(hass, h.original)


@callback
def async_setup_list_wrappers(hass: HomeAssistant) -> CALLBACK_TYPE:
    """Wrap now, when Home Assistant has started, and again 10 s and 60 s later.

    Home Assistant loads the to-do handlers in the background, so they can arrive after LyndSync.
    Wrapping is safe to repeat.
    """
    cancels: list[CALLBACK_TYPE] = []

    @callback
    def wrap(_now=None) -> None:
        async_wrap_list_intents(hass)

    @callback
    def started(_hass: HomeAssistant) -> None:
        wrap()
        cancels.append(async_call_later(hass, 10, wrap))
        cancels.append(async_call_later(hass, 60, wrap))

    wrap()
    cancels.append(async_at_started(hass, started))

    @callback
    def undo() -> None:
        for c in cancels:
            c()
        async_unwrap_list_intents(hass)
    return undo


def async_setup_intents(hass: HomeAssistant) -> list[str]:
    """Register the handlers that are not already taken by the built-in Shopping list."""
    taken = {h.intent_type for h in intent.async_get(hass)}
    mine = []
    for handler in (AddItems(), CompleteItem(), ListItems()):
        if handler.intent_type in taken:
            _LOGGER.warning("%s is handled by another integration (probably the built-in Shopping list). "
                            "Remove that integration so voice requests go to LyndSync.", handler.intent_type)
            continue
        intent.async_register(hass, handler)
        mine.append(handler.intent_type)
    return mine


def async_remove_intents(hass: HomeAssistant, mine: list[str]) -> None:
    for t in mine:
        intent.async_remove(hass, t)
