# Chapter access and publishing — my assessment

**Yes, the system has become unnecessarily convoluted.** I agree with most of Neon's diagnosis, but I would change several aspects of the proposed solution before implementing it.

The fundamental problem is that you're managing the **internal mechanics of your subscription system instead of managing your publishing schedule.**

As an author, you should primarily be concerned with:

- What chapter am I publishing?
- Who gets to read it now?
- Do I want to advance everyone else?
- When should the next release happen?
- Have I announced this update?

Everything else should be handled by the platform.

I've reviewed Neon's full proposal, inspected the existing Studio and reader implementation, queried the current production database using the restricted read-only role, and checked the relevant Discord and Supabase documentation.

There are some important findings that change my recommendations.

---

# 1. What I independently verified

## Your current access distribution

As of my database inspection:

| Audience | Chapters in its advance window | Exclusive window | Cumulative advance |
|---|---|---:|---:|
| Public / Mature Pass | Through 94* | — | Baseline |
| Resident Licker | 95–100 | 6 | +6 |
| Resident Tyrant | 101–103 | 3 | +9 |
| Resident Nemesis | 104–106 | 3 | +12 |
| Resident Evil | 107 | 1 | +13 |

\* Public readers receive regular chapters, while Mature Access Pass holders can additionally read qualifying mature chapters.

Your existing rolling policy already specifies the 6/3/3 distribution.

That means the basic business model is perfectly reasonable. **The implementation surrounding it is what needs simplification.**

## Where Neon's findings stand

| Finding | My assessment |
|---|---|
| Chapter 93 is inaccessible | **Outdated.** The live cutoff is now 93, so it qualifies for Mature Access Pass. |
| Chapter 74's Nemesis restriction is overridden | **Confirmed.** |
| Duplicate rank-10 `member` tier | **Confirmed.** Both it and Licker remain active. |
| Rolling Access skips mature chapters | **Confirmed, and slightly worse than described.** |
| Unpublish functionality missing | Partially correct. It exists in the chapter editor but is poorly discoverable. |
| Existing scheduled release functionality is inadequate | Confirmed. No chapters currently use `public_release_at`. |
| Unpublish notification cleanup is insufficient | Confirmed that the publication trigger returns immediately on unpublish. |
| Separate Discord infrastructure is necessary | Not necessarily. A webhook may be sufficient. |

### Important additional finding: Chapter 74 is not the only override

I found **22 published mature chapters whose stored tier assignment is overridden by the story cutoff.**

| Stored restriction | Number of chapters | Effective restriction |
|---|---:|---|
| Resident Licker | 21 | Mature Access Pass |
| Resident Nemesis | 1 — Chapter 74 | Mature Access Pass |

The 21 Licker chapters may be entirely intentional historical releases. The problem is that their stored restriction no longer describes what readers actually receive.

Consequently, simply removing the cutoff would inadvertently **take away access to 22 chapters from existing Access Pass readers**.

That's why the migration needs to preserve effective access rather than blindly preserve stored tier assignments.

### Rolling Access is particularly problematic

