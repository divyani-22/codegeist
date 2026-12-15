from app.a2a.precedent import fetch_precedent, summarise_precedent
from tests.test_a2a_lifecycle import TICKET, poll, start


def issue(key, status="Done", done=True, labels=()):
    return {"key": key, "fields": {"summary": f"{key} summary", "labels": list(labels), "created": "2026-03-02T10:00:00.000+0000",
                                   "status": {"name": status, "statusCategory": {"key": "done" if done else "indeterminate"}}}}


def test_summary_reports_only_recorded_facts_and_skips_the_current_issue():
    out = summarise_precedent("FraudShield", [issue("ML-1"), issue("ML-2", labels=["ml-rollback-approved"]), issue("ML-3", "To Do", False)],
                              [{"title": "Postmortem", "url": "u"}], "ML-1")
    assert [i["key"] for i in out["incidents"]] == ["ML-2", "ML-3"]
    assert out["byDecision"] == {"rollback": ["ML-2"]}
    assert "rollback on ML-2 (Done)" in out["headline"]
    assert out["pages"] == [{"title": "Postmortem", "url": "u"}]


def test_no_history_gives_no_headline():
    out = summarise_precedent("FraudShield", [], [], "ML-1")
    assert out["headline"] is None and out["incidents"] == []


def test_lookup_failures_are_reported_not_raised():
    class Boom:
        def search_related_issues(self, *a): raise RuntimeError("x")
        def search_related_pages(self, *a): raise RuntimeError("y")
    out = fetch_precedent(Boom(), "FraudShield", "ML-1")
    assert out["incidents"] == [] and len(out["errors"]) == 2


def test_diagnosis_attaches_precedent_to_state_and_prompt(env):
    tid = start(env, TICKET)["id"]
    t = poll(env, tid, "TASK_STATE_INPUT_REQUIRED")
    state = env.orch.for_issue("ML-12")
    assert state.precedent and state.precedent["byDecision"] == {"rollback": ["ML-2"]}
    assert [i["key"] for i in state.precedent["incidents"]] == ["ML-2"]
    assert any("Searched Jira and Confluence" in a["event"] for a in state.audit)
    text = t["status"]["message"]["parts"][0]["text"]
    assert "Context from your Jira history" in text


def dated(key, created, labels=(), status="Done", done=True):
    i = issue(key, status, done, labels)
    i["fields"]["created"] = created + "T10:00:00.000+0000"
    return i


def test_states_the_date_gap_to_the_next_incident_without_judging_the_decision():
    out = summarise_precedent("FraudShield", [dated("ML-9", "2026-04-11"), dated("ML-0", "2026-03-02", ["ml-rollback-approved"])],
                              [], "ML-30", this_created="2026-12-10T08:00:00.000+0000")
    rb = next(i for i in out["incidents"] if i["key"] == "ML-0")
    assert rb["next"] == {"key": "ML-9", "days": 40, "isThis": False}
    assert "ML-9, was opened 40 days later" in out["headline"]
    text = out["headline"].lower()
    assert not any(w in text for w in ("worked", "fixed", "resolved the", "failed", "successful"))


def test_when_this_incident_is_the_next_one_it_says_so():
    out = summarise_precedent("FraudShield", [dated("ML-0", "2026-03-02", ["ml-rollback-approved"])], [], "ML-30",
                              this_created="2026-03-03T08:00:00.000+0000")
    assert out["incidents"][0]["next"] == {"key": "this incident", "days": 1, "isThis": True}
    assert "this incident, was opened 1 day later" in out["headline"]


def test_no_dates_no_gap_and_no_crash():
    out = summarise_precedent("FraudShield", [issue("ML-0", labels=["ml-rollback-approved"])], [], "ML-30")
    assert out["incidents"][0]["next"] is None and "later" not in out["headline"]


def test_missing_issue_created_helper_does_not_block_lookup():
    class NoDate:
        def search_related_issues(self, *a): return [dated("ML-0", "2026-03-02", ["ml-rollback-approved"])]
        def search_related_pages(self, *a): return []
    out = fetch_precedent(NoDate(), "FraudShield", "ML-30")
    assert out["incidents"][0]["next"] is None and "errors" not in out
