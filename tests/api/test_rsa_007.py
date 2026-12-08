"""API tests generated from specs/RSA-007-find-my-rescues.md."""

import time
import uuid

import pytest


@pytest.mark.ac("RSA-007-AC1")
def test_member_or_search_scoped_to_own_requests(as_user, new_request):
    tag = uuid.uuid4().hex[:6]
    other_loc = new_request("alice", type="tow", location=f"Oak Street Parking Garage {tag}")
    with_notes = new_request(
        "alice",
        type="battery",
        location=f"Downtown Lot {tag}",
        notes=f"Replaced battery, tested alternator-{tag}",
    )

    r = as_user("alice").get("/v1/requests", params={"q": f"alternator-{tag} I-80"})
    assert r.status_code == 200, r.text
    ids = [row["id"] for row in r.json()]
    assert with_notes["id"] in ids
    assert other_loc["id"] not in ids
    assert "RSA-1001" not in ids


@pytest.mark.ac("RSA-007-AC2")
def test_dispatcher_or_search_across_all_members(as_user, new_request):
    tag = uuid.uuid4().hex[:6]
    alices = new_request(
        "alice",
        type="battery",
        location=f"Bay St {tag}",
        notes=f"alternator-{tag} healthy",
    )

    r = as_user("dana").get("/v1/requests", params={"q": f"alternator-{tag} I-80"})
    assert r.status_code == 200, r.text
    ids = [row["id"] for row in r.json()]
    assert alices["id"] in ids
    assert "RSA-1001" in ids


@pytest.mark.ac("RSA-007-AC3")
def test_filter_by_type_and_sort_order(as_user, new_request):
    tag = uuid.uuid4().hex[:6]
    first = new_request("alice", type="tow", location=f"I-80 marker {tag}")
    time.sleep(1.1)
    second = new_request("alice", type="battery", location=f"I-80 exit {tag}")

    filtered = as_user("alice").get("/v1/requests", params={"q": tag, "type": "battery", "sort": "oldest"})
    assert filtered.status_code == 200, filtered.text
    assert [row["id"] for row in filtered.json()] == [second["id"]]

    oldest = as_user("alice").get("/v1/requests", params={"q": tag, "sort": "oldest"})
    assert oldest.status_code == 200, oldest.text
    assert [row["id"] for row in oldest.json()] == [first["id"], second["id"]]

    newest = as_user("alice").get("/v1/requests", params={"q": tag, "sort": "newest"})
    assert newest.status_code == 200, newest.text
    assert [row["id"] for row in newest.json()] == [second["id"], first["id"]]


@pytest.mark.ac("RSA-007-AC4")
@pytest.mark.parametrize(
    ("params", "field"),
    [
        ({"type": "spaceship"}, "type"),
        ({"sort": "random"}, "sort"),
        ({"q": "a" * 101}, "q"),
        ({"q": " ".join(f"w{i}" for i in range(11))}, "q"),
    ],
)
def test_invalid_query_params_return_422(as_user, params, field):
    r = as_user("alice").get("/v1/requests", params=params)
    assert r.status_code == 422, r.text
    body = r.json()
    assert body["code"] == "VALIDATION_ERROR"
    assert any(field in e["field"] for e in body["errors"])


@pytest.mark.ac("RSA-007-AC5")
def test_download_receipt_for_owner_and_dispatcher(as_user, new_request):
    tag = uuid.uuid4().hex[:6]
    req = new_request(
        "alice",
        type="flat_tyre",
        location=f"Highway 101 South {tag}",
        phone="+1 555 019 8877",
        notes=f"Spare tyre installed {tag}",
    )
    upd = as_user("dana").patch(
        f"/v1/requests/{req['id']}",
        json={"status": "assigned", "driver": "Devon Brooks (Truck 22)", "driver_name": "Devon Brooks"},
    )
    assert upd.status_code == 200, upd.text

    for who in ("alice", "dana"):
        r = as_user(who).get(f"/v1/requests/{req['id']}/receipt")
        assert r.status_code == 200, r.text
        assert r.headers["content-type"].startswith("text/plain")
        assert f'attachment; filename="{req["id"]}-receipt.txt"' in r.headers["content-disposition"]
        text = r.text
        assert req["id"] in text
        assert "flat_tyre" in text
        assert "assigned" in text
        assert f"Highway 101 South {tag}" in text
        assert f"Spare tyre installed {tag}" in text
        assert "Devon Brooks" in text
        assert req["created_at"] in text
        assert "8877" not in text
        assert "+1 555 019 8877" not in text


@pytest.mark.ac("RSA-007-AC6")
@pytest.mark.parametrize("request_id", ["RSA-1001", "RSA-DOESNOTEXIST"])
def test_member_receipt_for_other_or_unknown_returns_404(as_user, request_id):
    r = as_user("alice").get(f"/v1/requests/{request_id}/receipt")
    assert r.status_code == 404, r.text
    assert r.json()["code"] == "REQUEST_NOT_FOUND"


@pytest.mark.ac("RSA-007-AC7")
@pytest.mark.parametrize("path", ["/v1/requests?q=I-80", "/v1/requests/RSA-1001/receipt"])
def test_unauthenticated_search_and_receipt_return_401(api, path):
    r = api.get(path)
    assert r.status_code == 401, r.text
    assert r.json()["code"] == "UNAUTHENTICATED"


@pytest.mark.ac("RSA-007-AC8")
@pytest.mark.parametrize("payload", ["' OR 1=1 --", "%", "%%_"])
def test_sql_and_wildcard_characters_treated_literally(as_user, payload):
    r = as_user("alice").get("/v1/requests", params={"q": payload})
    assert r.status_code == 200, r.text
    rows = r.json()
    ids = [row["id"] for row in rows]
    assert "RSA-1001" not in ids
    terms = [t.lower() for t in payload.split()]
    for row in rows:
        haystack = " ".join(
            str(row.get(k) or "") for k in ("id", "type", "location", "notes", "driver", "driver_name")
        ).lower()
        assert any(t in haystack for t in terms)
    if "%" in payload:
        assert ids == []
