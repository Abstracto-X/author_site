"""Browser QA for unified production studio.html (Run 2 Phase 3 gate).

Requires Playwright, Pillow, and Google Chrome (channel="chrome").
Run from any directory:
  python tests/studio-layout-browser.py --out <folder>

Mocks Supabase cleanly in site-bootstrap.js (zero writes, zero real Supabase or AI
network calls). Tests all 12 routes + legacy #/media deep link + Reader Dossier
slide-over + Media Studio interactive checks at 1440x900 and 390x844.
"""
import argparse
import io
import json
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

from PIL import Image
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
CROPS = [
    (652, 105, 796, 215), (811, 105, 870, 157), (658, 104, 766, 178),
    (652, 223, 720, 295), (728, 223, 795, 309), (874, 162, 944, 260),
    (803, 164, 870, 238), (654, 105, 752, 213), (816, 105, 870, 157),
]

ALLOWED_PUBLIC_HOSTS = {
    "127.0.0.1",
    "fonts.googleapis.com",
    "fonts.gstatic.com",
    "cdn.quilljs.com",
    "cdn.jsdelivr.net",
    "unpkg.com",
}

ADMIN_ID = "00000000-0000-4000-8000-000000000001"
READER_ID_1 = "00000000-0000-4000-8000-000000000101"
READER_ID_2 = "00000000-0000-4000-8000-000000000102"
STORY_ID_1 = "10000000-0000-4000-8000-000000000001"
STORY_ID_2 = "10000000-0000-4000-8000-000000000002"
TIER_FREE = "20000000-0000-4000-8000-000000000001"
TIER_SILVER = "20000000-0000-4000-8000-000000000002"
TIER_GOLD = "20000000-0000-4000-8000-000000000003"
CH_ID_1 = "30000000-0000-4000-8000-000000000001"
CH_ID_2 = "30000000-0000-4000-8000-000000000002"
CH_ID_3 = "30000000-0000-4000-8000-000000000003"
POST_ID_1 = "40000000-0000-4000-8000-000000000001"
POST_ID_2 = "40000000-0000-4000-8000-000000000002"
POST_ID_3 = "40000000-0000-4000-8000-000000000003"
BLOCK_STYLE = "50000000-0000-4000-8000-000000000001"
BLOCK_SUM = "50000000-0000-4000-8000-000000000002"
BLOCK_OUT = "50000000-0000-4000-8000-000000000003"
PRESET_ID = "60000000-0000-4000-8000-000000000001"
THREAD_ID = "70000000-0000-4000-8000-000000000001"
CHAR_ID_1 = "80000000-0000-4000-8000-000000000001"
CHAR_ID_2 = "80000000-0000-4000-8000-000000000002"
CONN_ID_1 = "90000000-0000-4000-8000-000000000001"


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def fixture(origin):
    art = Image.open(ROOT / "reference/studio.png").convert("RGB")
    assets, tiles = {}, []
    for i, box in enumerate(CROPS):
        sx, sy = art.width / 1200, art.height / 410
        crop = art.crop(tuple(round(n * (sx if j % 2 == 0 else sy)) for j, n in enumerate(box)))
        buffer = io.BytesIO()
        crop.save(buffer, "JPEG", quality=91)
        path = f"canvas-{i}.jpg"
        assets[f"/__fixture/{path}"] = buffer.getvalue()
        tiles.append(dict(
            media_type="image", media_url=path, width=crop.width, height=crop.height,
            content_label="sfw", studio_audience="public",
        ))

    def img_url(i):
        return f"{origin}/__fixture/canvas-{i}.jpg"

    posts = []
    for i, (pid, title, indices) in enumerate([
        (POST_ID_1, "Character Studies: Field Notes", [0, 1, 2, 3, 4, 5, 6]),
        (POST_ID_2, "Portrait & Expression Studies", [5, 4, 6, 3, 2]),
        (POST_ID_3, "Field Uniform Turnaround", [7, 8, 1]),
    ]):
        posts.append(dict(
            id=pid, title=title, studio_managed=True, is_nsfw=False,
            is_published=i == 2, story_id=STORY_ID_1, updated_at="2026-12-19T10:00:00Z",
            caption="Character explorations and costume variations for the archive.",
            media_post_items=[dict(tiles[n], id=f"item-{i}-{j}", sort_order=j) for j, n in enumerate(indices)],
        ))

    tiers = [
        dict(id=TIER_SILVER, name="Resident", slug="resident", tier_rank=10, is_active=True, description="Early chapters and sketches"),
        dict(id=TIER_GOLD, name="Archivist", slug="archivist", tier_rank=20, is_active=True, description="All advance chapters & vault"),
        dict(id=TIER_FREE, name="Webnovel Pass", slug="webnovel-pass", tier_rank=5, is_active=True, description="Legacy unlock code tier"),
    ]
    stories = [
        dict(
            id=STORY_ID_1, title="The Archive", slug="the-archive", is_published=True, sort_order=1,
            synopsis="A quiet scholar uncovers a sealed wing of living records beneath the citadel.",
            cover_image_url=img_url(0), background_image_url=img_url(2),
            mature_code_max_chapter=12, created_at="2026-08-01T10:00:00Z", updated_at="2026-12-19T10:00:00Z",
        ),
        dict(
            id=STORY_ID_2, title="Glass Meridian", slug="glass-meridian", is_published=False, sort_order=2,
            synopsis="Cartographers of a flooded continent trade maps drawn in salt and ash.",
            cover_image_url=img_url(5), background_image_url=img_url(6),
            mature_code_max_chapter=0, created_at="2026-10-01T10:00:00Z", updated_at="2026-12-10T10:00:00Z",
        ),
    ]
    chapters = [
        dict(
            id=CH_ID_1, story_id=STORY_ID_1, chapter_order=1, title="The Sealed Stacks",
            content=(
                '<p>Dust drifted across the reading table like slow snow.</p>'
                '<div class="sys-msg-box">Archive Index Updated<span class="sys-soft-break"></span>Entry 04: Sub-Level Vault</div>'
                '<p>Mara lifted the brass lamp and saw the doorway humming beneath the floor.</p>'
                f'<div class="chapter-media-embed" data-media-post-id="{POST_ID_1}" contenteditable="false"></div>'
                '<p>She knew better than to break a wax seal after midnight.</p>'
            ),
            is_published=True, is_nsfw=False, required_tier_id=None, word_count=1840,
            created_at="2026-09-01T10:00:00Z", updated_at="2026-12-19T09:00:00Z",
        ),
        dict(
            id=CH_ID_2, story_id=STORY_ID_1, chapter_order=2, title="Salt and Vellum",
            content="<p>The stairs spiraled far below the old river wall.</p><p>Footsteps answered her own.</p>",
            is_published=True, is_nsfw=True, required_tier_id=TIER_SILVER, word_count=2420,
            created_at="2026-09-10T10:00:00Z", updated_at="2026-12-19T09:30:00Z",
        ),
        dict(
            id=CH_ID_3, story_id=STORY_ID_1, chapter_order=3, title="Draft: Quiet Lanterns",
            content="<p>Working draft scene before final revision.</p>",
            is_published=False, is_nsfw=False, required_tier_id=TIER_GOLD, word_count=960,
            created_at="2026-12-15T10:00:00Z", updated_at="2026-12-19T10:00:00Z",
        ),
    ]
    profiles = [
        dict(id=ADMIN_ID, username="evilarchives", display_name="Archive Author", role="admin", bio="Site owner and author.", avatar_url=img_url(0), created_at="2026-01-01T00:00:00Z"),
        dict(id=READER_ID_1, username="mira_k", display_name="Mira K.", role="reader", bio="", avatar_url=img_url(1), created_at="2026-10-12T10:00:00Z"),
        dict(id=READER_ID_2, username="sora_lin", display_name="Sora Lin", role="reader", bio="", avatar_url="", created_at="2026-11-05T10:00:00Z"),
    ]
    tables = dict(
        profiles=profiles,
        stories=stories,
        chapters=chapters,
        reader_access_tiers=tiers,
        scratchpads=[
            dict(id="sp-1", chapter_id=CH_ID_1, title="Continuity reminder", content="<p>Brass lamp stays cracked until Chapter 4.</p>", created_at="2026-12-18T10:00:00Z", updated_at="2026-12-18T10:00:00Z"),
        ],
        writer_context_blocks=[
            dict(id=BLOCK_STYLE, story_id=STORY_ID_1, block_type="writing_style", title="House Voice & Pacing", content="<p>Taut third-person limited. Spare sensory detail, atmospheric dread.</p>", sort_order=0, created_at="2026-12-01T10:00:00Z", updated_at="2026-12-19T10:00:00Z"),
            dict(id=BLOCK_SUM, story_id=STORY_ID_1, block_type="chapter_summary", title="Ch. 1 Summary", content="<p>Mara opens the sealed vault beneath the reading room.</p>", sort_order=0, created_at="2026-12-02T10:00:00Z", updated_at="2026-12-19T10:00:00Z"),
            dict(id=BLOCK_OUT, story_id=STORY_ID_1, block_type="outline", title="Act I Beat Sheet", content="<p>Discovery, descent, first ledger breach.</p>", sort_order=0, created_at="2026-12-03T10:00:00Z", updated_at="2026-12-19T10:00:00Z"),
        ],
        writer_context_presets=[
            dict(id=PRESET_ID, story_id=STORY_ID_1, name="Default Drafting Kit", mode="simple", section_order=["writing_style", "chapter_summary", "outline"], token_budget=32000, active_section="writing_style"),
        ],
        writer_context_preset_items=[
            dict(id="pi-1", preset_id=PRESET_ID, item_type="context_block", ref_id=BLOCK_STYLE, position=0),
            dict(id="pi-2", preset_id=PRESET_ID, item_type="context_block", ref_id=BLOCK_SUM, position=1),
        ],
        writer_ai_chat_threads=[
            dict(id=THREAD_ID, story_id=STORY_ID_1, title="Act I Tension Check", model="anthropic/claude-3.5-sonnet", updated_at="2026-12-19T10:00:00Z", created_at="2026-12-18T10:00:00Z"),
        ],
        writer_ai_chat_messages=[
            dict(id="msg-1", thread_id=THREAD_ID, role="user", content="Does the opening scene linger too long on the dust?", sequence=1, created_at="2026-12-19T09:50:00Z"),
            dict(id="msg-2", thread_id=THREAD_ID, role="assistant", content="The sensory detail lands well; consider cutting one beat before the lamp reveals the seal.", sequence=2, created_at="2026-12-19T09:51:00Z"),
        ],
        writer_summary_details=[
            dict(id="sd-1", context_block_id=BLOCK_SUM, chapter_id=CH_ID_1, status="accepted", updated_at="2026-12-19T10:00:00Z"),
        ],
        media_posts=posts,
        story_access_policies=[
            dict(id="pol-1", story_id=STORY_ID_1, enabled=True, rules=dict(windows=[dict(tier_id=TIER_GOLD, count=1), dict(tier_id=TIER_SILVER, count=1)])),
        ],
        provider_tier_mappings=[
            dict(id="map-1", provider="patreon", external_tier_id="998877", external_tier_name="Archivist", tier_id=TIER_GOLD, reader_access_tiers=tiers[1]),
        ],
        access_keys=[
            dict(id="key-1", key_prefix="BLUE", label="Webnovel lifetime", campaign="Webnovel", tier_id=TIER_FREE, status="active", uses_count=0, max_uses=1, created_at="2026-12-10T10:00:00Z", reader_access_tiers=tiers[2]),
        ],
        access_key_redemptions=[
            dict(id="red-1", user_id=READER_ID_1, key_id="key-1", redeemed_at="2026-12-12T10:00:00Z", access_keys=dict(key_prefix="BLUE", campaign="Webnovel", label="Webnovel lifetime")),
        ],
        user_entitlements=[
            dict(id="ent-1", user_id=READER_ID_1, tier_id=TIER_GOLD, provider="patreon", source="patreon", status="active", valid_until="2027-01-15T00:00:00Z", metadata={}, created_at="2026-12-01T10:00:00Z", profiles=profiles[1], reader_access_tiers=tiers[1]),
            dict(id="ent-2", user_id=READER_ID_2, tier_id=TIER_SILVER, provider=None, source="gift", status="active", valid_until=None, metadata=dict(note="Beta reader"), created_at="2026-12-05T10:00:00Z", profiles=profiles[2], reader_access_tiers=tiers[0]),
        ],
        provider_connections=[
            dict(id=CONN_ID_1, user_id=READER_ID_1, provider="patreon", provider_user_id="12345678", provider_account_label="Mira K. (Patreon)", status="active", last_synced_at="2026-12-19T08:00:00Z", updated_at="2026-12-19T08:00:00Z", profiles=profiles[1]),
        ],
        entitlement_audit_log=[
            dict(id="aud-1", user_id=READER_ID_1, action="reconciler_sync", provider="patreon", source="patreon", status="active", metadata=dict(note="Verified via reconciler"), created_at="2026-12-19T08:00:00Z"),
        ],
        characters=[
            dict(id=CHAR_ID_1, story_id=STORY_ID_1, name="Mara Vance", role="Lead Archivist", bio="Cataloguer of sealed wings.", avatar_url=img_url(0), sort_order=0, created_at="2026-10-01T10:00:00Z"),
            dict(id=CHAR_ID_2, story_id=STORY_ID_1, name="Julian Thorne", role="Quartermaster", bio="Keeps the lantern oil and old keys.", avatar_url=img_url(3), sort_order=1, created_at="2026-10-02T10:00:00Z"),
        ],
        character_gallery_images=[
            dict(id="gal-1", character_id=CHAR_ID_1, image_url=img_url(4), caption="Coat study", image_tags=["portrait"], is_published=True, sort_order=0, created_at="2026-12-01T10:00:00Z", characters=dict(id=CHAR_ID_1, name="Mara Vance", story_id=STORY_ID_1)),
            dict(id="gal-2", character_id=CHAR_ID_2, image_url=img_url(7), caption="Courtyard sketch", image_tags=["uniform"], is_published=True, sort_order=1, created_at="2026-12-02T10:00:00Z", characters=dict(id=CHAR_ID_2, name="Julian Thorne", story_id=STORY_ID_1)),
        ],
        story_wallpapers=[
            dict(id="wp-1", story_id=STORY_ID_1, title="Reading Room Dusk", image_url=img_url(2), sort_order=0, is_published=True, created_at="2026-12-01T10:00:00Z"),
        ],
        comments=[
            dict(id="cmt-1", user_id=READER_ID_1, chapter_id=CH_ID_1, content="That final seal scene gave me chills.", created_at="2026-12-19T11:00:00Z"),
            dict(id="cmt-2", user_id=READER_ID_2, chapter_id=CH_ID_2, content="Love the pacing down the stairs.", created_at="2026-12-19T12:00:00Z"),
        ],
        chapter_reactions=[
            dict(chapter_id=CH_ID_1, reaction="heart", chapters=dict(title="The Sealed Stacks")),
            dict(chapter_id=CH_ID_2, reaction="fire", chapters=dict(title="Salt and Vellum")),
        ],
        site_settings=[
            dict(id="set-1", setting_key="reader_behavior", setting_value=dict(default_theme="obsidian", show_reading_time=True)),
            dict(id="set-2", setting_key="site_tagline", setting_value="Serialized speculative fiction"),
        ],
    )

    script = f"""
    window.SITE_CONFIGURATION_STATUS = {{ok: true}};
    window.SUBSCRIPTION_SITE_CONFIG = {{supabase: {{url: 'https://fixture.invalid', anonKey: 'fixture'}}}};
    const FIXTURE_TABLES = {json.dumps(tables)};
    window.supabase = {{createClient: () => ({{
      auth: {{
        getSession: async () => ({{data: {{session: {{user: {{id: '{ADMIN_ID}', email: 'admin@fixture.invalid'}}, access_token: 'fixture-token'}}}}}}),
        onAuthStateChange: callback => {{window.expireFixtureSession = () => callback('SIGNED_OUT', null); return {{data: {{subscription: {{unsubscribe() {{}}}}}}}};}}
      }},
      from(table) {{
        const source = FIXTURE_TABLES[table];
        if (!source) throw Error('Unexpected table: ' + table);
        let rows = source.slice();
        let countMode = false;
        let headMode = false;
        const q = {{
          select(_cols, opts) {{
            if (opts && opts.count === 'exact') countMode = true;
            if (opts && opts.head) headMode = true;
            return q;
          }},
          eq(key, value) {{
            rows = rows.filter(row => {{
              if (key.includes('.')) {{
                const parts = key.split('.');
                return parts.reduce((acc, k) => acc && acc[k], row) === value;
              }}
              return row[key] === value;
            }});
            return q;
          }},
          in(key, values) {{
            const set = new Set(values || []);
            rows = rows.filter(row => set.has(row[key]));
            return q;
          }},
          or(expr) {{
            const parts = String(expr || '').split(',').map(s => s.trim()).filter(Boolean);
            if (!parts.length) return q;
            rows = rows.filter(row => parts.some(part => {{
              const mEq = part.match(/^(\\w+)\\.eq\\.(.+)$/);
              if (mEq) return String(row[mEq[1]]) === mEq[2];
              const mNull = part.match(/^(\\w+)\\.is\\.null$/);
              if (mNull) return row[mNull[1]] == null;
              const mIlike = part.match(/^(\\w+)\\.ilike\\.%?(.*?)%?$/);
              if (mIlike) return String(row[mIlike[1]] || '').toLowerCase().includes(mIlike[2].toLowerCase());
              return true;
            }}));
            return q;
          }},
          order(col, opts) {{
            const asc = !opts || opts.ascending !== false;
            rows.sort((a, b) => {{
              const av = a[col], bv = b[col];
              if (av === bv) return 0;
              if (av == null) return 1;
              if (bv == null) return -1;
              return av > bv ? (asc ? 1 : -1) : (asc ? -1 : 1);
            }});
            return q;
          }},
          limit(n) {{ rows = rows.slice(0, n); return q; }},
          range(a, b) {{ rows = rows.slice(a, b + 1); return q; }},
          abortSignal() {{ return q; }},
          maybeSingle: () => Promise.resolve({{data: rows[0] || null, error: null}}),
          single: () => Promise.resolve({{data: rows[0] || null, error: rows.length ? null : {{message: 'Row not found'}}}}),
          then: (resolve, reject) => Promise.resolve(
            headMode ? {{data: null, count: rows.length, error: null}} : {{data: rows, count: countMode ? rows.length : undefined, error: null}}
          ).then(resolve, reject),
          insert() {{ throw Error('No writes allowed in browser QA fixture'); }},
          update() {{ throw Error('No writes allowed in browser QA fixture'); }},
          upsert() {{ throw Error('No writes allowed in browser QA fixture'); }},
          delete() {{ throw Error('No writes allowed in browser QA fixture'); }}
        }};
        return q;
      }},
      storage: {{
        from: () => ({{
          createSignedUrls: async paths => ({{data: paths.map(p => ({{path: p, signedUrl: '{origin}/__fixture/' + p}})), error: null}}),
          getPublicUrl: p => ({{data: {{publicUrl: '{origin}/__fixture/' + p}}}})
        }})
      }},
      rpc: (name) => {{
        if (name === 'get_writer_test_account_tier') return Promise.resolve({{data: null, error: null}});
        throw Error('No write RPC allowed in browser QA fixture: ' + name);
      }}
    }})}};
    """
    return assets, script


