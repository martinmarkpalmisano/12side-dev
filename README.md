# 12side-dev

Development and staging environment for [12side](https://12side.app/).

[Open DEV](https://martinmarkpalmisano.github.io/12side-dev/) · [Production repository](https://github.com/martinmarkpalmisano/12side)

**DEV release** · v222. Add spot now accepts pasted decimal coordinates. The map centres on a draggable pin and runs the same location and nearby-spot checks as a map tap. No database changes are required.

DEV uses its own Supabase project, browser authentication storage, redirect URL, Geoapify key and Google OAuth client (testing). `dev-config.js` contains DEV browser configuration; production secrets and accounts must never be copied into DEV. DEV branding is intentionally distinct. Public DEV [Privacy Policy](https://martinmarkpalmisano.github.io/12side-dev/privacy.html) and [Terms of Service](https://martinmarkpalmisano.github.io/12side-dev/terms.html).

## Product vision

**Informational relevance takes precedence over popularity.**

What matters is how useful information is to riders in a particular place and time, not how popular its author is.

12side is a map-first social platform for kitesurfing, surfing and wing sports. It helps riders discover relevant activity at local spots, share conditions and meet other riders without first building a network of followers.

Traditional social networks organize discovery around people and their audiences. 12side instead organizes discovery around a place, a shared sport and the activity happening there. A rider arriving at an unfamiliar spot can discover local activity and connect with people they have never met.

The goal is not to maximize screen time, but to make time spent outside more connected and meaningful. Posts and planned sessions express reported activity and intentions, not verified physical presence.

**Gratification comes from the experiences we accumulate in the physical world, not from digital popularity.**

## Current product

### Map: discover relevant activity

Map opens by default after login. Choose a region and sport to discover activity across all of its compatible spots, without having to tap an individual marker. If no spots support the selected sport, the map remains framed on the registered spots of the selected region (or the worldwide catalogue) without showing incompatible markers. An empty catalogue uses a neutral world view.

A spot's marker displays an **activity count**, not a rider count:

`activity = posts published or receiving a new comment today + active sessions (today and upcoming)`

- Each post and session counts once; multiple posts by the same rider are counted separately. Participant totals do not contribute to the marker.
- A future session contributes from the moment it is published until the end of its scheduled day in the spot's local time zone, even after its planned start time.
- At the spot's local midnight, posts without activity in the new day and expired sessions stop contributing. A new comment can reactivate an older post; likes never reactivate it. Each post counts once even with multiple comments. Removing the last qualifying comment from an older post removes its relevance. Future sessions remain relevant.
- Green markers with a subtle halo signal activity; grey zero markers signal no relevant activity. An ellipsis indicates the full activity count has not been loaded.
- The selected sport filter applies to both posts and sessions. Worldwide posts without a spot never contribute.

Below the map, two feeds are available:

| Section | Contents |
| --- | --- |
| **Activity** | Posts published or receiving a new comment today, and all active sessions including future sessions |
| **Previous activity** | Older posts without a new comment today, and expired sessions |

Both sections combine posts and sessions and sort by publication timestamp (`created_at`, newest first), not the session's scheduled start time. Session cards retain their actual planned date and time. Riders can join, leave or share active sessions directly from Map. At local midnight, content moves from Activity to Previous activity as appropriate.

Tap a spot to filter its activity and temporarily hide other markers. The app scrolls to the selected spot's activity; **Show all spots** returns to the region's map, restores its framing and shows the regional feed again. Refresh reloads community information. Reduced-motion preferences are respected.

### Geographic discovery and sport filters

- The centered header region selector shows countries in alphabetical order, collapsed by default. Expand a country to select a region; Worldwide is immediately available at the top.
- Regions with relevant posts (published or receiving a new comment today) or active and upcoming sessions matching the active sport filter receive a green highlight without a post, session or rider count. Region rows show the number of registered spots, not popularity.
- Kitesurfing, Surfing and Wing filters apply to community discovery and posting. Spot/sport compatibility is managed in the database.
- Optional startup geolocation selects the nearest supported region when a registered spot is within 150 km. Otherwise it falls back to the rider's saved default region (Worldwide by default). The explicit **My location** action can center the worldwide map on the device position when no registered spots are nearby. Device coordinates are not persisted in Supabase.
- Set a private default region in You → Settings. This account-level preference follows the rider across devices; temporary changes through the header do not overwrite it.

### Beach and post creation

Beach is the community feed for the selected region and sport. Riders can share messages, optional photographs and wind speed in knots, like posts and comment. The feed does not require following other riders.

Post refreshes traverse the history using the last publication timestamp and UUID as the next-page cursor, preserving the existing publication order. A newer post arriving above an already-read cursor, or a deletion of an already-read row, is reflected by the next refresh; separate HTTP requests are not a transactional snapshot.

Create a post from **Map**, **Beach** or the bottom **Post** tab:

1. Use **Create post** above the map or regional feed, or tap Post.
2. Choose a compatible sport and a spot in the selected region. The sport filter is preselected when compatible.
3. Add a message and optionally a photo or wind speed, then publish.

The region can be changed directly from the header inside the composer. Compatible sports and spots update without discarding text, wind or the selected photo. **Create post here** on a specific spot preselects and fixes that spot until the region is changed. Publishing from Beach returns to Beach; Map and Post return to the appropriate map view for spot-based posts.

With Worldwide selected, riders may choose a physical spot or **Worldwide (no spot)** to start a global conversation. Sport selection is still required. A global post appears in Beach when Worldwide is selected and in the author's post history; it does not appear on Map, activate markers or add a visited spot. Global posting returns to Beach.

Photos span the full width of the post card with square corners; the existing card layout is retained. Post timestamps are generated at publication, displayed in the spot's local time (device local time for global posts), and show **Today** or **Yesterday** with the time for the current or preceding local day. Open post labels update at local midnight without replacing the cards. Sessions scheduled for the current local day show **Today** with their time and time zone. The composer does not request a session time.

Users can delete their own posts and edit or delete their own comments. Comment actions use pencil and trash icons on the right and deletion requires confirmation. Only the comment content is editable; database policies enforce authorship.

Tapping **Post** again keeps the open draft. When a rider changes the text, wind, photo, sport or spot, the app asks before leaving via the tabs, the back button in the form, notifications or **Update 12side**. This also protects **Check publication** during an uncertain photo submission. A rider who chooses to leave loses the draft. The app keeps it in memory only.

The fields in a post, session plan or comment edit are locked from submission until the result arrives. A rejected write restores the editable fields. During a photo check the existing recovery controls remain in charge. The input for a new comment stays editable for the next message.

For a post without a photo or a new comment, 12side checks uncertain saves by rider and request UUID when migration 17 is present. Submitting the same draft again checks first and reuses the UUID if the row is still absent. A failed check leaves the draft available. A separately submitted message after confirmation gets a fresh UUID even when the text matches. The app keeps unresolved attempts in memory only, scoped to the current account and page. Check existing activity before recreating a draft after closing or reloading the app.

On the older schema, an explicit missing-column rejection permits one ordinary insert. If its result is uncertain, the app blocks an immediate replay and asks the rider to check existing activity. Confirming a separate draft unlocks a future submission without sending anything. When a comment is saved, the form clears the original text only if it still matches. A newer draft survives the refresh.

If a photo post loses its response, the app keeps the image and checks the signed-in rider’s posts for its unique upload path. **Check publication** only reads the result. If no post is visible yet, **Use as new draft** requires confirmation and leaves the original upload untouched. Only an explicit database rejection triggers immediate removal of an unused photo. The check is tied to the open form. Closing it can leave an unlinked upload until account cleanup.

### Sessions: from planning to collective memory

Sessions is both an outing-planning tool and a history of local sporting activity.

- Plan a session at a compatible spot with a future date and time interpreted in the spot's time zone. Both Map and Sessions use the region selected in the header (Worldwide allows registered spots globally); a plan opened from a specific marker retains that spot until the region changes. Changing region preserves the entered date, local time and message, retains compatible selections and requires reselection when necessary.
- After a confirmed save, the planner closes immediately and the returned session appears in the catalogue. If the list fails to refresh, the saved session is retained and Refresh retries the read. An uncertain save opens My sessions with a reminder to check the list before planning again. The old form cannot submit a second time.
- Join or leave an active session, view registered rider profiles, share it, or cancel a session you organize. Shared-session links and session notifications resolve the same session catalogue as Map and Sessions; open detail pages update on the existing background refresh without clearing unchanged cards. Historical deep links are refreshed by ID when outside the recent range; failed reads retain previously loaded information with a retry option.
- A confirmed Join, Leave or Cancel updates the shared catalogue before the refresh. If the read fails, the app keeps the confirmed change and shows a notice. Refresh retries the read without repeating the action.
- Registration remains open until the end of the scheduled local calendar day, including after the planned start time; future sessions are joinable before that day.
- Both recent and historical session reads continue from the last start time and ID. A cancellation on an earlier page no longer shifts the next page. A new session above the cursor or the removal of an already loaded row is reflected on the next refresh.
- If a refresh fails after a successful read, Sessions keeps the last results and identifies which range is stale. Each warning clears when its own range loads again, even if its rows are unchanged.
- The Sessions tab lists **Today & upcoming sessions** by earliest scheduled start, and past sessions by scheduled start descending (ten initially, more on demand). Region, Worldwide and My sessions filters are available.
- Past sessions are read-only in the interface and remain part of the community's history. Cancelled sessions are removed. No history expiry is imposed.
- A green badge on Sessions signals relevant sessions organized by other riders that have not been viewed in the selected region. Seen state is local per account/device, not synchronized.

Map presents sessions alongside posts, using publication time instead of scheduled start time to order each activity section.

Planned sessions and participant lists are records of intentions and registrations, not proof of attendance or that an outing took place.

### Rider Journey: collect places, not followers

Tap **Spots visited** in your profile or another rider's profile to explore a worldwide map of their recorded activity.

| Map | Purpose | Markers |
| --- | --- | --- |
| Map | Current and relevant community activity | Total of relevant posts and active sessions |
| Rider Journey | A rider's personal geographic history | One flag per distinct spot with a published post |

Flags are collected automatically from spot-based posts across all regions and sports. Repeated posts at the same spot do not create another flag. Tap a flag to see location, post count and sports; the list below the map also lets riders locate a spot.

This is exploration-oriented gamification: the collection grows through shared experiences, not popularity. Flags are records of published activity rather than GPS-verified visits. No additional location history is collected. Deleting all posts at a spot removes its flag; global posts and session participation do not create flags.

### Community-created spots

If a spot is missing, use **Add spot**. Enter the name, select sports and place a pin. Tap the map or paste a decimal pair such as (41.1377450, 16.8249320) in **Spot location**. Latitude comes first. Parentheses are optional and negative values work for south and west. For manual entry, select **Find on map** or press Enter. The orange pin can still be dragged. Finding a point never creates a spot. Edited coordinates must be applied or replaced with a map selection before saving.

Geoapify reverse geocoding retrieves country, region and IANA time zone; the rider controls the actual pin location. Geographic fields are read-only; incomplete or invalid results prevent submission. Matches more than 500 m away generate a warning, with extra guidance for matches more than 5 km away.

The app reads spots, sports and their associations in primary key order at startup and before opening the post or session form. It uses the filtered row count and advances by the number returned. Failed pages, duplicate keys or a change in the reported total leave the previous catalogue in place. Targeted lookups use the same paging rules.

New spots and their sport associations are created immediately through an authenticated, validated database function; there is no prior approval requirement. The composer opens with the new spot preselected, but posting is optional. Other riders see new spots on catalogue refresh.

The database blocks spots within 10 m of an existing location, requires duplicate confirmation within 500 m and limits creation to five spots per account per rolling 24 hours. Creator attribution and historical submissions are preserved. Geographic API results are validated in the frontend, not independently verified by the server. The catalogue grows dynamically; coordinates, sport compatibility and local access information are community information, not safety advice.

### Accounts, notifications and sharing

- Email/password registration, email confirmation, password recovery, Google sign-in and automatic rider profile creation are supported. Profiles show biography, posts, recorded spots and sports, without a follow relationship.
- **Save default region** updates only the preference and its confirmation in Settings. Unsaved name, username and bio remain in place until the rider saves the profile or leaves the screen.
- The spot submission history in Settings updates separately, including on failure and retry. The profile fields and selected region stay in place. Returning from a profile after reopening the inbox restores the original destination and checks it again by ID.
- In-app notifications cover likes and comments on your posts and riders joining sessions you organize. Unread counts and direct navigation are supported. Opening a like or comment notification fetches the referenced post with its current comments and likes, updates the shared post catalogue, and shows a retry if the targeted read fails. Join notifications are removed when the participant leaves or the session is cancelled. No device push notifications are implemented.
- The inbox polls unread counts and the visible notification window. Confirmed read receipts immediately reconcile the local badge and rows, discard older reads and schedule a fresh read without delaying navigation. Load more expands the current window by 50; refreshes retain that depth, reconcile keyed rows in place and preserve the scroll anchor. The current prefix is retrieved using a descending timestamp/UUID cursor rather than a moving offset; a failed warm read retains the last complete list. Counts and rows are separate REST requests, not one transactional snapshot; concurrent writes from other devices converge on the next refresh. Fetching deeper windows costs additional reads while the inbox is open.
- Share the app from the header, or share a specific spot or session using native sharing or a copyable invitation. Production destination links use `https://12side.app/?spot=ID` and `https://12side.app/?session=UUID`. Community content requires authentication. The shared destination can be recovered within the same browser tab for up to 24 hours after sign-in; a separate confirmation-email tab may require reopening the link. Cancelled sessions display an unavailable message.
- If an authenticated profile no longer exists or a session is unrecoverable, startup resets only the environment-specific local authentication state and returns to sign-in. Temporary startup failures provide retry and back-to-sign-in controls.

### Installation, help and account settings

12side is a mobile-first web application that can be added to the home screen without an app-store download; Internet access is required.

- On iPhone, open the app in Safari. If Share is not directly visible, open the **Page Menu** (the three horizontal lines beside the address bar), then Share. Use View More/More if necessary, choose Add to Home Screen and confirm Add.
- On Android, open the app in Chrome and use the browser menu to add it to the home screen or install it if available.
- **How to install 12side** is a prominent button in You, with English and Italian instructions. The same installation guide is available in the app share dialog. Instructions are on demand, not an automatic prompt.
- **Info** in Map opens a bilingual English/Italian guide to markers, regional discovery and each section. Its language selector does not change the app's main language.
- After an acknowledged post, like, comment or profile write, the app discards any activity read started before the write and waits for a new snapshot without recreating the map/feed. Ordinary concurrent refreshes continue to share one request. If the new read fails, the UI distinguishes a saved change from a failed refresh, so the rider need not retry the write.
- A version checker offers an update when a new frontend release is available; the version is shown in You. Startup loads the catalogue before all activity and signed photos finish. Subsequent refreshes keep already-loaded activity visible; photos are patched individually, and unchanged cards are not rebuilt. Bounded waits and retry controls reduce indefinite loading.

### Privacy, account deletion and support

Public legal pages are linked from authentication and settings. The service is intended for adults aged 18 or over. Provider retention and transfer arrangements, moderation and account deletion procedures require ongoing operational review.

**Self-service deletion:** You → Settings → Delete my account requires typing DELETE. The app validates the caller, removes their Storage photos and orphaned uploads, then deletes the Auth user. Cascading foreign keys remove associated personal activity; community spot records are retained without attribution. Deleted users' residual access tokens are restricted. Storage and Postgres deletion cannot be atomic: partial failures may need a retry with the same account or manual support. The migration itself does not delete existing accounts.

**Feedback & Support:** the question-mark icon in You opens a private form for signed-in riders. Messages are 3–2000 characters, limited to five per hour and twenty per 24 hours. The server assigns identity and time; unchanged retries reuse a request UUID. Riders cannot read or edit the private inbox. Administrators review `public.support_requests` and set status to new, reviewed or resolved; they may look up the user in Authentication for follow-up. No email is duplicated, no automated email delivery or in-app reply thread is implemented. Account deletion cascades to the user's support requests.

## Architecture

| Layer | Technology |
| --- | --- |
| Frontend | HTML, CSS, vanilla JavaScript |
| Hosting | GitHub Pages, no build required |
| Mapping | Leaflet 1.9.4 + OpenStreetMap |
| Reverse geocoding | Geoapify, separate origin-restricted browser keys |
| Authentication | Supabase Auth (email/password and Google OAuth) |
| Database | Supabase PostgreSQL |
| Images | Private Supabase Storage bucket `post-images` |
| Access control | PostgreSQL Row Level Security and Storage policies |

Cloudflare manages DNS for the production custom domain; GitHub Pages serves the application over HTTPS. DEV has an independent GitHub Pages origin, isolated Supabase project and Geoapify key. The environments use separate Google OAuth clients. Never expose database passwords, service-role credentials or OAuth client secrets in frontend code. Browser-accessible publishable keys are governed by RLS and origin restrictions where applicable.

Authenticated riders can read community content. Owner policies restrict writes; participant registration is checked against the session's local date. Photos are compressed client-side, stored in user-specific folders and retrieved via temporary signed URLs. Account preferences and support requests have narrower access rules.

### Data model

| Table | Purpose |
| --- | --- |
| `auth.users` | Authentication identities and protected account information |
| `public.profiles` | Rider profiles linked to Auth UUIDs |
| `public.sports` | Supported sports |
| `public.spots` | Community spots, geographic context, IANA time zones and creator attribution |
| `public.spot_sports` | Many-to-many spot/sport compatibility |
| `public.posts` | Published reports and global conversations; nullable `spot_id`, sport, author, photo, wind, `created_at` |
| `public.comments` | Post comments; owner-only edit of content and deletion |
| `public.likes` | User/post likes |
| `public.spot_submissions` | Historical submissions and moderation records |
| `public.notifications` | Recipient-only interaction notifications |
| `public.sessions` | Planned outings, `starts_at` and publication `created_at` |
| `public.session_participants` | Registered participants |
| `public.rider_preferences` | Private account-level default region |
| `public.support_requests` | Private feedback/support inbox |

A database trigger creates a profile for new Auth users without overwriting existing profiles. Composite foreign keys enforce compatibility of physical spots and sports for posts and sessions. A null post spot represents Worldwide, not a physical spot. Session eligibility is governed by the local calendar date rather than by the start hour.

### Supabase migrations

Tracked SQL files are applied manually in the correct environment's SQL Editor; publishing the frontend does not apply database migrations automatically. Use the existing database state and migration history; do not blindly execute the initial schema or seed scripts against a populated project.

| Migration | Purpose |
| --- | --- |
| `04_notifications.sql` | Notification inbox and triggers |
| `05_sessions.sql`, `06_session_notifications.sql` | Sessions, participation, notifications |
| `07_normalize_spot_regions.sql` (PROD) | Historical normalization of production regions |
| `08_direct_spot_creation.sql` | Direct spot creation, duplicate and quota safeguards |
| `09_default_region.sql` | Private default-region preference |
| `10_google_profile.sql` | Google-compatible profile creation |
| `11_account_deletion.sql` | Authenticated self-deletion and residual-token restrictions |
| `12_support_requests.sql` | Private support inbox and rate-limited submission |
| `13_comment_editing.sql` | Content-only updates by the comment author |
| `14_worldwide_posts.sql` | Nullable post spot for global conversations |
| `15_session_registration_until_end_of_day.sql` | Registration until the spot's local end of day |
| [`17_text_submission_ids.sql`](supabase/17_text_submission_ids.sql) | Optional request UUIDs and per-rider unique indexes for text posts and comments |

Apply migration 17 to DEV first and reload the app. It adds nullable columns and partial unique indexes on `(user_id, client_request_id)` to both tables. Existing rows, photo posts and older clients may omit the ID. Existing authorship policies remain in force. With a disposable DEV account, test a lost reply and a retry with the same UUID, then test a separate send with a new UUID. One live row per ID is expected. The same text with two distinct IDs should create two rows. A reload or another device starts a separate draft.

Initial schema, security and seed scripts (`01`–`03`) are available in the DEV repository. Migration testing should use isolated accounts, including accounts with photos, sessions and comments. In particular, verify the self-deletion operation against disposable accounts and ensure an unaffected second account and previously issued tokens behave correctly.

### Geographic identity migration (DEV 202 / future production promotion)

- Geoapify reverse geocoding still derives country, region and timezone from the selected map point; coordinates are unchanged. Country-scoped, canonical label keys are used because administrative codes may be missing, and legacy spots do not store provider codes. Known previously normalized aliases (Apulia/Puglia, Canary Islands/Gran Canaria) share a key. Other differently named aliases, or duplicate admin names within one country, require future curated reconciliation.
- Apply [`supabase/16_region_identity.sql`](supabase/16_region_identity.sql) in the **DEV Supabase project first**, then test selecting regions and saving the default region with two same-named regions in different countries. The migration adds a generated spot key and a private qualified preference column. It does not change spot IDs, coordinates, posts or sessions.
- Until migration 16 is installed, the frontend computes compatible keys locally, reads legacy preferences, and only saves a bare legacy name when it uniquely identifies a region. A legacy ambiguous or missing preference uses Worldwide until the rider chooses again.
- Do not promote the schema change to PROD until validated in DEV; apply to PROD before enabling qualified preference persistence there.

## Development and releases

### Activity synchronization regression tests

The offline tests in `tests/catalogue-and-navigation.test.cjs` cover concurrent session changes, server row limits, late profile reads, nested notifications and native label associations across authentication, post creation, session planning and profile editing.

The offline tests in `tests/creation-recovery.test.cjs` exercise form clicks, keyboard submission, slow authentication, session creation from both entry points, failed and delayed responses, photo checks, explicit rejections and account changes. A real device check should cover a single tap and Enter on a throttled connection. Session creation and photo recovery cover the current form. Additional cases exercise text request IDs and legacy schemas, late session reads, rejected writes and drafts typed during a pending send.

Additional tests in `tests/creation-recovery.test.cjs` cover independent session refresh failures, delayed writes, region saves, reselecting Post, unconfirmed uploads and the update prompt.

The offline tests in `tests/spot-coordinates.test.cjs` cover coordinate parsing, pastes, manual entry, pin adjustment, nearby spots, late lookups and the coordinates sent on submission.

Run `node --test tests/*.test.cjs` from the repository root. Session detail tests cover both link and notification routes, canonical membership/cancellation, unchanged rendering, historical links, failed reads, retries, delayed concurrent reads, post-mutation refresh and account switches. Map framing tests cover compatible and incompatible sports, regional and worldwide bounds, an empty catalogue, the explicit device position override and filtered markers. The tests exercise the frontend session coordinator and activity refresh using mock data only; they do not connect to Supabase. Inbox regression tests exercise delayed read receipts and counts, queued depth upgrades, cursor ties and insertions/deletions around a page boundary, unchanged DOM rows and scroll anchoring, failures and account switching. Post-mutation regression tests execute the real submit/click handlers and refresh coordinator against deliberately delayed snapshots, covering publication/deletion, like/unlike, comment relevance, profile changes, ordinary coalescing, a failed post-write read/retry, and an account change during an outstanding refresh. Activity timestamp tests cover local Today/Yesterday, daylight-saving changes, session dates and in-place midnight updates for physical and Worldwide posts. Post pagination tests exercise equal timestamps, microsecond precision, concurrent insertion and deletion across page boundaries, empty and exact-sized pages, and rejection of overlapping or failed reads. Geographic dependency tests cover a new post after an older catalogue read, a known spot with a missing sport association, a targeted notification, failed lookup/retry, and zero lookups for complete or Worldwide activity. The refresh tests cover cold loads, warm delayed and failed reads, changed geographic catalogues, in-place map/sport controls and viewport retention, keyed card updates and photo caching. Notification tests cover cached and missing posts, deletion, retry, expired auth, out-of-order reads and synchronization with a concurrent full refresh. Planner tests cover both entry points, pinned spots, regional sport and spot options, Worldwide, invalid choices, preservation of date/time and message, and interpreting that local time in the destination spot's timezone. They verify consistent region/marker/feed/badge output, membership changes, cancellation, sport filters, local midnight, history retention, failed reads, coalesced and superseded requests, and account changes.


- `index.html`: app shell, navigation, dialogs, legal/help links and asset/version checker
- `community.js`: application logic, mapping, Supabase queries, activity, sessions and accounts
- `style.css`: mobile-first UI
- `geo-config.js`: environment-specific browser geocoding configuration
- `privacy.html` and `terms.html`: public legal pages
- `supabase/`: tracked database migrations

DEV-only configuration: `dev-config.js`. Do not promote this file or replace production's domain, icons or backend configuration.

The root of `main` is served through GitHub Pages. No build step is required. For local frontend testing, serve the directory (e.g. `python -m http.server 8000`); use an isolated DEV backend and correctly configured auth redirects/allowed origins. Do not use production credentials or data for isolated tests.

1. Implement and test changes in the [12side-dev repository](https://github.com/martinmarkpalmisano/12side-dev).
2. Update version metadata and versioned asset URLs in the application shell for application releases; DEV uses even release numbers, PROD odd.
3. Test the DEV frontend (including iPhone and Android where practical) and any required SQL migration before promotion.
4. Promote only validated application changes to the [12side production repository](https://github.com/martinmarkpalmisano/12side). Preserve environment-specific configuration, authentication redirects, branding and storage keys.
5. Verify the GitHub Pages deployment result. Apply required SQL migrations to the correct environment and verify affected features end to end. README-only updates do not require a version bump.

Historical rollback references include `backup/v33` and `backup/v56` in production. DEV app invitations point to the official production homepage; DEV spot/session destination links use DEV data and its own origin.

## Community pilot limitations and roadmap

- No verified live presence, weather forecast, direct messaging, following or device push notifications.
- Community posts refresh on request and selected lifecycle events. Session activity is refreshed every 30 seconds while the app is visible, and immediately after a successful session mutation. A shared session catalogue supplies every activity surface; unknown referenced spot IDs and sport associations are resolved before publishing session rows, without recreating the map; historical sessions are fetched on demand. Real-time subscriptions are not implemented.
- Community posts and session history are currently retrieved by the client; scalable geographic querying, bounded feed/history windows and server-side activity aggregation are future work.
- Content reporting and broader moderation/abuse prevention remain priorities, alongside more complete multi-device and mobile end-to-end testing, privacy documentation review and reliable email delivery.
- Spot information and planned activity are not safety advice. Always assess actual weather, sea conditions, local restrictions and personal ability before entering the water.

12side is a community pilot focused on real-world connection, not a fully validated public service.
