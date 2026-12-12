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


RETRY_STATUSES = (429, 502, 503)  # the only codes Jira's callback endpoint asks us to retry


class PushNotifier:
    def __init__(self, timeout: float = 10.0, retries: int = 3, backoff: float = 5.0,
                 client: Optional[httpx.Client] = None, max_wait: float = 30.0):
        self.timeout, self.retries, self.backoff, self.max_wait = timeout, retries, backoff, max_wait
        self.client = client or httpx.Client(timeout=timeout)
        self.sent: list[dict] = []  # delivery log, useful for tests/diagnostics

    def notify(self, config: dict, task: dict, final: bool,
               forge_oauth_token: Union[str, Sequence[str], None] = None) -> bool:
        """POST a status callback, following Atlassian's "Integrate remote agents with Jira" rules:
        - body is an A2A StreamResponse `statusUpdate` with taskId, contextId and status;
        - Authorization is `Bearer <one Forge app token>` (system token if we have it, else the user token), even
          though Jira advertises the scheme name `ForgeToken`; never the inbound invocation token;
        - one token only: a 401/403 is final, never retried with the other token type;
        - only 429/502/503 are retried, after Retry-After (or the default backoff).
        Credentials the caller registered in the push config still win, and a Forge token is only ever sent to
        Atlassian-owned hosts, so a caller-chosen URL can never harvest it. `final` is kept for callers but the
        documented body has no such field, so it is not sent."""
        url, token = config.get("url"), config.get("token")
        if not url:
            return False
        payload = {"statusUpdate": {"taskId": task["id"], "contextId": task["contextId"], "status": task["status"]}}
        headers = {"content-type": "application/json"}
        if token:
            headers["X-A2A-Notification-Token"] = token
        auth = config.get("authentication") or {}
        if not isinstance(auth, dict):
            auth = {}
        host = urlparse(url).hostname or ""
        kind = "none"
        if auth.get("credentials"):  # what the caller registered always goes first
            scheme = auth.get("scheme") or (auth.get("schemes") or ["Bearer"])[0]
            headers["Authorization"], kind = f"{scheme} {auth['credentials']}", "registered"
        elif forge_oauth_token and host_matches(host, ATLASSIAN_SUFFIXES):
            toks = [forge_oauth_token] if isinstance(forge_oauth_token, str) else list(forge_oauth_token)
            chosen = next((t for t in toks if t), None)
            if chosen:
                headers["Authorization"], kind = f"Bearer {chosen}", "forge-app-token"
        log.info("push to %s: config keys=%s auth keys=%s auth=%s", host, sorted(config.keys()), sorted(auth.keys()), kind)
        for attempt in range(self.retries):
            wait = self.backoff
            try:
                r = self.client.post(url, json=payload, headers=headers)
            except httpx.HTTPError as e:
                log.warning("push to %s failed: %s", host, type(e).__name__)
            else:
                if r.status_code < 300:
                    self.sent.append({"url": url, "state": task["status"]["state"]})
                    return True
                m = re.search(r"<title>(.*?)</title>", r.text or "", re.S | re.I)
                log.warning("push to %s using %s -> %s %s", host, kind, r.status_code,
                            (m.group(1) if m else (r.text or ""))[:160].strip().replace("\n", " "))
                if r.status_code == 401:
                    log.warning("push rejected: check the manifest has read:app-system-token / read:app-user-token "
                                "and that the token belongs to this site and installation")
                if r.status_code not in RETRY_STATUSES:
                    return False  # 400/401/403/415 and other client errors are final
                try:
                    wait = float(r.headers.get("retry-after", wait))
                except ValueError:
                    pass
            if attempt + 1 < self.retries:
                time.sleep(min(max(wait, 0.0), self.max_wait))
        return False