ROUTES = [
    ("writer-chapters", "#/writer/chapters", "#studio-view-root .studio-header"),
    ("writer-editor", f"#/writer/editor/{CH_ID_1}", ".editor-sheet"),
    ("writer-context", "#/writer/context", ".two-pane-shell"),
    ("writer-media", "#/writer/media", ".studio-card"),
    ("legacy-media", "#/media", ".studio-card"),
    ("writer-ai", "#/writer/ai", "#studio-view-root"),
    ("writer-summaries", "#/writer/summaries", "#studio-view-root"),
    ("admin-readers", "#/admin/readers", ".readers-table"),
    ("admin-access", "#/admin/access", "#studio-view-root"),
    ("admin-stories", "#/admin/stories", "#studio-view-root"),
    ("admin-gallery", "#/admin/gallery", "#studio-view-root"),
    ("admin-community", "#/admin/community", "#studio-view-root"),
    ("admin-settings", "#/admin/settings", "#studio-view-root"),
]


def is_ignored_console_error(text):
    lower = text.lower()
    if "openrouter.ai" in lower or "failed to fetch" in lower and "openrouter" in lower:
        return True
    if "err_failed" in lower and "openrouter" in lower:
        return True
    # Aborted third-party requests outside allowlist
    if "err_failed" in lower and "fixture.invalid" in lower:
        return True
    return False