The existing [recalculateStoryAccess()](./js/studio/studio-db.js#L937) function:

- Counts mature chapters when calculating tier windows.
- Skips updating those mature chapters.
- Updates other chapters individually.
- Has no proper concept of surplus or protected exceptions.

This means a mature chapter can consume a position in a window without actually being moved into that window.

Additionally, if the connection fails halfway through recalculation, some chapters may have changed and others may not.

**I would retire this implementation rather than extend it.** The existing policy configuration can remain useful, but the recalculation mechanism should be replaced.

---

# 2. Simplify the access architecture first

Neon recommends a single linear access ladder. I broadly agree, with one important distinction.

**Reader identity, content classification and subscription access are three separate things.**

They should not be mixed together.

## A. Reader identity

| Reader | Meaning |
|---|---|
| Guest | Not signed in |
| Registered | Signed in, without additional entitlement |
| Access Pass holder | Has the lifetime mature-content entitlement |
| Subscriber | Has an active paid entitlement |
| Administrator | Author or administrator privileges |

These are characteristics of readers, not necessarily chapter tiers.

## B. Content classification

A chapter is either:

- Regular
- Mature (18+)

This determines its minimum permissible audience and how the reader interface presents it.

It should not independently determine its publishing schedule.

## C. Minimum audience

Every chapter has one authoritative minimum audience.

| Minimum audience | Regular | Mature |
|---|:---:|:---:|
| Public | ✓ | — |
| Registered readers | Optional | — |
| Mature Access Pass | Optional | ✓ |
| Resident Licker | ✓ | ✓ |
| Resident Tyrant | ✓ | ✓ |
| Resident Nemesis | ✓ | ✓ |
| Resident Evil | ✓ | ✓ |

Higher tiers inherit access to lower tiers.

### My recommendation regarding registered readers

Do not introduce an additional compulsory registered-reader stage into normal chapter progression.

Keep:

- Regular released chapters publicly readable.
- Mature released chapters available through the Mature Access Pass or paid membership.
- Registered-only access available where it already serves a purpose, such as Media Studio.

If you eventually want certain chapters to require a free account for conversion purposes, that can become an optional audience setting.

It shouldn't complicate everyday publishing now.

### What this means internally

I would remove the story-level mature cutoff from chapter authorization after a safe migration.

Instead:

```text
Regular chapter:
Licker → Public

Mature chapter:
Licker → Mature Access Pass
```

No separate threshold to maintain. No chapter-number comparison. No conflicting restrictions.

The mature-content minimum must also be enforced by the database, not just by disabling a dropdown option in Studio.

### One more improvement: terminology

The word **Member** is currently doing too much work.

I would standardize terminology across the entire platform:

| Use | Terminology |
|---|---|
| No login necessary | Public |
| Free account | Registered reader |
| Lifetime code | Mature Access Pass |
| Paid access | Subscriber |
| Specific paid access | Actual tier name |
| Content classification | Mature / 18+ |

Avoid generic labels like *Member locked* when the actual requirement is known.

A reader should see **“Requires Resident Tyrant or higher”**, not simply **“Members only.”**

---

# 3. The biggest architectural improvement: separate publishing from advancement

This is where I would expand on Neon's proposal considerably.

There are actually three different operations you perform:

| Operation | Purpose |
|---|---|
| Publish | Introduce a new chapter to readers. |
| Advance | Give existing readers another chapter. |
| Adjust | Correct or manually change a chapter's audience. |

They should use the same underlying release system, but they should not be treated as identical actions.

## The ladder

```text
                 NEW CHAPTER
                      │
                      ▼
          Resident Evil · Surplus
                      │
                      ▼
          Resident Nemesis · 3
                      │
                      ▼
           Resident Tyrant · 3
                      │
                      ▼
           Resident Licker · 6
                      │
              ┌───────┴────────┐
              ▼                ▼
           Regular           Mature
            Public         Access Pass
```

Your normal publishing workflow should revolve around moving chapters through this ladder.

However, you need different release modes depending on what you're trying to achieve.

---

# 4. How the actual release buttons should work

Let's use your real current distribution.

## Scenario A — You write Chapter 108 for Resident Evil

You finish writing and click **Publish** inside the editor.

Instead of the current basic confirmation, you get something like:

```text
Publish Chapter 108
──────────────────────────────────────────────

First available to

[ Resident Evil                         ▾ ]

Release mode

● Publish to Resident Evil only
  Add one surplus chapter.

○ Publish and advance paid tiers
  Give each lower paid tier another chapter.

○ Publish and advance everyone
  Include a Public / Mature Pass release.

──────────────────────────────────────────────
Surplus                 1 → 2
Nemesis advance        12 → 12
Tyrant advance          9 → 9
Licker advance          6 → 6

☑ Announce on Discord
  Send after 3 minutes

                  Cancel    Publish chapter
```

If you choose the first option:

- Chapter 108 becomes available to Resident Evil.
- Chapters 107 and 108 form the surplus.
- Nobody else's access changes.

This should be the safe default when publishing to Evil.

---

## Scenario B — Publish Chapter 108 and advance everyone

The preview should show:

| Chapter | Before | After |
|---|---|---|
| 108 | Draft | Resident Evil |
| 107 | Resident Evil | Resident Nemesis |
| 104 | Resident Nemesis | Resident Tyrant |
| 101 | Resident Tyrant | Resident Licker |
| 95 | Resident Licker | Public |

All changes happen together.

Afterward:

| Tier | Chapters | Advance |
|---|---|---:|
| Evil | 108 | +13 |
| Nemesis | 105–107 | +12 |
| Tyrant | 102–104 | +9 |
| Licker | 96–101 | +6 |
| Baseline | Through 95 | — |

This is probably the action that would eliminate most of your repetitive work.

**One publish confirmation replaces five individual chapter operations.**

---

## Scenario C — You haven't written anything today, but want to release a surplus chapter

From Writer → Chapters, click:

**Advance +1**

```text
Advance chapter access
──────────────────────────────────────────────

● All audiences
○ Paid subscribers only
○ Public / Mature Pass only
○ Custom

Changes

107    Evil       → Nemesis
104    Nemesis    → Tyrant
101    Tyrant     → Licker
 95    Licker     → Public

After release

Evil surplus                 1 → 0
Nemesis advance             12 → 12
Tyrant advance               9 → 9
Licker advance               6 → 6

⚠ This will use your last surplus chapter.

                  Cancel    Advance 4 chapters
```

This is independent of publishing a new draft.

It lets you continue your normal release schedule even during a writing break.

---

## Scenario D — Paid subscribers only

This needs an explicit business rule that Neon hasn't fully resolved.

Starting with your current distribution:

| Chapter | Movement |
|---|---|
| 107 | Evil → Nemesis |
| 104 | Nemesis → Tyrant |
| 101 | Tyrant → Licker |
| 95 | Remains Licker |

Now your advance distribution becomes:

| Tier | Before | After |
|---|---:|---:|
| Licker | +6 | +7 |
| Tyrant | +9 | +10 |
| Nemesis | +12 | +13 |
| Evil | +13 | +13 |

This is perfectly valid if you're deliberately increasing your paid offering.

But it means the 6/3/3 targets cannot be treated as inviolable limits.

**My recommendation: treat them as targets, not hard caps.**

The system should report deviations, not silently correct them.

Otherwise, you could intentionally give subscribers an extra chapter today, only for a recalculation to release it publicly tomorrow.

---

## Scenario E — Publish directly to Nemesis while Evil has surplus

This is an extremely important edge case.

Suppose:

- Chapter 107 is Evil-only.
- You write Chapter 108 and publish it directly to Nemesis.

Nemesis readers would now have:

```text
104  ✓
105  ✓
106  ✓
107  🔒
108  ✓
```

They could read a later chapter without reading the preceding one.

The system should detect this before publication.

```text
Chapter sequence conflict

Resident Nemesis readers cannot currently
read Chapter 107.

Publishing Chapter 108 directly to Nemesis
will leave a gap in their reading order.

Recommended:
● Release Chapter 107 to Nemesis and
  publish Chapter 108 to Evil.

○ Release both chapters to Nemesis.

○ Publish Chapter 108 anyway.
  Creates a reading gap.
```

This is one of the most important additions I would make to Neon's proposal.

Your system should understand **reading continuity**, not merely tier counts.

---

# 5. Don't make the system silently maintain perfect windows

I would distinguish two concepts:

### Normal advancement

Move one existing eligible chapter across each selected boundary.

### Rebalancing

Recalculate the entire distribution according to your configured targets.

These should be separate operations.

| Feature | Advance +1 | Rebalance |
|---|---|---|
| Everyday use | Yes | No |
| Predictable individual changes | Yes | Potentially many |
| Preserves temporary deviations | Yes | No |
| Can potentially restrict existing readers | Should not | Possibly |
| Requires detailed review | Small preview | Full preview |

Most importantly:

> Normal advancement should never take access away from a reader.

If the system needs to restrict previously available chapters to restore a target, that must be an explicit administrative operation with a clear warning.

I would remove the current unrestricted **Recalculate Now** behavior from the ordinary publishing workflow.

---

# 6. Protected chapters, extras and non-canon content

Neon suggests a pin flag. I agree with the intention, but I'd make the author-facing distinction clearer.

## Chapter participation

Every chapter should have a release behavior:

| Release behavior | Included in advance tally | Automatically advances |
|---|:---:|:---:|
| Standard | Yes | Yes |
| Fixed audience | No | No |

That's sufficient for the initial implementation.

A non-canon chapter can therefore be:

```text
Chapter 74: Rookie's Adventures

Content:           Mature
Minimum audience:  Resident Nemesis
Release behavior:  Fixed audience
```

It remains available to Nemesis and Evil indefinitely, regardless of what happens to the main story.

This can also accommodate:

- Bonus chapters.
- Alternative endings.
- Special interludes.
- Permanently exclusive content.
- Subscriber rewards.

I would avoid automatically identifying these based on chapter titles like `[NON CANON]`. You should explicitly designate them.

### Separate two kinds of tally

A Nemesis subscriber might have:

- 12 advance story chapters.
- 1 exclusive bonus chapter.

Display that as:

**12 advance · 1 bonus**

Not 13 advance chapters.

That distinction matters when advertising membership benefits.

---

# 7. The author interface I would actually build

I would keep all new workflow features inside the unified Studio, primarily under **Writer → Chapters**.

You shouldn't need to enter Admin mode to perform routine publishing.

## Proposed Chapters workspace

```text
WRITER / CHAPTERS

Resident Evil: The Dead Must Breed                 + New chapter

┌──────────────────────────────────────────────────────────────┐
│ RELEASE OVERVIEW                                             │
│                                                              │
│ Public / Pass    Licker      Tyrant      Nemesis     Evil    │
│ Through 94       +6          +9          +12         +13     │
│                  95–100      101–103     104–106     107     │
│                  6 / 6       3 / 3       3 / 3       1 extra │
│                                                              │
│ Next release: Ch 107 → Nemesis · Dec 23, 8:00 PM IST         │
│                                                              │
│ [ Advance +1 ]  [ Schedule ]  [ Release history ]            │
└──────────────────────────────────────────────────────────────┘

All chapters   Drafts   Published   Scheduled   Fixed   Issues

Search chapters…                         Audience ▾   Filter ▾

Chapter                 Status       Audience        Next change
───────────────────────────────────────────────────────────────
108  New chapter        Draft        Evil            —        ⋯
107  Five Guns...       Published    Evil            Dec 23   ⋯
106  Rodeo Backup       Published    Nemesis         —        ⋯
105  Bravo Reunion      Published    Nemesis         —        ⋯
104  Bathroom Stall     Published    Nemesis         —        ⋯
103  Impossible Cle...  Published    Tyrant          —        ⋯
```

The design should integrate with Studio's existing dark editorial styling rather than introduce a separate-looking dashboard.

### Features I'd include

- Clicking a tier filters the chapter list to that tier.
- Clicking an advance number shows which chapters contribute to it.
- A warning appears only when there is an actionable problem.
- Upcoming scheduled changes are visible without opening another page.
- On mobile, the tier overview condenses rather than requiring an enormous horizontal table.
- Tier colors are supported by text labels, not used as the only indicator.

## An Issues filter

This is a small feature with considerable practical value.

Automatically identify:

- Mature chapters with invalid access requirements.
- Missing or inactive tiers.
- Reading-order gaps.
- Scheduled releases whose original audience has changed.
- Empty tiers preventing advancement.
- Chapters blocked from every ordinary reader.
- Failed announcements.
- Duplicate or conflicting schedules.

The ideal normal state is that you never need to open this filter.

## Chapter row menu

```text
Edit chapter
Open in reader
Copy link
─────────────────
Change audience
Schedule release
Set fixed audience
─────────────────
Unpublish
─────────────────
Delete permanently
```

Unpublish should be readily accessible. Permanent deletion should be visually separated and require stronger confirmation.

---

# 8. Release history — this should be the heart of the system

I strongly agree with your update-instance idea.

In fact, I consider it more important than Discord automation.

Every meaningful publishing operation should produce one **release event**.

Examples:

- Publishing a new chapter.
- Publishing and advancing everyone.
- Standalone advancement.
- Scheduled advancement.
- Manual audience adjustment.
- Unpublishing.
- Reversing an erroneous release.

Ordinary text corrections should not create a new release event.

## Example

```text
RELEASE HISTORY

☑ Dec 24 · 8:00 PM                      Scheduled release
  109 → Evil
  108 → Nemesis
  105 → Tyrant
  102 → Licker
   96 → Public

  Discord sent ✓                 Patreon not marked posted

☑ Dec 23 · 8:00 PM                      Published + advanced
  108 → Evil
  107 → Nemesis
  104 → Tyrant
  101 → Licker
   95 → Public

  Discord sent ✓                 Patreon not marked posted

☐ Dec 22 · 11:20 PM                     Manual adjustment
   74 → Nemesis · Fixed audience

────────────────────────────────────────────────────────────
2 releases selected

[ Preview ] [ Copy access list ] [ Mark as posted ]
```

## One change to Neon's proposed design

Neon suggests merging selected releases by choosing the broadest audience each chapter reached.

That works in normal circumstances but breaks after corrections.

For example:

1. Chapter 108 is accidentally released publicly.
2. You correct it to Nemesis.
3. You select both events and copy the access list.

Choosing the broadest historical audience would incorrectly advertise it as public.

**The combined access list must use the chapter's current effective audience.**

My proposed rules:

- Gather all chapter IDs touched by selected releases.
- Remove duplicates.
- Exclude currently unpublished chapters.
- Resolve their current effective audience.
- Group and sort using your existing formatted copy-access-list system.
- Warn if a chapter was subsequently corrected or moved by an unselected release.

Keep the historical information separately for auditing.

## Copying is not posting

Another small but important improvement:

Neon's proposal uses `copied_at` to identify unposted updates.

But you might copy something, close Patreon, get distracted, and never publish the announcement.

Instead, track:

- Not posted.
- Copied.
- Marked as posted.

The release log should allow you to select **All unposted releases** and then explicitly mark them as posted after completing your Patreon update.

You can retain your current [access-list formatter](./js/studio/writer-workbench.js) rather than reinvent its HTML and Markdown clipboard behaviors.

---

# 9. Scheduling — make it useful without overengineering it

There are two fundamentally different scheduling requirements.

## A. Scheduled publication

A draft becomes published at a specified time.

```text
Chapter 110
Publish to Resident Evil

December 26, 2026
8:00 PM IST
```

## B. Scheduled audience expansion

An already published chapter becomes available to another tier.

```text
Chapter 107
Resident Evil → Resident Nemesis

December 23, 2026
8:00 PM IST

☑ Advance other tiers too
☑ Include Public / Mature Pass
☑ Announce on Discord
```

The second is clearly your immediate priority.

I would implement that first.

## A critical scheduling decision: what exactly is scheduled?

Suppose you schedule Chapter 107 to move to Nemesis in three days.

Tomorrow you manually advance Chapter 107.

What should happen when the original schedule arrives?

A careless implementation might advance Chapter 108 instead, giving away another chapter unintentionally.

My recommendation:

**Schedules must be attached to an explicit chapter and its expected starting audience.**

A scheduled release should never silently substitute a different chapter.

If you manually release it early:

```text
Chapter 107 already has a scheduled release
for December 23.

● Release now and cancel the schedule
○ Keep the scheduled release unchanged
```

If the expected conditions change elsewhere, the schedule should be marked as needing review rather than silently executing a different action.

## Scheduling multiple advances

For your surplus workflow, I'd eventually add:

```text
Schedule surplus releases

107 → Nemesis     Dec 23 · 8:00 PM
108 → Nemesis     Dec 25 · 8:00 PM
109 → Nemesis     Dec 27 · 8:00 PM

Every [ 2 ] days at [ 8:00 PM ]

☑ Advance all audiences with each release
☑ Announce each release
```

Generate individual schedules from this form rather than deploying a complicated recurring-release engine immediately.

It gives you batch scheduling while keeping each release independently editable and cancellable.

---

# 10. Reader-facing unlock timers

This is worth implementing, particularly for Resident Evil surplus chapters.

However, timers must be **personalized to the reader's access level**.

For a chapter currently exclusive to Evil and scheduled for Nemesis:

| Reader | What they should see |
|---|---|
| Evil | Read chapter |
| Nemesis | Unlocks for you in 2d 4h |
| Tyrant | Available to Nemesis on Dec 23 |
| Licker | Available to Nemesis on Dec 23 |
| Access Pass | Requires Nemesis from Dec 23 |
| Guest | Subscriber chapter · Nemesis release Dec 23 |

A Licker subscriber should never see a countdown suggesting they personally receive access when they won't.

### Proposed reader presentation

```text
CHAPTER 107

Five Guns and ...

Currently exclusive to Resident Evil

Unlocks for Resident Nemesis
     02 days   04 hrs   18 min

December 23 · 8:00 PM

[ Upgrade for early access ]
```

I would display these in:

- Chapter catalog.
- Locked chapter screen.
- Relevant home-page chapter cards.
- Upcoming releases calendar.

Not as aggressive popups or constant subscription banners.

### Timer behavior

- Display dates in the reader's local timezone.
- Save and schedule using an unambiguous timestamp.
- Let Studio default to Asia/Kolkata.
- Show a countdown only for committed schedules.
- Recheck authorization when the timer expires.
- Refresh when the reader returns to an inactive tab.
- Avoid promising lower-tier release dates calculated from hypothetical future advances.

### Where I disagree with Neon technically

Neon proposes evaluating pending schedules dynamically during authorization to guarantee zero-delay unlocking, while a background task later applies the actual release.

That introduces two potential interpretations of the same release:

1. What the authorization system considers available.
2. What the release history, notifications and stored chapter assignment say happened.

It gets especially complicated when the scheduled action advances multiple chapters.

I would initially prefer one authoritative release transaction executed by a reliable scheduler. At timer expiry, the reader refreshes authorization and, if necessary, briefly displays **“Release processing…”**

If exact-to-the-second availability becomes a genuine business requirement, we can design for it deliberately.

Supabase supports scheduled database jobs through [Supabase Cron](https://supabase.com/docs/guides/cron), including job monitoring. Your current database does not have `pg_cron` or `pg_net` installed, so enabling that would require a deliberate infrastructure decision.

We should compare it against your existing scheduled-worker infrastructure before introducing another service.

---

# 11. Unpublish, undo and mistake recovery

These should be three distinct operations.

| Action | Meaning |
|---|---|
| Unpublish | Remove an individual chapter from reader availability. |
| Undo release | Reverse the audience and publication changes of a release. |
| Delete | Permanently remove chapter data. |

They should never be conflated.

## Unpublish behavior

When unpublishing:

- Preserve chapter body and metadata.
- Preserve chapter ID and URL identity.
- Preserve reading progress and comments.
- Remove it from ordinary reader discovery and reading access.
- Cancel pending schedules.
- Cancel unsent announcements.
- Withdraw obsolete in-app notifications.
- Edit or delete relevant Discord announcements.
- Record the withdrawal in release history.
- Warn about any resulting reading-order gap.

Where appropriate, an existing direct link should say:

> This chapter is temporarily unavailable.

Rather than misleading readers into believing that their subscription expired.

### A very useful improvement: unpublish without saving unsaved edits

The existing [editor publication handler](./js/studio/views/editor.js#L229) routes the publication state change through the chapter-saving workflow.

If you've accidentally published something and immediately started editing it, you should be able to withdraw the live chapter without being forced to save whatever unfinished content is currently in your editor.

Withdrawal should be an independent action.

## Undo an entire release

Suppose you accidentally click Advance +1 twice.

You should be able to see:

```text
Undo release?

The following changes will be reversed:

108  Nemesis → Evil
105  Tyrant  → Nemesis
102  Licker  → Tyrant
 96  Public  → Licker

Discord announcement will be updated.
Some readers may already have accessed these chapters.

                  Cancel    Undo release
```

However, unlimited historical undo is dangerous.

I recommend initially supporting undo only when affected chapters haven't undergone subsequent conflicting changes.

Otherwise:

> This release cannot be automatically reversed because Chapter 105 has since been modified. Review the affected chapters.

And importantly, undo should create a new history entry rather than erase the original release.

**You cannot guarantee that withdrawn content was never read, copied or cached.** The interface should be honest about that limitation.

---

# 12. Discord announcements — start simpler than Neon suggests

I would start with a **Discord incoming webhook**, not a full bot, unless you already have a specific need for bot-only functionality.

Discord's official [Webhook API](https://docs.discord.com/developers/resources/webhook) supports creating, editing and deleting webhook messages. Using `wait=true` allows the application to receive the created message and retain its ID.

That covers your primary requirements.

| Capability | Webhook | REST bot |
|---|:---:|:---:|
| Chapter announcements | ✓ | ✓ |
| Rich embeds | ✓ | ✓ |
| Delete mistaken announcements | ✓ | ✓ |
| Edit a multi-chapter announcement | ✓ | ✓ |
| Role mentions | ✓ | ✓ |
| Multiple channels | Multiple webhooks | One bot |
| Interactive server commands | — | With additional implementation |
| Setup and permissions | Simpler | More involved |

A webhook doesn't prevent upgrading to a bot later.

It also means the announcement integration doesn't need broad Discord server privileges or involvement with existing subscription verification.

## What an announcement should look like

```text
RESIDENT EVIL: THE DEAD MUST BREED

New chapter release · December 23

Resident Evil
Chapter 108 — [Title]

Resident Nemesis
Chapter 107 — Five Guns and ...

Resident Tyrant
Chapter 104 — Bathroom Stall ...

Resident Licker
Chapter 101 — Impossible Cle...

Public
Chapter 95 — Valentine's Tale

[ Read chapters ]
```

One announcement per release, not five messages for five affected chapters.

Each chapter can link directly to its reader page, where the website remains responsible for authorization.

I would support:

- A configurable heading.
- Optional chapter titles.
- Optional story cover.
- Direct reading links.
- Optional author note.
- Optional single announcement-role mention.
- Announcement preview.

I'd default to **no role ping** until you've explicitly selected which role should be notified.

For mature chapters, I'd also offer a title-free announcement template so potentially explicit titles or artwork aren't automatically posted into a general channel.

## Mistake protection

Neon's grace-window idea is excellent.

```text
Release successful

4 chapters updated.

Discord announcement scheduled in 02:59

[ Preview ] [ Send now ] [ Cancel announcement ]
```

But I would extend it to email as well, where practical.

Otherwise you could cancel Discord and still have dozens of readers receiving emails about an erroneous release.

### Retraction behavior

| Situation | Action |
|---|---|
| Announcement still pending | Cancel it. |
| Only announced chapter withdrawn | Delete the message. |
| One of several chapters withdrawn | Edit the message. |
| Audience corrected | Update the affected audience section. |
| Message already deleted manually | Treat it as removed. |
| Discord temporarily unavailable | Retry and show pending status. |
| Missing permissions | Display an actionable failure in Studio. |

The system should retain the Discord message ID, destination and association with the release.

It should also respect Discord's [rate-limit and retry guidance](https://docs.discord.com/developers/topics/rate-limits) and explicitly control allowed mentions on both creation and editing.

### One major limitation

Deleting an announcement does not retract already delivered phone notifications, screenshots or independently copied posts.

That's why I would initially avoid automatic announcement-channel crossposting. It makes reliable mistake recovery more difficult.

---

# 13. Notifications need redesigning alongside this

This is an area I think Neon's report understates.

Your existing notification implementation is chapter-row-oriented.

The proposed publishing system is release-oriented.

Those are different models.

For example, when you publish Chapter 108 and advance everyone:

- An Evil subscriber already had access to 107, 104, 101 and 95.
- They should primarily be notified about 108.
- A Nemesis subscriber should be notified about 107.
- A Tyrant subscriber should be notified about 104.
- A Licker subscriber should be notified about 101.
- Eligible baseline readers should be notified about 95.

You don't want every subscriber receiving notifications for every chapter that happened to be touched.

## Recommended notification rule

**Notify readers about content they newly gained access to, not simply content whose database record changed.**

Preserve their existing notification preferences.

Also distinguish:

| Change | Notify? |
|---|---|
| New publication | Yes |
| New tier eligibility | Yes |
| Typographical correction | No |
| Chapter title correction | No |
| Manual administrative correction | Optional |
| Unpublish and immediate corrected republish | Avoid duplicate alerts |
| Historical migration | Absolutely not |

This last one is especially important.

Migrating your existing mature chapters must not accidentally generate a wave of historical chapter announcements.

Your reader's current [buildBackendUpdates()](./js/subscription/backend.js#L250) also constructs updates from chapter catalog data rather than genuine release history.

Once the release log exists, it could supply a much more accurate reader-facing updates feed, exposing only appropriate public information rather than internal administrative history.

---

# 14. Underlying architecture I recommend

The entire system should have a single authoritative publishing workflow.

```text
        Studio Editor          Chapters Workspace
              │                       │
              └──────────┬────────────┘
                         │
                 Release Preview
                         │
                 Release Confirmation
                         │
Scheduled releases ──────┤
                         ▼
               Database Release Engine
                         │
          ┌──────────────┼──────────────┐
          ▼              ▼              ▼
    Chapter access   Release history   Delivery queue
                                           │
                                ┌──────────┼──────────┐
                                ▼          ▼          ▼
                             Discord     Email     In-app
```

The essential idea is that **all entry points use the same rules**.

Publishing from the editor shouldn't implement its own version of advancement. Neither should the scheduler or the Chapters screen.

## What should be stored

I would aim for a small number of additions:

| Data | Purpose |
|---|---|
| Existing `chapters` | Authoritative published state and minimum audience. |
| Existing `story_access_policies` | Configurable target windows and story defaults. |
| Release batches | One record per author or scheduled action. |
| Release items | Exact before-and-after changes for each chapter. |
| Scheduled releases | Future published or audience changes. |
| Announcement deliveries | Pending, sent, failed and withdrawn external announcements. |

Reuse the existing notification and entitlement infrastructure where appropriate.

No new frontend framework, separate publishing application, permanent Discord server process or complicated event-sourcing architecture is necessary.

## Reliability requirements

The release engine needs a handful of non-negotiable behaviors.

### All-or-nothing execution

If five chapters are changing and the fourth operation fails, none of the changes should take effect.

A database transaction is appropriate for this.

### Double-click protection

If you click Publish twice or the network retries a request, the same release must not execute twice.

### Stale-preview protection

If you open a release preview, then a scheduled release runs before you confirm it, Studio should refresh the preview.

Never execute a materially different release from the one you approved.

### One release at a time per story

A scheduled release and a manual advance must not accidentally move the same chapter twice.

### Separate delivery from publication

If Discord is down, the chapter should still publish.

Studio should report:

> Published successfully. Discord announcement pending retry.

A problem with an external service should never roll back or block an otherwise successful publication.

### Preserve existing security boundaries

The new chapter access model should not replace or redesign your recently implemented Patreon entitlement reconciliation.

Those systems answer different questions:

- **Entitlement:** What membership does this reader possess?
- **Chapter access:** What membership does this chapter require?

Keep those responsibilities separate.

---

# 15. Additional improvements worth considering

There are several features I would include in the roadmap without making them prerequisites for the initial implementation.

## A. Surplus runway

Instead of just saying:

> Surplus: 6

Show:

> **6 surplus chapters · 12 days of scheduled coverage**

Assuming you have configured a two-day release cadence.

Distinguish confirmed scheduled coverage from estimated coverage.

This helps you plan your writing workload.

## B. Reader perspective preview

You're already maintaining test-account functionality.

Extend it with a lightweight, read-only audience preview:

```text
View chapter availability as:

Guest | Registered | Pass | Licker | Tyrant | Nemesis | Evil
```

Display:

- Last accessible chapter.
- Next locked chapter.
- Advance count.
- Missing chapters.
- Upcoming unlocks.

This would make identifying problems like Chapter 74 much easier.

For routine inspection, there's no need to modify real account entitlements.

## C. Release readiness checks

Before publishing, warn about:

- Empty chapter body.
- Placeholder title.
- Unsaved editor changes.
- Failed image uploads.
- Missing audience assignment.
- Embedded media requiring higher access than the chapter.
- Unintentional reading gaps.
- Conflicting scheduled releases.

The embedded media issue is particularly relevant given your recent Media Studio work.

A publicly available chapter may intentionally contain a subscriber-only image. That's valid, but the author should know when it happens.

## D. Compact release receipts

After every release:

```text
Release #42 completed

1 chapter published
4 audience changes
1 surplus chapter remaining

Discord: Sending in 2:58
Patreon: Not posted

[ Copy access list ] [ View details ] [ Undo ]
```

This eliminates the need to navigate elsewhere immediately after publishing.

## E. Emergency announcement pause

A simple setting:

**Pause automatic announcements**

Useful when:

- Migrating historical data.
- Correcting several chapters.
- Troubleshooting a release.
- Preparing a large back-catalog import.

It should pause outbound communication, not reader access itself.

---

# 16. What I would avoid building

There is a danger of replacing your current convoluted system with a significantly more sophisticated convoluted system.

I would deliberately avoid the following for now:

| Proposal | Why I would defer it |
|---|---|
| Full Discord bot with commands | Not needed for announcement management. |
| Automatic projected countdowns across every tier | Future publishing decisions can invalidate them. |
| Constant automatic rebalancing | Could unintentionally revoke or expand access. |
| Arbitrary multi-tier permission combinations | Your benefits currently follow a cumulative ladder. |
| Separate signed-in stage in every release | Adds friction without an established business need. |
| Unlimited historical undo | Conflicts with later releases and corrections. |
| Complex recurring scheduling rules | Batch-generated individual schedules cover most needs. |
| Duplicating new features across all legacy author apps | Creates three implementations to maintain. |
| Completely rebuilding reader entitlements | Unrelated to the actual publishing problem. |

I would also avoid immediately deactivating the legacy `member` tier solely because it appears unused. First check references in provider mappings, historical grants, access keys, defaults and other workflows.

Hide it from ordinary author selections once verified, then retire it safely.

---

# 17. Recommended implementation roadmap

I would break this into five independently testable phases rather than three large ones.

## Phase 1 — Simplify and stabilize access

**Priority: Highest**

- Establish one minimum chapter audience.
- Preserve existing effective reader access during migration.
- Resolve Chapter 74 explicitly.
- Introduce fixed-audience chapters.
- Remove dependence on the mature cutoff.
- Standardize audience labels.
- Review legacy member tier references.
- Add properly discoverable Unpublish controls.
- Prevent obsolete author interfaces from bypassing the new rules.

**Acceptance criterion:** Every existing chapter has the expected access for every reader category, with no unintended access losses or expansions.

---

## Phase 2 — Daily publishing workflow

**Priority: Highest**

- Release overview.
- Advance counts and surplus.
- Shared release preview and transaction.
- Publish only.
- Publish and advance paid tiers.
- Publish and advance everyone.
- Standalone Advance +1.
- Reading continuity checks.
- Release history.
- Multi-release copy access list.
- Safe latest-release undo.
- Correct release-based notification behavior.

**Acceptance criterion:** You can complete your normal publishing and Patreon update process without manually changing individual chapter tiers.

This phase delivers the greatest everyday benefit.

---

## Phase 3 — Scheduled releases

**Priority: High**

- Scheduled audience expansion.
- Surplus release scheduling.
- Scheduled draft publication.
- Schedule editing and cancellation.
- Conflict detection.
- Personalized reader countdowns.
- Upcoming releases calendar.

**Acceptance criterion:** Schedule an Evil chapter to move to Nemesis, optionally advance everyone else, and verify that it executes once without you opening Studio.

---

## Phase 4 — Discord automation

**Priority: High**

- Webhook integration.
- Announcement preview.
- Release batching.
- Grace period.
- Send now and cancel.
- Automatic edits and deletion.
- Retry and failure visibility.
- Explicit mention configuration.

**Acceptance criterion:** Publish, correct and withdraw a test release with Discord reflecting the final outcome without duplicate announcements.

---

## Phase 5 — Quality-of-life improvements

**Priority: Optional**

- Surplus runway.
- Batch schedule generation.
- Audience preview matrix.
- Reader update feed backed by release history.
- Configurable templates.
- Additional announcement channels.
- Advanced reporting.

These should be added based on your actual experience using the earlier phases.

---

# 18. Decisions I would recommend you make

You don't need to decide every technical detail. There are a few genuine business decisions, however.

| Decision | My recommendation |
|---|---|
| Chapter 93 | Preserve its current Mature Access Pass availability. |
| Non-canon Chapter 74 | Fixed Nemesis exclusive, if that was its intended benefit. This would remove current Pass access, so requires your approval. |
| Other 21 overridden chapters | Preserve existing Pass access. |
| Free regular chapters | Public, no compulsory login. |
| Normal mature chapters | Mature Access Pass minimum after leaving paid advancement. |
| Advance targets | Licker 6, Tyrant 3 additional, Nemesis 3 additional. |
| Evil | Variable surplus, no fixed ceiling. |
| Paid-only advancement | Allow paid advance counts to temporarily grow. |
| Publishing directly to Evil | Publish only by default, offer advancement in the same dialog. |
| Publishing with a reading gap | Warn and recommend a sequence-preserving alternative. |
| Normal advancement | Never revoke existing access. |
| Countdown timers | Confirmed schedules only, personalized by audience. |
| Discord | Webhook initially, three-minute announcement delay, no automatic pings initially. |
| Author interface | Unified Studio only for new UX; safeguard legacy write paths. |

---

# Final verdict

Neon's proposal is a good foundation. I would retain its core ideas of a unified access ladder, protected chapters, atomic releases, history, scheduled unlocks and mistake-safe announcements.

The biggest improvements I'd make are:

1. **Preserve actual reader access during migration**, not outdated stored restrictions.
2. **Protect reading continuity**, not just tier counts.
3. **Treat advance targets as configurable goals**, not mandatory limits.
4. **Make release history the shared foundation** for copying, scheduling, notifications and Discord.
5. **Separate normal advancement from potentially destructive rebalancing.**
6. **Use a simpler Discord integration initially.**
7. **Make the entire daily workflow available from Writer without visiting Admin.**

The ideal end result is that your publishing routine becomes:

> **Finish writing → Publish and advance → Review changes → Confirm → Copy update.**

Or, when you're taking a break:

> **Advance +1 → Confirm.**

Or, if you've scheduled everything beforehand:

> **Do nothing.**

That's the level of simplicity the system should be working toward.

---

**Review status:** No production data, application code, schema or infrastructure was changed. I updated [PROJECT_STATE.md](./PROJECT_STATE.md) with the independently verified findings and outstanding design decisions, as required by the repository instructions. No changelog entry was added because this was an investigative review. Read-only production queries and `git diff --check` were completed; browser workflows and actual external announcement delivery remain untested.
One thing to be updated is an edge case where number of releases causes another tier to encroach upon subsequent tier initial release. Say one tier gets number. Like currently we have three release gap between two tiers, but it happens that when sometimes it decreases to two releases and so on. And it could happen that one particular release is of three chapters, which is more wider than the current width. So one particular tier number would miss the release advancement because that release is covered on a, say, higher or lower tier release. Like can you explain that systematically?
Yes, I understand what you're describing. It's an important edge case that neither my previous proposal nor Neon's proposal fully accounted for.

I'd call this **overlapping tier advancement**, or more specifically, **a release wider than the existing tier gap**.

The problem is that when advancing multiple chapters at once, a chapter may need to cross more than one tier boundary during the same release.

---

# 1. Understanding the problem

Let's assume your current distribution has deviated slightly from the usual 6/3/3 configuration.

| Tier | Exclusive chapters | Width | Can read through |
|---|---|---:|---:|
| Resident Evil | 106–108 | 3 | 108 |
| Resident Nemesis | 104–105 | 2 | 105 |
| Resident Tyrant | 102–103 | 2 | 103 |
| Resident Licker | 96–101 | 6 | 101 |
| Free / Mature Pass | 1–95 | — | 95 |

Visually:

```text
Chapters    96  97  98  99 100 101 102 103 104 105 106 107 108
            ───────────────────────────────────────────────────
Licker      ■   ■   ■   ■   ■   ■
Tyrant                              ■   ■
Nemesis                                     ■   ■
Evil                                                ■   ■   ■
```

Now suppose you want to **advance everyone by three chapters**.

Here's where things get interesting.

---

# 2. What a naive advancement system would do

A simplistic implementation would take the oldest three chapters from each tier and move them down one tier.

| Movement | Available chapters | Requested | Actually moved |
|---|---|---:|---:|
| Evil → Nemesis | 106, 107, 108 | 3 | 3 |
| Nemesis → Tyrant | 104, 105 | 3 | **2** |
| Tyrant → Licker | 102, 103 | 3 | **2** |
| Licker → Free/Pass | 96–101 | 3 | 3 |

The resulting reader advancement would be:

| Reader | Before | After | Actual advancement |
|---|---:|---:|---:|
| Nemesis | 105 | 108 | +3 ✓ |
| Tyrant | 103 | 105 | **+2 ✗** |
| Licker | 101 | 103 | **+2 ✗** |
| Free / Pass | 95 | 98 | +3 ✓ |

Despite you selecting **Advance everyone +3**, two tiers have received only two chapters.

Why?

Because the system treated the chapters currently assigned to each tier as the only chapters eligible to move out of that tier.

**It failed to account for chapters arriving from higher tiers during the same release.**

---

# 3. What should actually happen

Instead of asking:

> Which three chapters should I remove from each tier?

The system should ask:

> What are the next three chapters that each audience cannot currently read?

That produces a very different result.

| Audience | Previously through | Three newly accessible chapters | Now through |
|---|---:|---|---:|
| Nemesis | 105 | 106, 107, 108 | 108 |
| Tyrant | 103 | 104, 105, **106** | 106 |
| Licker | 101 | 102, 103, **104** | 104 |
| Free / Pass | 95 | 96, 97, 98 | 98 |

Notice Chapters **104 and 106**.

They appear in more than one audience's release.

- Chapter 106 is newly available to both Nemesis and Tyrant.
- Chapter 104 is newly available to both Tyrant and Licker.

This is not an error or duplication. It is the correct consequence of a release being wider than the distance between tiers.

## Visual representation

Each colored block below represents an audience's **newly gained access**, not its exclusive chapter assignment.

```text
Chapter       96  97  98  99 100 101 102 103 104 105 106 107 108
              ───────────────────────────────────────────────────
Nemesis                                                ■   ■   ■
Tyrant                                         ■   ■   ■
Licker                                 ■   ■   ■
Free / Pass    ■   ■   ■
                                               ↑       ↑
                                            Overlapping
                                             releases
```

The final stored chapter assignments should therefore be:

| Chapter | Before | After | Boundaries crossed |
|---|---|---|---:|
| 96 | Licker | Free/Pass | 1 |
| 97 | Licker | Free/Pass | 1 |
| 98 | Licker | Free/Pass | 1 |
| 102 | Tyrant | Licker | 1 |
| 103 | Tyrant | Licker | 1 |
| **104** | **Nemesis** | **Licker** | **2** |
| 105 | Nemesis | Tyrant | 1 |
| **106** | **Evil** | **Tyrant** | **2** |
| 107 | Evil | Nemesis | 1 |
| 108 | Evil | Nemesis | 1 |

Chapters 104 and 106 cross two boundaries in a single release.

That's exactly what the engine must support.

---

# 4. The correct final distribution

### Before

```text
Free/Pass    Through 95
Licker       96 ─────────────── 101     (6)
Tyrant       102 ─ 103                  (2)
Nemesis      104 ─ 105                  (2)
Evil         106 ───── 108              (3)
```

### After advancing everyone by three

```text
Free/Pass    Through 98
Licker       99 ─────────────── 104     (6)
Tyrant       105 ─ 106                  (2)
Nemesis      107 ─ 108                  (2)
Evil         No surplus                 (0)
```

| Tier | Previous width | New width | Reader advancement |
|---|---:|---:|---:|
| Evil | 3 | 0 | 0 — no new publication |
| Nemesis | 2 | 2 | +3 |
| Tyrant | 2 | 2 | +3 |
| Licker | 6 | 6 | +3 |
| Free / Pass | — | — | +3 |

The existing gaps are preserved, even though the advancement amount was larger than some of those gaps.

This is precisely the behavior I would expect from an **Advance All +3** operation.

---

# 5. How this affects your Copy Access List feature

This edge case reveals another flaw in our earlier proposal.

I previously recommended deduplicating chapters according to their final effective audience.

That is appropriate for a **minimum-access list**, but it is insufficient for an **audience-specific release announcement**.

Consider these two formats.

## Format A — Grouped by final minimum audience

```text
RESIDENT NEMESIS AND ABOVE
• Chapter 107
• Chapter 108

RESIDENT TYRANT AND ABOVE
• Chapter 105
• Chapter 106

RESIDENT LICKER AND ABOVE
• Chapter 102
• Chapter 103
• Chapter 104

PUBLIC / MATURE ACCESS PASS
• Chapter 96
• Chapter 97
• Chapter 98
```

Technically correct.

But a Nemesis subscriber looking at this announcement might think:

> Wait, I only got two chapters? Wasn't this supposed to be a triple release?

They also received Chapter 106, but it appears under Tyrant.

Similarly, Tyrant readers might miss the fact that Chapter 104 is new to them.

## Format B — Grouped by what each audience gained

```text
TRIPLE CHAPTER RELEASE

RESIDENT NEMESIS
• Chapter 106
• Chapter 107
• Chapter 108

RESIDENT TYRANT
• Chapter 104
• Chapter 105
• Chapter 106

RESIDENT LICKER
• Chapter 102
• Chapter 103
• Chapter 104

PUBLIC / MATURE ACCESS PASS
• Chapter 96
• Chapter 97
• Chapter 98
```

This is what each reader actually experiences.

Chapter 106 appears twice. Chapter 104 appears twice.

**That repetition is intentional and desirable.**

### My updated recommendation

The Copy Access List feature should support two output modes:

| Mode | Purpose |
|---|---|
| **New chapters by audience** | Patreon updates, Discord announcements, reader communication. |
| **Minimum access by chapter** | Compact access reference, administrative use, existing clipboard format. |

I would default to the first for release announcements.

The key rule is:

> Deduplicate chapters within each audience, not across all audiences.

A chapter can legitimately be newly available to several different audiences in the same release.

---

# 6. This also applies when combining multiple release instances

Your original idea of selecting multiple update instances becomes even more important here.

Suppose you perform three separate daily releases.

### Monday — Advance +1

| Audience | New chapter |
|---|---:|
| Nemesis | 106 |
| Tyrant | 104 |
| Licker | 102 |
| Free/Pass | 96 |

### Tuesday — Advance +1

| Audience | New chapter |
|---|---:|
| Nemesis | 107 |
| Tyrant | 105 |
| Licker | 103 |
| Free/Pass | 97 |

### Wednesday — Advance +1

| Audience | New chapter |
|---|---:|
| Nemesis | 108 |
| Tyrant | 106 |
| Licker | 104 |
| Free/Pass | 98 |

You select all three release instances and click **Copy Access List**.

The output should be:

| Audience | Combined release |
|---|---|
| Nemesis | 106, 107, 108 |
| Tyrant | 104, 105, 106 |
| Licker | 102, 103, 104 |
| Free/Pass | 96, 97, 98 |

Exactly the same result as performing a single Advance +3.

This gives us an excellent correctness rule for the proposed system:

> **Advancing by three chapters at once must produce the same final access distribution and combined audience gains as advancing by one chapter three consecutive times, provided nothing else changes between operations.**

That should become an explicit automated test.

---

# 7. How the architecture should handle it

The cleanest way to think about this is through **audience frontiers**.

A frontier is the furthest standard story chapter an audience has reached.

Instead of calculating releases primarily from exclusive tier buckets, calculate them from the existing audience frontiers.

### Before

| Audience | Frontier |
|---|---:|
| Free/Pass | 95 |
| Licker | 101 |
| Tyrant | 103 |
| Nemesis | 105 |
| Evil | 108 |

### Requested advancement

| Audience | Current frontier | Advance | Target frontier |
|---|---:|---:|---:|
| Free/Pass | 95 | +3 | 98 |
| Licker | 101 | +3 | 104 |
| Tyrant | 103 | +3 | 106 |
| Nemesis | 105 | +3 | 108 |
| Evil | 108 | 0 | 108 |

Then the engine determines the new minimum audience of each chapter from those resulting frontiers.

This is substantially cleaner than shuffling individual chapters between buckets and hoping every tier receives the intended number.

Importantly, these frontiers can be **calculated from actual chapter access**, rather than stored as another set of competing cutoff values.

We don't want to recreate the current mature-cutoff problem under a different name.

### What about non-canon chapters and missing chapter numbers?

The advancement calculation should operate on the ordered sequence of eligible standard chapters, not simple arithmetic on chapter numbers.

For example:

```text
Chapter 101
Chapter 102
Chapter 102.5 — Fixed bonus
Chapter 103 — Draft
Chapter 104
Chapter 105
```

If someone has read through Chapter 102, advancing by two eligible published chapters would select 104 and 105, excluding the fixed bonus and draft.

An unexpected unpublished gap in the main story should also produce a continuity warning.

---

# 8. Other edge cases this exposes

## A. A tier has zero exclusive chapters

Suppose Tyrant and Nemesis currently have identical access.

| Tier | Through |
|---|---:|
| Tyrant | 105 |
| Nemesis | 105 |
| Evil | 108 |

If everyone advances by two, both Tyrant and Nemesis should receive Chapters 106 and 107.

The existing zero-width tier should not prevent advancement.

This directly contradicts the earlier idea of simply skipping an empty tier.

An empty exclusive window does not necessarily mean an audience has nothing to receive.

---

## B. There isn't enough surplus

Suppose Evil is through 108 and Nemesis is through 107.

You request Advance All +3.

Nemesis can only receive one additional chapter, because 109 and 110 don't exist yet.

The system should not silently advance everyone else by three.

Instead:

```text
Insufficient surplus

You requested 3 chapters for every audience.

Resident Nemesis     1 of 3 available
Resident Tyrant      3 of 3 available
Resident Licker      3 of 3 available
Public / Pass        3 of 3 available

Choose how to proceed:

● Advance everyone by 1
  Preserves existing tier gaps.

○ Advance each audience as far as possible
  Reduces some tier gaps.

○ Cancel
```

I would make preserving existing gaps the default.

---

## C. Unequal advancement causes an audience to overtake another

Suppose:

| Tier | Current | Requested | Result |
|---|---:|---:|---:|
| Licker | 101 | +4 | 105 |
| Tyrant | 103 | +1 | 104 |

This creates an impossible result under cumulative subscription access.

Licker cannot read through 105 while Tyrant can only read through 104.

The system should explain:

```text
Tier overlap conflict

Advancing Licker by 4 also gives Tyrant
access through Chapter 105.

Tyrant will receive 2 chapters instead of 1.

[ Adjust release ] [ Accept expanded access ]
```

This is different from ordinary overlapping advancement.

- **Overlapping releases:** Valid and expected.
- **Inverted access hierarchy:** Invalid and must be resolved.
- **Equal frontiers:** Valid, but may temporarily reduce the value of a higher subscription tier.

---

## D. A chapter crosses three or four tiers

Suppose several gaps have shrunk to one chapter, and you release five chapters in one operation.

A single chapter could go directly from Evil to Licker or even to Public/Pass.

That should be supported without forcing you to perform four separate release operations.

However, the preview should explicitly highlight it:

```text
Chapter 106

Resident Evil → Resident Licker

Newly available to:
✓ Resident Nemesis
✓ Resident Tyrant
✓ Resident Licker

Crosses 3 tier boundaries.
```

That makes large releases transparent without treating them as inherently erroneous.

---

## E. Mature chapters crossing multiple boundaries

Suppose Chapter 104 is mature and crosses all the way from Nemesis to baseline.

It must become available to Mature Access Pass holders, not automatically public.

Additionally, the announcement should distinguish:

```text
PUBLIC
• Chapter 102
• Chapter 103

MATURE ACCESS PASS
• Chapter 104 — 18+
```

The advancement engine should count story progression independently from the final content classification decision.

This also means the interface should distinguish **three story releases** from **three publicly readable chapters** when some are mature.

---

# 9. How I would redesign the advancement preview

Instead of a preview showing only chapter movements, I would provide two complementary views.

```text
ADVANCE CHAPTER ACCESS
────────────────────────────────────────────────────────

Number of chapters       [ − ]   3   [ + ]

Release to               All audiences ▾

[ Reader gains ]     [ Chapter movements ]

────────────────────────────────────────────────────────
Audience          Current    New       Newly available

Resident Evil       108      108       —
Resident Nemesis    105      108       106–108    +3
Resident Tyrant     103      106       104–106    +3
Resident Licker     101      104       102–104    +3
Free / Pass          95       98       96–98      +3

────────────────────────────────────────────────────────

10 individual chapters changing
12 audience unlocks
2 chapters crossing multiple tier boundaries

Surplus remaining: 0

☑ Include in release history
☑ Announce on Discord

                     Cancel     Confirm release
```

Clicking **Chapter movements** would show the exact minimum-access changes.

Clicking **Reader gains** would show what each subscription audience actually receives.

Release history should always be recorded; in the actual implementation, that wouldn't need to be an optional checkbox.

---

# 10. The architectural principle I would add to our plan

We should now explicitly distinguish three different pieces of information:

| Concept | Example for Chapter 106 |
|---|---|
| **Previous minimum audience** | Resident Evil |
| **New minimum audience** | Resident Tyrant |
| **Audiences that gained access** | Resident Nemesis and Resident Tyrant |

All three are important.

The first two describe the underlying chapter change.

The third describes the reader-facing release and determines:

- Patreon copy lists.
- Discord announcement contents.
- Reader notifications.
- Combined release history.
- Actual advancement counts.
- Subscription benefit reporting.

We don't necessarily need to store three separate representations permanently. The audience gains can normally be derived from the historical before-and-after access conditions.

But the release engine must understand all three.

---

**The fundamental correction to our previous design is this:**

We shouldn't build a system that primarily moves chapters between tiers. We should build a system that **advances audiences through the story**, and then calculates the minimum chapter restrictions necessary to produce that result.

That handles variable tier widths, overlapping releases, zero-width tiers, multi-chapter updates and combined release announcements much more naturally.

And you've identified a genuinely important flaw before implementation, because a naive `Advance +3` button would otherwise have appeared to work perfectly during testing with your normal 6/3/3 distribution, only to misbehave as soon as those gaps changed.

