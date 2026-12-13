"""Fixture-only audit checks: python -B tests/patreon-membership-audit-test.py."""
import importlib.util
from pathlib import Path
import unittest


def load(filename):
    path = Path(__file__).resolve().parents[1] / "scripts" / "database" / filename
    spec = importlib.util.spec_from_file_location(path.stem, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


EXPORT = load("export-patreon-audit.py")
COMPARE = load("compare-patreon-audit.py")
SALT = "12" * 32
AT = "2026-11-28T12:00:00Z"


def row(uid, tiers, **attributes):
    return {
        "id": f"member-{uid}", "type": "member",
        "relationships": {
            "user": {"data": {"type": "user", "id": str(uid)}},
            "currently_entitled_tiers": {"data": [{"type": "tier", "id": x} for x in tiers]},
        },
        "attributes": attributes,
    }


def reader(uid, patreon=0, other=0, periods=()):
    return {
        "provider_user_id": str(uid), "connection_status": "active", "excluded": False,
        "patreon_rank": patreon, "other_rank": other, "historical_paid": False, "paid_through": list(periods),
    }


class Audit(unittest.TestCase):
    def test_http_diagnostic_distinguishes_gateway_from_api_without_printing_headers(self):
        self.assertIn("HTML gateway response", EXPORT.http_failure(403, "text/html; private-parameter"))
        self.assertNotIn("private-parameter", EXPORT.http_failure(403, "text/html; private-parameter"))
        self.assertIn("API JSON error", EXPORT.http_failure(403, "application/vnd.api+json"))

    def test_complete_pagination_and_minimal_output(self):
        def fixture(cursor):
            if not cursor:
                return {"data": [row(1, ["30"], email="not-retained@example.invalid")],
                        "meta": {"pagination": {"total": 2, "cursors": {"next": "2"}}}}
            return {"data": [row(2, ["0"])], "included": [{"id": "0", "type": "tier", "attributes": {"amount_cents": 0}}],
                    "meta": {"pagination": {"total": 2}}}

        export = EXPORT.collect(fixture, SALT)
        self.assertEqual(export["pages"], 2)
        self.assertEqual(export["free_tier_ids"], ["0"])
        self.assertFalse("not-retained" in repr(export))
        self.assertFalse("member-1" in repr(export))
        self.assertEqual(export["members"][0]["user_key"], EXPORT.digest(SALT, 1))

    def test_missing_pagination_and_wrong_host_fail_closed(self):
        for body in (
            {"data": [row(1, ["30"])], "meta": {"pagination": {"total": 3}}},
            {"data": [row(1, ["30"])], "links": {"next": "https://example.invalid/?page%5Bcursor%5D=x"}},
            {"data": [row(1, ["30"]), row(1, ["30"])]},
        ):
            with self.assertRaises(ValueError):
                EXPORT.collect(lambda _cursor: body, SALT)

    def test_read_only_discrepancies_and_exceptions(self):
        roster = EXPORT.collect(lambda _: {"data": [
            row(1, ["30"], patron_status="active_patron"),
            row(2, [], patron_status="former_patron"),
            row(3, [], patron_status="former_patron"),
            row(4, ["30"], patron_status="active_patron"),
            row(5, ["10"], patron_status="active_patron"),
            row(6, ["30"], patron_status="active_patron"),
            row(7, ["98"], currently_entitled_amount_cents=1234),
            row(8, ["30"], patron_status="former_patron"),
            row(9, [], patron_status="former_patron"),
        ]}, SALT)
        roster.update(started_at=AT, finished_at=AT)
        site = {
            "captured_at": AT, "mappings": {"10": 10, "30": 30}, "orphan_patreon_grants": 0,
            "readers": [
                reader(1), reader(2, 30),
                reader(3, 30, periods=[{"rank": 30, "provider_paid_through": "2026-12-01T00:00:00Z"}]),
                reader(4, 10), reader(5, 30), reader(7), reader(8, 30), reader(9, 30, other=30), reader(10, 30),
            ],
        }
        counts = COMPARE.report(roster, site)["counts"]
        self.assertEqual(counts["paying_no_access"], 1)
        self.assertEqual(counts["paying_below_tier"], 1)
        self.assertEqual(counts["former_with_effective_patreon_grant"], 2)
        self.assertEqual(counts["former_would_have_no_paid_access_without_patreon"], 1)
        self.assertEqual(counts["patreon_grant_above_current_paid_tier"], 1)
        self.assertEqual(counts["possible_protected_paid_period_review"], 1)
        self.assertEqual(counts["paid_without_any_link"], 1)
        self.assertEqual(counts["unknown_tier_mapping_review"], 1)
        self.assertEqual(counts["missing_roster_but_has_patreon_grant_review"], 1)
        site["captured_at"] = "2026-11-28T13:00:00Z"
        with self.assertRaises(ValueError):
            COMPARE.report(roster, site)


if __name__ == "__main__":
    unittest.main()
