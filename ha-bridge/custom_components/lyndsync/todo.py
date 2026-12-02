"""LyndSync's Items we need list as a Home Assistant to-do list called "Shopping list"."""
from __future__ import annotations

from homeassistant.components.todo import TodoItem, TodoItemStatus, TodoListEntity, TodoListEntityFeature
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .api import LyndSyncError
from .const import DOMAIN
from .coordinator import LyndSyncCoordinator


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry, async_add_entities: AddEntitiesCallback) -> None:
    async_add_entities([LyndSyncShoppingList(entry.runtime_data, entry)])


class LyndSyncShoppingList(CoordinatorEntity[LyndSyncCoordinator], TodoListEntity):
    """Shows only the items marked Need. Ticking one off marks it Have in LyndSync."""

    _attr_has_entity_name = True
    _attr_name = "Shopping list"
    _attr_icon = "mdi:cart-outline"
    _attr_supported_features = (
        TodoListEntityFeature.CREATE_TODO_ITEM | TodoListEntityFeature.UPDATE_TODO_ITEM | TodoListEntityFeature.DELETE_TODO_ITEM
    )

    def __init__(self, coordinator: LyndSyncCoordinator, entry: ConfigEntry) -> None:
        super().__init__(coordinator)
        self._attr_unique_id = f"{entry.entry_id}_shopping_list"
        self._attr_device_info = DeviceInfo(identifiers={(DOMAIN, entry.entry_id)}, name="LyndSync", manufacturer="Skehan family",
                                            model="Items we need")

    @property
    def todo_items(self) -> list[TodoItem] | None:
        data = self.coordinator.data
        if not data:
            return None
        needed = [(iid, it) for iid, it in data["items"].items() if it.get("need")]
        order = {}
        for si, sec in enumerate(data["sections"]):
            for bi, b in enumerate(sec.get("subs") or []):
                order[b.get("id")] = (si, bi)
        needed.sort(key=lambda x: (order.get(x[1].get("sub"), (99, 99)), str(x[1].get("name", "")).lower()))
        out = []
        for iid, it in needed:
            bits = [self.coordinator.where(it), it.get("qty") or "", it.get("note") or ""]
            if it.get("needBy"):
                bits.append(f"added by {it['needBy']}")
            out.append(TodoItem(uid=iid, summary=it.get("name", ""), status=TodoItemStatus.NEEDS_ACTION,
                                description=" · ".join(b for b in bits if b) or None))
        return out

    async def async_create_todo_item(self, item: TodoItem) -> None:
        try:
            await self.coordinator.add_items([item.summary or ""])
        except LyndSyncError as err:
            raise HomeAssistantError(f"LyndSync: {err}") from err

    async def async_update_todo_item(self, item: TodoItem) -> None:
        current = (self.coordinator.data or {}).get("items", {}).get(item.uid)
        if current is None:
            raise HomeAssistantError("That item is no longer on the LyndSync list")
        try:
            if item.summary and item.summary != current.get("name"):
                await self.coordinator.rename(item.uid, item.summary)
            if item.status == TodoItemStatus.COMPLETED:
                await self.coordinator.set_have(item.uid)
        except LyndSyncError as err:
            raise HomeAssistantError(f"LyndSync: {err}") from err

    async def async_delete_todo_items(self, uids: list[str]) -> None:
        # The kitchen login never deletes staples: removing from this list marks them Have.
        try:
            for uid in uids:
                await self.coordinator.set_have(uid)
        except LyndSyncError as err:
            raise HomeAssistantError(f"LyndSync: {err}") from err
