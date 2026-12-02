"""Checks the LyndSync bridge end to end against the pretend Firebase."""
from homeassistant import config_entries
from homeassistant.components.todo import DOMAIN as TODO
from homeassistant.core import HomeAssistant
from homeassistant.data_entry_flow import FlowResultType
from homeassistant.setup import async_setup_component

from custom_components.lyndsync.const import DOMAIN
from .conftest import KITCHEN

ENT = "todo.lyndsync_shopping_list"


async def setup_ok(hass):
    r = await hass.config_entries.flow.async_init(DOMAIN, context={"source": config_entries.SOURCE_USER})
    r = await hass.config_entries.flow.async_configure(r["flow_id"], {"email": KITCHEN, "password": "pw", "speaker_name": "Tydus"})
    assert r["type"] is FlowResultType.CREATE_ENTRY, r
    await hass.async_block_till_done()
    assert "password" not in r["data"]
    return r["result"]


async def items(hass):
    res = await hass.services.async_call(TODO, "get_items", {}, target={"entity_id": ENT}, blocking=True, return_response=True)
    return res[ENT]["items"]


async def test_config_flow_errors(hass: HomeAssistant, firebase):
    r = await hass.config_entries.flow.async_init(DOMAIN, context={"source": config_entries.SOURCE_USER})
    r = await hass.config_entries.flow.async_configure(r["flow_id"], {"email": KITCHEN, "password": "wrong"})
    assert r["errors"] == {"base": "invalid_auth"}
    firebase.store["staplesSections"] = {}
    r = await hass.config_entries.flow.async_configure(r["flow_id"], {"email": KITCHEN, "password": "pw"})
    assert r["errors"] == {"base": "not_shared"}


async def test_list_and_changes(hass: HomeAssistant, firebase):
    await setup_ok(hass)
    st = hass.states.get(ENT)
    assert st is not None and st.state == "1", st          # only Rice is needed
    it = await items(hass)
    assert [i["summary"] for i in it] == ["Rice"]
    assert "Food › Pantry" in it[0]["description"] and "added by Lyndsey" in it[0]["description"]

    # Add: existing staple (ticked), already-needed staple (unchanged), new item (created), new cleaning item (keyword)
    for name in ["dishwashing liquid", "Rice", "Weet-Bix", "Bin liners"]:
        await hass.services.async_call(TODO, "add_item", {"item": name}, target={"entity_id": ENT}, blocking=True)
    await hass.async_block_till_done()
    s = firebase.store["staples"]
    assert s["i1"]["need"] is True and s["i1"]["needBy"] == "Tydus"
    assert s["i2"]["needBy"] == "Lyndsey"                      # not overwritten
    new = {d["name"]: d for d in s.values() if d["id"] not in ("i1", "i2", "i3")}
    assert set(new) == {"Weet-Bix", "Bin liners"}, new
    assert new["Weet-Bix"]["sub"] == "s2b1" and new["Bin liners"]["sub"] == "s1b1"
    assert set(new["Weet-Bix"]) == {"id", "name", "section", "sub", "need", "qty", "note", "_o", "needBy"}
    assert isinstance(new["Weet-Bix"]["_o"], int) and new["Weet-Bix"]["_o"] > 2
    assert hass.states.get(ENT).state == "4"

    # Tick off = mark Have (needBy removed); remove = mark Have, never deleted
    await hass.services.async_call(TODO, "update_item", {"item": "Rice", "status": "completed"}, target={"entity_id": ENT}, blocking=True)
    assert s["i2"]["need"] is False and "needBy" not in s["i2"]
    await hass.services.async_call(TODO, "remove_item", {"item": "Weet-Bix"}, target={"entity_id": ENT}, blocking=True)
    assert new["Weet-Bix"]["id"] in s and s[new["Weet-Bix"]["id"]]["need"] is False
    await hass.async_block_till_done()
    assert hass.states.get(ENT).state == "2"
    # Sections were never written by the kitchen login
    assert not [c for c in firebase.calls if c[1] != "staples"]


