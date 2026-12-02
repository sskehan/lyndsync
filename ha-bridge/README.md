# LyndSync bridge for Home Assistant (v1.0.3)

Lets Home Assistant and the Tydus voice assistant use LyndSync's **Items we need** list
(Firestore collections `staples` and `staplesSections`, project `lyndsync`).

## What's here

| Path | What it is |
|---|---|
| `custom_components/lyndsync/` | The integration. Copy this folder to Home Assistant's `config/custom_components/` and restart. |
| `tests/` | Automated checks against a pretend Firebase (`pytest-homeassistant-custom-component`). |
| `pytest.ini` | Test settings. |

Change notes are in `custom_components/lyndsync/README.md`.

## How it connects

- Signs in as the **kitchen login** (`shaun_skehan+kitchen@hotmail.com`). Only the refresh token is stored, never the password.
- The kitchen login's Firestore rules (in `../firestore.rules`) allow: read meals, categories, plan, staplesSections; read staples and create/update staples with only the fields `id, name, section, sub, need, qty, note, _o, needBy`; no deletes; no wish list.
- Polls only the items marked Need every 5 minutes, and the whole list every 6 hours, to stay well inside Firebase's free 50,000 reads a day.

## Things that must stay in step with the app

If the LyndSync app changes any of these, the bridge needs updating too:

- collection names `staples` / `staplesSections`
- staple fields (`need`, `needBy`, `qty`, `section`, `sub`, `_o`, `name`)
- the name-matching rule (`normName` in `js/app.js` = `norm_name` in `coordinator.py`)
- the kitchen login rules in `firestore.rules`

## Running the tests

```
pip install pytest-homeassistant-custom-component
cd ha-bridge
pytest -q
```
