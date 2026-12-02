"""Set up LyndSync in Home Assistant: sign in with the kitchen login."""
from __future__ import annotations

from collections.abc import Mapping
from typing import Any

import voluptuous as vol

from homeassistant.config_entries import ConfigEntry, ConfigFlow, ConfigFlowResult, OptionsFlowWithReload
from homeassistant.const import CONF_EMAIL, CONF_PASSWORD
from homeassistant.core import callback
from homeassistant.helpers import selector
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .api import LyndSyncApi, LyndSyncAuthError, LyndSyncDenied, LyndSyncError, sign_in
from .const import (
    COLL_SECTIONS, CONF_AI_TASK, CONF_API_KEY, CONF_PROJECT, CONF_REFRESH_TOKEN, CONF_SPEAKER,
    DEFAULT_API_KEY, DEFAULT_EMAIL, DEFAULT_PROJECT, DEFAULT_SPEAKER, DOMAIN,
)


async def _check(hass, email: str, password: str) -> tuple[str | None, dict[str, str]]:
    """Sign in and read the sections, to prove the login and database rules work."""
    session = async_get_clientsession(hass)
    try:
        token = await sign_in(session, DEFAULT_API_KEY, email, password)
        api = LyndSyncApi(session, DEFAULT_API_KEY, DEFAULT_PROJECT, token)
        sections = await api.list_docs(COLL_SECTIONS)
    except LyndSyncAuthError:
        return None, {"base": "invalid_auth"}
    except LyndSyncDenied:
        return None, {"base": "not_allowed"}
    except LyndSyncError:
        return None, {"base": "cannot_connect"}
    if not sections:
        return None, {"base": "not_shared"}
    return api.refresh_token, {}


class LyndSyncConfigFlow(ConfigFlow, domain=DOMAIN):
    VERSION = 1

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        errors: dict[str, str] = {}
        if user_input is not None:
            email = user_input[CONF_EMAIL].strip().lower()
            await self.async_set_unique_id(email)
            self._abort_if_unique_id_configured()
            token, errors = await _check(self.hass, email, user_input[CONF_PASSWORD])
            if token:
                return self.async_create_entry(title="LyndSync", data={
                    CONF_EMAIL: email, CONF_REFRESH_TOKEN: token, CONF_API_KEY: DEFAULT_API_KEY,
                    CONF_PROJECT: DEFAULT_PROJECT, CONF_SPEAKER: user_input.get(CONF_SPEAKER) or DEFAULT_SPEAKER,
                })
        schema = vol.Schema({
            vol.Required(CONF_EMAIL, default=DEFAULT_EMAIL): str,
            vol.Required(CONF_PASSWORD): selector.TextSelector(selector.TextSelectorConfig(type=selector.TextSelectorType.PASSWORD)),
            vol.Optional(CONF_SPEAKER, default=DEFAULT_SPEAKER): str,
        })
        return self.async_show_form(step_id="user", data_schema=schema, errors=errors)

    async def async_step_reauth(self, entry_data: Mapping[str, Any]) -> ConfigFlowResult:
        return await self.async_step_reauth_confirm()

    async def async_step_reauth_confirm(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        entry = self._get_reauth_entry()
        errors: dict[str, str] = {}
        if user_input is not None:
            token, errors = await _check(self.hass, entry.data[CONF_EMAIL], user_input[CONF_PASSWORD])
            if token:
                return self.async_update_reload_and_abort(entry, data={**entry.data, CONF_REFRESH_TOKEN: token})
        schema = vol.Schema({vol.Required(CONF_PASSWORD): selector.TextSelector(
            selector.TextSelectorConfig(type=selector.TextSelectorType.PASSWORD))})
        return self.async_show_form(step_id="reauth_confirm", data_schema=schema, errors=errors,
                                    description_placeholders={"email": entry.data[CONF_EMAIL]})

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: ConfigEntry) -> LyndSyncOptionsFlow:
        return LyndSyncOptionsFlow()


class LyndSyncOptionsFlow(OptionsFlowWithReload):
    """Name shown in LyndSync for voice additions, and which AI helper sorts new items."""

    async def async_step_init(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        if user_input is not None:
            return self.async_create_entry(data=user_input)
        cur = self.config_entry.options
        speaker = cur.get(CONF_SPEAKER) or self.config_entry.data.get(CONF_SPEAKER) or DEFAULT_SPEAKER
        fields: dict = {vol.Optional(CONF_SPEAKER, default=speaker): str}
        if cur.get(CONF_AI_TASK):
            fields[vol.Optional(CONF_AI_TASK, default=cur[CONF_AI_TASK])] = selector.EntitySelector(selector.EntitySelectorConfig(domain="ai_task"))
        else:
            fields[vol.Optional(CONF_AI_TASK)] = selector.EntitySelector(selector.EntitySelectorConfig(domain="ai_task"))
        return self.async_show_form(step_id="init", data_schema=vol.Schema(fields))
