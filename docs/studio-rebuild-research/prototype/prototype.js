/* ==========================================================================
   EvilArchives Studio Prototype v2 — Real Domain Data & 2-Section Architecture
   Story: Resident Evil: The Dead Must Breed (mature_code_max_chapter = 91)
   Zero dead 0-row tables. Zero native prompt()/confirm().
   ========================================================================== */
(function () {
  'use strict';

  // ------------------------------------------------------------------------
  // 1. SVG ICONS (Consistent 1.75px stroke set)
  // ------------------------------------------------------------------------
  const ICONS = {
    chapters: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>',
    editor: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
    context: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/></svg>',
    media: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>',
    ai: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
    summaries: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8M8 17h5"/></svg>',
    readers: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
    access: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"/></svg>',
    stories: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>',
    gallery: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/></svg>',
    community: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/></svg>',
    settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 0 1 0 4h-.09c-.658.003-1.25.396-1.51 1Z"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>',
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    note: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>',
    collapse: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/></svg>',
    external: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>',
    eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>',
    userCheck: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><polyline points="16 11 18 13 22 9"/></svg>',
    shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/></svg>'
  };

  // ------------------------------------------------------------------------
  // 2. LIVE DATABASE GROUND TRUTH SEED DATA
  // ------------------------------------------------------------------------
  const TIERS = [
    { id: 't-re', slug: 'resident-evil', name: 'Resident Evil', rank: 40, patreonId: '9841201', boostyRole: '1192041182001' },
    { id: 't-nemesis', slug: 'resident-nemesis', name: 'Resident Nemesis', rank: 30, patreonId: '9841188', boostyRole: '1192041182002' },
    { id: 't-tyrant', slug: 'resident-tyrant', name: 'Resident Tyrant', rank: 20, patreonId: '9841145', boostyRole: '1192041182003' },
    { id: 't-licker', slug: 'resident-licker', name: 'Resident Licker', rank: 10, patreonId: '9841110', boostyRole: '1192041182004' },
    { id: 't-pass', slug: 'webnovel-pass', name: 'Mature Access Pass', rank: 5, patreonId: null, boostyRole: null },
    { id: 't-free', slug: 'free', name: 'Free', rank: 0, patreonId: null, boostyRole: null }
  ];

  const CHAPTER_TIER_OPTIONS = TIERS.filter(t => t.slug !== 'webnovel-pass');

  const STORY = {
    id: 'story-re-dead-must-breed',
    title: 'Resident Evil: The Dead Must Breed',
    slug: 'resident-evil-the-dead-must-breed',
    genre: 'Dark Sci-Fi / Survival Horror',
    status: 'Ongoing',
    mature_code_max_chapter: 91,
    is_published: true,
    short_description: 'Umbrella’s bio-containment collapses across Raccoon City while Rebecca Chambers uncovers the breeding protocol.',
    synopsis: 'When S.T.A.R.S. Bravo medic Rebecca Chambers is trapped inside the Arklay sub-level, survival demands more than ammunition. Every unlocked terminal reveals a deeper Umbrella directive—and a viral strain rewriting human instinct.',
    cover_image_url: 'covers/re-dead-must-breed-cover.webp',
    background_image_url: 'backgrounds/arklay-lab-bg.webp',
    theme_color: '#b91c1c',
    loader_theme: 'umbrella-biohazard'
  };

  const CHAPTER_TITLES = [
    'Arklay Containment Breach', 'Bravo Team Signal', 'The Medbay Locker', 'T-Strain Telemetry',
    'Sub-Level Three', 'Rebecca’s Field Log', 'Bio-Filter Override', 'Dead Air in Sector 4',
    'Crimson Protocol', 'The Tyrant’s Cradle', 'Quarantine Seal', 'Bloodline Sample 09',
    'West Wing Corridor', 'Licker Nesting', 'Emergency Decontamination', 'Terminal 4B',
    'Serum Synthesis', 'The Breeding Directive', 'Locked Ward', 'Specimen Rebecca',
    'Underground Rail', 'Raccoon Precinct', 'Aerosol Dispersal', 'Cold Storage',
    'Night Shift at NEST', 'G-Cell Mutation', 'S.T.A.R.S. Encrypted', 'The Overseer’s Key',
    'Safe Room 12', 'Pheromone Vector', 'Red Queen Override', 'Breach in Lab B',
    'Hostile Extraction', 'Biomass Harvest', 'The Second Vial', 'Containment Door 7',
    'Echoes in the Morgue', 'Umbrella’s Ledger', 'Siren at Midnight', 'Licker Ambush',
    'The Greenhouse', 'Spore Saturation', 'Fever State', 'Airtight Hatch',
    'Nemesis Drop Pod', 'Subway Collapse', 'Kendo’s Gun Shop', 'Clocktower Belfry',
    'Vaccine Trial', 'T-Veronica Trace', 'Rebecca’s Choice', 'The Hive Shaft',
    'Thermal Scan', 'Blackout in Sector 2', 'Tyrant Limiter Off', 'Cleanroom Protocol',
    'Specimen Transfer', 'The Basement Vault', 'Wiretap in STARS', 'Birkin’s Notes',
    'Sewers of Raccoon', 'Pale Heads', 'Acid Rounds', 'The Incinerator',
    'Bio-Signature Match', 'Lab Coat & Kevlar', 'Drainage Gate', 'Final Antiviral',
    'Helicopter Pad', 'Dawn Over Arklay', 'Post-Breach Debrief', 'Federal Quarantine',
    'Black Site Meridian', 'The New Handler', 'Dormant Strain', 'Glass Observation',
    'Pulse Monitor', 'Override Code 91', 'Second Outbreak', 'Siren Echo',
    'Deep Cryo', 'Rebecca’s Resistance', 'The Breeding Ward', 'Sub-Level Zero',
    'Ash in the Vent', 'T-Strain Adaptation', 'Sealed Elevator', 'Containment Failure',
    'Blood & Ivory', 'The Last Antidote', 'Protocol Omega'
  ];

  // Deterministic 23 NSFW chapters across 91 published + 2 drafts
  const NSFW_CHAPTERS = new Set([91, 89, 86, 83, 80, 77, 74, 71, 68, 64, 60, 57, 53, 49, 45, 41, 37, 33, 28, 24, 19, 14, 9]);

  function tierForChapter(num, isNsfw, isPublished) {
    if (!isPublished) return 't-re';
    if (num >= 88) return 't-re';
    if (num >= 80) return 't-nemesis';
    if (num >= 70) return 't-tyrant';
    if (num >= 58) return 't-licker';
    if (isNsfw) return 't-licker';
    return 't-free';
  }

  const INITIAL_CHAPTERS = [];
  for (let n = 91; n >= 1; n--) {
    const isNsfw = NSFW_CHAPTERS.has(n);
    const day = ((91 - n) % 28) + 1;
    const month = n > 60 ? 'Dec' : n > 30 ? 'Nov' : 'Oct';
    INITIAL_CHAPTERS.push({
      id: `ch-${n}`,
      number: n,
      title: CHAPTER_TITLES[n - 1] || `Chapter ${n}`,
      is_published: true,
      is_nsfw: isNsfw,
      required_tier_id: tierForChapter(n, isNsfw, true),
      words: 2150 + ((n * 137) % 1450),
      updated_at: `${month} ${day}, 2026`,
      body: `<p>The containment alarm inside Sub-Level Three dropped to a low, rhythmic pulse. Rebecca Chambers pressed her back against the reinforced bulkhead, checking the remaining shells in her shotgun before glancing at the cracked terminal screen.</p><div class="sys-msg-box">[BIO-TELEMETRY: T-STRAIN SATURATION 14% · HEART RATE 118 BPM · CLEARANCE LEVEL: BRAVO MEDIC]</div><p>She exhaled slowly and wiped condensation from the visor. Somewhere beyond the heavy blast door, heavy footsteps dragged across wet concrete—measured, deliberate, and closing fast.</p><hr class="scene-break"><p>On the far console, a secondary alert flared crimson as the automated lockdown engaged.</p><div class="sys-msg-box sys-msg-caption">[WARNING: BREEDING PROTOCOL ACTIVE — <a href="#/reader/ch-${n}">VIEW MATURE LOG #${n}</a>]</div><p>"Not today," Rebecca whispered, chambering a fresh round.</p>${n === 91 ? '<div class="chapter-media-embed" data-media-post-id="mp-1"></div>' : ''}`
    });
  }
  // Add 2 active unpublished drafts (Ch. 92 & 93)
  INITIAL_CHAPTERS.unshift(
    {
      id: 'ch-93',
      number: 93,
      title: 'Arklay Deep Vault (Draft)',
      is_published: false,
      is_nsfw: true,
      required_tier_id: 't-re',
      words: 1420,
      updated_at: 'Dec 13, 2026',
      body: '<p>Drafting the descent into the deepest Umbrella cryo-vault. Rebecca discovers the intact stasis pods labeled with S.T.A.R.S. biometric hashes.</p><div class="sys-msg-box">[CRYO-SEAL INTEGRITY: 98.4% · SUBJECT: CHAMBERS, R.]</div><p>The frost parted beneath her gloved hand.</p>'
    },
    {
      id: 'ch-92',
      number: 92,
      title: 'Aftermath at the Heliport',
      is_published: false,
      is_nsfw: false,
      required_tier_id: 't-re',
      words: 2680,
      updated_at: 'Dec 12, 2026',
      body: '<p>Smoke curled over the Arklay ridge as the extraction chopper banked away from the burning facility. Rebecca clutched the recovered hard drive to her chest.</p><p>The city lights in the distance looked deceptively calm.</p>'
    }
  );

  // 5 scratchpads (chapter notes)
  const INITIAL_SCRATCHPADS = {
    'ch-93': { id: 'sp-1', chapter_id: 'ch-93', title: 'Vault Stasis Beats', content: 'Keep Rebecca’s resourcefulness front and center. Mention the 3 remaining acid rounds before the Tyrant encounter.', updated_at: 'Dec 13, 2026' },
    'ch-92': { id: 'sp-2', chapter_id: 'ch-92', title: 'Heliport Pacing', content: 'Bridge between Protocol Omega and the Black Site Meridian arc. Foreshadow the dormant strain.', updated_at: 'Dec 12, 2026' },
    'ch-91': { id: 'sp-3', chapter_id: 'ch-91', title: 'Protocol Omega Continuity', content: 'Verify mature_code_max_chapter = 91 matches the cutoff after publishing.', updated_at: 'Dec 11, 2026' },
    'ch-89': { id: 'sp-4', chapter_id: 'ch-89', title: 'NSFW Warning Tagging', content: 'Ensure Blood & Ivory keeps NSFW flag enabled for RLS gating.', updated_at: 'Dec 09, 2026' },
    'ch-83': { id: 'sp-5', chapter_id: 'ch-83', title: 'Breeding Ward Map Notes', content: 'Sector 4 connects directly to the Cryo elevator shaft.', updated_at: 'Dec 04, 2026' }
  };

  // 20 writer_context_blocks: writing_style(6), chapter_summary(5), scratchpad(4), long_summary(3), outline(2)
  const INITIAL_CONTEXT_BLOCKS = [
    { id: 'cb-1', block_type: 'writing_style', title: 'Close Third-Person Rebecca POV', content: 'Maintain tight sensory grounding: cold concrete, antiseptic smell, mechanical weapon clicks, tactical medical awareness.', sort_order: 1 },
    { id: 'cb-2', block_type: 'writing_style', title: 'Bio-Telemetry System Box Voice', content: 'Keep [SYSTEM] and [BIO-TELEMETRY] boxes terse, clinical, uppercase telemetry with exact percentages and BPM.', sort_order: 2 },
    { id: 'cb-3', block_type: 'writing_style', title: 'Survival Horror Pacing', content: 'Alternate quiet resource-scavenging tension with sudden claustrophobic bursts of violence.', sort_order: 3 },
    { id: 'cb-4', block_type: 'writing_style', title: 'Dialogue Restraint', content: 'Characters speak in clipped tactical shorthand under fire; save longer exchanges for safe rooms.', sort_order: 4 },
    { id: 'cb-5', block_type: 'writing_style', title: 'NSFW Tone & Consent Framing', content: 'Dark, visceral, high-stakes thriller tone without breaking character voice.', sort_order: 5 },
    { id: 'cb-6', block_type: 'writing_style', title: 'Scene Break Rhythm', content: 'Use standalone -- scene breaks for hard location/time cuts inside NEST or Arklay.', sort_order: 6 },

    { id: 'cb-7', block_type: 'chapter_summary', title: 'Ch. 91 — Protocol Omega', content: 'Rebecca triggers the Sector 4 lockdown and escapes the Tyrant limiter breach with the Meridian drive.', sort_order: 1, status: 'accepted', range: 'Ch. 91' },
    { id: 'cb-8', block_type: 'chapter_summary', title: 'Ch. 90 — The Last Antidote', content: 'Synthesizes the T-strain stabilizer in Lab B while Lickers breach the ceiling vents.', sort_order: 2, status: 'accepted', range: 'Ch. 90' },
    { id: 'cb-9', block_type: 'chapter_summary', title: 'Ch. 89 — Blood & Ivory', content: 'Confrontation in the observation corridor; NSFW containment breach sequence.', sort_order: 3, status: 'accepted', range: 'Ch. 89' },
    { id: 'cb-10', block_type: 'chapter_summary', title: 'Ch. 88 — Containment Failure', content: 'Red Queen override fails; emergency shutters trap Rebecca with two Pale Heads.', sort_order: 4, status: 'draft', range: 'Ch. 88' },
    { id: 'cb-11', block_type: 'chapter_summary', title: 'Ch. 87 — Sealed Elevator', content: 'Power rerouted from auxiliary generator to unlock Sub-Level Zero.', sort_order: 5, status: 'archived', range: 'Ch. 87' },

    { id: 'cb-12', block_type: 'scratchpad', title: 'T-Strain Mutation Rules', content: 'Hosts retain baseline tactical reflexes for 48 hours before pheromone overdrive.', sort_order: 1 },
    { id: 'cb-13', block_type: 'scratchpad', title: 'Rebecca Inventory (Ch. 92)', content: '12-gauge (3 acid, 4 buckshot), Samurai Edge (9 rounds), 1 green herb, Meridian drive.', sort_order: 2 },
    { id: 'cb-14', block_type: 'scratchpad', title: 'Umbrella Handler Codename', content: 'Handler "Vesper" only communicates via encrypted pager codes.', sort_order: 3 },
    { id: 'cb-15', block_type: 'scratchpad', title: 'Safe Room Motif', content: 'Warm tungsten bulb + typewriter hum + faint ozone.', sort_order: 4 },

    { id: 'cb-16', block_type: 'long_summary', title: 'Arc 3: Black Site Meridian (Ch. 71–91)', content: 'Following the Arklay extraction, Rebecca is routed to Black Site Meridian where Umbrella’s breeding directive escalates into full containment collapse.', sort_order: 1, status: 'accepted', range: 'Ch. 71–91' },
    { id: 'cb-17', block_type: 'long_summary', title: 'Arc 2: Raccoon Precinct & NEST (Ch. 36–70)', content: 'Rebecca navigates the besieged RPD and descends into NEST to recover Birkin’s early antiviral notes.', sort_order: 2, status: 'accepted', range: 'Ch. 36–70' },
    { id: 'cb-18', block_type: 'long_summary', title: 'Arc 1: Arklay Outbreak (Ch. 1–35)', content: 'Bravo Team’s crash landing, separation in the mansion sub-levels, and Rebecca’s first exposure to the Breeding Protocol.', sort_order: 3, status: 'archived', range: 'Ch. 1–35' },

    { id: 'cb-19', block_type: 'outline', title: 'Ch. 92–95 Extraction & Cryo Arc', content: '92: Heliport debrief -> 93: Deep Vault discovery -> 94: Handler confrontation -> 95: Meridian detonation.', sort_order: 1 },
    { id: 'cb-20', block_type: 'outline', title: 'Series Endgame Milestones', content: 'Expose Umbrella’s executive board, neutralize T-Strain vector, preserve Rebecca’s survival.', sort_order: 2 }
  ];

  // 2 writer_context_presets (12 items total)
  const INITIAL_PRESETS = [
    { id: 'pr-1', name: 'Active Chapter Drafting (7 items)', itemIds: ['cb-1', 'cb-2', 'cb-3', 'cb-7', 'cb-8', 'cb-13', 'cb-19'] },
    { id: 'pr-2', name: 'Arc Continuity & Tone (5 items)', itemIds: ['cb-4', 'cb-5', 'cb-12', 'cb-16', 'cb-20'] }
  ];

  const INITIAL_AI_THREADS = [
    {
      id: 'th-1',
      title: 'Ch. 93 Vault Tension & Pacing',
      model: 'google/gemma-4-31b-it',
      temp: 0.7,
      maxTokens: 2048,
      messages: [
        { role: 'user', text: 'Give me 3 claustrophobic sensory beats for Rebecca entering the Deep Cryo Vault with only 3 acid rounds left.' },
        { role: 'assistant', text: '1. Frost rime cracking off the keypad numbers as her thumb hovers over the override.\n2. The low hum of liquid nitrogen masking the wet scrape of something moving behind the frosted observation glass.\n3. Checking the shotgun breach by feel alone—three brass rims in the dark, one chambered.' }
      ]
    },
    {
      id: 'th-2',
      title: 'Protocol Omega System Box Wording',
      model: 'anthropic/claude-3.7-sonnet',
      temp: 0.5,
      maxTokens: 1536,
      messages: [
        { role: 'user', text: 'Tighten the crimson warning box text for Ch. 91.' },
        { role: 'assistant', text: '[WARNING: BREEDING PROTOCOL ACTIVE — CONTAINMENT SEAL COMPROMISED · OVERRIDE CODE 91 REQUIRED]' }
      ]
    }
  ];

  // 3 access_keys
  const INITIAL_ACCESS_KEYS = [
    { id: 'ak-1', prefix: 'XK92', label: 'Webnovel Ch.91 Pass', campaign: 'Webnovel Mature', tier_id: 't-pass', max_uses: 50, uses: 18, status: 'active', created_at: 'Dec 11, 2026' },
    { id: 'ak-2', prefix: 'RE88', label: 'Patreon Holiday Bonus', campaign: 'Dec Promo', tier_id: 't-nemesis', max_uses: 25, uses: 9, status: 'active', created_at: 'Dec 05, 2026' },
    { id: 'ak-3', prefix: 'NV40', label: 'Legacy Launch Key', campaign: 'Archive Launch', tier_id: 't-licker', max_uses: 10, uses: 10, status: 'revoked', created_at: 'Oct 14, 2026' }
  ];

  // 2 media_posts (9 items total) + 1 draft post for embed testing
  const INITIAL_MEDIA_POSTS = [
    {
      id: 'mp-1',
      title: 'Rebecca Chambers — Arklay Lab Set',
      story_id: STORY.id,
      caption: 'Author Note: High-res character renders from Sub-Level Three & Medbay. Notice the S.T.A.R.S. bio-telemetry bracelet on her left wrist—that detail carries straight into Chapter 92.',
      required_tier_id: 't-nemesis',
      is_published: true,
      updated_at: 'Dec 12, 2026',
      likes: 24,
      userLiked: false,
      comments: [
        { id: 'mpc-1', author: 'Leon Kennedy', text: 'The lighting in the Sector 4 Corridor frame nails the Arklay mood.', created_at: '3h ago' },
        { id: 'mpc-2', author: 'Jill Valentine', text: 'Love having the renders right under the chapter instead of hunting the gallery!', created_at: '1d ago' }
      ],
      items: [
        { id: 'mpi-1', label: 'Medbay Flashlight', kind: 'image', nsfw: false, paid: false, ratio: '3:4', tint: '#1b2638' },
        { id: 'mpi-2', label: 'Sector 4 Corridor', kind: 'image', nsfw: false, paid: true, ratio: '16:9', tint: '#261f2c' },
        { id: 'mpi-3', label: 'Bio-Hazard Suit', kind: 'image', nsfw: true, paid: true, ratio: '3:4', tint: '#331b22' },
        { id: 'mpi-4', label: 'Lab Terminal Variant', kind: 'image', nsfw: true, paid: true, ratio: '4:5', tint: '#2c221b' },
        { id: 'mpi-5', label: 'Extraction Loop', kind: 'video', nsfw: false, paid: true, ratio: '16:9', tint: '#182b27' }
      ]
    },
    {
      id: 'mp-2',
      title: 'Protocol Omega — Teaser Stills',
      story_id: STORY.id,
      caption: 'Author Note: Preview frames for the Ch. 91 lockdown sequence and the Red Queen alert terminal.',
      required_tier_id: 't-re',
      is_published: true,
      updated_at: 'Dec 13, 2026',
      likes: 17,
      userLiked: true,
      comments: [
        { id: 'mpc-3', author: 'Ada Wong', text: 'Red Queen Alert frame looks super sharp.', created_at: '5h ago' }
      ],
      items: [
        { id: 'mpi-6', label: 'Cryo Pod 01', kind: 'image', nsfw: false, paid: false, ratio: '4:5', tint: '#1a2433' },
        { id: 'mpi-7', label: 'Containment Glass', kind: 'image', nsfw: true, paid: true, ratio: '3:4', tint: '#341c24' },
        { id: 'mpi-8', label: 'Red Queen Alert', kind: 'image', nsfw: false, paid: true, ratio: '16:9', tint: '#2f1a1a' },
        { id: 'mpi-9', label: 'Heliport Dawn', kind: 'image', nsfw: false, paid: false, ratio: '16:9', tint: '#29241b' }
      ]
    },
    {
      id: 'mp-3',
      title: 'Deep Vault Stasis Concepts (Draft)',
      story_id: STORY.id,
      caption: 'Early lighting tests for Ch. 93 stasis pods. Not published yet.',
      required_tier_id: 't-re',
      is_published: false,
      updated_at: 'Dec 18, 2026',
      likes: 0,
      userLiked: false,
      comments: [],
      items: [
        { id: 'mpi-10', label: 'Stasis Pod Draft', kind: 'image', nsfw: false, paid: true, ratio: '16:9', tint: '#1f262e' }
      ]
    }
  ];

  // 63 character_gallery_images under Rebecca Chambers
  const GALLERY_TAGS = ['Rebecca Chambers', 'S.T.A.R.S.', 'Arklay', 'NEST', 'NSFW', 'R18', 'Portrait', 'Lab'];
  const INITIAL_GALLERY = Array.from({ length: 63 }, (_, i) => {
    const idx = i + 1;
    const isNsfw = idx % 3 === 0;
    const isPublished = idx <= 56;
    return {
      id: `gal-${idx}`,
      character: 'Rebecca Chambers',
      caption: `Rebecca Chambers — Study #${String(idx).padStart(2, '0')}`,
      tags: isNsfw ? ['Rebecca Chambers', 'NEST', 'NSFW'] : ['Rebecca Chambers', 'S.T.A.R.S.', 'Arklay'],
      is_published: isPublished,
      is_nsfw: isNsfw
    };
  });

  // Sample realistic reader profiles (representing 795 total profiles, 813 entitlements, 623 connections: 602 patreon, 21 boosty_discord)
  const INITIAL_READERS = [
    {
      id: '8a1f02b4-11c2-4e9a-9f12-001001001001',
      username: 'leon_s_kennedy',
      display_name: 'Leon Kennedy',
      tier_id: 't-re',
      provider: 'patreon',
      provider_status: 'active_patron',
      entitlements: [{ id: 'ent-1', tier_id: 't-re', source: 'patreon', status: 'active', valid_until: 'Jan 13, 2027' }],
      redemptions: [],
      audit: [
        { ts: 'Dec 13, 14:20', msg: 'Patreon webhook synced Resident Evil (rank 40)' },
        { ts: 'Nov 13, 14:18', msg: 'Patreon renewal verified · req_8821a' }
      ]
    },
    {
      id: '8a1f02b4-11c2-4e9a-9f12-002002002002',
      username: 'jill_valentine98',
      display_name: 'Jill Valentine',
      tier_id: 't-nemesis',
      provider: 'patreon',
      provider_status: 'active_patron',
      entitlements: [{ id: 'ent-2', tier_id: 't-nemesis', source: 'patreon', status: 'active', valid_until: 'Jan 09, 2027' }],
      redemptions: [{ code_prefix: 'XK92', redeemed_at: 'Dec 11, 2026' }],
      audit: [
        { ts: 'Dec 11, 21:05', msg: 'Redeemed Webnovel Ch.91 Pass (XK92)' },
        { ts: 'Dec 09, 08:11', msg: 'Patreon synced Resident Nemesis (rank 30)' }
      ]
    },
    {
      id: '8a1f02b4-11c2-4e9a-9f12-003003003003',
      username: 'ada_wong_rc',
      display_name: 'Ada Wong',
      tier_id: 't-tyrant',
      provider: 'boosty_discord',
      provider_status: 'active_role',
      entitlements: [{ id: 'ent-3', tier_id: 't-tyrant', source: 'boosty_discord', status: 'active', valid_until: 'Jan 04, 2027' }],
      redemptions: [],
      audit: [
        { ts: 'Dec 04, 19:40', msg: 'Boosty Discord role 1192041182003 verified -> Resident Tyrant' }
      ]
    },
    {
      id: '8a1f02b4-11c2-4e9a-9f12-004004004004',
      username: 'claire_redfield',
      display_name: 'Claire Redfield',
      tier_id: 't-licker',
      provider: 'patreon',
      provider_status: 'declined_patron',
      entitlements: [{ id: 'ent-4', tier_id: 't-licker', source: 'manual', status: 'active', valid_until: 'Dec 28, 2026' }],
      redemptions: [{ code_prefix: 'RE88', redeemed_at: 'Dec 06, 2026' }],
      audit: [
        { ts: 'Dec 08, 10:02', msg: 'Patreon payment declined; manual grace grant active until Dec 28' }
      ]
    },
    {
      id: '8a1f02b4-11c2-4e9a-9f12-005005005005',
      username: 'barry_burton',
      display_name: 'Barry Burton',
      tier_id: 't-free',
      provider: 'none',
      provider_status: 'none',
      entitlements: [],
      redemptions: [],
      audit: [
        { ts: 'Dec 01, 16:45', msg: 'Profile created via Google sign-in' }
      ]
    }
  ];

  // 71 comments (seeded representative list + total count 71) & 1,060 reactions
  const INITIAL_COMMENTS = [
    { id: 'cm-1', reader_id: INITIAL_READERS[0].id, reader_name: 'Leon Kennedy', chapter_num: 91, text: 'That crimson Breeding Protocol box at the end hit hard. Cannot wait for Ch. 92!', created_at: '2h ago' },
    { id: 'cm-2', reader_id: INITIAL_READERS[1].id, reader_name: 'Jill Valentine', chapter_num: 91, text: 'Rebecca’s tactical discipline in Sub-Level Three feels straight out of Zero.', created_at: '5h ago' },
    { id: 'cm-3', reader_id: INITIAL_READERS[2].id, reader_name: 'Ada Wong', chapter_num: 90, text: 'The pacing in Lab B while the vents were tearing open was intense.', created_at: '1d ago' },
    { id: 'cm-4', reader_id: INITIAL_READERS[3].id, reader_name: 'Claire Redfield', chapter_num: 89, text: 'Loved the atmosphere in the observation corridor.', created_at: '2d ago' }
  ];

  // ------------------------------------------------------------------------
  // 3. STATE
  // ------------------------------------------------------------------------
  const State = {
    mode: 'writer', // 'writer' | 'admin'
    route: 'writer/chapters',
    railExpanded: false,
    focusMode: false,
    saveUncertain: false,

    // Chapters workspace
    chapters: INITIAL_CHAPTERS,
    chapterFilter: 'all', // 'all' | 'published' | 'drafts' | 'nsfw'
    chapterSearch: '',
    chapterSort: 'ch-desc',
    selectedChapterIds: new Set(),
    accessInspectorOpen: false,
    openTierPopoverChapterId: null,
    chapterSortPopoverOpen: false,
    bulkTierPopoverOpen: false,
    confirmDeleteChapterId: null,

    // Editor workspace
    openTabIds: ['ch-93', 'ch-91'],
    activeChapterId: 'ch-91',
    editorSaveState: 'saved', // 'saved' | 'dirty' | 'uncertain'
    editorInspector: null, // null | 'settings' | 'notes'
    systemBoxRender: true,
    exportPopoverOpen: false,
    mediaEmbedPickerOpen: false,
    mediaEmbedInsertPos: 'end', // 'start' | 'cursor' | 'end'
    mediaEmbedSearch: '',
    mediaEmbedActiveSlide: {}, // postId -> itemIdx
    mediaEmbedCommentPostId: null,
    confirmUnpublish: false,
    scratchpads: INITIAL_SCRATCHPADS,

    // Context workspace
    contextBlocks: INITIAL_CONTEXT_BLOCKS,
    presets: INITIAL_PRESETS,
    activePresetId: 'pr-1',
    contextMode: 'simple', // 'simple' | 'advanced'
    contextCategory: 'writing_style',
    contextSearch: '',
    selectedContextIds: new Set(['cb-1', 'cb-2', 'cb-3', 'cb-7', 'cb-8', 'cb-13', 'cb-19', 'ch-91', 'ch-90', 'ch-89']),
    contextRightTab: 'preview', // 'preview' | 'order' | 'edit'
    editingBlockId: 'cb-1',
    tokenBudget: 32000,
    presetPopoverOpen: false,
    copyPromptPopoverOpen: false,

    // Media workspace
    mediaPosts: INITIAL_MEDIA_POSTS,
    mediaFilter: 'all',
    mediaDensity: 'medium',
    activeMediaPostId: null,
    mediaPreviewAs: 'author',
    selectedMediaItemIds: new Set(),

    // AI Chat workspace
    aiThreads: INITIAL_AI_THREADS,
    activeThreadId: 'th-1',
    aiStreaming: false,
    aiSettingsPopoverOpen: false,

    // Summaries workspace
    summaryMode: 'short', // 'short' | 'long'
    activeSummaryId: 'cb-7',
    summaryStartCh: 88,
    summaryEndCh: 91,
    summaryGenerating: false,

    // Misc tools
    testAccountTier: 'resident-tyrant',
    censorPreset: 'lvl 1',
    censorRules: [
      { word: 'breed', replacement: 'b***d', preset: 'lvl 1' },
      { word: 'specimen', replacement: 's******n', preset: 'lvl 2' }
    ],

    // Admin workspace
    story: STORY,
    tiers: TIERS,
    accessKeys: INITIAL_ACCESS_KEYS,
    readers: INITIAL_READERS,
    readerSearch: '',
    readerProviderFilter: 'all', // 'all' | 'patreon' | 'boosty_discord' | 'none'
    activeReaderId: null,
    adminAccessTab: 'rolling', // 'rolling' | 'tiers' | 'keys'
    rollingEnabled: true,
    rollingWindows: { 't-re': 40, 't-nemesis': 30, 't-tyrant': 20, 't-licker': 10 },
    adminGalleryTab: 'gallery', // 'gallery' | 'characters' | 'wallpapers'
    galleryFilter: 'published', // 'published' | 'hidden'
    galleryItems: INITIAL_GALLERY,
    gallerySearch: '',
    characterProfile: {
      name: 'Rebecca Chambers',
      role_title: 'S.T.A.R.S. Bravo Team Medic',
      biography: 'Youngest member of S.T.A.R.S. Bravo Team; chemistry prodigy and field medic trapped inside Umbrella’s Arklay and Meridian containment zones.',
      profile_image_url: 'characters/rebecca-chambers-portrait.webp'
    },
    wallpapers: [
      { id: 'wp-1', label: 'Arklay Sub-Level Three', url: 'backgrounds/arklay-lab-bg.webp', activeAdminBg: true }
    ],
    comments: INITIAL_COMMENTS,
    communityChapterFilter: 'all',
    totalCommentsCount: 71,
    totalReactionsCount: 1060,
    confirmDeleteCommentId: null,
    readerBehavior: {
      enableReaderGuides: true,
      globalExternalUrl: 'https://patreon.com/evilarchives',
      providerNote: 'Patreon & Boosty sync runs automatically every 15 minutes.'
    },
    authorProfile: {
      display_name: 'EvilArchives',
      bio: 'Serial survival horror & dark sci-fi author.',
      avatar_url: 'author/ea-avatar.webp'
    },
    siteSettingsJson: JSON.stringify({
      reader_behavior: { enableReaderGuides: true, globalExternalUrl: 'https://patreon.com/evilarchives' }
    }, null, 2),

    // Dossier / utility drawer
    dossierMode: null, // null | 'reader' | 'test-account' | 'censor'
    grantTierPopoverOpen: false,
    selectedGrantTierId: 't-re'
  };

  // ------------------------------------------------------------------------
  // 4. HELPERS
  // ------------------------------------------------------------------------
  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  function getTier(id) {
    return State.tiers.find(t => t.id === id) || State.tiers[State.tiers.length - 1];
  }

  function initialsOf(name) {
    const parts = String(name || '?').trim().split(/\s+/);
    return parts.slice(0, 2).map(p => p[0] || '').join('').toUpperCase() || '?';
  }

  function mobileModeBtn() {
    return `<button type="button" class="btn ghost sm header-mobile-mode" data-action="switch-mode-mobile">${State.mode === 'writer' ? 'Admin' : 'Writer'}</button>`;
  }

  let toastTimer = null;
  function toast(msg, isError = false) {
    const el = $('#studio-notice');
    if (!el) return;
    el.textContent = msg;
    el.dataset.error = isError ? 'true' : 'false';
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
  }

  function formatTokens(chars) {
    return Math.ceil((chars || 0) / 4);
  }

  function stripHtml(html) {
    return String(html || '')
      .replace(/<div[^>]*class=["'][^"']*chapter-media-embed[^"']*["'][^>]*>[\s\S]*?<\/div>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function applyCensorship(text) {
    if (State.censorPreset === 'None') return text;
    let out = text;
    State.censorRules.forEach(r => {
      if (r.preset === State.censorPreset || State.censorPreset === 'lvl 2') {
        const re = new RegExp(`\\b${r.word}\\b`, 'gi');
        out = out.replace(re, r.replacement);
      }
    });
    return out;
  }

  // ------------------------------------------------------------------------
  // 5. NAVIGATION & SHELL RENDERING
  // ------------------------------------------------------------------------
  const WRITER_NAV = [
    { id: 'writer/chapters', label: 'Chapters', icon: ICONS.chapters },
    { id: 'writer/editor', label: 'Editor', icon: ICONS.editor },
    { id: 'writer/context', label: 'Context', icon: ICONS.context },
    { id: 'writer/media', label: 'Media', icon: ICONS.media },
    { id: 'writer/ai', label: 'AI Chat', icon: ICONS.ai },
    { id: 'writer/summaries', label: 'Summaries', icon: ICONS.summaries }
  ];

  const ADMIN_NAV = [
    { id: 'admin/readers', label: 'Readers', icon: ICONS.readers },
    { id: 'admin/access', label: 'Access & Rolling', icon: ICONS.access },
    { id: 'admin/stories', label: 'Stories', icon: ICONS.stories },
    { id: 'admin/gallery', label: 'Gallery & Cast', icon: ICONS.gallery },
    { id: 'admin/community', label: 'Community', icon: ICONS.community },
    { id: 'admin/settings', label: 'Settings', icon: ICONS.settings }
  ];

  function parseHash() {
    const raw = (location.hash || '#/writer/chapters').replace(/^#\/?/, '');
    if (raw === 'media') return 'writer/media';
    const allIds = [...WRITER_NAV, ...ADMIN_NAV].map(n => n.id);
    if (allIds.includes(raw)) return raw;
    return 'writer/chapters';
  }

  function navigate(route) {
    State.route = route;
    State.mode = route.startsWith('admin/') ? 'admin' : 'writer';
    State.dossierMode = null;
    State.activeReaderId = null;
    State.openTierPopoverChapterId = null;
    State.bulkTierPopoverOpen = false;
    State.exportPopoverOpen = false;
    State.presetPopoverOpen = false;
    State.copyPromptPopoverOpen = false;
    State.chapterSortPopoverOpen = false;
    State.grantTierPopoverOpen = false;
    State.mediaEmbedPickerOpen = false;
    const targetHash = `#/${route}`;
    if (location.hash !== targetHash) {
      history.replaceState(null, '', targetHash);
    }
    renderAll();
  }

  function renderRail() {
    document.body.classList.toggle('rail-expanded', State.railExpanded);
    document.body.classList.toggle('is-focus-mode', State.focusMode && State.route === 'writer/editor');
    document.body.classList.toggle('mode-admin', State.mode === 'admin');
    document.body.classList.toggle('mode-writer', State.mode !== 'admin');

    $('#mode-writer').setAttribute('aria-selected', State.mode === 'writer' ? 'true' : 'false');
    $('#mode-admin').setAttribute('aria-selected', State.mode === 'admin' ? 'true' : 'false');

    const navItems = State.mode === 'writer' ? WRITER_NAV : ADMIN_NAV;
    $('#rail-nav').innerHTML = navItems.map(item => `
      <button type="button" class="studio-rail-link" data-route="${item.id}" data-tip="${item.label}" aria-current="${State.route === item.id ? 'page' : 'false'}">
        ${item.icon}
        <span class="rail-label">${item.label}</span>
      </button>
    `).join('');

    $('#rail-bottom').innerHTML = `
      <div class="studio-rail-sep"></div>
      <button type="button" class="studio-rail-link" data-action="open-test-account" data-tip="Test Account (${esc(State.testAccountTier)})">
        ${ICONS.userCheck}
        <span class="rail-label">Test Account</span>
      </button>
      <button type="button" class="studio-rail-link" data-action="open-censor" data-tip="Censorship (${esc(State.censorPreset)})">
        ${ICONS.shield}
        <span class="rail-label">Censorship</span>
      </button>
      <button type="button" class="studio-rail-link" data-action="toggle-sysbox-pref" data-tip="System-box: ${State.systemBoxRender ? 'Rendered' : 'Source'}">
        ${ICONS.eye}
        <span class="rail-label">Sys-Box ${State.systemBoxRender ? 'On' : 'Off'}</span>
      </button>
      <a class="studio-rail-link" href="../../../index.html" target="_blank" rel="noopener" data-tip="Live Reader">
        ${ICONS.external}
        <span class="rail-label">Live Reader</span>
      </a>
      <button type="button" class="studio-rail-link" data-action="toggle-rail" data-tip="${State.railExpanded ? 'Collapse rail' : 'Expand rail'}">
        ${ICONS.collapse}
        <span class="rail-label">Collapse rail</span>
      </button>
    `;
  }

  function renderUncertainBanner() {
    const el = $('#uncertain-banner');
    if (!State.saveUncertain) {
      el.hidden = true;
      return;
    }
    el.hidden = false;
    el.innerHTML = `
      <span><strong>Save unconfirmed — verify first.</strong> A 30s mutation timed out. Copy your buffer before reloading; writes are locked.</span>
      <button type="button" class="btn sm ghost" data-action="clear-uncertain">Clear lock (Demo)</button>
    `;
  }

  // ------------------------------------------------------------------------
  // 6. WRITER VIEWS
  // ------------------------------------------------------------------------

  // --- 6.1 Chapters (#/writer/chapters) ---
  function getFilteredChapters() {
    const q = State.chapterSearch.trim().toLowerCase();
    let list = State.chapters.filter(ch => {
      if (State.chapterFilter === 'published' && !ch.is_published) return false;
      if (State.chapterFilter === 'drafts' && ch.is_published) return false;
      if (State.chapterFilter === 'nsfw' && !ch.is_nsfw) return false;
      if (q && !String(ch.number).includes(q) && !ch.title.toLowerCase().includes(q)) return false;
      return true;
    });
    list = [...list];
    if (State.chapterSort === 'ch-desc') list.sort((a, b) => b.number - a.number);
    if (State.chapterSort === 'ch-asc') list.sort((a, b) => a.number - b.number);
    if (State.chapterSort === 'words-desc') list.sort((a, b) => b.words - a.words);
    return list;
  }

  function renderChaptersView() {
    const pubCount = State.chapters.filter(c => c.is_published).length;
    const nsfwCount = State.chapters.filter(c => c.is_published && c.is_nsfw).length;
    const filtered = getFilteredChapters();

    $('#studio-header').innerHTML = `
      <div class="studio-heading">
        <h1>Chapters</h1>
        <span class="header-meta-inline">${pubCount} · ${nsfwCount} NSFW</span>
      </div>
      <div class="studio-actions">
        ${mobileModeBtn()}
        <button type="button" class="btn ghost" id="toggle-access-inspector" aria-expanded="${State.accessInspectorOpen}" data-action="toggle-access-inspector">Access &amp; publishing</button>
        <button type="button" class="btn story" data-action="new-chapter">+ New chapter</button>
      </div>
    `;

    const renderChapterRow = (ch) => {
      const tier = getTier(ch.required_tier_id);
      const hasNote = Boolean(State.scratchpads[ch.id]);
      const isSelected = State.selectedChapterIds.has(ch.id);
      const isPopoverOpen = State.openTierPopoverChapterId === ch.id;
      const isDeleting = State.confirmDeleteChapterId === ch.id;

      return `
        <tr class="${isSelected ? 'is-selected' : ''} ${!ch.is_published ? 'is-draft-row' : ''}">
          <td>
            <input type="checkbox" aria-label="Select Chapter ${ch.number}" data-action="toggle-ch-select" data-id="${ch.id}" ${isSelected ? 'checked' : ''} />
          </td>
          <td class="col-num">${ch.number}</td>
          <td>
            <div class="ch-title-cell">
              <button type="button" class="ch-title-link" data-action="open-ch-editor" data-id="${ch.id}">${esc(ch.title)}</button>
              ${hasNote ? `<span class="note-indicator" title="Has chapter note">Note</span>` : ''}
            </div>
            <div class="mobile-row-meta">
              <span class="status-pill" data-live="${ch.is_published}" data-status="${ch.is_published ? 'live' : 'draft'}">${ch.is_published ? 'Live' : 'Draft'}</span>
              <span class="tier-badge-btn" data-tier="${esc(tier.slug)}"><span class="tier-dot" aria-hidden="true"></span>${esc(tier.name)}</span>
              ${ch.is_nsfw ? '<span class="nsfw-toggle-pill" aria-pressed="true">NSFW</span>' : ''}
              <span class="mobile-row-actions">
                <button type="button" class="icon-btn" title="Copy access link" data-action="copy-ch-link" data-id="${ch.id}">${ICONS.copy}</button>
                <button type="button" class="icon-btn" title="${hasNote ? 'Edit note' : 'Add note'}" data-action="open-ch-note" data-id="${ch.id}">${ICONS.note}</button>
                <button type="button" class="icon-btn danger" title="Delete chapter" data-action="ask-delete-ch" data-id="${ch.id}">${ICONS.trash}</button>
              </span>
            </div>
          </td>
          <td>
            <span class="status-pill" data-live="${ch.is_published}" data-status="${ch.is_published ? 'live' : 'draft'}">${ch.is_published ? 'Live' : 'Draft'}</span>
          </td>
          <td>
            <div class="studio-popover-wrap">
              <button type="button" class="tier-badge-btn" data-tier="${esc(tier.slug)}" data-action="toggle-row-tier-pop" data-id="${ch.id}">
                <span class="tier-dot" aria-hidden="true"></span>${esc(tier.name)} ▾
              </button>
              <div class="studio-popover is-down align-left ${isPopoverOpen ? 'is-open' : ''}" ${isPopoverOpen ? '' : 'hidden'}>
                ${CHAPTER_TIER_OPTIONS.map(t => `
                  <button type="button" data-action="set-row-tier" data-id="${ch.id}" data-tier="${t.id}">${esc(t.name)} (${t.rank})</button>
                `).join('')}
              </div>
            </div>
          </td>
          <td>
            <button type="button" class="nsfw-toggle-pill" aria-pressed="${ch.is_nsfw}" data-action="toggle-row-nsfw" data-id="${ch.id}">
              ${ch.is_nsfw ? 'NSFW' : 'Safe'}
            </button>
          </td>
          <td class="col-num col-right">${ch.words.toLocaleString()}</td>
          <td class="col-date col-right">${esc(ch.updated_at)}</td>
          <td>
            <div class="row-hover-actions">
              <button type="button" class="icon-btn" title="Copy access link" data-action="copy-ch-link" data-id="${ch.id}">${ICONS.copy}</button>
              <button type="button" class="icon-btn" title="${hasNote ? 'Edit note' : 'Add note'}" data-action="open-ch-note" data-id="${ch.id}">${ICONS.note}</button>
              ${isDeleting
                ? `<button type="button" class="btn sm danger-ghost" data-action="confirm-delete-ch" data-id="${ch.id}">Confirm</button>`
                : `<button type="button" class="icon-btn danger" title="Delete chapter" data-action="ask-delete-ch" data-id="${ch.id}">${ICONS.trash}</button>`}
            </div>
          </td>
        </tr>
      `;
    };

    let rowsHtml = '';
    if (State.chapterFilter === 'all' && !State.chapterSearch.trim()) {
      const drafts = filtered.filter(c => !c.is_published);
      const live = filtered.filter(c => c.is_published);
      if (drafts.length) {
        rowsHtml += `<tr class="group-divider-row"><td colspan="9">Active Drafts · ${drafts.length}</td></tr>`;
        rowsHtml += drafts.map(renderChapterRow).join('');
      }
      if (live.length) {
        rowsHtml += `<tr class="group-divider-row"><td colspan="9">Live Archive · ${live.length}</td></tr>`;
        rowsHtml += live.map(renderChapterRow).join('');
      }
    } else {
      rowsHtml = filtered.map(renderChapterRow).join('');
    }

    const inspectorHtml = State.accessInspectorOpen ? `
      <aside class="docked-inspector" aria-label="Access and publishing">
        <div class="inspector-head">
          <h2>Access &amp; publishing</h2>
          <button type="button" class="btn sm ghost" data-action="toggle-access-inspector">Close</button>
        </div>

        <div class="inspector-section">
          <h3>Webnovel Cutoff</h3>
          <span class="studio-muted" style="font-size:11.5px;margin-top:-6px;">${esc(State.story.title)}</span>
          <div class="stepper-row">
            <button type="button" class="btn sm ghost" data-action="cutoff-step" data-delta="-1">−</button>
            <input type="number" class="studio-input" id="cutoff-input" value="${State.story.mature_code_max_chapter}" />
            <button type="button" class="btn sm ghost" data-action="cutoff-step" data-delta="1">+</button>
            <button type="button" class="btn sm gold" data-action="save-cutoff">Save</button>
          </div>
          <p class="studio-muted" style="margin:0;font-size:11.5px;">Chapters above ${State.story.mature_code_max_chapter} require a paid tier or active Mature Access Pass.</p>
        </div>

        <div class="inspector-section">
          <h3>Bulk NSFW</h3>
          <div style="display:flex;gap:8px;">
            <button type="button" class="btn sm ghost" data-action="bulk-nsfw" data-val="true">Mark selected</button>
            <button type="button" class="btn sm ghost" data-action="bulk-nsfw" data-val="false">Clear NSFW</button>
          </div>
        </div>

        <div class="inspector-section">
          <h3>Lifetime codes · All stories</h3>
          <div style="display:flex;gap:8px;align-items:end;">
            <label class="field-label" style="width:84px;">
              Max uses
              <input type="number" class="studio-input" id="new-key-uses" value="1" min="1" />
            </label>
            <button type="button" class="btn sm gold" style="flex:1;" data-action="generate-lifetime-code">Generate code</button>
          </div>
          <div class="clean-list">
            ${State.accessKeys.map(k => `
              <div class="clean-row">
                <div class="dossier-row-main">
                  <strong class="col-num" style="color:var(--text);">${esc(k.prefix)}••••</strong> · ${esc(k.label)}<br />
                  <span class="studio-muted" style="font-size:11px;">${k.uses}/${k.max_uses} uses · ${esc(k.status)}</span>
                </div>
                <button type="button" class="btn sm ghost" data-action="copy-text" data-text="${esc(k.prefix)}-XXXX">Copy</button>
              </div>
            `).join('')}
          </div>
        </div>

        <div class="inspector-section">
          <button type="button" class="btn sm ghost" style="justify-content:space-between;width:100%;" data-action="open-test-account">
            <span style="display:inline-flex;align-items:center;gap:6px;">
              <span class="tier-dot" style="color:var(--brand);"></span>
              Test Account: ${esc(State.testAccountTier)}
            </span>
            <span>→</span>
          </button>
        </div>
      </aside>
    ` : '';

    $('#view-root').innerHTML = `
      <div class="ws-pad">
        <div class="ws-split-inspector ${State.accessInspectorOpen ? 'has-inspector' : ''}">
          <div>
            <div class="filter-bar">
              <div class="filter-bar-left">
                <div class="studio-seg" role="tablist" aria-label="Chapter filter">
                  ${[
                    ['all', 'All'],
                    ['published', 'Published'],
                    ['drafts', 'Drafts'],
                    ['nsfw', 'NSFW']
                  ].map(([val, lbl]) => `
                    <button type="button" class="${State.chapterFilter === val ? 'is-active' : ''}" data-action="set-ch-filter" data-val="${val}">${lbl}</button>
                  `).join('')}
                </div>
              </div>
              <div class="filter-bar-right">
                <div class="search-input-wrap">
                  ${ICONS.search}
                  <input type="search" id="ch-search" placeholder="Search chapter or #..." value="${esc(State.chapterSearch)}" />
                </div>
                <div class="studio-popover-wrap">
                  <button type="button" class="btn sm ghost" data-action="toggle-ch-sort-pop">
                    ${State.chapterSort === 'ch-desc' ? 'Ch. 93 → 1' : State.chapterSort === 'ch-asc' ? 'Ch. 1 → 93' : 'Longest first'} ▾
                  </button>
                  <div class="studio-popover is-down ${State.chapterSortPopoverOpen ? 'is-open' : ''}" ${State.chapterSortPopoverOpen ? '' : 'hidden'}>
                    <button type="button" data-action="set-ch-sort" data-val="ch-desc">Ch. 93 → 1</button>
                    <button type="button" data-action="set-ch-sort" data-val="ch-asc">Ch. 1 → 93</button>
                    <button type="button" data-action="set-ch-sort" data-val="words-desc">Longest first</button>
                  </div>
                </div>
              </div>
            </div>

            <div class="table-shell">
              <table class="studio-table">
                <colgroup>
                  <col style="width:40px;" />
                  <col style="width:56px;" />
                  <col />
                  <col style="width:84px;" />
                  <col style="width:176px;" />
                  <col style="width:76px;" />
                  <col style="width:84px;" />
                  <col style="width:112px;" />
                  <col style="width:108px;" />
                </colgroup>
                <thead>
                  <tr>
                    <th><input type="checkbox" aria-label="Select all visible" data-action="toggle-all-ch" ${filtered.length && filtered.every(c => State.selectedChapterIds.has(c.id)) ? 'checked' : ''} /></th>
                    <th>Ch.</th>
                    <th>Title</th>
                    <th>Status</th>
                    <th>Tier</th>
                    <th>NSFW</th>
                    <th class="col-right">Words</th>
                    <th class="col-right">Updated</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  ${rowsHtml || '<tr><td colspan="9" class="studio-muted" style="text-align:center;padding:32px;">No chapters match this filter.</td></tr>'}
                </tbody>
              </table>
            </div>
          </div>
          ${inspectorHtml}
        </div>
      </div>
    `;

    renderChaptersBulkPill();
  }

  function renderChaptersBulkPill() {
    const bulk = $('#studio-bulk');
    if (State.route !== 'writer/chapters' && State.route !== 'writer/media') {
      bulk.classList.remove('has-selection');
      bulk.innerHTML = '';
      return;
    }
    if (State.route === 'writer/chapters') {
      const count = State.selectedChapterIds.size;
      if (!count) {
        bulk.classList.remove('has-selection');
        bulk.innerHTML = '';
        return;
      }
      bulk.classList.add('has-selection');
      bulk.innerHTML = `
        <span id="selected-count">${count} selected</span>
        <span class="bulk-sep"></span>
        <button type="button" class="btn sm story" data-action="bulk-copy-access">Copy access list</button>
        <button type="button" class="btn sm ghost" data-action="bulk-nsfw" data-val="true">Mark NSFW</button>
        <button type="button" class="btn sm ghost" data-action="bulk-nsfw" data-val="false">Clear NSFW</button>
        <div class="studio-popover-wrap">
          <button type="button" class="btn sm ghost" data-action="toggle-bulk-tier-pop">Set tier ▾</button>
          <div class="studio-popover ${State.bulkTierPopoverOpen ? 'is-open' : ''}" ${State.bulkTierPopoverOpen ? '' : 'hidden'}>
            ${CHAPTER_TIER_OPTIONS.map(t => `
              <button type="button" data-action="bulk-set-tier" data-tier="${t.id}">${esc(t.name)}</button>
            `).join('')}
          </div>
        </div>
        <button type="button" class="btn sm ghost" data-action="clear-ch-selection">Clear</button>
      `;
    }
  }

  // --- 6.2 Editor (#/writer/editor) ---
  function renderEditorView() {
    const ch = State.chapters.find(c => c.id === State.activeChapterId) || State.chapters[0];
    if (!ch) return;
    const note = State.scratchpads[ch.id] || { title: '', content: '', updated_at: 'Not saved yet' };
    const tier = getTier(ch.required_tier_id);

    const saveText = State.saveUncertain
      ? 'Save unconfirmed'
      : State.editorSaveState === 'dirty'
        ? (ch.is_published ? 'Published · Unsaved live edits' : 'Unsaved draft')
        : 'Saved';
    const saveStateAttr = State.saveUncertain ? 'uncertain' : (State.editorSaveState === 'dirty' ? 'dirty' : 'saved');

    $('#studio-header').innerHTML = `
      <div class="studio-heading">
        <button type="button" class="studio-back" data-route="writer/chapters" title="Back to Chapters">${ICONS.back}</button>
        <span class="col-num" style="color:var(--text-soft);font-weight:600;">Ch. ${ch.number}</span>
        <span class="save-pill" data-state="${saveStateAttr}" title="Click to toggle uncertain lock demo" data-action="toggle-uncertain-demo">${saveText}</span>
      </div>
      <div class="studio-actions">
        ${mobileModeBtn()}
        <div class="studio-popover-wrap">
          <button type="button" class="btn ghost sm" data-action="toggle-export-pop">Export ▾</button>
          <div class="studio-popover is-down ${State.exportPopoverOpen ? 'is-open' : ''}" ${State.exportPopoverOpen ? '' : 'hidden'} style="min-width:225px;">
            <button type="button" data-action="export-format" data-fmt="md">Copy as Markdown (${esc(State.censorPreset)})</button>
            <button type="button" data-action="export-format" data-fmt="plain">Copy as Plain Text</button>
            <button type="button" data-action="export-format" data-fmt="rich">Copy as Rich Text</button>
            <div class="ctx-sep"></div>
            <button type="button" data-action="cycle-censor-preset">Censor preset: ${esc(State.censorPreset)}</button>
            <button type="button" data-action="open-censor">Manage Dictionary…</button>
          </div>
        </div>
        <button type="button" class="btn ghost sm" aria-expanded="${State.editorInspector === 'notes'}" data-action="toggle-ed-inspector" data-panel="notes">Notes</button>
        <button type="button" class="btn ghost sm" id="toggle-settings" aria-expanded="${State.editorInspector === 'settings'}" data-action="toggle-ed-inspector" data-panel="settings">Settings</button>
        <button type="button" class="btn story sm" data-action="save-editor-primary" title="${ch.is_published ? 'Updates the live published chapter immediately' : 'Publish this chapter to the live archive'}">
          ${ch.is_published ? 'Save live changes' : 'Publish'}
        </button>
      </div>
    `;

    const tabsHtml = State.openTabIds.map(id => {
      const tabCh = State.chapters.find(c => c.id === id);
      if (!tabCh) return '';
      const active = tabCh.id === ch.id;
      return `
        <div class="editor-tab ${active ? 'is-active' : ''}">
          ${active ? '<span class="editor-tab-dot" aria-hidden="true"></span>' : ''}
          <button type="button" class="editor-tab-label" data-action="switch-ed-tab" data-id="${tabCh.id}" title="#${tabCh.number} ${esc(tabCh.title)}">
            #${tabCh.number} ${esc(tabCh.title)}
          </button>
          <button type="button" class="editor-tab-close" aria-label="Close tab" data-action="close-ed-tab" data-id="${tabCh.id}">×</button>
        </div>
      `;
    }).join('');

    const inspectorSwitchHtml = `
      <div class="studio-seg compact">
        <button type="button" class="${State.editorInspector === 'notes' ? 'is-active' : ''}" data-action="toggle-ed-inspector" data-panel="notes">Notes</button>
        <button type="button" class="${State.editorInspector === 'settings' ? 'is-active' : ''}" data-action="toggle-ed-inspector" data-panel="settings">Settings</button>
      </div>
    `;

    let inspectorHtml = '';
    if (State.editorInspector === 'settings') {
      inspectorHtml = `
        <aside class="docked-inspector editor-inspector-pane" aria-label="Chapter settings">
          <div class="inspector-head">
            ${inspectorSwitchHtml}
            <button type="button" class="btn sm ghost" data-action="toggle-ed-inspector" data-panel="settings">Close</button>
          </div>
          <label class="field-label">
            Required Tier
            <select class="studio-select" id="ed-tier-select">
              ${CHAPTER_TIER_OPTIONS.map(t => `<option value="${t.id}" ${t.id === ch.required_tier_id ? 'selected' : ''}>${esc(t.name)} (${t.rank})</option>`).join('')}
            </select>
          </label>
          <div style="display:flex;align-items:center;justify-content:space-between;">
            <span class="field-label" style="margin:0;">NSFW / Mature Flag</span>
            <button type="button" class="nsfw-toggle-pill" aria-pressed="${ch.is_nsfw}" data-action="toggle-ed-nsfw">${ch.is_nsfw ? 'NSFW' : 'Safe'}</button>
          </div>
          <div class="inspector-section">
            <button type="button" class="btn sm ghost" data-action="copy-ch-link" data-id="${ch.id}">Copy reader link</button>
            ${ch.is_published ? `
              ${State.confirmUnpublish
                ? `<button type="button" class="btn sm danger-ghost" data-action="confirm-unpublish">Confirm unpublish</button>`
                : `<button type="button" class="btn sm ghost" data-action="ask-unpublish">Unpublish to draft</button>`}
            ` : `<button type="button" class="btn sm ghost" data-action="save-draft-only">Save draft</button>`}
          </div>
        </aside>
      `;
    } else if (State.editorInspector === 'notes') {
      const noteTokens = formatTokens((note.content || '').length);
      inspectorHtml = `
        <aside class="docked-inspector editor-inspector-pane" aria-label="Chapter notes">
          <div class="inspector-head">
            ${inspectorSwitchHtml}
            <button type="button" class="btn sm ghost" data-action="toggle-ed-inspector" data-panel="notes">Close</button>
          </div>
          <label class="field-label">
            Note Title
            <input type="text" class="studio-input" id="ed-note-title" value="${esc(note.title)}" placeholder="Continuity & pacing notes..." />
          </label>
          <label class="field-label">
            Scratchpad (Explicit Save)
            <textarea class="studio-textarea" id="ed-note-body" style="min-height:220px;" placeholder="Chapter notes are never autosaved...">${esc(note.content)}</textarea>
          </label>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <span style="font-size:11.5px;color:var(--muted);">${noteTokens} est. tokens · ${esc(note.updated_at)}</span>
            <button type="button" class="btn gold sm" data-action="save-ch-note">Save note</button>
          </div>
        </aside>
      `;
    }

    const renderChapterBodyHtml = (rawHtml) => {
      const tmp = document.createElement('div');
      tmp.innerHTML = rawHtml || '';
      tmp.querySelectorAll('.chapter-media-embed[data-media-post-id]').forEach(node => {
        const pid = node.getAttribute('data-media-post-id');
        const post = State.mediaPosts.find(p => p.id === pid);
        const wrapper = document.createElement('div');
        wrapper.className = 'chapter-media-embed';
        wrapper.setAttribute('data-media-post-id', pid);
        wrapper.setAttribute('contenteditable', 'false');
        if (!post) {
          wrapper.innerHTML = `
            <div class="embed-chrome-bar">
              <span class="embed-tag">MEDIA POST · MISSING</span>
              <button type="button" class="btn sm ghost" data-action="remove-media-embed" data-post="${esc(pid)}">Remove</button>
            </div>
            <div class="embed-note-body"><p class="studio-muted" style="margin:0;">This embedded media post (${esc(pid)}) is no longer available.</p></div>
          `;
        } else {
          const activeIdx = Math.min(State.mediaEmbedActiveSlide[pid] || 0, Math.max(0, post.items.length - 1));
          const activeItem = post.items[activeIdx] || { label: 'Preview', kind: 'image', ratio: '16:9', tint: '#1b2638', nsfw: false };
          const postTier = getTier(post.required_tier_id);
          const vidCount = post.items.filter(x => x.kind === 'video').length;
          const imgCount = post.items.filter(x => x.kind === 'image').length;
          const summaryTxt = vidCount ? `${vidCount} Video${imgCount ? ` · ${imgCount} Stills` : ''}` : `${imgCount} ${imgCount === 1 ? 'Still' : 'Stills'}`;
          wrapper.innerHTML = `
            <div class="embed-chrome-bar">
              <div class="embed-chrome-left">
                <span class="embed-tag">AUTHOR NOTE · MEDIA POST</span>
                <span class="status-pill" data-live="${post.is_published}">${post.is_published ? 'Live' : 'Draft — Hidden'}</span>
                <span class="tier-badge-btn" data-tier="${esc(postTier.slug)}"><span class="tier-dot" aria-hidden="true"></span>${esc(postTier.name)}</span>
              </div>
              <div class="embed-chrome-actions">
                <button type="button" class="btn sm ghost" data-action="move-media-embed" data-post="${esc(post.id)}" data-dir="up" title="Move up">↑</button>
                <button type="button" class="btn sm ghost" data-action="move-media-embed" data-post="${esc(post.id)}" data-dir="down" title="Move down">↓</button>
                <button type="button" class="btn sm ghost" data-action="open-media-post-from-ed" data-id="${esc(post.id)}">Edit ↗</button>
                <button type="button" class="btn sm danger-ghost" data-action="remove-media-embed" data-post="${esc(post.id)}" title="Remove embed">×</button>
              </div>
            </div>
            <div class="embed-stage" style="background: radial-gradient(circle at 30% 25%, ${activeItem.tint || '#1f2633'}, #0b0c10);">
              <div class="embed-stage-top">
                <span class="embed-media-badge">${activeItem.kind === 'video' ? '▶ VIDEO' : `${activeIdx + 1} / ${post.items.length}`} · ${esc(activeItem.ratio)}</span>
                ${activeItem.nsfw ? '<span class="embed-nsfw-chip">NSFW</span>' : ''}
              </div>
              <div class="embed-stage-center">
                ${activeItem.kind === 'video' ? '<span class="embed-play-circle" aria-hidden="true">▶</span>' : ''}
                <strong>${esc(activeItem.label)}</strong>
                <span class="studio-muted">${esc(summaryTxt)}</span>
              </div>
            </div>
            ${post.items.length > 1 ? `
              <div class="embed-thumb-strip" role="tablist" aria-label="Media slides">
                ${post.items.map((it, idx) => `
                  <button type="button" class="embed-thumb-btn ${idx === activeIdx ? 'is-active' : ''}" data-action="select-embed-slide" data-post="${esc(post.id)}" data-idx="${idx}" style="background:${it.tint || '#1b202a'};" title="${esc(it.label)}">
                    <span>${it.kind === 'video' ? '▶' : idx + 1}</span>
                  </button>
                `).join('')}
              </div>
            ` : ''}
            <div class="embed-note-body">
              <div class="embed-note-title">${esc(post.title)}</div>
              <p class="embed-note-caption">${esc(post.caption)}</p>
            </div>
            <div class="embed-social-bar">
              <button type="button" class="embed-social-btn ${post.userLiked ? 'is-liked' : ''}" data-action="toggle-embed-like" data-post="${esc(post.id)}" aria-pressed="${!!post.userLiked}">
                <span aria-hidden="true">${post.userLiked ? '♥' : '♡'}</span>
                <span>${Number(post.likes || 0)}</span>
              </button>
              <button type="button" class="embed-social-btn" data-action="open-embed-comments" data-post="${esc(post.id)}">
                ${ICONS.community}
                <span>${(post.comments || []).length} Comments</span>
              </button>
              <span class="embed-reader-hint">Shows as an inline Author Note window in Reader</span>
            </div>
          `;
        }
        node.replaceWith(wrapper);
      });
      return tmp.innerHTML;
    };

    const embedPickerQ = State.mediaEmbedSearch.trim().toLowerCase();
    const pickerPosts = State.mediaPosts.filter(p => !embedPickerQ || p.title.toLowerCase().includes(embedPickerQ));

    $('#view-root').innerHTML = `
      <div class="editor-tab-bar">
        ${tabsHtml}
        <button type="button" class="editor-tab" data-action="new-chapter" title="New draft tab">+ New draft</button>
      </div>
      <div class="editor-stage ${State.editorInspector ? 'has-inspector' : ''}">
        <div class="editor-sheet">
          <div class="editor-sheet-toolbar">
            <div class="obsidian-toolbar" role="toolbar" aria-label="Formatting">
              <button type="button" data-action="fmt-toast" data-fmt="Bold"><strong>B</strong></button>
              <button type="button" data-action="fmt-toast" data-fmt="Italic"><em>I</em></button>
              <button type="button" data-action="fmt-toast" data-fmt="Underline"><u>U</u></button>
              <button type="button" data-action="fmt-toast" data-fmt="H2">H2</button>
              <button type="button" data-action="fmt-toast" data-fmt="Quote">❝</button>
              <span class="toolbar-sep"></span>
              <button type="button" data-action="insert-sys-box">System Box</button>
              <button type="button" aria-pressed="${!State.systemBoxRender}" data-action="toggle-sysbox-pref" title="Render / Source toggle">
                ${ICONS.eye} <span>${State.systemBoxRender ? 'Rendered' : 'Source'}</span>
              </button>
              <span class="toolbar-sep"></span>
              <button type="button" data-action="fmt-toast" data-fmt="Scene break">—</button>
              <button type="button" data-action="fmt-toast" data-fmt="Clean breaks">Clean breaks</button>
              <button type="button" data-action="fmt-toast" data-fmt="Insert image">Image</button>
              <div class="studio-popover-wrap">
                <button type="button" aria-pressed="${State.mediaEmbedPickerOpen}" data-action="toggle-media-embed-pop" title="Insert Media Post widget (/media)">Media Post ▾</button>
                <div class="studio-popover is-down embed-picker-popover ${State.mediaEmbedPickerOpen ? 'is-open' : ''}" ${State.mediaEmbedPickerOpen ? '' : 'hidden'}>
                  <div class="embed-picker-head">
                    <strong>Insert Media Post</strong>
                    <div class="studio-seg compact">
                      ${[['start', 'Start'], ['cursor', 'Cursor'], ['end', 'End']].map(([pos, lbl]) => `
                        <button type="button" class="${State.mediaEmbedInsertPos === pos ? 'is-active' : ''}" data-action="set-embed-insert-pos" data-val="${pos}">${lbl}</button>
                      `).join('')}
                    </div>
                  </div>
                  <input type="search" class="studio-input" id="embed-picker-search" placeholder="Filter media posts..." value="${esc(State.mediaEmbedSearch)}" style="min-height:32px;font-size:12px;" />
                  <div class="embed-picker-list">
                    ${pickerPosts.map(p => `
                      <button type="button" class="embed-picker-item" data-action="insert-media-embed" data-post="${esc(p.id)}">
                        <div class="embed-picker-thumb" style="background:${p.items[0]?.tint || '#1f2633'};">${p.items.length}</div>
                        <div style="min-width:0;flex:1;">
                          <div style="font-weight:600;color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(p.title)}</div>
                          <div class="studio-muted" style="font-size:11px;">${p.is_published ? 'Live' : 'Draft'} · ${p.items.length} items · ${esc(getTier(p.required_tier_id).name)}</div>
                        </div>
                      </button>
                    `).join('') || '<div class="studio-muted" style="padding:8px;font-size:12px;">No matching posts.</div>'}
                  </div>
                </div>
              </div>
              <span class="toolbar-sep"></span>
              <button type="button" aria-pressed="${State.focusMode}" data-action="toggle-focus-mode">Focus Mode</button>
            </div>
          </div>
          <div class="editor-sheet-body">
            <div class="editor-prose-head">
              <input type="number" class="editor-ch-capsule" id="ed-ch-num" value="${ch.number}" aria-label="Chapter number" />
              <input type="text" class="editor-title-input" id="ed-ch-title" value="${esc(ch.title)}" aria-label="Chapter title" />
            </div>
            <article class="prose-column ${State.systemBoxRender ? '' : 'system-box-rendering-off'}" id="prose-canvas" contenteditable="true">
              ${renderChapterBodyHtml(ch.body)}
            </article>
            <div class="prose-footer-meta">
              <span>${ch.words.toLocaleString()} words · ${esc(tier.name)} ${ch.is_nsfw ? '· NSFW' : ''} ${ch.is_published ? '· Live Archive' : '· Private Draft'}</span>
              <span>Click System Box for source · /scene /clean /image /media</span>
            </div>
          </div>
        </div>
        ${inspectorHtml}
      </div>
    `;
  }

  // --- 6.3 Context (#/writer/context) ---
  function renderContextView() {
    const categories = [
      ['writing_style', 'Writing Style', '#e9c66c', 'seg-style'],
      ['chapter_summary', 'Short Summaries', '#75e7c7', 'seg-short'],
      ['scratchpad', 'Scratchpads', '#d4a373', 'seg-scratch'],
      ['long_summary', 'Long Summaries', '#d98a5f', 'seg-long'],
      ['outline', 'Outlines', '#c29b61', 'seg-outline'],
      ['chapters', 'Chapters', '#8b9bb4', 'seg-chapters']
    ];
    const preset = State.presets.find(p => p.id === State.activePresetId) || State.presets[0];

    // Gather selected blocks
    const selectedItems = [];
    State.selectedContextIds.forEach(id => {
      const b = State.contextBlocks.find(x => x.id === id);
      if (b) selectedItems.push(b);
      else if (id.startsWith('ch-')) {
        const ch = State.chapters.find(c => c.id === id);
        if (ch) selectedItems.push({ id: ch.id, block_type: 'chapters', title: `Ch. ${ch.number}: ${ch.title}`, content: stripHtml(ch.body), tokens: Math.round((ch.words || 2500) * 1.35) });
      }
    });

    const itemTok = (it) => (typeof it.tokens === 'number' ? it.tokens : formatTokens((it.content || '').length));
    const totalTokens = selectedItems.reduce((acc, it) => acc + itemTok(it), 0);
    const pct = Math.min(100, Math.round((totalTokens / State.tokenBudget) * 100));

    $('#studio-header').innerHTML = `
      <div class="studio-heading">
        <h1>Context</h1>
        <div class="studio-popover-wrap">
          <button type="button" class="btn sm ghost" data-action="toggle-preset-pop">${esc(preset.name)} ▾</button>
          <div class="studio-popover is-down align-left ${State.presetPopoverOpen ? 'is-open' : ''}" ${State.presetPopoverOpen ? '' : 'hidden'}>
            ${State.presets.map(p => `<button type="button" data-action="select-preset" data-id="${p.id}">${esc(p.name)}</button>`).join('')}
            <div class="ctx-sep"></div>
            <button type="button" data-action="preset-op" data-op="Save">Save preset</button>
            <button type="button" data-action="preset-op" data-op="Save as">Save as new…</button>
            <button type="button" data-action="preset-op" data-op="Duplicate">Duplicate</button>
            <button type="button" data-action="preset-op" data-op="Delete">Delete preset</button>
          </div>
        </div>
      </div>
      <div class="studio-actions">
        ${mobileModeBtn()}
        <div class="studio-seg compact">
          <button type="button" class="${State.contextMode === 'simple' ? 'is-active' : ''}" data-action="set-ctx-mode" data-val="simple">Simple</button>
          <button type="button" class="${State.contextMode === 'advanced' ? 'is-active' : ''}" data-action="set-ctx-mode" data-val="advanced">Advanced</button>
        </div>
        <button type="button" class="btn ghost sm" data-action="new-ctx-block">+ New item</button>
        <div class="studio-popover-wrap split-btn-group">
          <button type="button" class="btn story sm btn-main" data-action="copy-prompt-md">Copy Prompt</button>
          <button type="button" class="btn story sm btn-caret" data-action="toggle-copy-prompt-pop" aria-label="Export options">▾</button>
          <div class="studio-popover is-down ${State.copyPromptPopoverOpen ? 'is-open' : ''}" ${State.copyPromptPopoverOpen ? '' : 'hidden'}>
            <button type="button" data-action="copy-prompt-fmt" data-fmt="Plain Text">Copy Plain Text</button>
            <button type="button" data-action="copy-prompt-fmt" data-fmt="ChatGPT JSON">Copy ChatGPT JSON</button>
            <button type="button" data-action="copy-prompt-fmt" data-fmt="Download .md">Download .md / .txt / .json</button>
            <div class="ctx-sep"></div>
            <button type="button" data-action="copy-open-ai">Copy &amp; Open AI Chat →</button>
          </div>
        </div>
      </div>
    `;

    // Left pane items
    const q = State.contextSearch.trim().toLowerCase();
    let listItems = [];
    if (State.contextCategory === 'chapters') {
      listItems = State.chapters.map(c => ({ id: c.id, title: `Ch. ${c.number}: ${c.title}`, content: stripHtml(c.body), tokens: Math.round((c.words || 2500) * 1.35) }));
    } else {
      listItems = State.contextBlocks.filter(b => b.block_type === State.contextCategory);
    }
    if (q) listItems = listItems.filter(it => it.title.toLowerCase().includes(q));

    const counts = {
      writing_style: State.contextBlocks.filter(b => b.block_type === 'writing_style').length,
      chapter_summary: State.contextBlocks.filter(b => b.block_type === 'chapter_summary').length,
      scratchpad: State.contextBlocks.filter(b => b.block_type === 'scratchpad').length,
      long_summary: State.contextBlocks.filter(b => b.block_type === 'long_summary').length,
      outline: State.contextBlocks.filter(b => b.block_type === 'outline').length,
      chapters: State.chapters.length
    };

    const editingBlock = State.contextBlocks.find(b => b.id === State.editingBlockId) || State.contextBlocks[0];

    let rightContent = '';
    if (State.contextRightTab === 'preview') {
      const compiled = selectedItems.map(it => `## ${it.title}\n${it.content}`).join('\n\n') || 'Select items from the left pane to assemble your prompt.';
      rightContent = `<pre class="preview-pre">${esc(compiled)}</pre>`;
    } else if (State.contextRightTab === 'order') {
      rightContent = `
        <div class="admin-panel" style="padding:10px 14px;">
          <div class="clean-list">
            ${selectedItems.map((it, i) => `
              <div class="clean-row">
                <div class="dossier-row-main">
                  <span class="col-num" style="margin-right:6px;">${i + 1}.</span>
                  <strong>${esc(it.title)}</strong>
                  <span class="col-num" style="margin-left:8px;">${itemTok(it)} tok</span>
                </div>
                <button type="button" class="btn sm ghost" data-action="ctx-unselect" data-id="${it.id}">Remove</button>
              </div>
            `).join('') || '<p class="studio-muted" style="padding:12px;">No items selected.</p>'}
          </div>
        </div>
      `;
    } else {
      rightContent = editingBlock ? `
        <div class="admin-panel" style="max-width:780px;">
          <label class="field-label">
            Block Title
            <input type="text" class="studio-input" id="ctx-edit-title" value="${esc(editingBlock.title)}" />
          </label>
          <label class="field-label">
            Content
            <textarea class="studio-textarea" id="ctx-edit-content" style="min-height:260px;">${esc(editingBlock.content)}</textarea>
          </label>
          <div style="display:flex;justify-content:flex-end;gap:8px;">
            <button type="button" class="btn gold sm" data-action="save-ctx-block" data-id="${editingBlock.id}">Save block</button>
          </div>
        </div>
      ` : '';
    }

    $('#view-root').innerHTML = `
      <div class="two-pane-shell">
        <aside class="pane-left">
          <div class="search-input-wrap">
            ${ICONS.search}
            <input type="search" id="ctx-search" style="width:100%;" placeholder="Filter blocks..." value="${esc(State.contextSearch)}" />
          </div>
          <div class="cat-pills">
            ${categories.map(([key, label, dotColor]) => `
              <button type="button" class="cat-pill ${State.contextCategory === key ? 'is-active' : ''}" data-action="set-ctx-cat" data-cat="${key}" title="${label} (${counts[key]})">
                <span class="cat-pill-main">
                  <span class="cat-dot" style="background:${dotColor};"></span>
                  <span>${label}</span>
                </span>
                <span class="cat-pill-count">${counts[key]}</span>
              </button>
            `).join('')}
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;padding:4px 2px;border-top:1px solid var(--line);border-bottom:1px solid var(--line);">
            <span class="studio-muted">${State.selectedContextIds.size} selected</span>
            <div style="display:flex;gap:6px;">
              <button type="button" class="btn sm ghost" data-action="ctx-select-all">Select all</button>
              <button type="button" class="btn sm ghost" data-action="ctx-clear-all">Clear</button>
            </div>
          </div>
          <div class="context-item-list">
            ${listItems.slice(0, 40).map(it => {
              const checked = State.selectedContextIds.has(it.id);
              return `
                <div class="context-card-row ${State.editingBlockId === it.id ? 'is-active' : ''}">
                  <input type="checkbox" data-action="toggle-ctx-select" data-id="${it.id}" ${checked ? 'checked' : ''} />
                  <div class="context-card-body" data-action="edit-ctx-block" data-id="${it.id}">
                    <div class="context-card-title">${esc(it.title)}</div>
                  </div>
                  <span class="context-tok-right">${itemTok(it)} tok</span>
                </div>
              `;
            }).join('')}
          </div>
        </aside>

        <section class="pane-right">
          <div class="context-stage-bar">
            <div class="token-budget-head">
              <div>
                <strong>Token Budget</strong>
                <span class="col-num" style="margin-left:8px;color:var(--text-soft);">${totalTokens.toLocaleString()} / ${State.tokenBudget.toLocaleString()} (${pct}%)</span>
              </div>
              <div class="token-legend">
                ${categories.map(([, label, dotColor]) => `
                  <span class="token-legend-item"><span class="cat-dot" style="background:${dotColor};"></span>${label.split(' ')[0]}</span>
                `).join('')}
              </div>
            </div>
            <div class="token-track">
              ${categories.map(([bt, , , cls]) => {
                const tok = selectedItems.filter(x => x.block_type === bt).reduce((a, x) => a + itemTok(x), 0);
                const w = Math.min(100, (tok / State.tokenBudget) * 100);
                return w > 0 ? `<div class="token-seg ${totalTokens > State.tokenBudget ? 'seg-over' : cls}" style="width:${w.toFixed(1)}%"></div>` : '';
              }).join('')}
            </div>
            <div>
              <div class="studio-seg compact">
                ${[
                  ['preview', 'Prompt Preview'],
                  ['order', `Assembly Order (${selectedItems.length})`],
                  ['edit', 'Edit Item']
                ].map(([k, lbl]) => `
                  <button type="button" class="${State.contextRightTab === k ? 'is-active' : ''}" data-action="set-ctx-tab" data-tab="${k}">${lbl}</button>
                `).join('')}
              </div>
            </div>
          </div>
          ${rightContent}
        </section>
      </div>
    `;
  }

  // --- 6.4 Media (#/writer/media & #/media) ---
  function renderMediaView() {
    if (State.activeMediaPostId) {
      const post = State.mediaPosts.find(p => p.id === State.activeMediaPostId) || State.mediaPosts[0];
      $('#studio-header').innerHTML = `
        <div class="studio-heading">
          <button type="button" class="studio-back" data-action="close-media-post">${ICONS.back}</button>
          <h1>${esc(post.title)}</h1>
          <span class="studio-tag" data-published="${post.is_published}">${post.is_published ? 'Published' : 'Draft'}</span>
        </div>
        <div class="studio-actions">
          ${mobileModeBtn()}
          <div class="studio-seg compact">
            ${['author', 'guest', 'paid'].map(m => `
              <button type="button" class="${State.mediaPreviewAs === m ? 'is-active' : ''}" data-action="set-media-preview" data-val="${m}">Preview: ${m}</button>
            `).join('')}
          </div>
          <button type="button" class="btn story" data-action="save-media-post">Save post</button>
        </div>
      `;

      $('#view-root').innerHTML = `
        <div class="ws-pad">
          <div class="ws-split-inspector has-inspector">
            <div>
              <div class="studio-upload" style="margin-bottom:14px;">
                <span>Drag &amp; drop up to 60 images/videos (≤ 100 MB each)</span>
                <button type="button" class="btn sm ghost" data-action="toast-msg" data-msg="Opened file picker for studio-media bucket">Add files</button>
              </div>
              <div class="gallery-masonry">
                ${post.items.map(it => {
                  const blur = it.nsfw && State.mediaPreviewAs !== 'author';
                  return `
                    <div class="gallery-tile">
                      <div class="gallery-thumb">
                        <div class="gallery-thumb-art">${esc(it.label)} (${it.ratio})</div>
                        <span class="mp-cell-badge">${it.kind === 'video' ? 'VID' : 'IMG'}</span>
                        ${blur ? '<div class="gallery-nsfw-veil">NSFW · Veiled</div>' : ''}
                      </div>
                      <div class="gallery-tile-foot">
                        <strong style="font-size:12.5px;">${esc(it.label)}</strong>
                        <span class="studio-muted" style="font-size:11px;">${it.kind.toUpperCase()} · ${it.paid ? 'Paid tier' : 'Free'}</span>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>

            <aside class="docked-inspector">
              <div class="inspector-head"><h2>Post Details</h2></div>
              <label class="field-label">Title<input type="text" class="studio-input" value="${esc(post.title)}" /></label>
              <label class="field-label">Story
                <select class="studio-select"><option>${esc(State.story.title)}</option></select>
              </label>
              <label class="field-label">Required Tier
                <select class="studio-select">
                  ${CHAPTER_TIER_OPTIONS.map(t => `<option ${t.id === post.required_tier_id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
                </select>
              </label>
              <label class="field-label">Caption<textarea class="studio-textarea">${esc(post.caption)}</textarea></label>
            </aside>
          </div>
        </div>
      `;
      return;
    }

    $('#studio-header').innerHTML = `
      <div class="studio-heading">
        <h1>Media</h1>
        <span class="header-meta-inline">${State.mediaPosts.length} posts · 9 items</span>
      </div>
      <div class="studio-actions">
        ${mobileModeBtn()}
        <button type="button" class="btn story" data-action="new-media-post">+ New post</button>
      </div>
    `;

    const visiblePosts = State.mediaPosts.filter(p => {
      if (State.mediaFilter === 'published') return p.is_published;
      if (State.mediaFilter === 'drafts') return !p.is_published;
      return true;
    });

    $('#view-root').innerHTML = `
      <div class="ws-pad">
        <div class="studio-tools studio-library-tools">
          <div class="studio-library-left">
            <div class="studio-seg">
              ${[['all', 'All'], ['published', 'Published'], ['drafts', 'Drafts']].map(([k, lbl]) => `
                <button type="button" class="${State.mediaFilter === k ? 'is-active' : ''}" data-action="set-media-filter" data-val="${k}">${lbl}</button>
              `).join('')}
            </div>
          </div>
          <div class="density-group" role="group" aria-label="Grid density">
            ${[['compact', 'Compact'], ['medium', 'Medium'], ['large', 'Large']].map(([d, lbl]) => `
              <button type="button" class="${State.mediaDensity === d ? 'is-active' : ''}" data-action="set-media-density" data-val="${d}" title="${lbl} grid" style="width:auto;padding:0 10px;font-size:11.5px;font-weight:600;">${lbl}</button>
            `).join('')}
          </div>
        </div>

        <div class="studio-card-grid" data-density="${State.mediaDensity}">
          ${visiblePosts.map(p => `
            <article class="studio-card" style="cursor:pointer;" data-action="open-media-post" data-id="${p.id}">
              <div class="mp-mosaic layout-lead-2">
                ${p.items.slice(0, 3).map(it => `
                  <div class="mp-m-cell">
                    <div class="gallery-thumb-art">${esc(it.label)}</div>
                    <span class="mp-cell-badge">${it.kind === 'video' ? 'VID' : 'IMG'}</span>
                    ${it.nsfw ? '<span class="mp-cell-badge is-nsfw">NSFW</span>' : ''}
                  </div>
                `).join('')}
              </div>
              <div class="studio-card-foot">
                <div class="studio-card-title">
                  <strong>${esc(p.title)}</strong>
                  <span class="studio-tag" data-published="${p.is_published}">${p.is_published ? 'Live' : 'Draft'}</span>
                </div>
                <small>${p.items.length} items · ${esc(getTier(p.required_tier_id).name)} · ${esc(p.updated_at)}</small>
              </div>
            </article>
          `).join('')}
          ${visiblePosts.length < 4 ? `
            <button type="button" class="studio-card-ghost-new" data-action="new-media-post">
              <span>+ New media post</span>
              <span style="font-size:11.5px;font-weight:500;">Upload character renders or teasers</span>
            </button>
          ` : ''}
        </div>
      </div>
    `;
  }

  // --- 6.5 AI Chat (#/writer/ai) ---
  function renderAiView() {
    const thread = State.aiThreads.find(t => t.id === State.activeThreadId) || State.aiThreads[0];
    $('#studio-header').innerHTML = `
      <div class="studio-heading">
        <h1>AI Chat</h1>
        <span class="header-meta-inline">${esc(thread.model)}</span>
      </div>
      <div class="studio-actions">
        ${mobileModeBtn()}
        <div class="studio-popover-wrap">
          <button type="button" class="btn ghost" data-action="toggle-ai-settings">Model &amp; Params ▾</button>
          <div class="studio-popover is-down ${State.aiSettingsPopoverOpen ? 'is-open' : ''}" ${State.aiSettingsPopoverOpen ? '' : 'hidden'} style="min-width:240px;padding:12px;">
            <label class="field-label">Model
              <select class="studio-select" id="ai-model-select">
                <option value="google/gemma-4-31b-it" ${thread.model === 'google/gemma-4-31b-it' ? 'selected' : ''}>google/gemma-4-31b-it</option>
                <option value="anthropic/claude-3.7-sonnet" ${thread.model === 'anthropic/claude-3.7-sonnet' ? 'selected' : ''}>anthropic/claude-3.7-sonnet</option>
                <option value="openai/gpt-4o" ${thread.model === 'openai/gpt-4o' ? 'selected' : ''}>openai/gpt-4o</option>
              </select>
            </label>
            <label class="field-label" style="margin-top:8px;">Temperature (${thread.temp})
              <input type="range" min="0" max="1.2" step="0.1" value="${thread.temp}" id="ai-temp-range" />
            </label>
          </div>
        </div>
        <button type="button" class="btn story" data-action="new-ai-thread">+ New chat</button>
      </div>
    `;

    $('#view-root').innerHTML = `
      <div class="two-pane-shell narrow-left">
        <aside class="pane-left">
          <div class="thread-list">
            ${State.aiThreads.map(t => `
              <button type="button" class="thread-row ${t.id === thread.id ? 'is-active' : ''}" data-action="select-ai-thread" data-id="${t.id}">
                <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;width:100%;font-weight:600;font-size:12.5px;">${esc(t.title)}</span>
                <span class="thread-row-sub">${esc(t.model.split('/').pop())} · ${t.messages.length} msgs</span>
              </button>
            `).join('')}
          </div>
        </aside>
        <section class="pane-right">
          <div class="centered-stage-col">
            <div class="chat-stream">
              ${thread.messages.map((m, idx) => `
                <div class="chat-bubble" data-role="${m.role}">
                  <div class="chat-bubble-head">
                    <span>${m.role === 'user' ? 'Author' : esc(thread.model)}</span>
                    <div style="display:flex;gap:6px;">
                      <button type="button" class="btn sm ghost" data-action="copy-text" data-text="${esc(m.text)}">Copy</button>
                      ${m.role === 'assistant' ? `
                        <button type="button" class="btn sm ghost" data-action="save-msg-scratchpad" data-idx="${idx}">Save to Scratchpad</button>
                        <button type="button" class="btn sm gold" data-action="insert-ai-editor" data-idx="${idx}">Insert in Editor</button>
                      ` : ''}
                    </div>
                  </div>
                  <div class="chat-bubble-text">${esc(m.text)}</div>
                </div>
              `).join('')}
            </div>
            <div class="chat-composer">
              <textarea class="studio-textarea" id="ai-prompt-input" placeholder="Message ${esc(thread.model)}... (Context is never auto-injected)"></textarea>
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <span class="studio-muted" style="font-size:11.5px;">Story-scoped thread · ${esc(State.story.title)}</span>
                <button type="button" class="btn story sm" data-action="send-ai-msg">Send</button>
              </div>
            </div>
          </div>
        </section>
      </div>
    `;
  }

  // --- 6.6 Summaries (#/writer/summaries) ---
  function renderSummariesView() {
    const shortList = State.contextBlocks.filter(b => b.block_type === 'chapter_summary');
    const longList = State.contextBlocks.filter(b => b.block_type === 'long_summary');
    const summaries = [...shortList, ...longList];
    const active = summaries.find(s => s.id === State.activeSummaryId) || summaries[0];
    const statusDotColor = (st) => st === 'accepted' ? 'var(--good)' : st === 'draft' ? 'var(--warn)' : 'var(--muted)';

    $('#studio-header').innerHTML = `
      <div class="studio-heading">
        <h1>Summaries</h1>
        <span class="header-meta-inline">${shortList.length} short · ${longList.length} long</span>
      </div>
      <div class="studio-actions">
        ${mobileModeBtn()}
        <button type="button" class="btn story" data-action="new-summary">+ New summary</button>
      </div>
    `;

    const renderSummaryRow = (s) => `
      <div class="context-card-row ${active && active.id === s.id ? 'is-active' : ''}" data-action="select-summary" data-id="${s.id}">
        <span class="cat-dot" style="background:${statusDotColor(s.status || 'accepted')};"></span>
        <div class="context-card-body">
          <div class="context-card-title">${esc(s.title)}</div>
          <div class="context-card-meta">${esc(s.status || 'accepted')}</div>
        </div>
      </div>
    `;

    $('#view-root').innerHTML = `
      <div class="two-pane-shell narrow-left">
        <aside class="pane-left">
          <div class="context-item-list">
            <div class="context-group-label">Short Summaries (${shortList.length})</div>
            ${shortList.map(renderSummaryRow).join('')}
            <div class="context-group-label" style="margin-top:8px;">Long Summaries (${longList.length})</div>
            ${longList.map(renderSummaryRow).join('')}
          </div>
        </aside>

        <section class="pane-right">
          <div class="centered-stage-col">
            <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <select class="studio-select" style="width:auto;min-height:32px;padding:4px 10px;font-size:12px;" data-action="set-sum-mode-select">
                  <option value="short" ${State.summaryMode === 'short' ? 'selected' : ''}>Short summary</option>
                  <option value="long" ${State.summaryMode === 'long' ? 'selected' : ''}>Long arc summary</option>
                </select>
                <span class="studio-muted" style="font-size:12px;">for Ch.</span>
                <input type="number" class="studio-input" style="width:68px;min-height:32px;" id="sum-start" value="${State.summaryStartCh}" />
                <span class="studio-muted" style="font-size:12px;">–</span>
                <input type="number" class="studio-input" style="width:68px;min-height:32px;" id="sum-end" value="${State.summaryEndCh}" />
              </div>
              <button type="button" class="btn gold sm" data-action="generate-summary">${State.summaryGenerating ? 'Stop' : 'Generate'}</button>
            </div>

            <div class="warn-banner">
              Source check: Ch. 88 has a draft summary; Ch. 91 matches saved manuscript timestamp.
            </div>

            ${active ? `
              <div class="admin-panel">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
                  <h2>${esc(active.title)}</h2>
                  <span class="status-pill" data-live="${active.status === 'accepted'}" data-status="${esc(active.status || 'accepted')}">${esc(active.status || 'accepted')}</span>
                </div>
                <textarea class="studio-textarea" id="sum-content" style="min-height:240px;">${esc(active.content)}</textarea>
                <div style="display:flex;justify-content:flex-end;gap:8px;">
                  <button type="button" class="btn ghost sm" data-action="set-sum-status" data-id="${active.id}" data-status="draft">Save Draft</button>
                  <button type="button" class="btn ghost sm" data-action="set-sum-status" data-id="${active.id}" data-status="archived">Archive</button>
                  <button type="button" class="btn story sm" data-action="set-sum-status" data-id="${active.id}" data-status="accepted">Accept</button>
                </div>
              </div>
            ` : ''}
          </div>
        </section>
      </div>
    `;
  }

  // ------------------------------------------------------------------------
  // 7. ADMIN VIEWS
  // ------------------------------------------------------------------------

  // --- 7.1 Readers (#/admin/readers) ---
  function renderReadersView() {
    const q = State.readerSearch.trim().toLowerCase();
    const list = State.readers.filter(r => {
      if (State.readerProviderFilter !== 'all' && r.provider !== State.readerProviderFilter) return false;
      if (q && !r.username.toLowerCase().includes(q) && !r.display_name.toLowerCase().includes(q) && !r.id.includes(q)) return false;
      return true;
    });

    $('#studio-header').innerHTML = `
      <div class="studio-heading">
        <h1>Readers</h1>
        <span class="header-meta-inline">795 profiles · 813 entitlements · 623 connections (602 Patreon · 21 Boosty)</span>
      </div>
      <div class="studio-actions">
        ${mobileModeBtn()}
      </div>
    `;

    $('#view-root').innerHTML = `
      <div class="ws-pad">
        <div class="filter-bar">
          <div class="filter-bar-left">
            <div class="studio-seg compact">
              ${[
                ['all', 'All'],
                ['patreon', 'Patreon'],
                ['boosty_discord', 'Boosty'],
                ['none', 'None']
              ].map(([val, lbl]) => `
                <button type="button" class="${State.readerProviderFilter === val ? 'is-active' : ''}" data-action="set-reader-provider" data-val="${val}">${lbl}</button>
              `).join('')}
            </div>
            <div class="search-input-wrap">
              ${ICONS.search}
              <input type="search" id="reader-search" placeholder="Search UUID, @username, name..." value="${esc(State.readerSearch)}" style="width:280px;" />
            </div>
          </div>
          <span class="studio-muted" style="font-size:12px;">Select a reader to inspect entitlements &amp; audit timeline.</span>
        </div>

        <div class="table-shell">
          <table class="studio-table readers-table">
            <thead>
              <tr>
                <th>Reader</th>
                <th>Effective Tier</th>
                <th>Provider</th>
                <th>Status</th>
                <th style="width:36px;"></th>
              </tr>
            </thead>
            <tbody>
              ${list.map(r => {
                const tier = getTier(r.tier_id);
                const isSelected = State.dossierMode === 'reader' && State.activeReaderId === r.id;
                return `
                <tr class="${isSelected ? 'is-selected' : ''}" tabindex="0" style="cursor:pointer;" data-action="open-reader-dossier" data-id="${r.id}">
                  <td>
                    <div class="reader-id-cell">
                      <span class="reader-avatar">${esc(initialsOf(r.display_name))}</span>
                      <div class="reader-id-stack">
                        <strong>${esc(r.display_name)}</strong>
                        <span>@${esc(r.username)}</span>
                      </div>
                    </div>
                    <div class="mobile-row-meta">
                      <span class="tier-badge-btn" data-tier="${esc(tier.slug)}"><span class="tier-dot" aria-hidden="true"></span>${esc(tier.name)}</span>
                      <span class="provider-pill" data-provider="${esc(r.provider)}">${r.provider === 'boosty_discord' ? 'Boosty' : r.provider === 'patreon' ? 'Patreon' : 'None'}</span>
                    </div>
                  </td>
                  <td><span class="tier-badge-btn" data-tier="${esc(tier.slug)}"><span class="tier-dot" aria-hidden="true"></span>${esc(tier.name)}</span></td>
                  <td><span class="provider-pill" data-provider="${esc(r.provider)}">${r.provider === 'boosty_discord' ? 'Boosty / Discord' : r.provider === 'patreon' ? 'Patreon' : 'None'}</span></td>
                  <td><span class="status-pill" data-live="${r.provider_status.includes('active')}">${esc(r.provider_status)}</span></td>
                  <td class="col-right studio-muted" style="font-size:16px;">›</td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  // --- 7.2 Access & Rolling (#/admin/access) ---
  function renderAdminAccessView() {
    $('#studio-header').innerHTML = `
      <div class="studio-heading">
        <h1>Access &amp; Rolling</h1>
        <span class="header-meta-inline">1 policy · ${State.tiers.length} tiers · ${State.accessKeys.length} keys</span>
      </div>
      <div class="studio-actions">
        ${mobileModeBtn()}
        <div class="studio-seg">
          ${[
            ['rolling', 'Rolling Policy'],
            ['tiers', 'Tiers & Mappings'],
            ['keys', 'Access Keys']
          ].map(([k, lbl]) => `
            <button type="button" class="${State.adminAccessTab === k ? 'is-active' : ''}" data-action="set-admin-access-tab" data-val="${k}">${lbl}</button>
          `).join('')}
        </div>
      </div>
    `;

    let bodyHtml = '';
    if (State.adminAccessTab === 'rolling') {
      const sampleChapters = State.chapters.filter(c => c.is_published).slice(0, 14);
      const tierColors = { 't-re': '#e06c75', 't-nemesis': '#d98a5f', 't-tyrant': '#e9c66c', 't-licker': '#75e7c7' };
      const totalPub = State.chapters.filter(c => c.is_published).length || 91;

      bodyHtml = `
        <div class="admin-form-grid">
          <div class="admin-panel">
            <h2>Tier Window Rules · ${esc(State.story.title)}</h2>
            ${['t-re', 't-nemesis', 't-tyrant', 't-licker'].map(tid => {
              const t = getTier(tid);
              const win = State.rollingWindows[tid] || 10;
              const startCh = Math.max(1, totalPub - win + 1);
              const pct = Math.min(100, Math.round((win / totalPub) * 100));
              return `
                <div class="tier-window-row">
                  <div class="tier-window-top">
                    <div>
                      <span class="tier-badge-btn" data-tier="${esc(t.slug)}"><span class="tier-dot"></span>${esc(t.name)}</span>
                      <span class="studio-muted" style="font-size:11.5px;margin-left:8px;">Ch. ${startCh} → ${totalPub} · ${pct}%</span>
                    </div>
                    <input type="number" class="studio-input" style="width:76px;text-align:center;font-family:var(--mono);" value="${win}" data-action="update-rolling-win" data-tier="${tid}" />
                  </div>
                  <div class="tier-window-bar-track">
                    <div class="tier-window-bar-fill" style="width:${pct}%;background:${tierColors[tid]};"></div>
                  </div>
                </div>
              `;
            }).join('')}
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding-top:6px;border-top:1px solid var(--line);">
              <span class="studio-muted" style="font-size:11.5px;">Last calculated · Dec 13, 2026</span>
              <button type="button" class="btn gold sm" data-action="recalculate-rolling">Recalculate Now</button>
            </div>
          </div>

          <div class="admin-panel">
            <h2>Live Chapter Matrix (Ch. 91 → 78)</h2>
            <div class="clean-list">
              ${sampleChapters.map(c => {
                const tier = getTier(c.required_tier_id);
                return `
                  <div class="clean-row">
                    <div style="min-width:0;display:flex;align-items:center;gap:8px;">
                      <span class="col-num" style="min-width:48px;">Ch. ${c.number}</span>
                      <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(c.title)}</span>
                    </div>
                    <div style="display:flex;align-items:center;gap:6px;flex:none;">
                      ${c.is_nsfw ? '<span class="nsfw-toggle-pill" aria-pressed="true">NSFW</span>' : ''}
                      <span class="tier-badge-btn" data-tier="${esc(tier.slug)}"><span class="tier-dot" aria-hidden="true"></span>${esc(tier.name)}</span>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        </div>
      `;
    } else if (State.adminAccessTab === 'tiers') {
      bodyHtml = `
        <div class="table-shell">
          <table class="studio-table">
            <thead>
              <tr><th>Tier Name</th><th>Slug</th><th class="col-right">Rank</th><th>Patreon Tier ID</th><th>Boosty Discord Role</th></tr>
            </thead>
            <tbody>
              ${State.tiers.map(t => `
                <tr>
                  <td><span class="tier-badge-btn" data-tier="${esc(t.slug)}"><span class="tier-dot" aria-hidden="true"></span>${esc(t.name)}</span></td>
                  <td class="col-num">${esc(t.slug)}</td>
                  <td class="col-num col-right">${t.rank}</td>
                  <td class="col-num">${t.patreonId ? `<button type="button" class="btn sm ghost" style="min-height:24px;padding:2px 8px;font-family:var(--mono);" data-action="copy-text" data-text="${esc(t.patreonId)}">${esc(t.patreonId)}</button>` : '<span class="status-pill">Unmapped</span>'}</td>
                  <td class="col-num">${t.boostyRole ? `<button type="button" class="btn sm ghost" style="min-height:24px;padding:2px 8px;font-family:var(--mono);" data-action="copy-text" data-text="${esc(t.boostyRole)}">${esc(t.boostyRole)}</button>` : '<span class="status-pill">Unmapped</span>'}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
    } else {
      bodyHtml = `
        <div class="filter-bar">
          <span class="studio-muted" style="font-size:12px;">Redeemable access keys for supporter campaigns &amp; mature passes.</span>
          <button type="button" class="btn gold sm" data-action="generate-access-key">+ Generate Key</button>
        </div>
        <div class="table-shell">
          <table class="studio-table">
            <thead>
              <tr><th>Prefix</th><th>Label</th><th>Tier</th><th>Uses</th><th>Status</th><th>Action</th></tr>
            </thead>
            <tbody>
              ${State.accessKeys.map(k => {
                const t = getTier(k.tier_id);
                const pct = Math.min(100, Math.round((k.uses / Math.max(1, k.max_uses)) * 100));
                return `
                  <tr>
                    <td class="col-num"><strong style="color:var(--text);">${esc(k.prefix)}••••</strong></td>
                    <td>${esc(k.label)}</td>
                    <td><span class="tier-badge-btn" data-tier="${esc(t.slug)}"><span class="tier-dot"></span>${esc(t.name)}</span></td>
                    <td>
                      <div class="col-num">${k.uses} / ${k.max_uses}</div>
                      <div class="usage-bar-track"><div class="usage-bar-fill" style="width:${pct}%;"></div></div>
                    </td>
                    <td><span class="status-pill" data-live="${k.status === 'active'}">${esc(k.status)}</span></td>
                    <td><button type="button" class="btn sm ghost" data-action="toggle-key-status" data-id="${k.id}">${k.status === 'active' ? 'Revoke' : 'Restore'}</button></td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    $('#view-root').innerHTML = `<div class="ws-pad">${bodyHtml}</div>`;
  }

  // --- 7.3 Stories (#/admin/stories) ---
  function renderAdminStoriesView() {
    const pubTotal = State.chapters.filter(c => c.is_published).length;
    $('#studio-header').innerHTML = `
      <div class="studio-heading">
        <h1>Stories</h1>
        <span class="header-meta-inline">${esc(State.story.title)}</span>
      </div>
      <div class="studio-actions">
        ${mobileModeBtn()}
        <button type="button" class="btn story" data-action="save-story-meta">Save story</button>
      </div>
    `;

    $('#view-root').innerHTML = `
      <div class="ws-pad">
        <div class="admin-form-grid">
          <div class="admin-panel">
            <h2>Active Story Metadata</h2>
            <label class="field-label">Title<input type="text" class="studio-input" id="st-title" value="${esc(State.story.title)}" /></label>
            <label class="field-label">Slug<input type="text" class="studio-input" value="${esc(State.story.slug)}" /></label>
            <label class="field-label">
              <span>Webnovel Mature Cutoff <span class="studio-muted" style="font-weight:500;">(${State.story.mature_code_max_chapter} / ${pubTotal} published chapters)</span></span>
              <input type="number" class="studio-input" id="st-cutoff" value="${State.story.mature_code_max_chapter}" />
            </label>
            <label class="field-label">Synopsis<textarea class="studio-textarea">${esc(State.story.synopsis)}</textarea></label>
          </div>

          <div class="admin-panel">
            <h2>Media &amp; Repo-Managed Appearance</h2>
            <div class="story-media-previews">
              <div class="story-preview-box cover">Cover<br />2:3</div>
              <div class="story-preview-box bg">Arklay Lab Background · 16:9</div>
            </div>
            <label class="field-label">Cover Bucket Path (covers/)<input type="text" class="studio-input" value="${esc(State.story.cover_image_url)}" /></label>
            <label class="field-label">Background Bucket Path (backgrounds/)<input type="text" class="studio-input" value="${esc(State.story.background_image_url)}" /></label>
            <div style="display:flex;flex-wrap:wrap;gap:10px;">
              <div class="field-label" style="flex:1;min-width:160px;">
                <span>Theme Color</span>
                <div class="repo-lock-chip">
                  <span class="color-swatch" style="background:${esc(State.story.theme_color)};"></span>
                  <span class="col-num" style="color:var(--text);">${esc(State.story.theme_color)}</span>
                  <span class="status-pill" style="margin-left:auto;">Repo-managed</span>
                </div>
              </div>
              <div class="field-label" style="flex:1;min-width:160px;">
                <span>Loader Theme</span>
                <div class="repo-lock-chip">
                  <span class="col-num" style="color:var(--text);">${esc(State.story.loader_theme)}</span>
                  <span class="status-pill" style="margin-left:auto;">Repo-managed</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // --- 7.4 Gallery & Cast (#/admin/gallery) ---
  function renderAdminGalleryView() {
    $('#studio-header').innerHTML = `
      <div class="studio-heading">
        <h1>Gallery &amp; Cast</h1>
      </div>
      <div class="studio-actions">
        ${mobileModeBtn()}
        <div class="studio-seg">
          ${[
            ['gallery', `Gallery (${State.galleryItems.length})`],
            ['characters', 'Characters (1)'],
            ['wallpapers', `Wallpapers (${State.wallpapers.length})`]
          ].map(([k, lbl]) => `
            <button type="button" class="${State.adminGalleryTab === k ? 'is-active' : ''}" data-action="set-admin-gal-tab" data-val="${k}">${lbl}</button>
          `).join('')}
        </div>
      </div>
    `;

    let bodyHtml = '';
    if (State.adminGalleryTab === 'gallery') {
      const items = State.galleryItems.filter(g => {
        if (State.galleryFilter === 'published' && !g.is_published) return false;
        if (State.galleryFilter === 'hidden' && g.is_published) return false;
        if (State.gallerySearch && !g.caption.toLowerCase().includes(State.gallerySearch.toLowerCase())) return false;
        return true;
      });
      bodyHtml = `
        <div class="filter-bar">
          <div class="filter-bar-left">
            <div class="studio-seg compact">
              <button type="button" class="${State.galleryFilter === 'published' ? 'is-active' : ''}" data-action="set-gal-filter" data-val="published">Published (56)</button>
              <button type="button" class="${State.galleryFilter === 'hidden' ? 'is-active' : ''}" data-action="set-gal-filter" data-val="hidden">Hidden Pool (7)</button>
            </div>
            <div class="search-input-wrap">
              ${ICONS.search}
              <input type="search" id="gal-search" placeholder="Filter Rebecca Chambers..." value="${esc(State.gallerySearch)}" />
            </div>
          </div>
          <button type="button" class="btn sm ghost" data-action="toast-msg" data-msg="Multi-upload drop bar ready (characters/ bucket)">+ Upload to Rebecca Chambers</button>
        </div>
        <div class="gallery-masonry">
          ${items.map((g, idx) => `
            <div class="gallery-tile">
              <div class="gallery-thumb">
                <div class="gallery-thumb-art">${esc(g.caption)}</div>
                <span class="gallery-idx-chip">#${String(idx + 1).padStart(2, '0')} · WEBP</span>
                ${g.is_nsfw ? '<div class="gallery-nsfw-veil">NSFW · Veiled</div>' : ''}
              </div>
              <div class="gallery-tile-foot">
                <strong style="font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(g.caption)}</strong>
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                  <span class="gallery-tags-line">${g.tags.filter(t => t !== 'NSFW').join(', ')}</span>
                  <button type="button" class="nsfw-toggle-pill" aria-pressed="${g.is_nsfw}" data-action="toggle-gal-nsfw" data-id="${g.id}">${g.is_nsfw ? 'NSFW' : 'Safe'}</button>
                </div>
              </div>
            </div>
          `).join('')}
        </div>
      `;
    } else if (State.adminGalleryTab === 'characters') {
      bodyHtml = `
        <div class="admin-panel" style="max-width:720px;">
          <h2>Rebecca Chambers</h2>
          <div style="display:grid;grid-template-columns:120px minmax(0,1fr);gap:16px;align-items:start;">
            <div class="story-preview-box" style="aspect-ratio:3/4;">Portrait<br />3:4</div>
            <div style="display:grid;gap:12px;">
              <label class="field-label">Name<input type="text" class="studio-input" value="${esc(State.characterProfile.name)}" /></label>
              <label class="field-label">Role Title<input type="text" class="studio-input" value="${esc(State.characterProfile.role_title)}" /></label>
              <label class="field-label">Biography<textarea class="studio-textarea">${esc(State.characterProfile.biography)}</textarea></label>
            </div>
          </div>
          <div style="display:flex;justify-content:flex-end;">
            <button type="button" class="btn story sm" data-action="toast-msg" data-msg="Saved Rebecca Chambers profile">Save character</button>
          </div>
        </div>
      `;
    } else {
      bodyHtml = `
        <div class="admin-panel" style="max-width:720px;">
          <h2>Story Wallpapers (${State.wallpapers.length})</h2>
          <div class="clean-list">
            ${State.wallpapers.map(w => `
              <div class="clean-row">
                <div style="display:flex;align-items:center;gap:12px;">
                  <div class="story-preview-box bg" style="width:112px;flex:none;">16:9</div>
                  <div>
                    <div style="display:flex;align-items:center;gap:8px;">
                      <strong>${esc(w.label)}</strong>
                      ${w.activeAdminBg ? '<span class="status-pill" data-live="true">Active</span>' : ''}
                    </div>
                    <span class="studio-muted" style="font-size:11.5px;">${esc(w.url)}</span>
                  </div>
                </div>
                <button type="button" class="btn sm ghost" data-action="toast-msg" data-msg="Set as Admin Background">Set Admin Background</button>
              </div>
            `).join('')}
          </div>
        </div>
      `;
    }

    $('#view-root').innerHTML = `<div class="ws-pad">${bodyHtml}</div>`;
  }

  // --- 7.5 Community (#/admin/community) ---
  function renderAdminCommunityView() {
    const filteredComments = State.comments.filter(c =>
      State.communityChapterFilter === 'all' || String(c.chapter_num) === State.communityChapterFilter
    );
    const reactionRows = [
      ['Ch. 91: Protocol Omega', 142],
      ['Ch. 90: The Last Antidote', 118],
      ['Ch. 89: Blood & Ivory', 164],
      ['Ch. 88: Containment Failure', 97]
    ];
    const maxReactions = Math.max(...reactionRows.map(r => r[1]));

    $('#studio-header').innerHTML = `
      <div class="studio-heading">
        <h1>Community</h1>
        <span class="header-meta-inline">${State.totalCommentsCount} comments · ${State.totalReactionsCount.toLocaleString()} reactions</span>
      </div>
      <div class="studio-actions">
        ${mobileModeBtn()}
      </div>
    `;

    $('#view-root').innerHTML = `
      <div class="ws-pad">
        <div class="admin-form-grid">
          <div class="admin-panel">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
              <h2>Reader Comments (${State.totalCommentsCount})</h2>
              <select class="studio-select" id="comm-ch-filter" style="width:auto;min-height:30px;padding:3px 10px;font-size:12px;">
                <option value="all" ${State.communityChapterFilter === 'all' ? 'selected' : ''}>All chapters</option>
                <option value="91" ${State.communityChapterFilter === '91' ? 'selected' : ''}>Ch. 91</option>
                <option value="90" ${State.communityChapterFilter === '90' ? 'selected' : ''}>Ch. 90</option>
                <option value="89" ${State.communityChapterFilter === '89' ? 'selected' : ''}>Ch. 89</option>
              </select>
            </div>
            <div class="clean-list">
              ${filteredComments.map(c => {
                const confirming = State.confirmDeleteCommentId === c.id;
                return `
                  <div class="clean-row" style="align-items:flex-start;">
                    <span class="reader-avatar" style="width:28px;height:28px;font-size:10px;">${esc(initialsOf(c.reader_name))}</span>
                    <div class="dossier-row-main" style="flex:1;">
                      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                        <strong>${esc(c.reader_name)}</strong>
                        <span class="note-indicator" style="font-family:var(--mono);">Ch. ${c.chapter_num}</span>
                        <span class="studio-muted" style="font-size:11px;">${esc(c.created_at)}</span>
                      </div>
                      <div style="margin-top:4px;color:var(--text-soft);">${esc(c.text)}</div>
                    </div>
                    <div style="display:flex;gap:6px;flex:none;">
                      <button type="button" class="btn sm ghost" data-action="open-reader-dossier" data-id="${c.reader_id}">Dossier</button>
                      ${confirming
                        ? `<button type="button" class="btn sm danger-ghost" data-action="confirm-del-comment" data-id="${c.id}">Confirm</button>`
                        : `<button type="button" class="btn sm ghost" data-action="ask-del-comment" data-id="${c.id}">Delete</button>`}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <div class="admin-panel">
            <h2>Chapter Reaction Totals (${State.totalReactionsCount.toLocaleString()})</h2>
            <div>
              ${reactionRows.map(([title, count]) => {
                const pct = Math.round((count / maxReactions) * 100);
                return `
                  <div class="reaction-row">
                    <div class="reaction-row-top">
                      <span>${esc(title)}</span>
                      <strong class="reaction-count">${count} reactions</strong>
                    </div>
                    <div class="tier-window-bar-track" style="height:4px;">
                      <div class="tier-window-bar-fill" style="width:${pct}%;background:var(--brand);"></div>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // --- 7.6 Settings (#/admin/settings) ---
  function renderAdminSettingsView() {
    let jsonValid = true;
    try { JSON.parse(State.siteSettingsJson); } catch { jsonValid = false; }

    $('#studio-header').innerHTML = `
      <div class="studio-heading">
        <h1>Settings</h1>
      </div>
      <div class="studio-actions">
        ${mobileModeBtn()}
        <button type="button" class="btn story" data-action="toast-msg" data-msg="Saved reader_behavior & author profile">Save settings</button>
      </div>
    `;

    $('#view-root').innerHTML = `
      <div class="ws-pad">
        <div class="admin-form-grid">
          <div class="admin-panel">
            <div style="display:flex;align-items:center;justify-content:space-between;">
              <h2>Repo Identity</h2>
              <span class="status-pill">Repo-managed</span>
            </div>
            <div class="clean-list">
              <div class="clean-row">
                <span class="studio-muted">Site Name</span>
                <strong>EvilArchives</strong>
              </div>
              <div class="clean-row">
                <span class="studio-muted">Tagline</span>
                <span>Dark Serial Fiction &amp; Supporter Archive</span>
              </div>
            </div>

            <h2 style="margin-top:6px;">Reader Behavior</h2>
            <label class="field-label">Global External URL<input type="text" class="studio-input" value="${esc(State.readerBehavior.globalExternalUrl)}" /></label>
            <label class="field-label">Provider Note<input type="text" class="studio-input" value="${esc(State.readerBehavior.providerNote)}" /></label>
          </div>

          <div class="admin-panel">
            <h2>Author Profile</h2>
            <label class="field-label">Display Name<input type="text" class="studio-input" value="${esc(State.authorProfile.display_name)}" /></label>
            <label class="field-label">Bio<textarea class="studio-textarea">${esc(State.authorProfile.bio)}</textarea></label>

            <div class="diag-subcard">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                <h2 style="margin:0;">Advanced / Diagnostics</h2>
                <span class="status-pill" data-live="${jsonValid}">${jsonValid ? 'Valid JSON' : 'Invalid JSON'}</span>
              </div>
              <textarea class="studio-textarea" id="settings-json-area" style="font-family:var(--mono);font-size:12px;">${esc(State.siteSettingsJson)}</textarea>
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                <div style="display:flex;gap:6px;">
                  <button type="button" class="btn sm ghost" data-action="format-settings-json">Format</button>
                  <button type="button" class="btn sm ghost" data-action="copy-text" data-text="site_settings JSON">Copy</button>
                </div>
                <button type="button" class="btn sm ghost" data-action="toast-msg" data-msg="Exported private-legacy-drafts.json">Export Legacy Local Drafts</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // ------------------------------------------------------------------------
  // 8. SLIDE-OVER DRAWER (480px Reader Dossier, Test Account, Censorship)
  // ------------------------------------------------------------------------
  function renderDossier() {
    const backdrop = $('#dossier-backdrop');
    const panel = $('#studio-dossier');
    if (!State.dossierMode) {
      backdrop.hidden = true;
      panel.hidden = true;
      panel.innerHTML = '';
      return;
    }
    backdrop.hidden = false;
    panel.hidden = false;

    if (State.dossierMode === 'reader') {
      const r = State.readers.find(x => x.id === State.activeReaderId) || State.readers[0];
      const tier = getTier(r.tier_id);
      panel.innerHTML = `
        <div class="dossier-head">
          <div style="display:flex;align-items:center;gap:12px;min-width:0;">
            <span class="reader-avatar lg">${esc(initialsOf(r.display_name))}</span>
            <div style="min-width:0;">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <h2>${esc(r.display_name)}</h2>
                <span class="tier-badge-btn" data-tier="${esc(tier.slug)}"><span class="tier-dot"></span>${esc(tier.name)}</span>
              </div>
              <div style="display:flex;align-items:center;gap:6px;margin-top:3px;">
                <span class="col-num">@${esc(r.username)}</span>
                <button type="button" class="btn sm ghost" style="min-height:22px;padding:1px 6px;font-size:11px;font-family:var(--mono);" data-action="copy-text" data-text="${esc(r.id)}">${esc(r.id.slice(0, 8))}… Copy</button>
              </div>
            </div>
          </div>
          <button type="button" class="btn sm ghost" data-action="close-dossier">Close</button>
        </div>
        <div class="dossier-body">
          <div class="inspector-section">
            <h3>Active Entitlements</h3>
            ${r.entitlements.map(e => `
              <div class="dossier-row">
                <div><strong>${esc(getTier(e.tier_id).name)}</strong> · ${esc(e.source)}<br /><span class="studio-muted">Valid until ${esc(e.valid_until)}</span></div>
                <button type="button" class="btn sm danger-ghost" data-action="revoke-entitlement" data-reader="${r.id}">Revoke</button>
              </div>
            `).join('') || '<span class="studio-muted">No active entitlements.</span>'}
            <div style="display:flex;gap:8px;align-items:center;padding-top:6px;border-top:1px solid var(--line);">
              <div class="studio-popover-wrap" style="flex:1;">
                <button type="button" class="btn sm ghost" style="width:100%;justify-content:space-between;" data-action="toggle-grant-tier-pop">
                  <span>${esc(getTier(State.selectedGrantTierId || 't-re').name)}</span>
                  <span>▾</span>
                </button>
                <div class="studio-popover is-down align-left ${State.grantTierPopoverOpen ? 'is-open' : ''}" ${State.grantTierPopoverOpen ? '' : 'hidden'} style="width:100%;">
                  ${CHAPTER_TIER_OPTIONS.filter(t => t.rank > 0).map(t => `
                    <button type="button" data-action="set-grant-tier" data-tier="${t.id}">${esc(t.name)} (${t.rank})</button>
                  `).join('')}
                </div>
              </div>
              <button type="button" class="btn sm gold" data-action="grant-entitlement" data-reader="${r.id}">Grant</button>
            </div>
          </div>

          <div class="inspector-section">
            <h3>Provider Connection</h3>
            <div style="display:grid;gap:10px;">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                <span class="provider-pill" data-provider="${esc(r.provider)}">${r.provider === 'boosty_discord' ? 'Boosty / Discord' : r.provider === 'patreon' ? 'Patreon' : 'None'}</span>
                <span class="status-pill" data-live="${r.provider_status.includes('active')}">${esc(r.provider_status)}</span>
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
                <button type="button" class="btn sm ghost" data-action="toast-msg" data-msg="Patreon Creator Lookup: ${r.provider_status}. No access changed.">Look up Patreon tier</button>
                <button type="button" class="btn sm ghost" data-action="toast-msg" data-msg="Patreon recheck queued (req_9941b)">Recheck Patreon</button>
              </div>
            </div>
          </div>

          <div class="inspector-section">
            <h3>Key Redemptions</h3>
            <div class="clean-list">
              ${r.redemptions.map(rd => `<div class="clean-row"><span class="col-num">${esc(rd.code_prefix)}••••</span><span class="studio-muted">${esc(rd.redeemed_at)}</span></div>`).join('') || '<span class="studio-muted">None</span>'}
            </div>
          </div>

          <div class="inspector-section">
            <h3>Audit Timeline (${r.audit.length} ${r.audit.length === 1 ? 'event' : 'events'})</h3>
            <div class="audit-timeline">
              ${r.audit.map(a => `
                <div class="audit-event">
                  <span class="audit-event-ts">${esc(a.ts)}</span>
                  <span class="audit-event-msg">${esc(a.msg)}</span>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      `;
    } else if (State.dossierMode === 'test-account') {
      panel.innerHTML = `
        <div class="dossier-head">
          <h2>Test Account Tier Override</h2>
          <button type="button" class="btn sm ghost" data-action="close-dossier">Close</button>
        </div>
        <div class="dossier-body">
          <p class="studio-muted" style="margin:0;">Override the effective reader tier for <code>writer_test_account_tier_override</code> without altering real entitlements.</p>
          <div style="display:grid;gap:8px;">
            ${CHAPTER_TIER_OPTIONS.map(t => `
              <button type="button" class="btn ${State.testAccountTier === t.slug ? 'story' : 'ghost'}" data-action="set-test-tier" data-slug="${t.slug}">
                ${esc(t.name)} (Rank ${t.rank})
              </button>
            `).join('')}
          </div>
        </div>
      `;
    } else if (State.dossierMode === 'media-comments') {
      const post = State.mediaPosts.find(p => p.id === State.mediaEmbedCommentPostId) || State.mediaPosts[0];
      panel.innerHTML = `
        <div class="dossier-head">
          <div>
            <h2>Media Post Comments</h2>
            <span class="studio-muted" style="font-size:12px;">${esc(post.title)}</span>
          </div>
          <button type="button" class="btn sm ghost" data-action="close-dossier">Close</button>
        </div>
        <div class="dossier-body">
          <div class="clean-list">
            ${(post.comments || []).map(cm => `
              <div class="clean-row" style="align-items:flex-start;">
                <div style="min-width:0;">
                  <div style="display:flex;align-items:center;gap:8px;">
                    <strong>${esc(cm.author)}</strong>
                    <span class="studio-muted" style="font-size:11px;">${esc(cm.created_at)}</span>
                  </div>
                  <p style="margin:4px 0 0;color:var(--text-soft);font-size:12.5px;line-height:1.5;">${esc(cm.text)}</p>
                </div>
              </div>
            `).join('') || '<p class="studio-muted">No comments on this media post yet.</p>'}
          </div>
          <div class="inspector-section">
            <label class="field-label">
              Add Comment
              <textarea class="studio-textarea" id="embed-new-comment" style="min-height:76px;" placeholder="Reply as author..."></textarea>
            </label>
            <button type="button" class="btn story sm" data-action="post-embed-comment" data-post="${esc(post.id)}">Post comment</button>
          </div>
        </div>
      `;
    } else if (State.dossierMode === 'censor') {
      panel.innerHTML = `
        <div class="dossier-head">
          <h2>Censorship Dictionary</h2>
          <button type="button" class="btn sm ghost" data-action="close-dossier">Close</button>
        </div>
        <div class="dossier-body">
          <div class="studio-seg">
            ${['None', 'lvl 1', 'lvl 2'].map(p => `
              <button type="button" class="${State.censorPreset === p ? 'is-active' : ''}" data-action="set-censor-preset" data-val="${p}">${p}</button>
            `).join('')}
          </div>
          <div style="display:grid;gap:8px;">
            ${State.censorRules.map(r => `
              <div class="dossier-row">
                <span><code>${esc(r.word)}</code> → <code>${esc(r.replacement)}</code></span>
                <span class="studio-muted">${esc(r.preset)}</span>
              </div>
            `).join('')}
          </div>
        </div>
      `;
    }
  }

  // ------------------------------------------------------------------------
  // 9. MASTER RENDER & EVENT DELEGATION
  // ------------------------------------------------------------------------
  function renderAll() {
    renderRail();
    renderUncertainBanner();
    renderDossier();

    if (State.route === 'writer/chapters') renderChaptersView();
    else if (State.route === 'writer/editor') renderEditorView();
    else if (State.route === 'writer/context') renderContextView();
    else if (State.route === 'writer/media') renderMediaView();
    else if (State.route === 'writer/ai') renderAiView();
    else if (State.route === 'writer/summaries') renderSummariesView();
    else if (State.route === 'admin/readers') renderReadersView();
    else if (State.route === 'admin/access') renderAdminAccessView();
    else if (State.route === 'admin/stories') renderAdminStoriesView();
    else if (State.route === 'admin/gallery') renderAdminGalleryView();
    else if (State.route === 'admin/community') renderAdminCommunityView();
    else if (State.route === 'admin/settings') renderAdminSettingsView();

    if (State.route !== 'writer/chapters') {
      $('#studio-bulk').classList.remove('has-selection');
      $('#studio-bulk').innerHTML = '';
    }
  }

  document.addEventListener('click', (e) => {
    const modeBtn = e.target.closest('[data-mode]');
    if (modeBtn) {
      const m = modeBtn.dataset.mode;
      navigate(m === 'admin' ? 'admin/readers' : 'writer/chapters');
      return;
    }

    const routeBtn = e.target.closest('[data-route]');
    if (routeBtn) {
      navigate(routeBtn.dataset.route);
      return;
    }

    const actEl = e.target.closest('[data-action]');
    if (!actEl) return;
    const action = actEl.dataset.action;

    if (action === 'toggle-rail') {
      State.railExpanded = !State.railExpanded;
      renderRail();
    } else if (action === 'switch-mode-mobile') {
      navigate(State.mode === 'writer' ? 'admin/readers' : 'writer/chapters');
    } else if (action === 'clear-uncertain') {
      State.saveUncertain = false;
      renderAll();
    } else if (action === 'toggle-uncertain-demo') {
      State.saveUncertain = !State.saveUncertain;
      renderAll();
    } else if (action === 'toggle-access-inspector') {
      State.accessInspectorOpen = !State.accessInspectorOpen;
      renderChaptersView();
    } else if (action === 'set-ch-filter') {
      State.chapterFilter = actEl.dataset.val;
      renderChaptersView();
    } else if (action === 'new-chapter') {
      const maxNum = Math.max(...State.chapters.map(c => c.number));
      const newCh = {
        id: `ch-${maxNum + 1}`,
        number: maxNum + 1,
        title: `Untitled Draft ${maxNum + 1}`,
        is_published: false,
        is_nsfw: false,
        required_tier_id: 't-re',
        words: 0,
        updated_at: 'Just now',
        body: '<p>Start writing...</p>'
      };
      State.chapters.unshift(newCh);
      if (!State.openTabIds.includes(newCh.id)) State.openTabIds.unshift(newCh.id);
      State.activeChapterId = newCh.id;
      navigate('writer/editor');
      toast(`Created Draft Ch. ${newCh.number}`);
    } else if (action === 'open-ch-editor') {
      const id = actEl.dataset.id;
      if (!State.openTabIds.includes(id)) State.openTabIds.push(id);
      State.activeChapterId = id;
      navigate('writer/editor');
    } else if (action === 'open-ch-note') {
      const id = actEl.dataset.id;
      if (!State.openTabIds.includes(id)) State.openTabIds.push(id);
      State.activeChapterId = id;
      State.editorInspector = 'notes';
      navigate('writer/editor');
    } else if (action === 'toggle-row-tier-pop') {
      const id = actEl.dataset.id;
      State.openTierPopoverChapterId = State.openTierPopoverChapterId === id ? null : id;
      renderChaptersView();
    } else if (action === 'set-row-tier') {
      const ch = State.chapters.find(c => c.id === actEl.dataset.id);
      if (ch) ch.required_tier_id = actEl.dataset.tier;
      State.openTierPopoverChapterId = null;
      renderChaptersView();
      toast(`Updated Ch. ${ch.number} tier`);
    } else if (action === 'toggle-row-nsfw') {
      const ch = State.chapters.find(c => c.id === actEl.dataset.id);
      if (ch) ch.is_nsfw = !ch.is_nsfw;
      renderChaptersView();
    } else if (action === 'copy-ch-link') {
      toast('Copied reader link to clipboard');
    } else if (action === 'ask-delete-ch') {
      State.confirmDeleteChapterId = actEl.dataset.id;
      renderChaptersView();
    } else if (action === 'confirm-delete-ch') {
      State.chapters = State.chapters.filter(c => c.id !== actEl.dataset.id);
      State.confirmDeleteChapterId = null;
      renderChaptersView();
      toast('Chapter deleted');
    } else if (action === 'toggle-bulk-tier-pop') {
      State.bulkTierPopoverOpen = !State.bulkTierPopoverOpen;
      renderChaptersBulkPill();
    } else if (action === 'bulk-set-tier') {
      State.chapters.forEach(c => {
        if (State.selectedChapterIds.has(c.id)) c.required_tier_id = actEl.dataset.tier;
      });
      State.bulkTierPopoverOpen = false;
      renderChaptersView();
      toast(`Updated tier for ${State.selectedChapterIds.size} chapters`);
    } else if (action === 'bulk-nsfw') {
      const val = actEl.dataset.val === 'true';
      State.chapters.forEach(c => {
        if (State.selectedChapterIds.has(c.id)) c.is_nsfw = val;
      });
      renderChaptersView();
      toast(`${val ? 'Marked' : 'Cleared'} NSFW on selected chapters`);
    } else if (action === 'bulk-copy-access') {
      toast(`Copied Patreon/Discord access list for ${State.selectedChapterIds.size} chapters`);
    } else if (action === 'clear-ch-selection') {
      State.selectedChapterIds.clear();
      renderChaptersView();
    } else if (action === 'cutoff-step') {
      State.story.mature_code_max_chapter = Math.max(0, State.story.mature_code_max_chapter + Number(actEl.dataset.delta));
      renderChaptersView();
    } else if (action === 'save-cutoff') {
      const inp = $('#cutoff-input');
      if (inp) State.story.mature_code_max_chapter = Number(inp.value) || 0;
      toast(`Saved mature_code_max_chapter = ${State.story.mature_code_max_chapter}`);
    } else if (action === 'generate-lifetime-code') {
      const uses = Number($('#new-key-uses')?.value || 1);
      const prefix = Math.random().toString(36).substring(2, 6).toUpperCase();
      State.accessKeys.unshift({ id: `ak-${Date.now()}`, prefix, label: 'Webnovel Lifetime Pass', campaign: 'Manual', tier_id: 't-pass', max_uses: uses, uses: 0, status: 'active', created_at: 'Just now' });
      renderChaptersView();
      toast(`Generated lifetime code ${prefix}-RE91`);
    } else if (action === 'toggle-export-pop') {
      State.exportPopoverOpen = !State.exportPopoverOpen;
      renderEditorView();
    } else if (action === 'export-format') {
      State.exportPopoverOpen = false;
      renderEditorView();
      toast(`Copied ${actEl.dataset.fmt} (${State.censorPreset})`);
    } else if (action === 'cycle-censor-preset') {
      const order = ['None', 'lvl 1', 'lvl 2'];
      State.censorPreset = order[(order.indexOf(State.censorPreset) + 1) % order.length];
      renderEditorView();
    } else if (action === 'toggle-ed-inspector') {
      const p = actEl.dataset.panel;
      State.editorInspector = State.editorInspector === p ? null : p;
      renderEditorView();
    } else if (action === 'switch-ed-tab') {
      State.activeChapterId = actEl.dataset.id;
      renderEditorView();
    } else if (action === 'close-ed-tab') {
      State.openTabIds = State.openTabIds.filter(id => id !== actEl.dataset.id);
      if (State.activeChapterId === actEl.dataset.id && State.openTabIds.length) {
        State.activeChapterId = State.openTabIds[0];
      }
      renderEditorView();
    } else if (action === 'save-editor-primary') {
      if (State.saveUncertain) { toast('Save locked: uncertain state active', true); return; }
      const ch = State.chapters.find(c => c.id === State.activeChapterId);
      if (ch) {
        ch.is_published = true;
        State.editorSaveState = 'saved';
        renderEditorView();
        toast(`Saved live Ch. ${ch.number}`);
      }
    } else if (action === 'save-draft-only') {
      State.editorSaveState = 'saved';
      renderEditorView();
      toast('Saved draft');
    } else if (action === 'ask-unpublish') {
      State.confirmUnpublish = true;
      renderEditorView();
    } else if (action === 'confirm-unpublish') {
      const ch = State.chapters.find(c => c.id === State.activeChapterId);
      if (ch) ch.is_published = false;
      State.confirmUnpublish = false;
      renderEditorView();
      toast('Unpublished to draft');
    } else if (action === 'toggle-ed-nsfw') {
      const ch = State.chapters.find(c => c.id === State.activeChapterId);
      if (ch) ch.is_nsfw = !ch.is_nsfw;
      renderEditorView();
    } else if (action === 'save-ch-note') {
      const ch = State.chapters.find(c => c.id === State.activeChapterId);
      if (ch) {
        State.scratchpads[ch.id] = {
          id: `sp-${Date.now()}`,
          chapter_id: ch.id,
          title: $('#ed-note-title')?.value || 'Note',
          content: $('#ed-note-body')?.value || '',
          updated_at: 'Just now'
        };
        renderEditorView();
        toast('Saved chapter note');
      }
    } else if (action === 'toggle-sysbox-pref') {
      State.systemBoxRender = !State.systemBoxRender;
      renderAll();
    } else if (action === 'toggle-focus-mode') {
      State.focusMode = !State.focusMode;
      renderAll();
    } else if (action === 'insert-sys-box') {
      toast('Inserted [SYSTEM] box at caret');
    } else if (action === 'fmt-toast') {
      toast(`Applied ${actEl.dataset.fmt}`);
    } else if (action === 'toggle-media-embed-pop') {
      State.mediaEmbedPickerOpen = !State.mediaEmbedPickerOpen;
      renderEditorView();
    } else if (action === 'set-embed-insert-pos') {
      State.mediaEmbedInsertPos = actEl.dataset.val;
      renderEditorView();
    } else if (action === 'insert-media-embed') {
      const ch = State.chapters.find(c => c.id === State.activeChapterId);
      const pid = actEl.dataset.post;
      if (ch && pid) {
        const tag = `<div class="chapter-media-embed" data-media-post-id="${pid}"></div>`;
        if (State.mediaEmbedInsertPos === 'start') {
          ch.body = tag + ch.body;
        } else if (State.mediaEmbedInsertPos === 'cursor') {
          const midIdx = ch.body.indexOf('<hr class="scene-break">');
          ch.body = midIdx !== -1 ? ch.body.slice(0, midIdx) + tag + ch.body.slice(midIdx) : ch.body + tag;
        } else {
          ch.body = ch.body + tag;
        }
        State.editorSaveState = 'dirty';
        State.mediaEmbedPickerOpen = false;
        renderEditorView();
        toast(`Inserted Media Post widget (${State.mediaEmbedInsertPos})`);
      }
    } else if (action === 'remove-media-embed') {
      const ch = State.chapters.find(c => c.id === State.activeChapterId);
      const pid = actEl.dataset.post;
      if (ch && pid) {
        const tmp = document.createElement('div');
        tmp.innerHTML = ch.body;
        const target = tmp.querySelector(`.chapter-media-embed[data-media-post-id="${pid}"]`);
        if (target) target.remove();
        ch.body = tmp.innerHTML;
        State.editorSaveState = 'dirty';
        renderEditorView();
        toast('Removed Media Post embed from chapter');
      }
    } else if (action === 'move-media-embed') {
      const ch = State.chapters.find(c => c.id === State.activeChapterId);
      const pid = actEl.dataset.post;
      const dir = actEl.dataset.dir;
      if (ch && pid) {
        const tmp = document.createElement('div');
        tmp.innerHTML = ch.body;
        const el = tmp.querySelector(`.chapter-media-embed[data-media-post-id="${pid}"]`);
        if (el) {
          if (dir === 'up' && el.previousElementSibling) el.parentNode.insertBefore(el, el.previousElementSibling);
          else if (dir === 'down' && el.nextElementSibling) el.parentNode.insertBefore(el.nextElementSibling, el);
          ch.body = tmp.innerHTML;
          State.editorSaveState = 'dirty';
          renderEditorView();
        }
      }
    } else if (action === 'select-embed-slide') {
      State.mediaEmbedActiveSlide[actEl.dataset.post] = Number(actEl.dataset.idx);
      renderEditorView();
    } else if (action === 'toggle-embed-like') {
      const post = State.mediaPosts.find(p => p.id === actEl.dataset.post);
      if (post) {
        post.userLiked = !post.userLiked;
        post.likes = Math.max(0, Number(post.likes || 0) + (post.userLiked ? 1 : -1));
        renderEditorView();
      }
    } else if (action === 'open-embed-comments') {
      State.mediaEmbedCommentPostId = actEl.dataset.post;
      State.dossierMode = 'media-comments';
      renderDossier();
    } else if (action === 'post-embed-comment') {
      const post = State.mediaPosts.find(p => p.id === actEl.dataset.post);
      const txt = $('#embed-new-comment')?.value.trim();
      if (post && txt) {
        post.comments = post.comments || [];
        post.comments.push({ id: `mpc-${Date.now()}`, author: 'EvilArchives (Author)', text: txt, created_at: 'Just now' });
        renderDossier();
        renderEditorView();
        toast('Posted comment');
      }
    } else if (action === 'open-media-post-from-ed') {
      State.activeMediaPostId = actEl.dataset.id;
      navigate('writer/media');
    } else if (action === 'toggle-preset-pop') {
      State.presetPopoverOpen = !State.presetPopoverOpen;
      renderContextView();
    } else if (action === 'select-preset') {
      const p = State.presets.find(x => x.id === actEl.dataset.id);
      if (p) {
        State.activePresetId = p.id;
        State.selectedContextIds = new Set(p.itemIds);
      }
      State.presetPopoverOpen = false;
      renderContextView();
    } else if (action === 'preset-op') {
      State.presetPopoverOpen = false;
      renderContextView();
      toast(`Preset: ${actEl.dataset.op}`);
    } else if (action === 'set-ctx-mode') {
      State.contextMode = actEl.dataset.val;
      renderContextView();
    } else if (action === 'set-ctx-cat') {
      State.contextCategory = actEl.dataset.cat;
      renderContextView();
    } else if (action === 'set-ctx-tab') {
      State.contextRightTab = actEl.dataset.tab;
      renderContextView();
    } else if (action === 'edit-ctx-block') {
      State.editingBlockId = actEl.dataset.id;
      State.contextRightTab = 'edit';
      renderContextView();
    } else if (action === 'save-ctx-block') {
      const b = State.contextBlocks.find(x => x.id === actEl.dataset.id);
      if (b) {
        b.title = $('#ctx-edit-title')?.value || b.title;
        b.content = $('#ctx-edit-content')?.value || b.content;
      }
      renderContextView();
      toast('Saved context block');
    } else if (action === 'new-ctx-block') {
      const nb = { id: `cb-${Date.now()}`, block_type: State.contextCategory === 'chapters' ? 'scratchpad' : State.contextCategory, title: 'New Context Item', content: 'Enter notes...', sort_order: 99 };
      State.contextBlocks.unshift(nb);
      State.editingBlockId = nb.id;
      State.contextRightTab = 'edit';
      renderContextView();
    } else if (action === 'ctx-select-all') {
      State.contextBlocks.filter(b => b.block_type === State.contextCategory).forEach(b => State.selectedContextIds.add(b.id));
      renderContextView();
    } else if (action === 'ctx-clear-all') {
      State.selectedContextIds.clear();
      renderContextView();
    } else if (action === 'ctx-unselect') {
      State.selectedContextIds.delete(actEl.dataset.id);
      renderContextView();
    } else if (action === 'copy-prompt-md') {
      toast('Copied assembled Markdown prompt');
    } else if (action === 'toggle-copy-prompt-pop') {
      State.copyPromptPopoverOpen = !State.copyPromptPopoverOpen;
      renderContextView();
    } else if (action === 'copy-prompt-fmt') {
      State.copyPromptPopoverOpen = false;
      renderContextView();
      toast(`Exported: ${actEl.dataset.fmt}`);
    } else if (action === 'copy-open-ai') {
      State.copyPromptPopoverOpen = false;
      navigate('writer/ai');
      toast('Copied prompt & opened AI Chat');
    } else if (action === 'open-media-post') {
      State.activeMediaPostId = actEl.dataset.id;
      renderMediaView();
    } else if (action === 'close-media-post') {
      State.activeMediaPostId = null;
      renderMediaView();
    } else if (action === 'set-media-filter') {
      State.mediaFilter = actEl.dataset.val;
      renderMediaView();
    } else if (action === 'set-media-density') {
      State.mediaDensity = actEl.dataset.val;
      renderMediaView();
    } else if (action === 'set-media-preview') {
      State.mediaPreviewAs = actEl.dataset.val;
      renderMediaView();
    } else if (action === 'save-media-post') {
      toast('Saved studio_media_post');
    } else if (action === 'select-ai-thread') {
      State.activeThreadId = actEl.dataset.id;
      renderAiView();
    } else if (action === 'new-ai-thread') {
      const nt = { id: `th-${Date.now()}`, title: 'New chat', model: 'google/gemma-4-31b-it', temp: 0.7, maxTokens: 2048, messages: [] };
      State.aiThreads.unshift(nt);
      State.activeThreadId = nt.id;
      renderAiView();
    } else if (action === 'toggle-ai-settings') {
      State.aiSettingsPopoverOpen = !State.aiSettingsPopoverOpen;
      renderAiView();
    } else if (action === 'send-ai-msg') {
      const inp = $('#ai-prompt-input');
      const txt = inp?.value.trim();
      if (!txt) return;
      const th = State.aiThreads.find(t => t.id === State.activeThreadId);
      if (th) {
        th.messages.push({ role: 'user', text: txt });
        th.messages.push({ role: 'assistant', text: 'Acknowledged. Keeping Rebecca’s inventory and Arklay containment rules consistent with Ch. 91.' });
        renderAiView();
      }
    } else if (action === 'save-msg-scratchpad') {
      toast('Saved message to Context Scratchpads');
    } else if (action === 'select-summary') {
      State.activeSummaryId = actEl.dataset.id;
      renderSummariesView();
    } else if (action === 'set-sum-mode') {
      State.summaryMode = actEl.dataset.val;
      renderSummariesView();
    } else if (action === 'generate-summary') {
      State.summaryGenerating = !State.summaryGenerating;
      renderSummariesView();
      toast(State.summaryGenerating ? 'Generating summary with Gemma 4…' : 'Stopped generation');
    } else if (action === 'toggle-ch-sort-pop') {
      State.chapterSortPopoverOpen = !State.chapterSortPopoverOpen;
      renderChaptersView();
    } else if (action === 'set-ch-sort') {
      State.chapterSort = actEl.dataset.val;
      State.chapterSortPopoverOpen = false;
      renderChaptersView();
    } else if (action === 'toggle-grant-tier-pop') {
      State.grantTierPopoverOpen = !State.grantTierPopoverOpen;
      renderDossier();
    } else if (action === 'set-grant-tier') {
      State.selectedGrantTierId = actEl.dataset.tier;
      State.grantTierPopoverOpen = false;
      renderDossier();
    } else if (action === 'set-sum-status') {
      const b = State.contextBlocks.find(x => x.id === actEl.dataset.id);
      if (b) b.status = actEl.dataset.status;
      renderSummariesView();
      toast(`Summary marked ${actEl.dataset.status}`);
    } else if (action === 'open-reader-dossier') {
      State.activeReaderId = actEl.dataset.id;
      State.dossierMode = 'reader';
      renderDossier();
      if (State.route === 'admin/readers') renderReadersView();
    } else if (action === 'open-test-account') {
      State.dossierMode = 'test-account';
      renderDossier();
    } else if (action === 'open-censor') {
      State.exportPopoverOpen = false;
      State.dossierMode = 'censor';
      renderDossier();
    } else if (action === 'close-dossier') {
      State.dossierMode = null;
      renderDossier();
      if (State.route === 'admin/readers') renderReadersView();
    } else if (action === 'set-test-tier') {
      State.testAccountTier = actEl.dataset.slug;
      renderRail();
      renderDossier();
      toast(`Test account override: ${State.testAccountTier}`);
    } else if (action === 'set-censor-preset') {
      State.censorPreset = actEl.dataset.val;
      renderDossier();
      toast(`Censorship preset: ${State.censorPreset}`);
    } else if (action === 'grant-entitlement') {
      const r = State.readers.find(x => x.id === actEl.dataset.reader);
      const tid = State.selectedGrantTierId || 't-re';
      if (r) {
        r.tier_id = tid;
        r.entitlements.unshift({ id: `ent-${Date.now()}`, tier_id: tid, source: 'manual', status: 'active', valid_until: 'Jan 30, 2027' });
        renderDossier();
        renderReadersView();
        toast(`Granted ${getTier(tid).name}`);
      }
    } else if (action === 'revoke-entitlement') {
      const r = State.readers.find(x => x.id === actEl.dataset.reader);
      if (r) {
        r.entitlements = [];
        r.tier_id = 't-free';
        renderDossier();
        renderReadersView();
        toast('Revoked entitlement');
      }
    } else if (action === 'set-admin-access-tab') {
      State.adminAccessTab = actEl.dataset.val;
      renderAdminAccessView();
    } else if (action === 'recalculate-rolling') {
      toast('Recalculated rolling tier matrix for 91 published chapters');
    } else if (action === 'toggle-key-status') {
      const k = State.accessKeys.find(x => x.id === actEl.dataset.id);
      if (k) k.status = k.status === 'active' ? 'revoked' : 'active';
      renderAdminAccessView();
    } else if (action === 'set-admin-gal-tab') {
      State.adminGalleryTab = actEl.dataset.val;
      renderAdminGalleryView();
    } else if (action === 'set-gal-filter') {
      State.galleryFilter = actEl.dataset.val;
      renderAdminGalleryView();
    } else if (action === 'toggle-gal-nsfw') {
      const g = State.galleryItems.find(x => x.id === actEl.dataset.id);
      if (g) g.is_nsfw = !g.is_nsfw;
      renderAdminGalleryView();
    } else if (action === 'ask-del-comment') {
      State.confirmDeleteCommentId = actEl.dataset.id;
      renderAdminCommunityView();
    } else if (action === 'confirm-del-comment') {
      State.comments = State.comments.filter(c => c.id !== actEl.dataset.id);
      State.totalCommentsCount = Math.max(0, State.totalCommentsCount - 1);
      State.confirmDeleteCommentId = null;
      renderAdminCommunityView();
      toast('Comment deleted');
    } else if (action === 'copy-text') {
      toast(`Copied: ${actEl.dataset.text}`);
    } else if (action === 'toast-msg') {
      toast(actEl.dataset.msg);
    } else if (action === 'set-reader-provider') {
      State.readerProviderFilter = actEl.dataset.val;
      renderReadersView();
    } else if (action === 'generate-access-key') {
      const prefix = Math.random().toString(36).substring(2, 6).toUpperCase();
      State.accessKeys.unshift({ id: `ak-${Date.now()}`, prefix, label: 'New Campaign Key', campaign: 'Manual', tier_id: 't-tyrant', max_uses: 25, uses: 0, status: 'active', created_at: 'Just now' });
      renderAdminAccessView();
      toast(`Generated key ${prefix}••••`);
    } else if (action === 'insert-ai-editor') {
      navigate('writer/editor');
      toast('Inserted AI response into active chapter');
    } else if (action === 'format-settings-json') {
      try {
        State.siteSettingsJson = JSON.stringify(JSON.parse($('#settings-json-area')?.value || State.siteSettingsJson), null, 2);
        renderAdminSettingsView();
        toast('Formatted site_settings JSON');
      } catch {
        toast('Invalid JSON — fix syntax first', true);
      }
    }
  });

  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'comm-ch-filter') {
      State.communityChapterFilter = t.value;
      renderAdminCommunityView();
      return;
    }
    if (t.dataset.action === 'set-sum-mode-select') {
      State.summaryMode = t.value;
      renderSummariesView();
      return;
    }
    if (t.dataset.action === 'toggle-ch-select') {
      if (t.checked) State.selectedChapterIds.add(t.dataset.id);
      else State.selectedChapterIds.delete(t.dataset.id);
      renderChaptersView();
    } else if (t.dataset.action === 'toggle-all-ch') {
      const list = getFilteredChapters();
      if (t.checked) list.forEach(c => State.selectedChapterIds.add(c.id));
      else State.selectedChapterIds.clear();
      renderChaptersView();
    } else if (t.id === 'ch-sort') {
      State.chapterSort = t.value;
      renderChaptersView();
    } else if (t.id === 'ed-tier-select') {
      const ch = State.chapters.find(c => c.id === State.activeChapterId);
      if (ch) ch.required_tier_id = t.value;
      renderEditorView();
    } else if (t.dataset.action === 'toggle-ctx-select') {
      if (t.checked) State.selectedContextIds.add(t.dataset.id);
      else State.selectedContextIds.delete(t.dataset.id);
      renderContextView();
    }
  });

  document.addEventListener('input', (e) => {
    const t = e.target;
    if (t.id === 'ch-search') {
      State.chapterSearch = t.value;
      renderChaptersView();
      $('#ch-search')?.focus();
    } else if (t.id === 'ctx-search') {
      State.contextSearch = t.value;
      renderContextView();
      $('#ctx-search')?.focus();
    } else if (t.id === 'reader-search') {
      State.readerSearch = t.value;
      renderReadersView();
      $('#reader-search')?.focus();
    } else if (t.id === 'gal-search') {
      State.gallerySearch = t.value;
      renderAdminGalleryView();
      $('#gal-search')?.focus();
    } else if (t.id === 'embed-picker-search') {
      State.mediaEmbedSearch = t.value;
      renderEditorView();
      $('#embed-picker-search')?.focus();
    } else if (t.id === 'prose-canvas' || t.id === 'ed-ch-title') {
      State.editorSaveState = 'dirty';
      const pill = $('.save-pill');
      if (pill && !State.saveUncertain) {
        pill.dataset.state = 'dirty';
        const ch = State.chapters.find(c => c.id === State.activeChapterId);
        pill.textContent = ch?.is_published ? 'Published · Unsaved live edits' : 'Unsaved draft';
      }
    }
  });

  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === '\\') {
      if (State.route === 'writer/editor') {
        e.preventDefault();
        State.focusMode = !State.focusMode;
        renderAll();
      }
    }
    if (e.key === 'Escape' && State.dossierMode) {
      State.dossierMode = null;
      renderDossier();
    }
  });

  $('#dossier-backdrop')?.addEventListener('click', () => {
    State.dossierMode = null;
    renderDossier();
  });

  window.addEventListener('hashchange', () => {
    navigate(parseHash());
  });

  // Boot
  navigate(parseHash());
})();
