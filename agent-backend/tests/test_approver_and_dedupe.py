from app.atlassian.client import AtlassianClient, AtlassianError, Credentials, approver_name


class Who:
    def __init__(self, me=None, user=None, me_fails=False):
        self.me, self.user, self.me_fails = me, user, me_fails
    def myself(self):
        if self.me_fails: raise AtlassianError("boom")
        return self.me
    def user_display_name(self, account_id):
        if self.user is None: raise AtlassianError("nope")
        return self.user


def test_name_comes_from_myself_first():
    assert approver_name(Who(me="Dana Engineer"), "712020:abc") == "Dana Engineer"


def test_falls_back_to_user_lookup_then_to_neutral_text_never_the_raw_id():
    assert approver_name(Who(me_fails=True, user="Dana Engineer"), "712020:abc") == "Dana Engineer"
    assert approver_name(Who(me_fails=True), "712020:abc") == "a Jira user"
    assert approver_name(Who(me="unknown user"), None) == "a Jira user"


class Stub(AtlassianClient):
    def __init__(self, subtasks):
        super().__init__(Credentials(token="t", cloud_id="c"))
        self.subtasks, self.created = subtasks, 0
    def _req(self, method, url, **kw):
        if method == "GET" and kw.get("params", {}).get("fields") == "subtasks":
            return {"fields": {"subtasks": [{"key": k, "fields": {"summary": s}} for k, s in self.subtasks]}}
        if "issuetype/project" in url:
            return [{"id": "9", "subtask": True}]
        if method == "GET":
            return {"fields": {"project": {"id": "1"}}, "id": "1"}
        self.created += 1
        return {"key": "ML-99"}


def test_existing_subtask_is_reused_not_duplicated():
    c = Stub([("ML-8", "Rollback FraudShield v2.4 → v2.3.1")])
    out = c.create_subtask("ML-1", "Rollback FraudShield v2.4 → v2.3.1", "d")
    assert out == {"key": "ML-8", "existing": True} and c.created == 0


def test_new_subtask_is_created_when_none_matches():
    c = Stub([("ML-8", "something else")])
    assert c.create_subtask("ML-1", "Retrain", "d")["key"] == "ML-99" and c.created == 1
