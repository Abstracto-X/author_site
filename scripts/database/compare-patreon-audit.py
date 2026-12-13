"""Compare the owner export with the site's restricted read-only snapshot."""
from collections import Counter
import datetime as dt
import hashlib
import hmac
import json
from pathlib import Path
import subprocess
import tempfile


ROOT = Path(__file__).resolve().parents[2]
SNAPSHOT = Path(tempfile.gettempdir()) / "evil-archive-patreon-roster-audit.json"


def date(value):
    if isinstance(value, str):
        try:
            parsed = dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
            if parsed.tzinfo is not None:
                return parsed
        except ValueError:
            pass
    return None


def expected(member, mappings, free_ids):
    ranks = [mappings[tier] for tier in member["tier_ids"] if tier in mappings]
    unmapped = any(tier not in mappings and tier not in free_ids for tier in member["tier_ids"])
    # A Patreon-reported mapped paid tier remains evidence of current
    # entitlement even for someone who has turned off renewal.
    if not unmapped or member.get("currently_entitled_amount_cents") == 0:
        return max(ranks, default=0)
    return None


def through_is_future(period, minimum_rank, as_of):
    return any(
        row["rank"] > minimum_rank and any(
            (value := date(row.get(field))) is not None and value > as_of
            for field in ("valid_until", "provider_paid_through", "provider_period_end", "provider_valid_until")
        )
        for row in period
    )


def report(roster, site):
    as_of = date(site["captured_at"])
    if not as_of or roster["campaign_id"] != "16299373" or not roster["members"] or not site["mappings"]:
        raise ValueError("Invalid campaign or audit snapshot.")
    members = {r["user_key"]: r for r in roster["members"]}
    if len(members) != len(roster["members"]) or roster.get("provider_total") not in (None, len(members)):
        raise ValueError("Roster count or uniqueness did not validate.")
    finished = date(roster["finished_at"])
    if not finished or abs(as_of - finished) > dt.timedelta(minutes=15):
        raise ValueError("The Patreon and site snapshots are more than 15 minutes apart. Refresh the roster export.")
    salt = bytes.fromhex(roster["salt"])
    free_ids = set(roster.get("free_tier_ids", ()))
    counts, breakdown = Counter(), Counter()
    linked = set()
    active_ids = Counter(row["provider_user_id"] for row in site["readers"] if row["connection_status"] == "active")
    for reader in site["readers"]:
        pid = reader["provider_user_id"]
        key = hmac.new(salt, pid.encode(), hashlib.sha256).hexdigest()
        member = members.get(key)
        linked.add(key)
        patreon, other = reader["patreon_rank"], reader["other_rank"]
        if reader["excluded"]:
            counts["excluded_admin_or_test"] += 1
            continue
        if reader["connection_status"] != "active" or active_ids[pid] != 1:
            counts["inactive_or_ambiguous_links"] += 1
            continue
        counts["active_links_compared"] += 1
        if not member:
            counts["linked_not_in_roster"] += 1
            if patreon > 0:
                counts["missing_roster_but_has_patreon_grant_review"] += 1
            continue
        counts["linked_present_in_roster"] += 1
        want = expected(member, site["mappings"], free_ids)
        if want is None:
            counts["unknown_tier_mapping_review"] += 1
            # Count no-access as confirmed when a known paid tier guarantees
            # some access even though the precise top tier is indeterminate.
            lower_bound = max((site["mappings"].get(t, 0) for t in member["tier_ids"]), default=0)
            if lower_bound > 0 and max(patreon, other) == 0:
                counts["paying_no_access"] += 1
            continue
        current = max(patreon, other)
        status = member.get("patron_status")
        if want > 0:
            counts["linked_currently_entitled_paid"] += 1
            if current == 0:
                counts["paying_no_access"] += 1
            elif current < want:
                counts["paying_below_tier"] += 1
            elif patreon < want:
                counts["paying_covered_by_independent_grant"] += 1
        if patreon <= want:
            continue
        if through_is_future(reader["paid_through"], want, as_of):
            counts["possible_protected_paid_period_review"] += 1
            continue
        if want > 0:
            counts["patreon_grant_above_current_paid_tier"] += 1
            counts["user_visible_excess_paid_tier"] += int(patreon > other)
            continue
        # No currently entitled Patreon tier is separate from proof of a
        # prior paid membership. Independent grants are not erroneous.
        if status == "former_patron" or (status is None and reader["historical_paid"]):
            counts["former_with_effective_patreon_grant"] += 1
            counts["former_access_due_to_patreon"] += int(patreon > other)
            counts["former_would_have_no_paid_access_without_patreon"] += int(other == 0)
            breakdown["former_explicit" if status == "former_patron" else "former_paid_now_free_or_unset"] += 1
        elif status in ("active_patron", "declined_patron"):
            counts["no_current_tier_but_payment_state_review"] += 1
        else:
            counts["no_current_tier_with_patreon_grant_other"] += 1

    for key, member in members.items():
        if key not in linked:
            want = expected(member, site["mappings"], free_ids)
            if want is not None and want > 0:
                counts["paid_without_any_link"] += 1
            elif want is None:
                counts["unlinked_unknown_tier"] += 1
    required_zero_keys = ("paying_no_access", "paying_below_tier", "former_with_effective_patreon_grant",
                          "former_access_due_to_patreon", "former_would_have_no_paid_access_without_patreon",
                          "unknown_tier_mapping_review", "possible_protected_paid_period_review",
                          "paid_without_any_link", "linked_not_in_roster", "patreon_grant_above_current_paid_tier")
    return {
        "campaign": roster["campaign_id"], "roster_pages": roster["pages"], "patreon_members": len(members),
        "patreon_reported_total": roster.get("provider_total"), "patreon_started_at": roster["started_at"],
        "patreon_finished_at": roster["finished_at"], "site_captured_at": site["captured_at"],
        "orphan_patreon_grants": site["orphan_patreon_grants"],
        "counts": {key: counts[key] for key in sorted(set(counts) | set(required_zero_keys))},
        "former_breakdown": dict(breakdown),
    }


def main():
    with SNAPSHOT.open(encoding="utf-8") as f:
        roster = json.load(f)
    prefix = ROOT / "scripts" / "database"
    result = subprocess.run(["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File",
                             str(prefix / "query-ai-db.ps1"), "-File", str(prefix / "patreon-audit-site-snapshot.sql")],
                            cwd=ROOT, capture_output=True, check=True)
    lines = [line for line in result.stdout.decode("utf-8").splitlines() if line.startswith("{")]
    if len(lines) != 1:
        raise ValueError("The site snapshot was not returned; no comparison produced.")
    print(json.dumps(report(roster, json.loads(lines[0])), indent=2))


if __name__ == "__main__":
    main()
