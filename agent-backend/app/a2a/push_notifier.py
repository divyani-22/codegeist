"""A2A push notifications: POST task status updates to the caller-supplied webhook."""
from __future__ import annotations

import ipaddress
import logging
import re
import socket
import time
from typing import Optional, Sequence, Union
from urllib.parse import urlparse

import httpx

log = logging.getLogger("modelaudit.push")


ATLASSIAN_SUFFIXES = ("atlassian.com", "atlassian.net")


def host_matches(host: str, suffixes) -> bool:
    host = (host or "").lower().rstrip(".")
    return any(host == s or host.endswith("." + s) for s in suffixes)


def validate_push_url(url: str, allow_insecure: bool = False, allowed_suffixes=()) -> str:
    """SSRF guard: https only, optional host-suffix allowlist, and no private/loopback/link-local targets."""
    u = urlparse(url)
    if u.scheme not in ("https", "http") or not u.hostname:
        raise ValueError("push notification url must be http(s)")
    if allow_insecure:
        return url
    if allowed_suffixes and not host_matches(u.hostname, allowed_suffixes):
        raise ValueError("push notification host is not on the allowlist")
    if u.scheme != "https":
        raise ValueError("push notification url must use https")
    try:
        infos = socket.getaddrinfo(u.hostname, u.port or 443, proto=socket.IPPROTO_TCP)
    except socket.gaierror as e:
        raise ValueError(f"cannot resolve push host: {e}") from e
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
            raise ValueError("push notification url resolves to a non-public address")
    return url


class PushNotifier:
    def __init__(self, timeout: float = 10.0, retries: int = 3, backoff: float = 0.5,
                 client: Optional[httpx.Client] = None):
        self.timeout, self.retries, self.backoff = timeout, retries, backoff
        self.client = client or httpx.Client(timeout=timeout)
        self.sent: list[dict] = []  # delivery log, useful for tests/diagnostics

    def notify(self, config: dict, task: dict, final: bool,
               forge_oauth_token: Union[str, Sequence[str], None] = None) -> bool:
        """POST a status callback. Authorization policy:
        1. credentials the caller registered in the push config always win (A2A contract);
        2. otherwise the Forge OAuth tokens (app/system and user, never the inbound FIT) are tried in order as a
           Bearer token, but only against Atlassian-owned hosts, so a caller-chosen URL can never harvest a token."""
        url, token = config.get("url"), config.get("token")
        if not url:
            return False
        payload = {"statusUpdate": {"taskId": task["id"], "contextId": task["contextId"],
                                    "status": task["status"], "final": final}}
        base_headers = {"content-type": "application/json"}
        if token:
            base_headers["X-A2A-Notification-Token"] = token
        auth = config.get("authentication") or {}
        host = urlparse(url).hostname or ""
        candidates: list[Optional[str]] = []
        kinds: list[str] = []
        scheme = auth.get("scheme") or (auth.get("schemes") or ["Bearer"])[0]
        if auth.get("credentials"):  # what the caller registered always goes first
            candidates.append(f"{scheme} {auth['credentials']}")
            kinds.append("registered")
        if forge_oauth_token and host_matches(host, ATLASSIAN_SUFFIXES):  # then our Forge OAuth tokens, Atlassian hosts only
            toks = [forge_oauth_token] if isinstance(forge_oauth_token, str) else list(forge_oauth_token)
            for i, t in enumerate(dict.fromkeys(t for t in toks if t)):
                candidates.append(f"{scheme} {t}")
                kinds.append("forge-oauth-%d" % i)
        if not candidates:
            candidates.append(None)
            kinds.append("none")
        log.info("push to %s: config keys=%s auth keys=%s scheme=%s try=%s", host, sorted(config.keys()),
                 sorted(auth.keys()) if isinstance(auth, dict) else type(auth).__name__, scheme, kinds)
        for attempt in range(self.retries):
            auth_failed = True
            for kind, cand in zip(kinds, candidates):
                headers = dict(base_headers)
                if cand:
                    headers["Authorization"] = cand
                try:
                    r = self.client.post(url, json=payload, headers=headers)
                except httpx.HTTPError as e:
                    auth_failed = False
                    log.warning("push to %s failed: %s", host, type(e).__name__)
                    break
                if r.status_code < 300:
                    self.sent.append({"url": url, "state": task["status"]["state"]})
                    return True
                m = re.search(r"<title>(.*?)</title>", r.text or "", re.S | re.I)
                log.warning("push to %s using %s -> %s %s", host, kind, r.status_code,
                            (m.group(1) if m else (r.text or ""))[:160].strip().replace("\n", " "))
                if r.status_code not in (401, 403):
                    auth_failed = False
            if auth_failed:
                break  # every credential was rejected; retrying the same tokens cannot help
            time.sleep(self.backoff * (2 ** attempt))
        return False