async def test_service_with_name(hass: HomeAssistant, firebase):
    await setup_ok(hass)
    res = await hass.services.async_call(DOMAIN, "add_items", {"items": ["bread", "rice", "Coffee pods"], "added_by": "Emma"},
                                         blocking=True, return_response=True)
    r = {x["name"]: x["result"] for x in res["results"]}
    assert r == {"Bread": "marked_needed", "Rice": "already_on_list", "Coffee pods": "added_new"}, r
    assert firebase.store["staples"]["i3"]["needBy"] == "Emma"


async def test_voice_sentence(hass: HomeAssistant, firebase):
    """The built-in sentence 'add X to the shopping list' reaches LyndSync."""
    assert await async_setup_component(hass, "homeassistant", {})
    assert await async_setup_component(hass, "conversation", {})
    await setup_ok(hass)
    from homeassistant.components.conversation import async_converse
    from homeassistant.core import Context
    res = await async_converse(hass, "add eggs and bread to the shopping list", None, Context(), language="en")
    assert res.response.response_type.value != "error", res.response.as_dict()
    print("SAID:", res.response.speech["plain"]["speech"])
    assert any(d["name"] == "Eggs" and d["need"] for d in firebase.store["staples"].values())
    assert firebase.store["staples"]["i3"]["need"] is True          # Bread matched the existing staple
    res = await async_converse(hass, "add rice to the shopping list", None, Context(), language="en")
    print("SAID:", res.response.speech["plain"]["speech"])
    assert "already on the list" in res.response.speech["plain"]["speech"]
    res = await async_converse(hass, "remove bread from the shopping list", None, Context(), language="en")
    print("SAID:", res.response.speech["plain"]["speech"])
    assert firebase.store["staples"]["i3"]["need"] is False and "i3" in firebase.store["staples"]
    # Listing has no built-in sentence: Claude uses the tool (intent) directly
    from homeassistant.helpers import intent
    r = await intent.async_handle(hass, "test", "HassShoppingListLastItems", {})
    print("SAID:", r.speech["plain"]["speech"])
    assert "Eggs" in r.speech["plain"]["speech"] and "Rice" in r.speech["plain"]["speech"]


async def test_expired_login_asks_again(hass: HomeAssistant, firebase):
    entry = await setup_ok(hass)
    firebase.revoked = True
    entry.runtime_data.api._id_token = None
    await entry.runtime_data.async_refresh()
    await hass.async_block_till_done()
    flows = hass.config_entries.flow.async_progress()
    assert any(f["context"]["source"] == "reauth" for f in flows)



async def test_ai_helper_sorts_new_items(hass: HomeAssistant, firebase):
    from homeassistant.core import SupportsResponse
    seen = {}

    async def fake_generate(call):
        seen.update(call.data)
        return {"conversation_id": "x", "data": {"category": "Cleaning › Laundry"}}

    hass.states.async_set("ai_task.claude_ai_task", "unknown")
    hass.services.async_register("ai_task", "generate_data", fake_generate, supports_response=SupportsResponse.ONLY)
    await setup_ok(hass)
    await hass.services.async_call(TODO, "add_item", {"item": "Fabric freshener"}, target={"entity_id": ENT}, blocking=True)
    new = [d for d in firebase.store["staples"].values() if d["name"] == "Fabric freshener"][0]
    assert new["sub"] == "s1b2" and seen["entity_id"] == "ai_task.claude_ai_task"
    assert "Food › Pantry" in seen["structure"]["category"]["selector"]["select"]["options"]


async def test_tools_for_claude_and_unload(hass: HomeAssistant, firebase):
    """Claude (Assist API) sees the shopping-list tools once the list is exposed; unloading cleans up."""
    from homeassistant.components.homeassistant.exposed_entities import async_expose_entity
    from homeassistant.helpers import intent, llm
    assert await async_setup_component(hass, "homeassistant", {})
    assert await async_setup_component(hass, "conversation", {})
    entry = await setup_ok(hass)
    async_expose_entity(hass, "conversation", ENT, True)
    api = await llm.async_get_api(hass, "assist", llm.LLMContext(platform="test", context=None, language="en",
                                                                  assistant="conversation", device_id=None))
    names = {t.name for t in api.tools}
    print("TOOLS:", sorted(n for n in names if "List" in n))
    assert "HassShoppingListAddItem" in names and "HassListAddItem" in names
    assert await hass.config_entries.async_unload(entry.entry_id)
    assert "HassShoppingListAddItem" not in {h.intent_type for h in intent.async_get(hass)}
    assert await hass.config_entries.async_setup(entry.entry_id)
    assert "HassShoppingListAddItem" in {h.intent_type for h in intent.async_get(hass)}


