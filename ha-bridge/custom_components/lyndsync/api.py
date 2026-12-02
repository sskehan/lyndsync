"""Small Firebase client for LyndSync: sign-in tokens and Firestore documents over REST."""
from __future__ import annotations

import time
from typing import Any

import aiohttp

AUTH_URL = "https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword"
TOKEN_URL = "https://securetoken.googleapis.com/v1/token"
FS_URL = "https://firestore.googleapis.com/v1/projects/{project}/databases/(default)/documents"
TIMEOUT = aiohttp.ClientTimeout(total=20)


class LyndSyncError(Exception):
    """Something went wrong talking to Firebase."""


class LyndSyncAuthError(LyndSyncError):
    """The kitchen login is no longer valid (password changed or account removed)."""


class LyndSyncDenied(LyndSyncError):
    """Firebase refused the request (database rules)."""


# ---------- Firestore value conversion ----------
def encode(v: Any) -> dict:
    if v is None:
        return {"nullValue": None}
    if isinstance(v, bool):
        return {"booleanValue": v}
    if isinstance(v, int):
        return {"integerValue": str(v)}
    if isinstance(v, float):
        return {"doubleValue": v}
    if isinstance(v, str):
        return {"stringValue": v}
    if isinstance(v, dict):
        return {"mapValue": {"fields": {k: encode(x) for k, x in v.items()}}}
    if isinstance(v, (list, tuple)):
        return {"arrayValue": {"values": [encode(x) for x in v]}}
    return {"stringValue": str(v)}


def decode(v: dict) -> Any:
    if "stringValue" in v:
        return v["stringValue"]
    if "booleanValue" in v:
        return v["booleanValue"]
    if "integerValue" in v:
        return int(v["integerValue"])
    if "doubleValue" in v:
        return float(v["doubleValue"])
    if "nullValue" in v:
        return None
    if "timestampValue" in v:
        return v["timestampValue"]
    if "mapValue" in v:
        return {k: decode(x) for k, x in v["mapValue"].get("fields", {}).items()}
    if "arrayValue" in v:
        return [decode(x) for x in v["arrayValue"].get("values", [])]
    return None


def decode_doc(doc: dict) -> tuple[str, dict]:
    doc_id = doc["name"].rsplit("/", 1)[-1]
    return doc_id, {k: decode(x) for k, x in doc.get("fields", {}).items()}


async def _raise_for(resp: aiohttp.ClientResponse) -> None:
    if resp.status < 400:
        return
    try:
        body = await resp.json(content_type=None)
    except Exception:  # noqa: BLE001
        body = {}
    msg = str((body.get("error") or {}).get("message") or body.get("error") or resp.status)
    if resp.status in (401,) or any(s in msg for s in ("INVALID_REFRESH_TOKEN", "TOKEN_EXPIRED", "USER_DISABLED", "USER_NOT_FOUND", "INVALID_LOGIN_CREDENTIALS", "INVALID_PASSWORD", "EMAIL_NOT_FOUND")):
        raise LyndSyncAuthError(msg)
    if resp.status == 403:
        raise LyndSyncDenied(msg)
    raise LyndSyncError(msg)


async def sign_in(session: aiohttp.ClientSession, api_key: str, email: str, password: str) -> str:
    """Sign in with email and password; returns a refresh token (the password is not kept)."""
    try:
        async with session.post(AUTH_URL, params={"key": api_key}, timeout=TIMEOUT,
                                json={"email": email, "password": password, "returnSecureToken": True}) as resp:
            await _raise_for(resp)
            data = await resp.json()
    except aiohttp.ClientError as err:
        raise LyndSyncError(f"Cannot reach Firebase: {err}") from err
    return data["refreshToken"]