def run_viewport(browser, origin, out, viewport):
    assets, script = fixture(origin)
    page = browser.new_page(viewport=viewport, device_scale_factor=1, has_touch=viewport["width"] < 500)
    page_errors = []
    console_errors = []
    overflow_failures = []
    header_issues = []

    page.on("pageerror", lambda err: page_errors.append(str(err)))

    def on_console(msg):
        if msg.type == "error":
            text = msg.text
            if not is_ignored_console_error(text):
                console_errors.append(f"[{page.url}] {text}")

    page.on("console", on_console)

    def intercept(route):
        url = urlparse(route.request.url)
        if url.path == "/js/subscription/site-bootstrap.js":
            route.fulfill(status=200, content_type="text/javascript", body=script)
        elif url.path == "/vendor/supabase/supabase-2.111.0.min.js":
            route.fulfill(status=200, content_type="text/javascript", body="")
        elif url.path in assets:
            route.fulfill(status=200, content_type="image/jpeg", body=assets[url.path])
        elif url.hostname in ALLOWED_PUBLIC_HOSTS:
            route.continue_()
        else:
            route.abort()

    page.route("**/*", intercept)
    page.goto(origin + "/studio.html#/writer/chapters")
    page.evaluate("document.fonts.ready")
    suffix = "" if viewport["width"] > 1000 else f"-{viewport['width']}"

    def wait_and_check(name, selector):
        page.wait_for_selector(selector, state="visible", timeout=15000)
        page.wait_for_timeout(350)
        page.evaluate("""async () => {
          const images = [...document.querySelectorAll('img')].filter(img => img.getClientRects().length);
          await Promise.all(images.map(img => {
            img.loading = 'eager';
            return img.complete ? Promise.resolve() : img.decode().catch(() => {});
          }));
          await new Promise(requestAnimationFrame);
        }""")
        dims = page.evaluate("() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })")
        if dims["sw"] != dims["iw"]:
            overflow_failures.append(f"{name}{suffix}: scrollWidth={dims['sw']} !== innerWidth={dims['iw']}")
        visible_headers = page.evaluate(
            "() => [...document.querySelectorAll('.studio-header')].filter(el => el.offsetParent !== null && !el.hidden).length"
        )
        if visible_headers > 1:
            header_issues.append(f"{name}{suffix}: {visible_headers} visible .studio-header elements (double header)")
        page.screenshot(path=out / f"{name}{suffix}.png", animations="disabled")

    for name, hash_route, selector in ROUTES:
        page.evaluate(f"() => {{ window.location.hash = {json.dumps(hash_route)}; }}")
        wait_and_check(name, selector)

        if name == "admin-readers":
            page.locator(".readers-table tbody tr").first.click()
            expect(page.locator("#studio-dossier")).to_be_visible()
            page.wait_for_timeout(300)
            wait_and_check("admin-readers-dossier", "#studio-dossier")
            page.locator("#studio-dossier .dossier-head button[aria-label='Close reader dossier']").click()
            expect(page.locator("#studio-dossier")).to_be_hidden()

    # Keep focused Media Studio sanity check on desktop (3 media posts + 2 gallery archive sets = 5 cards)
    if viewport["width"] > 1000:
        page.evaluate("() => { window.location.hash = '#/media'; }")
        expect(page.locator(".studio-card")).to_have_count(5)
        page.locator(".studio-card").first.click()
        expect(page.locator(".studio-tile")).to_have_count(7)
        wait_and_check("writer-media-open", ".studio-tile")
        page.evaluate("expireFixtureSession()")
        expect(page.locator("#gate-heading")).to_have_text("Session changed")

    page.close()
    return dict(
        viewport=f"{viewport['width']}x{viewport['height']}",
        page_errors=page_errors,
        console_errors=console_errors,
        overflow_failures=overflow_failures,
        header_issues=header_issues,
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    results = []
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=ROOT)) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        origin = f"http://127.0.0.1:{server.server_port}"
        try:
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(channel="chrome", headless=True)
                for width, height in [(1440, 900), (390, 844)]:
                    results.append(run_viewport(browser, origin, args.out, {"width": width, "height": height}))
                browser.close()
        finally:
            server.shutdown()
    print(json.dumps(results, indent=2))
    failed = any(
        r["page_errors"] or r["console_errors"] or r["overflow_failures"] or r["header_issues"]
        for r in results
    )
    if failed:
        raise SystemExit(1)
