# Anywhere Circuit (working title)

Draw a circuit on a map of any place, press one button, and race it minutes
later as a 3D track built from public data: the real terrain, the real aerial
photo on the ground and the real buildings beside you. It plays like a
time-attack stunt racer: short laps, instant restart, ghosts and medals.

Status: plan (2026-11-02). No code yet. Decisions pending are at the end.

**Picking this up later (checked 2026-12-16):**

1. Read this file from start to end. The [Codex review](#review-by-codex-2026-11-02-not-yet-folded-into-the-sections-above)
   is not yet merged into the plan, and the
   [pending decisions](#decisions-pending-oriol) block all the code.
2. Once Oriol has answered decisions 0 to 9, rewrite the plan with those
   answers and the Codex review. Then create the game's home (decision 1) and
   start M0 with its driving gate.
3. The public data was probed on 2026-11-02. Before building on any source,
   probe it again with the requests in [Public data](#public-data-as-tested-on-2026-11-02),
   because services and their terms change. The probe scripts were temporary
   files and are gone; those requests are enough to write them again.
4. Lessons that apply to other projects go in the video-games skill's field
   notes (`LLM_SKILLS/skills/video-games/references/field-notes.md`, entry of
   2026-11-02). Things only Oriol can do go in [USER_TODO.md](../../USER_TODO.md).

This file sits in `docs/plans/` on purpose. A `PLAN.md` under `games/` would
appear on the kids' TV launcher as a "coming soon" card, and this game does
not follow the PixelPals formula: it has a map editor with search and text,
and its driving is hard.

## The call on the engine: not Godot, a web stack

The target list decides it: browser, Android, iOS and Steam Deck, with a map
editor at the centre of the game.

- **The editor and the data pipeline are web work.** Slippy maps, vector
  tiles, place search and fetching from public geoservices all have mature
  JavaScript tools. In Godot we would write them from scratch or bridge to
  JavaScript.
- **Godot's web export is its weak target for 3D.** Guides from 2026 describe
  it as WebGL2 through the Compatibility renderer, with single-threaded export
  as the safe choice for iOS. These are secondary sources and we did not test
  it. We don't need to, because the first point is already enough.
- **What we give up:** the shared `players.gd`, `art.gd` and `sfx.gd`, the
  launcher integration and the GUT test setup. Nothing in `shared/` carries
  over, so a separate repo costs little (see the first pending decision).

| Part | Pick | GitHub stars (checked 2026-11-02) | Note |
|---|---|---|---|
| 3D rendering | three.js | 117k | WebGL2 first; its WebGPU renderer can come later |
| Map editor | MapLibre GL JS | 12k | |
| Driving physics | our own raycast car | ours | Handling is the game, so it should be ours; fixed time step |
| Collision queries | three-mesh-bvh | 3.5k | Wheel rays against the track mesh |
| Compressed textures | Basis Universal (KTX2) | 3.1k | Keeps phone GPU memory down |
| Reprojection and parsing | proj4js, fast-xml-parser, geotiff.js | 2.2k, 3.1k, 1.1k | geotiff.js only if we read IGN's GeoTIFFs |
| Store builds, if wanted | Capacitor | 17k | Existing `capacitor-android` and `capacitor-ios` skills |
| Tests | Vitest, Playwright | 17k, 99k | Playwright also captures WebGL frames for inspection |

Not chosen:

- **Rapier, under review:** `dimforge/rapier` has 6.0k stars and passes the
  rule. Its JavaScript bindings now live in that repo (the old 698-star
  `rapier.js` repo is archived). Codex's review recommends it for chassis
  collision, so this choice may change.
- **Babylon.js with Havok:** a good engine, but three.js has the larger
  ecosystem and we write the car physics either way.
- **Unity:** guides rate it stronger for heavy 3D on the web, but its
  editor-centred workflow suits text-based, agent-driven work poorly, and the
  map editor would still be the same problem as in Godot.

Mapterhorn has 425 stars, below the 1k bar. It is a public data service, not
something we install, so the plan uses it behind a replaceable interface with
IGN as the fallback. This exception is called out for Oriol to accept or
refuse.

## Gameplay

- **Time attack:** 30 seconds to 3 minutes per lap, one-button instant restart.
- **Checkpoints:** a respawn button returns you to the last checkpoint at once.
- **Ghosts, no car collisions:** you race your own best lap and those of family
  members. Ghosts are recorded position samples, so they don't depend on
  deterministic physics.
- **Arcade handling:** drift, air control and bouncy landings, tuned by feel.
- **Surfaces read from the real world:** asphalt on the ribbon, slippery grass
  and dirt off it, and water that respawns you. Off-road is slow, not fatal.
- **Medals:** a bot drives each generated track to set the bronze, silver and
  gold times. The same bot proves the track can be driven.
- **Stunt pieces (later):** boost pads, ramps and loops placed on the route in
  the editor.
- **Input:** keyboard, gamepad and touch from the first milestone.
- **Kids' co-pilot mode (optional, later):** the 5-year-old picks the horn or
  boost, the 2-year-old's any button sets off confetti and never affects the
  run. A real slowdown or steering assist comes from a separate easy mode.

"Trackmania" names the inspiration only. Its name, art and track formats stay
out of the game.

## From a line on a map to a track

Two drawing modes share one pipeline:

- **Free:** the line goes anywhere, over fields and through hills.
- **Snap to roads:** the line follows the road network, for racing your own
  streets or a mountain pass.

The baker turns the line into one self-contained track package:

1. **Route.** Smooth the control points into a spline, or route across the road
   graph from vector tiles. Project to a local metric frame at 1:1 scale.
2. **Check.** Measure the length, the grades and the tightest curves, and flag
   any self-crossing. The editor marks problems on the map before baking.
3. **Elevation.** Sample the terrain along the line, then smooth it to drivable
   grades without losing the character of the climb.
4. **Ribbon.** Build the road with width, banking and barriers. Blend the
   terrain into it with cut and fill, and add a bridge or tunnel where the gap
   is too big. Use OSM's bridge and tunnel flags when snapped.
5. **Terrain.** Fine heightmap in a corridor of a few hundred metres, coarse out
   to the horizon so that real skylines and mountains stay visible, with the
   orthophoto draped over both.
6. **Buildings.** Catastro footprints extruded from their floor counts, with
   roof colour taken from the photo and generated facades. Anything on the road
   is removed.
7. **Scatter.** Trees from land cover, plus water, rail and lamp posts from OSM.
8. **Package.** Merged meshes per chunk with levels of detail, compressed
   textures, the collision mesh and a manifest listing every source, its date
   and its attribution.
9. **Validate.** The bot drives it and sets the medal times.

**Bake once, then play the package.** That is how a track can feel solid and
fair. A world streamed live while you drive is what the closest existing game
does: reviews of [hop.earth](https://hop.earth), a browser driving game on
OpenStreetMap, describe stutters, bugs and sparse, repetitive cities. A baked
track also loads offline and is the same for everybody who races it, which is
what makes a ghost comparison fair.

**The baker is one TypeScript library that runs in two places.** It starts in a
Web Worker on the player's device, because every source below sent
`Access-Control-Allow-Origin: *`. That means no server and no running cost at
family scale, with packages stored locally (OPFS) and shared as a file. It can
move behind a small server if phones prove too slow or the game goes public,
with Cloudflare R2 for shared tracks. Keeping it in one library makes that
migration a deployment change, not a rewrite.

## Public data, as tested on 2026-11-02

All of these were called from this machine, around Barcelona unless noted.

| Source | Gives | What we saw | Licence |
|---|---|---|---|
| Mapterhorn | Terrain tiles, global (Terrarium WebP, 512 px) | Works; CORS open. z16 answered at all 7 test points, z17 at only 2 of the 7 (Pica d'Estats and Mulhacén) | Depends on the upstream source; **to verify** on its attribution page |
| IGN MDT, WCS | Spain's terrain model, 5 m (`Elevacion*_5`) and coarser | Capabilities answer; CORS open. **Coverage download not tried yet** | Listed as CC BY 4.0 |
| IGN PNOA, WMTS | Aerial photo, all Spain | Tile fetched; CORS open | Listed as CC BY 4.0 |
| ICGC ortho, WMTS | Aerial photo, Catalonia | Tile fetched; CORS open | CC BY 4.0 per ICGC for its products; **to verify** for this service |
| ICGC 2 m model | Catalonia terrain from LiDAR, stated 0.15 m error | WMS answers, which gives images, not heights. Two guessed WCS URLs returned 404. Finer data (down to 0.5 m in ICGC's catalogue) means **a download pipeline, not tested** | CC BY 4.0 per ICGC |
| Catastro INSPIRE, WFS | Building parts with floor counts | Works with `typenames=BuildingPart` and a bbox; CORS open. A 300 x 300 m block of the Eixample returned 3.6 MB of XML with floor counts of 0 to 10. The `Building` type has none (all nil) | **To verify** |
| OpenFreeMap (OSM) | Roads, land cover, water; max z14 | Works; CORS open. 1.3 MB for a central Barcelona tile. Its 47 building features hold 21,204 polygons grouped by height, so **OSM footprints are present**. How good they and their heights are against Catastro has not been compared | ODbL, attribution required |
| Overpass (OSM) | Live OSM queries | Returned 502 and 406 during testing, cause not diagnosed | **Not a runtime dependency** |
| Overture Maps | Buildings and more, global | Catalog answers; not evaluated | To check, as the fallback outside Catastro |
| Google 3D Tiles | Photorealistic city meshes | Not tested. Google's policies prohibit unauthorised caching and offline use, which a baked track needs | **Excluded** |

Terrain spot check, Mapterhorn z15, highest point within 1.5 km against the
published summit height:

| Summit | Published | Measured | Difference |
|---|---|---|---|
| Pica d'Estats | 3143 m | 3142.8 m | -0.2 m |
| Turó de l'Home | 1706 m | 1705.5 m | -0.5 m |
| Teide | 3715 m | 3713.9 m | -1.1 m |
| Mulhacén | 3479 m | 3477.6 m | -1.4 m |
| Tibidabo | 512 m | 517.8 m | +5.8 m |
| Puig Major | 1445 m | 1437.1 m | -7.9 m |

That is six points, a sanity check only. It says nothing yet about local slopes
or road height along a racing line, which still need a comparison on a real
route. Tibidabo and Puig Major have structures or a graded summit, which could
explain their gaps; we did not check. Mapterhorn's true source resolution in
Spain is also unverified: a z16 tile is about 0.9 m per pixel here, but that
may be upsampled from 5 m, so it should not be quoted as 1 m data.

Consequences:

- **Catastro is the heavy part.** Extrapolating that block, the dense worst case
  is about 40 MB of XML per km², so about 80 MB for a 5 km circuit with a 400 m
  wide corridor. Bake it once and cache by area. Never fetch it at play time.
- **Coordinate zones differ.** The queries use EPSG:25831 in Catalonia, and the
  rest of Spain uses other zones (25830, the Canaries separately).
- **Catastro should not cover the Basque Country or Navarra**, which keep their
  own cadastres. This is from general knowledge, not a test. M4 tests it and
  falls back to OSM or Overture.
- **Floor count 0 is common** (320 of 1,431 parts in that block) and
  probably means underground parts and courtyards. It needs filtering.

## How accurate it can honestly be

| Reachable with open data | Not available |
|---|---|
| Real ground shape, within metres on the checks above | Photogrammetric city meshes (Google's are excluded) |
| Real aerial photo on the ground, at 25 to 50 cm (IGN's stated range) | Real facades: they are generated, so a street looks plausible, not identical |
| Every building in the right place and footprint, at a height from its floor count | Real roof shapes (flat at first) |
| Real roads, junctions, bridges, tunnels and water | Landmarks such as the Sagrada Família: only boxes unless we model a few by hand |

From above it should look like the real place. At street level you'd know where
you are from the layout, the hills and the skyline. It won't be Street View.

In Catalonia, ICGC's LiDAR surface model could give real building heights and
tree canopy later (surface minus terrain). That would be our highest-fidelity
area and is why Catalonia goes first.

## Platforms

Nothing here has been tested on a device yet, so M0 is there to find out.

| Platform | Route | Unknowns |
|---|---|---|
| Desktop browser, TV PC | Web, installable PWA | None expected |
| Android | Web or PWA, Capacitor for the store | Bake time and memory on a mid-range phone |
| iOS | Web, Capacitor for the App Store | Memory limits, whether Apple accepts a wrapped web game, Gamepad API support |
| Steam Deck | Chromium as a non-Steam shortcut; Tauri if that falls short | Fullscreen in Game Mode, Steam Input as a gamepad |

Hosting is a static site on Cloudflare Pages in the personal account. Budgets to
hold M0 to: 60 fps on a mid-range phone, no more than about 60 MB for a 5 km
package and a bake under about 2 minutes on a laptop. These are starting
targets, not measured figures.

## Milestones

Each one ends with something to play or judge. M0 can overturn the engine call.

- **M0, prove the stack (days).** One hardcoded circuit on Montjuïc, baked by a
  script from real terrain and photo, with a placeholder car. Run it on an
  iPhone, an Android phone, the Deck and the TV PC. Record frame rate and memory.
  If phones can't hold it, reduce the budgets or revisit the engine here.
- **M1, is it fun?** The same track with real handling, checkpoints, timer,
  respawn, ghost, keyboard, pad and touch, plus the attribution panel. Oriol
  playtests it as a grey box before any art work.
- **M2, draw it yourself.** Editor with place search, free line and snap to roads,
  checks on the map, baking in a Web Worker, local track library, share by file.
  Catalonia only.
- **M3, make it the real place.** Catastro buildings, facades, trees, water,
  levels of detail, bridges and tunnels, medals from the bot.
- **M4, all of Spain.** The test set below, plus fallbacks where data is missing.
- **M5, depth.** Stunt pieces, surfaces, sound, more cars, the kids' mode.
- **M6, publish, only if chosen.** Links to shared tracks, online ghosts, store
  builds, and the sites and legal review below.

### The test set

"Spain and Catalonia work" means every one of these bakes, is drivable and has
been looked at in captured frames:

| Place | What it tests |
|---|---|
| Eixample, Barcelona | Dense city, heaviest Catastro area |
| Montjuïc | Hills, parks and the 2 m data when added |
| Circuit de Barcelona-Catalunya | Comparing the result with a place everyone knows |
| Coll de Pal or Port del Cantó | Pyrenean hairpins, snap to roads |
| Delta de l'Ebre | Flat ground and water |
| Madrid centre | Zone 30, a different data region |
| Sierra Nevada | Extreme height range |
| Mallorca, Serra de Tramuntana | Island, the coast road |
| Tenerife, Teide | Canaries, its own coordinate system |
| Bilbao or Pamplona | Own cadastre, building fallback |

## How we verify it

- **Unit tests** for the geometry, the parsers and the car model.
- **Bot runs** on every track in the test set: it finishes without falling
  through anything, and its time is reasonable.
- **Captured frames** through Playwright from a scripted run, looked at before
  claiming anything works, following the root `CLAUDE.md` rule.
- **Golden data:** one small snapshot of source data per test place, so tests
  neither need the network nor hit public services.
- **Real devices:** an agent can't test these, so Oriol runs each milestone's
  check and it goes in [USER_TODO.md](../../USER_TODO.md).

## Main risks

| Risk | What we would do |
|---|---|
| A map-derived track is janky to drive (noted about this kind of game) | Our smoothing and cut and fill are the core work, and the bot detects bad tracks |
| Phones can't hold the scene or the bake | M0 measures it early; bake on a server if needed |
| A public service blocks us, changes or goes down | Each source behind an interface, a polite request rate, a cache, a fallback (IGN for Mapterhorn, Overture for Catastro) |
| Scope, the biggest one | Each milestone is playable on its own, and M1 can end the project cheaply if it isn't fun |
| Fan-made characters or cars | Never in this game if it can go public; the original-only cast rule applies |

## Licences and rules that apply

- **An attribution panel from M1**, with what each track used, carried in its
  manifest. CC BY and ODbL both require credit.
- **Before publishing:** verify the licences marked above, check what ODbL
  means for shared tracks containing OSM data, and run the `eu-law` skill.
- **Art and sound still come from our code**, and public geodata is data rather
  than generated art. Procedural facades, cars and synthesized sound follow the
  monorepo's rule.
- **All UI text goes through i18n catalogs from day one** (ca, es, en, sentence
  case). This is the first game here with text.
- **If it becomes a public product,** the house rule adds a commercial site and a
  docs site, so that is part of the decision below.

## Review by Codex (2026-11-02), not yet folded into the sections above

Codex reviewed this plan and broadly agreed with the web stack and baked
tracks. Its main point is that the hard part is not the engine but turning any
drawn line into a good track automatically. Two facts it raised were checked and
are already corrected above: OpenFreeMap's buildings, and Rapier's star count.

Changes to make when the plan is next revised:

- **Two gates in M0, with no "days" estimate.** First a *driving gate*: a
  hand-designed grey track, restart, chassis collisions and a ghost, on real
  devices with keyboard, pad and touch. The test is whether Oriol wants another
  lap. Then a *geography gate*: one hilly circuit, one familiar street and one
  dense-building scene, baked from a saved data snapshot. It checks street-level
  recognition, collision seams, bake time and peak memory, and frame times after
  a 10 to 15 minute session.
- **A narrower first promise:** "a race course through a recognisable real
  landscape". Mark the changes the generator makes to the real place, and
  reject or flag unsupported shapes (tunnels, stacked crossings) instead of
  promising "any circuit" from the start.
- **Road snapping needs a real routing graph.** Display tiles don't guarantee
  how roads connect. Bridges and tunnels need real 3D geometry, because a
  heightmap can't represent them. Add one overpass and one hairpin to the
  early tests, even if the first version rejects them.
- **Street-level look.** Roofs and tree canopies stay painted on the ground in
  the aerial photo once buildings are extruded. Use procedural road and pavement
  materials near the car and test this in the geography gate.
- **Physics.** Test Rapier (6.0k stars) for chassis and wall collisions in the
  driving gate, keeping the handling model ours. Claude's view: test it, don't
  commit to it yet.
- **Baking.** Run the full pipeline on a laptop first, then in a Web Worker.
  Moving the baker to a server would be more than a deployment change. Budget
  peak memory separately from package size: 25 cm imagery for a 5 km x 400 m
  corridor is about 128 MB for one uncompressed RGBA image.
- **Packages and ghosts carry versions:** a content hash, schema and generator
  versions, the source provenance and one collision geometry for every device.
  Ghosts also record the track hash, handling version and checkpoint splits.
  OPFS storage can be evicted, so tracks need an export path.
- **Medals wait.** The bot is a diagnostic tool until bot difficulty is shown
  to match human difficulty.
- **Steam Deck.** Tauri is not an easy fallback, because it uses WebKitGTK on
  Linux rather than Chromium. Test Chromium first.
- **Licences now, not at publication.** Open CORS is not permission to cache
  and redistribute. Check each source's terms before the package format depends
  on it. IGN counts as the fallback only once a real elevation download has gone
  through the baker.

Claude disagrees with one point. Codex suggests a web editor could feed a Godot
racing runtime, but that splits the geometry code across two languages and two
codebases. The web stack stays the recommendation unless M0 fails on phones.

## Decisions pending (Oriol)

The recommendations are what this plan assumes until told otherwise.

0. **What is the dream?** Racing through recognisable real landscapes, or
   driving your actual street? This changes the first test and what "accurate"
   has to mean. Raised by Codex's review.

1. **Home.** Recommended: its own repo, because nothing in `shared/` carries over
   and the monorepo's rules are about something else. The TV launcher can still
   open it as a link. The alternative is a new top-level folder here.
2. **Audience.** Recommended: a family game first, with nothing that blocks
   publishing later. A public product from the start adds the sites, moderation
   of shared tracks and a serious server budget.
3. **Who plays.** Recommended: Oriol and older players time-attacking, with the
   kids' mode as a later add-on. If the 5-year-old should be able to drive it
   early, the handling and M1 change.
4. **Track shape.** Recommended: both free line and snap to roads, with free first
   in M2 because it is the simpler one and shows the terrain best.
5. **Realism.** How far to push at street level: "correct layout with generated
   facades" as described, or also hand-model some landmarks you care about?
6. **First place.** Montjuïc is assumed for M0. A place the family knows, such as
   your own town or street, may be a better first test.
7. **Stores.** Recommended: web and PWA only until M6, so the Apple question can
   wait.
8. **Online.** Recommended: ghosts shared by file until M6, no accounts before.
9. **Mapterhorn's 425 stars.** Accept it as a data service behind an interface, or
   start with IGN's 5 m only and give up easy coverage outside Spain?