class LyndSyncApi:
    """Reads and writes LyndSync's Firestore data as the kitchen login."""

    def __init__(self, session: aiohttp.ClientSession, api_key: str, project: str, refresh_token: str) -> None:
        self._session = session
        self._key = api_key
        self._base = FS_URL.format(project=project)
        self.refresh_token = refresh_token
        self._id_token: str | None = None
        self._expires = 0.0
        self.reads = 0          # documents read since start (Firebase's free plan allows 50,000 a day)

    async def _token(self) -> str:
        if self._id_token and time.time() < self._expires - 120:
            return self._id_token
        try:
            async with self._session.post(TOKEN_URL, params={"key": self._key}, timeout=TIMEOUT,
                                          data={"grant_type": "refresh_token", "refresh_token": self.refresh_token}) as resp:
                await _raise_for(resp)
                data = await resp.json()
        except aiohttp.ClientError as err:
            raise LyndSyncError(f"Cannot reach Firebase: {err}") from err
        self._id_token = data["id_token"]
        self.refresh_token = data.get("refresh_token", self.refresh_token)
        self._expires = time.time() + int(data.get("expires_in", 3600))
        return self._id_token

    async def _req(self, method: str, url: str, **kw) -> dict:
        headers = {"Authorization": f"Bearer {await self._token()}"}
        try:
            async with self._session.request(method, url, headers=headers, timeout=TIMEOUT, **kw) as resp:
                await _raise_for(resp)
                return await resp.json(content_type=None) or {}
        except aiohttp.ClientError as err:
            raise LyndSyncError(f"Cannot reach Firebase: {err}") from err

    async def list_docs(self, coll: str) -> dict[str, dict]:
        out: dict[str, dict] = {}
        params: dict[str, Any] = {"pageSize": 300}
        while True:
            data = await self._req("GET", f"{self._base}/{coll}", params=params)
            docs = data.get("documents", [])
            self.reads += max(1, len(docs))
            for doc in docs:
                doc_id, fields = decode_doc(doc)
                out[doc_id] = fields
            token = data.get("nextPageToken")
            if not token:
                return out
            params = {"pageSize": 300, "pageToken": token}

    async def get_doc(self, coll: str, doc_id: str) -> dict | None:
        """One document, or None if it no longer exists (one read)."""
        try:
            data = await self._req("GET", f"{self._base}/{coll}/{doc_id}")
        except LyndSyncError as err:
            if "NOT_FOUND" in str(err) or "not found" in str(err).lower():
                self.reads += 1
                return None
            raise
        self.reads += 1
        return decode_doc(data)[1]

    async def query_equal(self, coll: str, field: str, value: Any) -> dict[str, dict]:
        """Documents whose field equals value (Firebase charges one read per document found, minimum one)."""
        body = {"structuredQuery": {"from": [{"collectionId": coll}], "where": {"fieldFilter": {
            "field": {"fieldPath": field}, "op": "EQUAL", "value": encode(value)}}}}
        rows = await self._req("POST", f"{self._base}:runQuery", json=body)
        out: dict[str, dict] = {}
        rows = rows if isinstance(rows, list) else [rows]
        found = [r["document"] for r in rows if isinstance(r, dict) and r.get("document")]
        self.reads += max(1, len(found))
        for doc in found:
            doc_id, fields = decode_doc(doc)
            out[doc_id] = fields
        return out

    async def create_doc(self, coll: str, doc_id: str, fields: dict) -> None:
        """Create a new document (fails if it already exists)."""
        await self._req("PATCH", f"{self._base}/{coll}/{doc_id}", params={"currentDocument.exists": "false"},
                        json={"fields": {k: encode(v) for k, v in fields.items()}})

    async def update_fields(self, coll: str, doc_id: str, fields: dict, remove: list[str] | None = None) -> None:
        """Change some fields of an existing document; fields listed in remove are deleted."""
        mask = list(fields) + list(remove or [])
        params = [("currentDocument.exists", "true")] + [("updateMask.fieldPaths", f) for f in mask]
        await self._req("PATCH", f"{self._base}/{coll}/{doc_id}", params=params,
                        json={"fields": {k: encode(v) for k, v in fields.items()}})
