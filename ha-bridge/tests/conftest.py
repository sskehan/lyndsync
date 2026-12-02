"""Test fixtures: a pretend Firebase (sign-in, tokens, Firestore REST with LyndSync's rules)."""
import json
import pytest
from aiohttp import web

pytest_plugins = ["pytest_homeassistant_custom_component"]

KITCHEN = "shaun_skehan+kitchen@hotmail.com"
ALLOWED = {"id", "name", "section", "sub", "need", "qty", "note", "_o", "needBy"}


def enc(v):
    if isinstance(v, bool): return {"booleanValue": v}
    if isinstance(v, int): return {"integerValue": str(v)}
    if isinstance(v, str): return {"stringValue": v}
    if isinstance(v, dict): return {"mapValue": {"fields": {k: enc(x) for k, x in v.items()}}}
    if isinstance(v, list): return {"arrayValue": {"values": [enc(x) for x in v]}}
    return {"nullValue": None}


def dec(v):
    for k in ("stringValue", "booleanValue"):
        if k in v: return v[k]
    if "integerValue" in v: return int(v["integerValue"])
    if "mapValue" in v: return {k: dec(x) for k, x in v["mapValue"].get("fields", {}).items()}
    if "arrayValue" in v: return [dec(x) for x in v["arrayValue"].get("values", [])]
    return None


def seed():
    return {
        "staplesSections": {
            "s1": {"id": "s1", "name": "Cleaning", "_o": 0, "subs": [{"id": "s1b1", "name": "Kitchen"}, {"id": "s1b2", "name": "Laundry"}]},
            "s2": {"id": "s2", "name": "Food", "_o": 1, "subs": [{"id": "s2b1", "name": "Pantry"}, {"id": "s2b2", "name": "Lunchbox"}]},
        },
        "staples": {
            "i1": {"id": "i1", "name": "Dishwashing liquid", "section": "s1", "sub": "s1b1", "need": False, "qty": "", "note": "", "_o": 0},
            "i2": {"id": "i2", "name": "Rice", "section": "s2", "sub": "s2b1", "need": True, "qty": "", "note": "", "_o": 1, "needBy": "Lyndsey"},
            "i3": {"id": "i3", "name": "Bread", "section": "s2", "sub": "s2b2", "need": False, "qty": "", "note": "", "_o": 2},
        },
    }


class FakeFirebase:
    def __init__(self):
        self.store = seed()
        self.passwords = {KITCHEN: "pw"}
        self.revoked = False
        self.calls = []
        self.reads = 0

    def app(self):
        a = web.Application()
        a.router.add_post("/auth", self.sign_in)
        a.router.add_post("/token", self.token)
        a.router.add_post("/fs:runQuery", self.query)
        a.router.add_get("/fs/{coll}", self.list)
        a.router.add_get("/fs/{coll}/{id}", self.get)
        a.router.add_patch("/fs/{coll}/{id}", self.patch)
        a.router.add_delete("/fs/{coll}/{id}", self.delete)
        return a

    async def sign_in(self, req):
        b = await req.json()
        if self.passwords.get(b["email"]) != b["password"]:
            return web.json_response({"error": {"message": "INVALID_LOGIN_CREDENTIALS"}}, status=400)
        return web.json_response({"refreshToken": "rt-" + b["email"], "idToken": "x"})

    async def token(self, req):
        f = await req.post()
        if self.revoked or not f["refresh_token"].startswith("rt-"):
            return web.json_response({"error": {"message": "INVALID_REFRESH_TOKEN"}}, status=400)
        return web.json_response({"id_token": "id:" + f["refresh_token"][3:], "refresh_token": f["refresh_token"], "expires_in": "3600"})

    def who(self, req):
        h = req.headers.get("Authorization", "")
        return h[len("Bearer id:"):] if h.startswith("Bearer id:") else None

    async def list(self, req):
        if not self.who(req): return web.json_response({"error": {"message": "unauth"}}, status=401)
        c = req.match_info["coll"]
        docs = [{"name": f"projects/lyndsync/databases/(default)/documents/{c}/{i}", "fields": {k: enc(v) for k, v in d.items()}}
                for i, d in self.store.get(c, {}).items()]
        self.reads += max(1, len(docs))
        return web.json_response({"documents": docs} if docs else {})

    async def get(self, req):
        if not self.who(req): return web.json_response({"error": {"message": "unauth"}}, status=401)
        c = req.match_info["coll"]; i = req.match_info["id"]
        self.reads += 1
        d = self.store.get(c, {}).get(i)
        if d is None: return web.json_response({"error": {"message": "NOT_FOUND", "status": "NOT_FOUND"}}, status=404)
        return web.json_response({"name": f"projects/lyndsync/databases/(default)/documents/{c}/{i}", "fields": {k: enc(v) for k, v in d.items()}})

    async def query(self, req):
        if not self.who(req): return web.json_response({"error": {"message": "unauth"}}, status=401)
        q = (await req.json())["structuredQuery"]
        c = q["from"][0]["collectionId"]; f = q["where"]["fieldFilter"]
        want = dec(f["value"]); field = f["field"]["fieldPath"]
        rows = [{"document": {"name": f"projects/lyndsync/databases/(default)/documents/{c}/{i}", "fields": {k: enc(v) for k, v in d.items()}}, "readTime": "t"}
                for i, d in self.store.get(c, {}).items() if d.get(field) == want]
        self.reads += max(1, len(rows))
        return web.json_response(rows or [{"readTime": "t"}])

    async def patch(self, req):
        who = self.who(req); c = req.match_info["coll"]; i = req.match_info["id"]
        body = await req.json(); fields = {k: dec(v) for k, v in body.get("fields", {}).items()}
        mask = req.query.getall("updateMask.fieldPaths", [])
        exists = req.query.get("currentDocument.exists")
        coll = self.store.setdefault(c, {})
        if exists == "true" and i not in coll: return web.json_response({"error": {"message": "NOT_FOUND"}}, status=404)
        if exists == "false" and i in coll: return web.json_response({"error": {"message": "ALREADY_EXISTS"}}, status=409)
        new = dict(coll.get(i, {})) if mask else {}
        if mask:
            for m in mask:
                if m in fields: new[m] = fields[m]
                else: new.pop(m, None)
        else:
            new = fields
        # LyndSync's rules for the kitchen login
        if who == KITCHEN and (c != "staples" or not set(new) <= ALLOWED or not isinstance(new.get("name"), str) or not isinstance(new.get("need"), bool)):
            return web.json_response({"error": {"message": "PERMISSION_DENIED"}}, status=403)
        coll[i] = new
        self.calls.append(("patch", c, i, mask))
        return web.json_response({"name": f"x/{c}/{i}"})

    async def delete(self, req):
        return web.json_response({"error": {"message": "PERMISSION_DENIED"}}, status=403)


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(enable_custom_integrations):
    yield


@pytest.fixture
async def firebase(socket_enabled, aiohttp_server, monkeypatch):
    fb = FakeFirebase()
    server = await aiohttp_server(fb.app())
    base = str(server.make_url(""))
    from custom_components.lyndsync import api
    monkeypatch.setattr(api, "AUTH_URL", base + "/auth")
    monkeypatch.setattr(api, "TOKEN_URL", base + "/token")
    monkeypatch.setattr(api, "FS_URL", base + "/fs")
    return fb
