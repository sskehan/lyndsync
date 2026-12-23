"""LyndSync bridge: lets Home Assistant (and the Tydus voice assistant) use LyndSync's Items we need list."""
from __future__ import annotations

import voluptuous as vol

from homeassistant.components import persistent_notification

from homeassistant.config_entries import ConfigEntry
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant, ServiceCall, ServiceResponse, SupportsResponse
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .api import LyndSyncApi, LyndSyncError
from .const import CONF_API_KEY, CONF_PROJECT, CONF_REFRESH_TOKEN, DEFAULT_API_KEY, DEFAULT_PROJECT, DOMAIN, SERVICE_ADD_ITEMS
from .coordinator import LyndSyncCoordinator
from .intents import async_remove_intents, async_setup_intents, async_setup_list_wrappers

PLATFORMS = [Platform.TODO]
CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

ADD_SCHEMA = vol.Schema({
    vol.Required("items"): vol.All(cv.ensure_list, [cv.string]),
    vol.Optional("added_by"): cv.string,
})


async def async_setup(hass: HomeAssistant, config: dict) -> bool:
    async def add_items(call: ServiceCall) -> ServiceResponse:
        entries = hass.config_entries.async_loaded_entries(DOMAIN)
        if not entries:
            raise HomeAssistantError("LyndSync is not set up")
        coordinator: LyndSyncCoordinator = entries[0].runtime_data
        try:
            results = await coordinator.add_items(call.data["items"], call.data.get("added_by"))
        except LyndSyncError as err:
            raise HomeAssistantError(f"LyndSync: {err}") from err
        return {"results": results}

    hass.services.async_register(DOMAIN, SERVICE_ADD_ITEMS, add_items, schema=ADD_SCHEMA,
                                 supports_response=SupportsResponse.OPTIONAL)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    api = LyndSyncApi(async_get_clientsession(hass), entry.data.get(CONF_API_KEY, DEFAULT_API_KEY),
                      entry.data.get(CONF_PROJECT, DEFAULT_PROJECT), entry.data[CONF_REFRESH_TOKEN])
    coordinator = LyndSyncCoordinator(hass, entry, api)
    await coordinator.async_config_entry_first_refresh()
    entry.runtime_data = coordinator
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    if hass.config_entries.async_entries("shopping_list"):
        persistent_notification.async_create(
            hass,
            "Home Assistant's built-in **Shopping list** is still installed, so some voice requests may go to it "
            "instead of LyndSync. Remove it in Settings › Devices & services › Shopping list › ⋮ › Delete, then restart.",
            title="LyndSync: remove the built-in Shopping list", notification_id="lyndsync_builtin_shopping_list")
    mine = async_setup_intents(hass)
    entry.async_on_unload(lambda: async_remove_intents(hass, mine))
    entry.async_on_unload(async_setup_list_wrappers(hass))
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
