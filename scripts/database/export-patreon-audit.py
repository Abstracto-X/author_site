"""Owner-run read-only campaign export. The creator token is never written."""
import datetime as dt
import getpass
import hashlib
import hmac
import json
import os
from pathlib import Path
import secrets
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
import warnings


CAMPAIGN = "16299373"
API = "https://www.patreon.com/api/oauth2/v2/campaigns/" + CAMPAIGN + "/members"
FIELDS = ("patron_status", "currently_entitled_amount_cents", "last_charge_status",
          "last_charge_date", "next_charge_date", "will_pay_amount_cents", "pledge_cadence")


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def digest(salt, value):
    return hmac.new(bytes.fromhex(salt), str(value).encode(), hashlib.sha256).hexdigest()


def now():
    return dt.datetime.now(dt.timezone.utc).isoformat()


def http_failure(status, content_type, challenge=False):
    if challenge or "html" in content_type.lower():
        kind = "HTML gateway response, not a Patreon API JSON error"
    elif "json" in content_type.lower():
        kind = "Patreon API JSON error"
    else:
        kind = "response type unknown"
    return f"Patreon returned HTTP {status} ({kind}); no new export saved."


def collect(get_page, salt):
    cursor, cursors, ids, people, rows = None, set(), set(), set(), []
    total, pages = None, 0
    tier_amounts = {}
    for pages in range(1, 501):
        result = get_page(cursor)
        data = result.get("data")
        if not isinstance(data, list):
            raise ValueError("Patreon did not return a member list.")
        pagination = (result.get("meta") or {}).get("pagination") or {}
        latest_total = pagination.get("total")
        if isinstance(latest_total, int) and not isinstance(latest_total, bool):
            if total is not None and latest_total != total:
                raise ValueError("Patreon's roster count changed during the export. Run the export again.")
            total = latest_total
        for tier in result.get("included") or []:
            if tier.get("type") == "tier" and isinstance(tier.get("id"), str):
                amount = (tier.get("attributes") or {}).get("amount_cents")
                if type(amount) is int and amount >= 0:
                    if tier["id"] in tier_amounts and tier_amounts[tier["id"]] != amount:
                        raise ValueError("A Patreon tier amount changed during the export. Run the export again.")
                    tier_amounts[tier["id"]] = amount
        for item in data:
            if item.get("type") != "member" or not item.get("id") or item["id"] in ids:
                raise ValueError("The roster is malformed or has a repeated membership record.")
            ids.add(item["id"])
            rel = item.get("relationships") or {}
            user = (rel.get("user") or {}).get("data")
            user_id = user.get("id") if isinstance(user, dict) and user.get("type") == "user" else None
            if not isinstance(user_id, str) or not user_id.isdecimal():
                raise ValueError("A Patreon membership did not identify its linked user; no export saved.")
            user_key = digest(salt, user_id)
            if user_key in people:
                raise ValueError("Patreon returned multiple records for one account; no export saved.")
            people.add(user_key)
            tiers = (rel.get("currently_entitled_tiers") or {}).get("data")
            if not isinstance(tiers, list) or any(
                not isinstance(t, dict) or t.get("type") != "tier"
                or not isinstance(t.get("id"), str) or not t["id"].isdecimal() for t in tiers
            ):
                raise ValueError("A Patreon membership was missing its tier data; no export saved.")
            attrs = item.get("attributes") or {}
            rows.append({"user_key": user_key, "tier_ids": sorted({t["id"] for t in tiers}),
                         **{key: attrs.get(key) for key in FIELDS}})
        follow = (pagination.get("cursors") or {}).get("next")
        link = (result.get("links") or {}).get("next")
        if not follow and link:
            next_url = urllib.parse.urlsplit(urllib.parse.urljoin(API, link))
            if next_url.scheme != "https" or next_url.netloc not in {"www.patreon.com", "api.patreon.com"} or next_url.path != urllib.parse.urlsplit(API).path:
                raise ValueError("Unrecognized Patreon pagination link.")
            follow = urllib.parse.parse_qs(next_url.query).get("page[cursor]", [None])[0]
            if not follow:
                raise ValueError("Patreon advertised another page without supplying a cursor.")
        if not follow:
            if not rows or (total is not None and total != len(rows)):
                raise ValueError("The downloaded roster does not agree with Patreon's reported count.")
            return {"campaign_id": CAMPAIGN, "salt": salt, "pages": pages, "provider_total": total,
                    "free_tier_ids": sorted(k for k, v in tier_amounts.items() if v == 0), "members": rows}
        if not isinstance(follow, str) or len(follow) > 2048 or follow in cursors:
            raise ValueError("Patreon pagination was invalid or repeated; no export saved.")
        cursors.add(follow)
        cursor = follow
    raise ValueError("Patreon did not finish pagination within the audit limit.")


def main():
    target = Path(tempfile.gettempdir()) / "evil-archive-patreon-roster-audit.json"
    warnings.filterwarnings("error", category=getpass.GetPassWarning)
    token = getpass.getpass("Paste the current Patreon Creator's Access Token (hidden; not saved): ").strip()
    if not token or any(ch.isspace() for ch in token):
        raise ValueError("Expected the Creator's Access Token, with no spaces.")
    opener = urllib.request.build_opener(NoRedirect)

    def get_page(cursor):
        params = {"include": "user,currently_entitled_tiers", "fields[member]": ",".join(FIELDS),
                  "fields[tier]": "amount_cents", "page[count]": 100}
        if cursor:
            params["page[cursor]"] = cursor
        url = API + "?" + urllib.parse.urlencode(params)
        request = urllib.request.Request(url, headers={
            "Authorization": "Bearer " + token, "Accept": "application/json",
            "User-Agent": "Evil Archive / read-only membership audit",
        })
        try:
            with opener.open(request, timeout=25) as response:
                return json.load(response)
        except urllib.error.HTTPError as exc:
            headers = exc.headers or {}
            raise ValueError(http_failure(exc.code, headers.get("Content-Type", ""),
                                          headers.get("cf-mitigated", "") == "challenge")) from None
        except (OSError, ValueError):
            raise ValueError("Patreon could not be read; no export saved.") from None

    start = now()
    snapshot = collect(get_page, secrets.token_hex(32))
    snapshot.update(started_at=start, finished_at=now())
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=target.parent, delete=False) as out:
        pending = Path(out.name)
        try:
            json.dump(snapshot, out, separators=(",", ":"))
        except BaseException:
            out.close()
            pending.unlink(missing_ok=True)
            raise
    os.replace(pending, target)
    print(f"Saved {len(snapshot['members'])} Patreon membership records from {snapshot['pages']} page(s) to {target}")
    print("No access changes were made. Tell Codex the export finished; don't paste the token or roster.")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, getpass.GetPassWarning) as exc:
        sys.exit(str(exc))