async def test_builtin_shopping_list_still_present(hass: HomeAssistant, firebase, caplog):
    """If the built-in Shopping list is still installed, LyndSync still loads and says what to do."""
    from pytest_homeassistant_custom_component.common import MockConfigEntry
    MockConfigEntry(domain="shopping_list").add_to_hass(hass)
    assert await async_setup_component(hass, "shopping_list", {})
    await hass.async_block_till_done()
    await setup_ok(hass)
    assert hass.states.get(ENT) is not None
    notes = hass.states.async_all("persistent_notification")
    from homeassistant.components.persistent_notification import _async_get_or_create_notifications
    assert "lyndsync_builtin_shopping_list" in _async_get_or_create_notifications(hass)


async def test_general_todo_sentence_uses_lyndsync_reply(hass: HomeAssistant, firebase):
    """'add milk to the shopping list' matched as Home Assistant's general to-do command still gets LyndSync's reply."""
    assert await async_setup_component(hass, "homeassistant", {})
    assert await async_setup_component(hass, "conversation", {})
    entry = await setup_ok(hass)
    await hass.async_start()
    await hass.async_block_till_done()
    from datetime import timedelta
    from homeassistant.util import dt as dt_util
    from pytest_homeassistant_custom_component.common import async_fire_time_changed
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=61))   # the later re-checks
    await hass.async_block_till_done()
    from homeassistant.helpers import intent
    from custom_components.lyndsync.intents import ListWrapper
    handlers = {h.intent_type: h for h in intent.async_get(hass)}
    assert isinstance(handlers["HassListAddItem"], ListWrapper)
    name = hass.states.get(ENT).name

    async def say(t, item, list_name=name):
        r = await intent.async_handle(hass, "conversation", t, {"item": {"value": item}, "name": {"value": list_name}})
        print("SAID:", r.speech.get("plain", {}).get("speech", "(Home Assistant's own reply)"))
        return r

    r = await say("HassListAddItem", "milk")
    assert r.speech["plain"]["speech"] == "Added Milk."
    assert r.success_results[0].id == ENT
    count = len(firebase.store["staples"])
    r = await say("HassListAddItem", "milk")
    assert r.speech["plain"]["speech"] == "Milk is already on the list."
    assert len(firebase.store["staples"]) == count            # no duplicate
    r = await say("HassListCompleteItem", "milk")
    assert r.speech["plain"]["speech"] == "Ticked off Milk."
    r = await say("HassListCompleteItem", "caviar")
    assert "isn't on the shopping list" in r.speech["plain"]["speech"]

    # Another to-do list is left to Home Assistant's own handler
    from homeassistant.components.todo import TodoItem, TodoListEntity, TodoListEntityFeature, DATA_COMPONENT

    class Other(TodoListEntity):
        _attr_name = "Hardware"
        _attr_supported_features = TodoListEntityFeature.CREATE_TODO_ITEM
        _attr_todo_items: list = []

        async def async_create_todo_item(self, item: TodoItem) -> None:
            self._attr_todo_items.append(item)

    other = Other()
    await hass.data[DATA_COMPONENT].async_add_entities([other])
    await hass.async_block_till_done()
    r = await say("HassListAddItem", "screws", "Hardware")
    assert [i.summary for i in other._attr_todo_items] == ["screws"]
    assert len(firebase.store["staples"]) == count

    # Unloading gives the handlers back to Home Assistant
    assert await hass.config_entries.async_unload(entry.entry_id)
    handlers = {h.intent_type: h for h in intent.async_get(hass)}
    assert not isinstance(handlers["HassListAddItem"], ListWrapper)
    assert not isinstance(handlers["HassListCompleteItem"], ListWrapper)


