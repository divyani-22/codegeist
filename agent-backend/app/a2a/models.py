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
