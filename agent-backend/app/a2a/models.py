"""A2A 1.0 JSON-RPC wire models and helpers (ProtoJSON enum names, `result.task` envelope)."""
from __future__ import annotations

import uuid
from datetime import datetime, timezone
from enum import Enum
from typing import Any, Optional

from pydantic import BaseModel, Field


class TaskState(str, Enum):
    SUBMITTED = "submitted"
    WORKING = "working"
    INPUT_REQUIRED = "input-required"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELED = "canceled"

    @property
    def wire(self) -> str:
        return "TASK_STATE_" + self.value.upper().replace("-", "_")

    @property
    def terminal(self) -> bool:
        return self in (TaskState.COMPLETED, TaskState.FAILED, TaskState.CANCELED)


class JsonRpcRequest(BaseModel):
    jsonrpc: str = "2.0"
    id: Any = None
    method: str
    params: dict[str, Any] = Field(default_factory=dict)


# JSON-RPC error codes (A2A)
PARSE_ERROR, INVALID_REQUEST, METHOD_NOT_FOUND, INVALID_PARAMS, INTERNAL_ERROR = -32700, -32600, -32601, -32602, -32603
TASK_NOT_FOUND, TASK_NOT_CANCELABLE, PUSH_UNSUPPORTED, UNSUPPORTED_OPERATION = -32001, -32002, -32003, -32004

METHOD_ALIASES = {
    "SendMessage": "send", "message/send": "send",
    "GetTask": "get", "tasks/get": "get",
    "CancelTask": "cancel", "tasks/cancel": "cancel",
    "SendStreamingMessage": "stream", "message/stream": "stream",
    "CreateTaskPushNotificationConfig": "push_set", "tasks/pushNotificationConfig/set": "push_set",
}


class RpcError(Exception):
    def __init__(self, code: int, message: str, data: Any = None):
        self.code, self.message, self.data = code, message, data


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def new_id() -> str:
    return str(uuid.uuid4())


def text_part(text: str, markdown: bool = True) -> dict:
    return {"text": text, "mediaType": "text/markdown" if markdown else "text/plain"}


def data_part(data: dict) -> dict:
    return {"data": data, "mediaType": "application/json"}


def agent_message(task_id: str, context_id: str, parts: list[dict]) -> dict:
    return {"messageId": new_id(), "taskId": task_id, "contextId": context_id, "role": "ROLE_AGENT", "parts": parts}


def part_text(part: dict) -> Optional[str]:
    t = part.get("text")
    return t if isinstance(t, str) else None


def part_data(part: dict) -> Optional[dict]:
    d = part.get("data")
    return d if isinstance(d, dict) else None


def message_text(message: dict) -> str:
    return "\n".join(t for p in message.get("parts", []) if isinstance(p, dict) and (t := part_text(p)))


def message_data(message: dict) -> dict:
    merged: dict = {}
    for p in message.get("parts", []):
        if isinstance(p, dict) and (d := part_data(p)):
            merged.update(d)
    return merged


_KEY_RE = r"\b[A-Z][A-Z0-9_]{1,19}-\d{1,7}\b"


def _walk(o, path=""):
    """Yield (path, scalar) for every scalar inside nested dicts/lists."""
    if isinstance(o, dict):
        for k, v in o.items():
            yield from _walk(v, f"{path}/{k}")
    elif isinstance(o, list):
        for i, v in enumerate(o):
            yield from _walk(v, f"{path}[{i}]")
    elif isinstance(o, (str, int)) and not isinstance(o, bool):
        yield path, o


def find_issue_key(message: dict) -> Optional[str]:
    """The Jira issue key anywhere in the message (explicit key fields first, then any `ABC-123` in any string,
    including URLs such as .../browse/MI-3)."""
    import re
    items = list(_walk(message))
    for path, v in items:
        if isinstance(v, str) and re.search(r"(issue_?key|issue/key|/key)$", path, re.I) and re.fullmatch(_KEY_RE, v.strip()):
            return v.strip()
    for _, v in items:
        if isinstance(v, str) and (m := re.search(_KEY_RE, v)):
            return m.group(0)
    return None


def find_issue_id(message: dict) -> Optional[str]:
    """A numeric Jira issue id (e.g. from an ARI `.../issue/10003` or an `issueId` field), if present."""
    import re
    for path, v in _walk(message):
        if re.search(r"issue_?id$", path, re.I) and re.fullmatch(r"\d{3,12}", str(v)):
            return str(v)
        if isinstance(v, str) and (m := re.search(r"issue/(\d{3,12})\b", v)):
            return m.group(1)
    return None


def message_shape(message: dict) -> str:
    """Structure only (field paths, never values) - safe to log."""
    return ",".join(sorted({p.split("[")[0] if p.count("/") < 1 else "/".join(p.replace("[", "/").replace("]", "").split("/")[:4]) for p, _ in _walk(message)}))[:600]