async def test_amounts(hass: HomeAssistant, firebase):
    """'add 2 x milks' changes the amount on the Milk already there instead of adding a second Milk."""
    await setup_ok(hass)
    from homeassistant.helpers import intent

    async def add(text):
        r = await intent.async_handle(hass, "test", "HassShoppingListAddItem", {"item": {"value": text}})
        print("SAID:", r.speech["plain"]["speech"])
        return r.speech["plain"]["speech"]

    def milks():
        return [d for d in firebase.store["staples"].values() if d["name"].lower().startswith("milk")]

    await add("milk")
    count = len(firebase.store["staples"])
    assert await add("2 x milks") == "Already on the list, so I changed the amount: Milk (2)."
    assert await add("two bottles of milk") == "Already on the list, so I changed the amount: Milk (2 bottles)."
    assert await add("milk") == "Milk is already on the list."
    assert len(firebase.store["staples"]) == count and len(milks()) == 1
    assert milks()[0]["qty"] == "2 bottles"
    # Ticking off clears the count the bridge added
    iid = next(k for k, d in firebase.store["staples"].items() if d["name"] == "Milk")
    await hass.services.async_call(TODO, "update_item", {"item": "Milk", "status": "completed"}, target={"entity_id": ENT}, blocking=True)
    assert firebase.store["staples"][iid]["need"] is False and firebase.store["staples"][iid]["qty"] == ""
    # A size typed in the app is kept: '2 × 2 L', and goes back to '2 L' when ticked off
    firebase.store["staples"][iid]["qty"] = "2 L"
    assert await add("3 milks") == "Added Milk (3 × 2 L)."
    assert firebase.store["staples"][iid]["qty"] == "3 × 2 L"
    await hass.services.async_call(TODO, "update_item", {"item": "Milk", "status": "completed"}, target={"entity_id": ENT}, blocking=True)
    assert firebase.store["staples"][iid]["qty"] == "2 L"
    # New item with an amount, and a several-item sentence
    assert await add("4 x lemons and milk x 2") == "Added Lemons (4) and Milk (2 × 2 L)."
    lemons = [d for d in firebase.store["staples"].values() if d["name"] == "Lemons"]
    assert len(lemons) == 1 and lemons[0]["qty"] == "4"
    # A name that starts with a number stays whole when it is already a staple
    firebase.store["staples"]["i7up"] = {"id": "i7up", "name": "7 Up", "section": "s1", "sub": "s1b1", "need": False, "qty": "", "note": "", "_o": 99}
    assert await add("7 up") == "Added 7 Up."


async def test_reads_stay_inside_free_plan(hass: HomeAssistant, firebase):
    """Polling reads only the needed items, so a day of polling stays far below Firebase's 50,000 free reads."""
    from datetime import timedelta
    from homeassistant.util import dt as dt_util
    from pytest_homeassistant_custom_component.common import async_fire_time_changed
    # A realistic list: 300 staples, 10 needed
    for n in range(300):
        firebase.store["staples"][f"x{n}"] = {"id": f"x{n}", "name": f"Thing {n}", "section": "s2", "sub": "s2b1",
                                              "need": n < 10, "qty": "", "note": "", "_o": 10 + n}
    entry = await setup_ok(hass)
    start = firebase.reads
    coordinator = entry.runtime_data
    await coordinator.async_refresh()            # one 5-minute check
    per_poll = firebase.reads - start
    assert per_poll <= 12, per_poll               # the needed items only, not all 303
    per_day = 288 * per_poll + 4 * 305           # 5-minute checks + four full reads
    print("READS PER DAY (estimate):", per_day)
    assert per_day < 5000
    # Ticked off in the app -> noticed by the next check
    firebase.store["staples"]["x0"]["need"] = False
    firebase.store["staples"]["x200"]["need"] = True
    await coordinator.async_refresh()
    assert coordinator.data["items"]["x0"]["need"] is False
    assert coordinator.data["items"]["x200"]["need"] is True
    # The poll interval is 5 minutes
    assert coordinator.update_interval == timedelta(minutes=5)
    # An item Lyndsey added in the app since the last full read is found by name, not duplicated
    firebase.store["staples"]["new1"] = {"id": "new1", "name": "Oat milk", "section": "s2", "sub": "s2b1",
                                         "need": False, "qty": "", "note": "", "_o": 999}
    from homeassistant.helpers import intent
    await intent.async_handle(hass, "test", "HassShoppingListAddItem", {"item": {"value": "oat milk"}})
    assert [d["name"] for d in firebase.store["staples"].values()].count("Oat milk") == 1
    assert firebase.store["staples"]["new1"]["need"] is True
