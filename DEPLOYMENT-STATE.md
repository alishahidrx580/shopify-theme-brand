# Deployment state — read before touching the theme

**Last updated:** 2026-11-16

## The live site and GitHub do not match

The live theme is **`shopify-theme-brand/main` (#160960577764)** and it is **connected to GitHub**, so in normal operation a commit to `main` deploys to the live site.

That is not how the current contents got there. The branch below was pushed straight to the live theme with the Shopify CLI. It has since also been pushed to GitHub as `seo-fixes`, so the work is no longer only on this machine, but `main` still does not contain it.

| Where | What it holds |
|---|---|
| **Live site** | Every commit on `seo-fixes` up to the homepage banner commit (2026-11-16; the cart drawer commits from `ea38805` on are local only: not yet pushed to GitHub) |
| **GitHub `main`** | `be5aa3a` — none of it |
| **`origin/seo-fixes`** | 56 commits ahead of `main`, awaiting merge |

### The Buy Now fallback was reverted, not shipped

`ab536ae` ("Add a Buy Now AddToCart fallback") was never put live and has
since been reverted by `eafc95c`, because it lived in
`sections/main-product.liquid` and was blocking every deploy of that
file. The work is preserved in history: reverting `eafc95c` restores it
when there is time to measure the behaviour properly. `ab536ae`'s commit
message records what is unresolved.

Confirmed on the live product page after the `fa5efe1` push: neither
`metaAddToCartThenCheckout` nor `__editAtcWatch` is present.

### The risk

**A commit to `main`, or any GitHub re-sync, will overwrite everything now live.** Shopify treats the connected branch as the source of truth; it does not know the live theme was changed out of band.

### How to close it

Merge `seo-fixes` into `main`. The branch is already on GitHub, so this is a pull request away. Once `main` contains these commits, GitHub and the live theme agree again and the normal pipeline resumes. The merge is the owner's to make.

Until that happens, treat the live theme as the only complete copy, and do not let anyone push to `main`.

## What was deployed

Verified on the live site after the push:

- Homepage title `THE EDIT | Original Imported Skincare in Pakistan`, was `THE EDIT`
- Homepage meta description, 147 characters, was absent
- Organization + WebSite + SearchAction JSON-LD on the homepage, was none
- Product schema price `19980`, matching the charged price; it previously published the pre-discount `22200`
- Product + Brand + Offer + BreadcrumbList on product pages
- Collection H1 now the collection's own title; CollectionPage + ItemList + BreadcrumbList schema
- `google-site-verification` meta tag, driven by the theme setting

Search Console is verified and `https://theeditpk.com/sitemap.xml` is submitted (status Success).

### Deployed 2026-11-08 (`779b6e7`, two files)

Verified on the live product page with the preview cookie cleared:

- WhatsApp float sends Meta's standard `Contact` event — observed firing with
  `content_ids [67387891286244]` and `content_name "BRIGHTENING FACE MASK"`.
- Its prefilled message on product pages reads "Hi! I'd like to order the
  BRIGHTENING FACE MASK." with the product URL appended and no `+` signs.
  Non-product pages keep the generic greeting; checked on the homepage.
- `og:price:amount` is now `3999.0` instead of `3,999`. Non-product pages
  emit no `og:price` tags at all, which is correct.

### Currency display changed 2026-11-08 — "Rs." to "PKR"

Google published the CHAM mask's price in search as **₹7,438.00**: an
Indian-rupee symbol, and a Buy-2 pack price rather than the unit price.

The cause was not Merchant Center. There is no Google sales channel on
this store and Markets holds only Pakistan, so Shopify feeds Google
nothing. Google was extracting a price from the page itself, and "Rs." is
shared by the Indian, Pakistani, Sri Lankan and Nepali rupee — Google
resolved it to INR.

Fixed in two places:

1. **Settings > General > Currency formatting**, all four fields, from
   `Rs. {{amount_no_decimals}}` to `PKR {{amount_no_decimals}}`. This is
   a shop setting, not theme code, so it is not captured in this repo.
2. **Four hardcoded prefixes** the setting could not reach, because they
   build price strings in JavaScript rather than using the money filter
   (`5657471`, `fa5efe1`):
   - `assets/wishlist.js` `formatMoney()`
   - `sections/edit-search.liquid` price-bucket filter labels
   - `sections/edit-search.liquid` `money()` — every search result price
   - `sections/main-product.liquid` `fmt()` — the CHAM pack prices, and
     the literal source of the "Rs. 7,438" Google published

Verified live: product page 11/11 prices PKR, search results 32/32 PKR,
zero visible "Rs." after selecting each of the three CHAM packs. The
Product JSON-LD and `og:price` tags were never affected — they carry the
ISO code, not the symbol.

Two `"unit": "Rs"` strings remain in `sections/main-product.liquid` and
`config/settings_schema.json`. Those are range-setting labels in the
theme editor, admin-facing only, and deliberately left alone.

Google re-crawls on its own schedule, so the ₹ snippet can persist for
days. If it survives a re-crawl, the next suspect is the second
`Product` node Judge.me injects client-side with the same `@id` and no
`offers`, which is also what publishes the unverified `aggregateRating`.

### Cart drawer opened late — fixed 2026-11-08 (`23d8b86`)

Adding to cart felt unresponsive: the drawer appeared 729-1096ms after the
click with nothing on screen in between. Measured on live, three samples each:

| Request | ms |
|---|---|
| `POST /cart/add.js` | 677 / 2235 / 672 |
| `GET /cart.js` | 289 / 245 / 266 |
| `GET /cart?view=drawer` | 319 / 512 / 254 |
| `GET /cart` (full page) | 1044 / 1961 / 396 |

The add request dominates and is Shopify's, not ours. What the theme controlled
was that all of it ran before anything appeared. The drawer now opens
immediately in a busy state (`data-cart-adding` on `<html>`, styled as section
26 of polish.css) and fills in when the cart responds. Buy Now is excluded.

The full cart-page fetch that existed only to read the "Total savings" row was
replaced with Section Rendering of that one section: 242 KB and ~545ms becomes
7 KB and ~336ms. Both copies were updated.

Verified on live after the push: drawer visible at 50 / 54 / 76 ms, busy state
cleared at 1135-2420ms when the cart lands, totals and savings correct.

### `sections/main-product.liquid` has a dead add-to-cart path

Read this before touching add-to-cart. That section defines its own
`addToCart()`, but `layout/theme.liquid` registers a **capture-phase** `submit`
listener that calls `stopImmediatePropagation()`, so the section's handler never
runs. `submitForm()` in layout/theme.liquid is the live path.

Two changes were made in that dead code before this was noticed: the reverted
Buy Now fallback (`ab536ae`), and a first attempt at this drawer fix. Neither
had any effect on the storefront. `ab536ae`'s commit message blames a race for
the missing Buy Now AddToCart; the real reason that code never fired is that it
was never reached.


## Two bugs that only a preview caught

Both were found by pushing to an unpublished theme first. Keep doing that.

1. **Liquid parse error.** `{search_term_string}` was written inside a `{{ }}` output tag in `snippets/schema-organization.liquid`; its closing brace terminated the tag early and Shopify rejected the file on upload. `shopify theme check` passed it clean — the server parser is stricter than the linter.
2. **Schema discount never applied.** `snippets/schema-product.liquid` compared `variant.compare_at_price` with `variant.price` directly. That field is nil on every product outside the CHAM pair, Liquid will not compare nil with a number, so the test was always false and the pre-discount price shipped. The preview showed Rs 19,980 on the page against `22200` in the schema.

## Still outstanding on the live site

### Scroll reveals - fixed 2026-11-28 (`255da0d`)

They had never run. `reveal.js` always observed the elements marked `data-reveal` (75 on
the homepage, across 30 sections) and added `.in` to each, but `critical.css` styled
`.reveal` and `.reveal.in` and **no element in this theme carries that class**. Every
`data-reveal-delay` was inert and the site had no scroll motion at all - which is also
why the hover retiming in `763cb7e` is invisible on a phone, since a phone never fires a
hover.

`critical.css` now targets `[data-reveal]`, 16px over 560ms with a 440ms fade, both
decelerating. The stagger is the markup's own `data-reveal-delay`. Three safeguards:

- The hidden state is gated on `html.reveal-ready`, which `reveal.js` adds only after
  marking everything already on screen as `.in`, in the same synchronous block so no
  frame can be painted between. Nothing above the fold is ever hidden, so LCP is
  untouched - and if the script does not run, nothing is hidden. It cannot leave content
  invisible.
- The transition is on the `.in` rule, not the base, so the initial hide is instant.
  On the base, below-fold content would visibly fade out before fading back in.
- It travels with `translate`, not `transform`, so a section's own `transform` on one of
  these elements is not clobbered. None of the 75 has one, or a non-1 opacity, but the
  next one added might.

Verified at a true 390x844 in Playwright (gate on, 74 of 75 hidden off screen, zero
hidden on screen) and measured per animation frame in real Chrome on live with the
preview cookie cleared:

    ms     op1   op2   op3   op4
    1      0     0     0     0
    107    .48   0     0     0
    224    .80   .54   0     0
    340    .95   .83   .54   0
    457    1     .97   .83   .60
    807    1     1     1     1

**Playwright produces frames here only intermittently**, which is worth knowing before
trusting any measurement taken in it. Counted directly: a tight rAF loop managed 19
ticks in 300ms right after a navigation, then stopped. Later in the same session,
`requestAnimationFrame` raced against a 250ms timeout alternated between `raf` and
`timeout` on consecutive calls.

Everything frame-driven is therefore unreliable there, and fails in a way that looks like
a broken feature rather than a broken tool: IntersectionObserver callbacks are not
delivered, scroll-progress animations hold a stale value, and an rAF-coalesced scroll
handler stalls with its `queued` flag stuck true, so it never runs again. All three were
mistaken for bugs in this theme at least once.

Playwright is still the only one of the two that gives a true mobile viewport - the Chrome
window is maximised and refuses `resize_window`. So: take viewport-dependent static
checks in Playwright, re-navigating before each one, and take every timing measurement in
real Chrome. Where a feature is gated to a mobile media query and cannot run in real
Chrome, verify it on preview at 390x844 and rely on the pull-and-diff showing live is
byte-identical.

## Verifying against the live site

Two traps, both hit during this work:

1. **The preview cookie outlives the URL, and you cannot see it from JavaScript.** A `preview_theme_id` cookie keeps serving an unpublished theme with no preview bar on the page. Clear it by loading `https://theeditpk.com/?preview_theme_id=` with an empty value.

   **Check which theme answered, do not infer it.** The cookie is `httpOnly`, so `document.cookie` cannot see it and a check for `preview_theme` there returns clean on a preview page - as does looking for `.shopify-preview-bar` or for links carrying the parameter. All three were reported clean while the preview theme was serving every request. The reliable signal is in the response:

   ```js
   const r = await fetch('/pages/contact?x=' + Date.now(), { cache: 'no-store' });
   r.headers.get('server-timing').match(/theme;desc="(\d+)"/)[1];   // 160960577764 = live
   ```

   Read that on every live verification. On 2026-11-30 an email change was measured as "not applied on live" three times in a row - through a query-string cache-buster, through `cache: 'reload'`, and against `cf-cache-status: DYNAMIC` proving it was not a cache - before the header showed theme `190120624356` had been answering all along. The deploy had been correct the whole time.

   `cf-cache-status: DYNAMIC` means Cloudflare did not cache it, which is useful but says nothing about which theme rendered it.
2. **MSYS `sed` and `grep` lie about CR on these files.** `grep -c '$'` reported every line of `sections/brand-strip.liquid` as CRLF when the file is pure LF, and `sed -n '95p' | od -c` showed no CR either. Line endings are mixed across the theme: `brand-strip.liquid` and `home-featured-products.liquid` are LF, `polish.css` and `home-promo-grid.liquid` are CRLF. Read bytes with python before editing, and preserve each file's own endings.

Line endings cut both ways, so there is no blanket rule. **Stage, then check `git diff --cached --numstat` before every commit**: a few dozen lines means the diff is real, several hundred means churn. If it churns, re-stage the other way.

- Files whose HEAD blob is **CRLF** (`assets/polish.css`) need `git -c core.autocrlf=false`; the repo default normalises them to LF and rewrites the file.
- Files whose HEAD blob is **LF** - which is most of `sections/`, because they were committed through `core.autocrlf=true` - need the **repo default**. Disabling normalisation on those rewrites every line: staging the 35-file motion pass with `-c core.autocrlf=false` turned a 181-line diff into 8,113.
 A `.gitattributes` holding `* -text` would fix this permanently; the owner has been offered it and has not decided.

## Other live changes made outside the theme

- **Anti-Aging collection** rule changed from `Vendor is equal to THE EDIT` to `Tag includes anti-ageing`. 3 products to 10.
- **GA4 connected** as a Shopify custom pixel, Measurement ID `G-4TWCDBLYZ4`. `page_view`, `view_item` and `add_to_cart` confirmed in Realtime. It runs in Shopify's sandbox, so it reaches checkout but appears nowhere in page source — which is why Search Console's Google Analytics verification method cannot work on this store.

### Judge.me widget held until the reviews are near — deployed 2026-11-08 (`f32271c`)

Goal: the CHAM mask ad landing page was losing 33-45% of link clicks before a
landing page view was recorded. The Meta pixel is healthy (2.8K PageViews in
Events Manager), so the cause is main-thread load on slow phones. The Judge.me
review widget sits ~8,100px down a ~10,200px page yet fired ~100 requests and
~1.4MB of JS from 300ms in.

`layout/theme.liquid` now carries an inline guard, product template only, that
parks script and `<link>` elements inserted at runtime by Judge.me's loader.js
and releases them when `#reviews` comes within 1,200px of the viewport, on a
`#reviews` deep link, or immediately where IntersectionObserver is missing. It
matches only `judgeme`/`judge.me` URLs and fails open. There is deliberately no
timer fallback. To undo it, delete the commented block above
`{{ content_for_header }}` in `layout/theme.liquid`.

Verified on live with the preview cookie cleared (theme `t/3`):

- 7 Judge.me requests on load, down from 104.
- Reviews 3,000px away: still 7 requests, nothing rendered.
- Reviews in range: 97 requests by 500ms, 214 elements by 1s, **68 review cards,
  widget height 1,350px**, identical to before.
- Rating/review JSON-LD still present in the page HTML (server-rendered).
- Cart path unaffected: drawer opens at 87ms, correct row and total.

Measured gain (8 interleaved Lighthouse runs per arm, medians): style and layout
-42%, script -18%, requests -18%, TBT -20%, but the performance score did not
move (73 vs 73). It is a real but modest improvement, not a fix for the
click-to-landing-page-view rate. `seo-reports/perf-2026-11-08.md` has the full
numbers and what remains: Shopify loads the Meta pixel itself late (its
`fbevents`/`signals` scripts are the last long tasks, pinning TTI near 16s),
~340 idle style recalcs with no script on the stack, and a document-wide
MutationObserver in `polish.js`.

This adds a ~70-line inline script to the theme. It adds no app and no external
file, but it falls under the "ask before adding a script" rule; it was disclosed
and the deploy was approved.

### Style-recalc cost: `html:has()` scroll lock replaced — deployed 2026-11-08 (`d9061e6`)

The product page produced ~250-300 style recalcs in 11s with no script on the
stack. The cause was Shopify's own `/checkouts/internal/preloads.js`
`prefetch()`, which appends ~160 `<link rel="prefetch">` elements to the page,
combined with `html:has([data-drawer-open])` rules in `assets/critical.css` and
`sections/whatsapp-float.liquid`. A `:has()` anchored on `<html>` is re-checked on
every DOM insertion anywhere, making each of those recalcs ~5x dearer. The
announcement-bar marquee and `polish.js`'s MutationObserver were tested and ruled
out; do not spend more time on them for this.

The scroll lock is now `html[data-drawer-open="true"]`. The drawer code sets that
attribute on `<html>` as well as `<body>` (`assets/cart-drawer.js` open/close and
`layout/theme.liquid` fallback `openDrawer()`). **Anything new that opens or closes
the cart drawer must set and clear it on `<html>` too**, or the page will not lock
or will stay locked.

Verified on the real live theme (`t/3`, preview cookie cleared):

- Served `critical.css` has the new rule and no `:has()` scroll-lock rules; served
  `styles.css` has the new WhatsApp rule and no old one. (Shopify strips the quotes
  from attribute values when it serves CSS, so match `[data-drawer-open=true]`.)
- Drawer: `<html>` and `<body>` attributes set and cleared together; html overflow
  hidden while open; released after closing via the X button and via the overlay.
- Cart: correct row, total `PKR 3,999`, test cart cleared.
- Live trace: 250 recalcs costing 112 ms (was 747 / 591 ms), layout 188 ms (was
  228 / 214 ms). A second live capture recorded zero events and was discarded as an
  empty run, probably Shopify throttling repeated requests.

Gain is a reduction in CPU work (less battery and heat on a phone) and a small LCP
improvement, not a performance-score change. See `seo-reports/perf-2026-11-08.md`.

### Arimo self-hosted — deployed 2026-11-12 (`1d6cc18`)

Google Fonts links in `layout/theme.liquid` replaced by two `@font-face` rules
pointing at `assets/arimo-latin.woff2` (variable, 400-700, 20KB) and
`assets/arimo-latin-italic.woff2` (12KB). Same Arimo v36 Latin files; Apache 2.0;
source URLs recorded in the theme comment.

Verified on live (`t/3`, preview cookie cleared): zero requests to Google Fonts;
both files served from the store's own domain (200, valid WOFF2); the only
preconnect left in the HTML is Shopify's own `cdn.shopify.com`; product title
width 512.65px, identical to before.

Note for anyone touching fonts: the stack is `"Helvetica Neue", Helvetica, Arimo,
Arial`. On Windows "Helvetica" maps to Arial, so Arimo is never used there (all faces
stay unloaded on live), and Android is believed to alias Helvetica to Roboto too
(not verified). Arimo is therefore rarely if ever rendered. Making it actually appear
means reordering the stack, which changes how the site looks: a design decision, not
a speed fix.

### Heading order, pack price contrast, poster 404 — deployed 2026-11-12 (`d946eae`)

- Footer column titles and the Shipping / Returns / Order Cancellation subheadings
  changed from `<h4>` to `<h2>` (no heading-level skips left on the product page).
- **Trap:** the admin Custom CSS for the product section contains
  `#shopify-section-...__main h2 { font-size: 32px }`. Any new `<h2>` inside
  `main-product` will be 32px unless its class pins the size; `.cham-sr__h` does so
  with `font-size:12px!important`.
- CHAM pack strike-through prices: opacity 0.55 -> 0.7 (contrast 4.0:1 -> 6.7:1).
- Key-ingredients video poster was a relative path and 404'd on every product view;
  now a full `image_url`.

Verified on live (`t/3`, preview cookie cleared): no heading skips; footer titles
H2 11px/500 and subheadings H2 12px/600, same as before; strike opacity 0.7; poster
URL absolute and 200.

Not changed: the key-ingredients video is a single ~70MB 1080p MP4. It only
downloads when played, but Lighthouse's lab connection fails on it and it is heavy
for mobile data. A smaller mobile rendition would be the fix if wanted.

### Logo sizing and key-ingredients image — deployed 2026-11-12 (`5bfc12a`)

- Header logo: 1x/2x/3x sources from `logo_height` instead of a fixed 200px.
  Live: shown 108x30, downloads 60px / 6KB (was 26KB), every page.
- Key-ingredients image srcset gains 800w and 1000w steps.
- Key-ingredients `<video>` poster: when the click-to-play cover is shown, the poster
  is a 1x1 transparent GIF data URI. A real URL there downloaded the same picture a
  second time (144KB) behind the cover; this was introduced by `d946eae` and is fixed
  here.

Verified on live (`t/3`, preview cookie cleared): picture downloads once (1000w);
pressing play hides the cover and the video plays.

### Slow-network: early downloads moved out of the first seconds — deployed 2026-11-12 (`af84d2d`)

- Gallery slides 2+ on phones (<1024px) start from a 1x1 GIF `<source>` and load
  on first touch/scroll of the gallery or after the load event + idle. Desktop grid
  unaffected. `polish.js` thumbnails read `src` first for this reason.
- Key-ingredients video `preload="none"` when the click-to-play cover is shown.
- Search no longer preloads `/products.json` on every page view; the panel loads it
  when opened.
- Gallery srcset gains 700w/1000w.

Verified on live: desktop shows all six real photos and real thumbnails; search
returns results when opened (catalogue fetched on open, not before); video plays.

Live before vs after, mobile Lighthouse, medians (before = 6 live runs earlier the same
day, after = 4 runs after deploy; not interleaved, so treat timings as indicative):

| | before | after |
|---|---|---|
| Downloaded before page load | 1,951 KB | **1,203 KB** (-748 KB; ranges do not overlap) |
| Total downloaded | 2,677 KB | 2,258 KB |
| First Contentful Paint | 2.01 s | 1.33 s |
| Largest Contentful Paint | 2.79 s | 2.21 s |
| Speed Index | 3.71 s | 3.13 s |
| Time to Interactive | 13.34 s | **11.27 s** (ranges do not overlap) |
| Total Blocking Time | 0.84 s | 1.14 s (ranges overlap; noise) |

products.json fetched on load: 6/6 before, 0/4 after. Video bytes: 66-303 KB before, 0 after.

### CHAM video moved off the mask page to About — deployed 2026-11-14 (`771b4ec`)

- `templates/product.portrait.json` (the CHAM mask's template): the Feature media
  section's `video` is empty, so it shows its thumbnail as a plain image.
- `templates/page.json` (used by `/pages/our-story`, the "About us" link): new
  "Video + text" section `page_video_text_cham` with the same video (full CDN URL),
  poster and copy, after the "Born near Paris" section; `show_rule` off.

**Templates are edited in the admin.** These two were pulled from live, edited, and
re-pulled just before the push to confirm nothing had changed in between. Do the same
for any template change: never push the repo's copy without comparing it to live.

Verified on live (`t/3`, preview cookie cleared): mask page has no video element, no
play button, 0 .mp4 requests, image and heading present; About page video section
present after "Born near Paris", poster set, plays on click.

### Cart drawer: slide-cart features without an app — deployed 2026-11-16 (`ea38805`)

Eight files: `layout/theme.liquid`, `snippets/cart-drawer.liquid`,
`snippets/cart-upsell-card.liquid`, `assets/cart-drawer.js`,
`config/settings_schema.json`, `sections/cart-drawer.liquid` (new),
`sections/cart-upsells.liquid` (new), `sections/cart.liquid`.

- Settings in **Theme settings > Cart drawer**. The reward progress bar is **off**:
  only enable it alongside a matching automatic discount in Shopify.
- Upsells: Shopify recommendations for the first cart item (fallback collection
  optional), fetched only when the drawer opens. **Pair rule (owner):** CHAM mask in
  cart suggests only The Brightening Cream and vice versa; both in cart, none.
- Per-line "You save", item properties / bundle components, trust row
  "Pay cash when your order arrives · Free delivery across Pakistan" (changed the
  same day from "Cash on delivery · Free delivery · 100% original": the owner did not
  want "100% original" raising the question). It is the setting's default; live
  settings_data stores no value, so the schema default is what shows.
- The drawer now refreshes through the Section Rendering API: `/cart/add.js` and
  `/cart/change.js` carry `sections=cart-drawer`, so a cart change is one request.
  The old `/cart?sections=cart` savings fetch is gone. Anything new that changes the
  cart should call `CartDrawer.applyCart(cart)` or dispatch `cart:refresh`.
- The closed drawer carries `inert`; anything that opens it without
  `CartDrawer.open()` must remove `inert` too (the `layout/theme.liquid` fallback does).
- "Taxes and shipping calculated at checkout" (drawer) and "Shipping calculated at
  checkout." (`/cart`) removed: delivery is free. The drawer line had already been
  removed on live before this push.

Before pushing, the live copies of all eight files were pulled and compared with the
base of this work: the only difference was that already-removed drawer line.

Verified on live (`t/3`, preview cookie cleared): drawer `inert` when closed; no upsell
request before opening; add = `/cart/add.js` with the drawer HTML in the same response;
cream offered as the only upsell for the mask; qty +1 gives PKR 7,438; remove leaves the
empty state with no reload; trust row present; no "calculated at checkout" on drawer or
`/cart`; test cart emptied.

Lighthouse mobile, product page on the preview theme, 3 runs each, medians, not
interleaved: perf 67 -> 78, TBT 1.41 s -> 0.69 s, LCP 2.55 s -> 2.02 s, CLS 0 -> 0.
Read as no regression, not as a gain.

Deliberately not built: countdown timer (no stock is reserved, so it would be false
urgency), shipping protection (delivery is free), reviews on upsells (none real).

### CHAM offer progress bar in the cart drawer — deployed 2026-11-16

`snippets/cart-drawer.liquid`, `config/settings_schema.json`. While the cart holds the
CHAM mask or cream, the drawer's progress bar tracks the three automatic discounts that
were live in Shopify on 2026-11-16 (found by pricing test carts, not from the product page):

- "CHAM: buy 2, save 35% in total" — any 2+ CHAM items
- "CHAM: buy 3 masks, get a free cream" — 3, 6, ... masks (theme adds the cream)
- "CHAM: buy 3 creams, get 1 free" — 4 creams

They do not stack: the free-item offers replace the 35%. **If any of these discounts
changes or ends in Shopify admin, the bar's messages must change too**, or switch it off
in Theme settings > Cart drawer > Show CHAM offer progress. The spend-threshold bar
(still off) only shows when no CHAM product is in the cart.

Verified: 14 cart combinations on the preview theme, a real mobile add/+/+ run (cream added
free at 3 masks, bar reads "Free Brightening Cream unlocked"), and 5 combinations on live
(`t/3`). Test carts emptied.

### Same-day dispatch timer in the cart drawer — deployed 2026-11-16

`assets/cart-drawer.js`, `snippets/cart-drawer.liquid`, `config/settings_schema.json`.
Above Checkout, CHAM carts only: "Order within 1h 7m and it ships today" before the
cutoff on a dispatch day, otherwise "Order now and it ships tomorrow / on Monday".
Computed in Pakistan time (UTC+5) whatever the shopper's clock zone; minute resolution;
ticks only while the drawer is open; hidden without JS.

The owner set the facts it rests on (2026-11-16): **same-day dispatch for orders before
6 pm PKT, Monday to Saturday, CHAM only** (pharmacy brands are sourced to order, so it
never shows for them). Settings: Theme settings > Cart drawer > Dispatch timer. Turn it
off on holidays. The shipping policy still says orders are processed "excluding
weekends"; the owner was told to align it with Saturday dispatch.

A fake "keep your items" countdown and a countdown to an offer that does not end were
both declined: no stock is reserved and the CHAM offer has no end date.

Verified on live (`t/3`): "Order within 57m and it ships today" at 17:03 PKT, cutoff
18 and days 1-6 in the markup, test cart emptied. Six weekday/weekend/cutoff cases
checked on the preview theme with a mocked clock.

### CHAM product page: buy box above the bullets — deployed 2026-11-16

`sections/main-product.liquid`, `sections/product-ritual.liquid`. CHAM products only
(`main-product--lp` / `product-ritual--swipe` classes); other brands render as before.

- Order is now title, one-line promise, price, packs, Add to bag / Buy now, the
  delivery and returns boxes, then the subtitle, ingredient line and description
  bullets (captured in Liquid and printed lower; nothing deleted).
- Phones and tablets (<1024px): square gallery photo instead of 3:4, smaller one-line
  title, breadcrumb hidden, tighter gaps.
- Dispatch line under the buttons ("Order within 27m and it ships today"), same
  settings and rule as the cart drawer timer.
- "How to apply" steps swipe sideways on phones (<768px).

At 375px, live before -> after: price 1,427px -> 634px from the top, Add to bag
1,748px -> 956px, "How to apply" 3,551px -> 925px, page 12,461px -> 9,648px. Add to bag
checked on live; no horizontal overflow; desktop keeps two columns.

Not done: shortening the six description bullets. They are the product description in
Shopify admin, not theme code. The star rating was deliberately not moved up while the
review timestamps flagged in `seo-reports/audit-2.md` are unresolved.

Speed: three live runs right after the deploy read slower (LCP 1.87 s -> 3.18 s, perf
73 -> 66), so old and new layouts were A/B tested on the preview theme, alternating in
blocks, 6 mobile Lighthouse runs each. Medians old vs new: perf 74.5 vs 74.5, LCP 2.71 s
vs 2.66 s, TBT 812 ms vs 754 ms, CLS 0 vs 0. No difference; the post-deploy reading was
evening noise.

### Homepage: banner loads first, offer on slide 1, trust section moved up — deployed 2026-11-16

`sections/home-promo-grid.liquid`, `templates/index.json` (pulled from live and compared
before the edit and again before the push; no admin changes in between).

- Slides 1 and 2 of the promo slider load eagerly; slide 1 has `fetchpriority="high"`.
  They were `loading="lazy"`, which left the first screen an empty grey box for the
  first seconds.
- New block setting "Show the product's live price": when a slide links to a product,
  it prints that product's price, compare-at price and % off from Shopify. On for
  slide 1, which now reads "CHAM Brightening Face Mask" and links to the mask page
  (was "CHAM Brightening Duo" -> /collections/cham).
- New section setting "Reassurance line under the slider":
  "Cash on delivery | Free delivery | Original sealed packaging".
- `trust-strip` moved from after the nine product rows to after "New In"
  (about 5,090px -> 1,340px from the top at 375px).

Verified on live (`t/3`) at 375px: both images loaded, price row "PKR 3,999 / PKR 5,713 /
30% OFF", link to the mask page, reassurance line, new order, no horizontal overflow.
Speed not re-measured.

Left for the owner: slide 1's photo still shows cream + mask; slide 2 is an "11.11 Sale"
graphic that says "Limited time", as does the announcement bar, though the CHAM offer
has no end date; nine product rows with repeated products; no delivery-time note for
pharmacy brands (14-21 working days).

### Brand colour pass: one navy, gold buy buttons, cream pills, square boxes — deployed 2026-11-16

`snippets/css-variables.liquid`, `sections/main-product.liquid`, `sections/home-promo-grid.liquid`,
`sections/home-pillars.liquid`, `sections/cart.liquid`, `snippets/cart-drawer.liquid`,
`snippets/product-card.liquid`, `layout/theme.liquid`, `assets/polish.css`,
`templates/index.json`, `sections/header-group.json` (all 11 pulled from live and compared
with the last commit right before the push; no admin changes).

- New tokens in `:root`: `--brand-navy` (the theme navy, #061832), `--brand-gold` #ce9a43,
  `--brand-cream` #fcf1d0, and `--cta-bg` / `--cta-fg` / `--cta-bg-hover` for the buy action.
- The second navy (#0d1c42), the black banner tag and the near-black quick-add button
  are now the one brand navy.
- Add to bag (and the sticky bar that mirrors it), drawer Checkout and /cart Checkout are
  gold with navy text (6.6:1), weight 700. Gold stays for these and the announcement bar.
- Discount pills (product page, banner) are cream with navy text; the "5 pieces" badge is
  an outline, so neither reads as a second button.
- Banner captions alternate navy and cream; the three trust cards are navy, cream, navy.
- Pack boxes, delivery/returns boxes and product cards use `var(--radius, 2px)`.
  Pills and badges stay round.

Verified on live (`t/3`, theme 160960577764) at 375px: Add to bag `rgb(206,154,67)` with
navy text, outline pieces badge, 2px pack boxes, /cart and drawer Checkout gold, banner
pill cream, card radius 2px, quick-add navy, no horizontal overflow on product, cart and
home. Dark mode checked on the preview theme only. Speed not re-measured (colour and
radius changes only).

Left for the owner: a brand typeface for headings; the logo red is not used elsewhere.

### Cart drawer: six fixes for add-to-cart drop-off — deployed 2026-11-16

`snippets/cart-drawer.liquid`, `sections/cart-upsells.liquid`, `snippets/cart-upsell-card.liquid`,
`assets/cart-drawer.js`, `config/settings_schema.json`, `locales/en.default.json` (all pulled
from live and compared with the last commit right before the push; no admin changes).

- Discount code box off by default (`cart_discount_enable`); it still shows when a code is
  already on the cart. Offers apply automatically, so an empty code box only sent
  shoppers away to look for a code.
- Paired suggestion (mask <-> cream): heading "Buy both, save 35% in total"
  (`cart_pair_heading`) and the price the shopper gets with both in the cart
  (`cart_pair_discount`, 7%). **This mirrors the live "CHAM: buy 2" automatic discount:
  3,999 -> 3,719 and 2,299 -> 2,138 as priced on 2026-11-16. If that discount changes in
  Shopify admin, change the setting, or the card shows a wrong price.**
- Header 5rem -> 3.5rem and tighter footer, item and progress spacing, so the suggestion
  and its Add button are on screen when the drawer opens at 375x812 (they were below
  the fold). Close, quantity and remove buttons are 44px.
- "Estimated total" -> "Total", with "Free delivery included" under it (`cart_total_note`).
- Checkout button reads "Checkout · Pay on delivery" (`cart_checkout_label`).
- "Order on WhatsApp" link under Checkout (`cart_whatsapp_enable`). The floating WhatsApp
  button is covered by the drawer (z-index 40 vs 70). The link takes its number from that
  button, opens the chat with the cart lines and total typed, and fires the same Meta
  `Contact` event (content_name "Cart drawer").

Verified on live (`t/3`, theme 160960577764) at 375x812 with one mask in the cart: no code
box, card "PKR 2,138 / PKR 3,284" fully visible, "Total", "Free delivery included",
button label on one line, WhatsApp link with the right message, no horizontal overflow.
Two-item cart checked on the preview theme: cream charged 2,138 (matches the card),
suggestion gone, WhatsApp text lists both lines and PKR 5,857.

Not checked: the WhatsApp chat itself was not opened; the Contact event from the new link
was not confirmed in Meta; phones shorter than 812px; desktop and dark mode.

### Bag reminder bar on phones — deployed 2026-11-17

`snippets/bag-reminder.liquid` (new), `layout/theme.liquid`, `assets/cart-drawer.js`,
`config/settings_schema.json`, `sections/main-product.liquid` (the four existing files were
pulled from live and compared with the last commit right before the push; no admin changes).

- Navy bar fixed to the bottom of the screen below 1024px: "N items in your bag · total",
  a gold Checkout link (/checkout) and a close button. Shown only while the cart has items
  and the drawer is closed; never on /cart or desktop. Tapping the text opens the drawer.
- Count and total come from the drawer markup and update on every `cart-drawer:rendered`.
- Close hides it for the visit (sessionStorage `bagReminderOff` = item count) until the
  number of items changes.
- `html[data-bag-bar]` lifts the WhatsApp button above the bar. On product pages the bar
  sits above the sticky Add to bag bar: main-product.liquid sets `--sticky-atc-h`.
- Switch: Theme settings > Cart drawer > Bag reminder (`cart_reminder_enable`, on).

Verified on live (`t/3`, theme 160960577764) at 375x812: hidden with an empty cart and
while the drawer is open; after add + qty to 2 and closing the drawer, "2 items in your
bag · PKR 7,438" (matches /cart.js), WhatsApp button clear of it, no horizontal overflow.
On preview: close button hides it; with the sticky Add to bag bar forced on, the bar sits
directly above it and the WhatsApp button above both.

Not checked: stacking on a real scroll (IntersectionObserver did not fire in the hidden
browser pane, so the sticky bar never showed in testing); real phones; dark mode.

### Cart drawer motion pass — deployed 2026-11-28 (`7a13915`)

`assets/polish.css` section 29 and one repair in `snippets/cart-drawer.liquid`
(pulled from live and diffed against local right before the push: the only
difference was this change).

The drawer's own `{% stylesheet %}` block animated everything with `0.5s ease`
/ `0.3s ease`. `ease` is near symmetric, so the panel accelerated and
decelerated by the same amount and read as heavy; 500ms is also a long wait on
the mid-range Android that is most of this store's traffic.

- Staging: the overlay reaches full opacity in 140ms, before the panel lands.
- Slow in / slow out: the panel decelerates in on `--e-emph` over 300ms and
  leaves on `--e-in` over 220ms.
- Follow through: progress bar, body and footer trail the panel by 80/110/150ms
  and travel 16px further.
- Snappy timing: drawer hovers 300ms to 150ms; the quantity stepper and the
  checkout button get a 90ms press (scale .88 / .985).
- Secondary action: `.cart-progress__fill` starts 60ms after the quantity
  changes and decelerates into its new width.

Written in `polish.css`, not the snippet: Shopify bundles `{% stylesheet %}`
blocks into `assets/styles.css`, whose order against `polish.css` is not
guaranteed, so every selector is prefixed with `html` to win on specificity
either way. The open-state rule outranks section 25's `data-cart-adding` dim on
the footer, so that dim is restated at higher specificity to survive.

**No per-item entry animation, on purpose.** `paint()` in `layout/theme.liquid`
ends with `rerender()`, which replaces the whole panel's `innerHTML` on every
+/- click, so a per-item animation would restage the list on every tap.
Transitions driven off the `aria-hidden` state cannot misfire that way: a node
inserted while the drawer is already open is created in its final state, and
transitions never run on an element's initial style.

Verified on live with the preview cookie cleared (no cookie, no preview bar, no
link carrying the parameter), sampled per animation frame in Chrome at 1536px:

    opening  t=0   panel off-screen, overlay 0
             t=90  overlay 0.36
             t=150 overlay 0.83, content still parked at +16px
             t=350 panel landed
             t=417 content home
    closing  t=239 panel gone, content faded by t=189

Not checked: a real phone, dark mode, and `prefers-reduced-motion` (the block
is there but was not exercised — the browser tools here cannot emulate it).

Noticed while measuring, not fixed: the drawer's right edge sits 15px further
left when closed than when open, because `close()` restores `body` overflow and
the desktop scrollbar comes back. Pre-existing, invisible on phones, and
unrelated to this change.

Separately, `snippets/cart-drawer.liquid` held a literal NUL byte at line 1124.
`content: "\2022\00a0"` had been read as C escapes somewhere upstream and
written to disk as U+0082, `"2"`, NUL, `"a0"`, so every bundle component line
rendered a control character and a stray `2` in place of its bullet — and the
NUL made the whole snippet read as **binary to grep**, which is why its CSS
never appeared in searches of this repo. Rewritten without escapes. If another
file ever stops matching `grep`, check for a NUL before assuming the pattern is
wrong.

### Site-wide motion pass — deployed 2026-11-28 (`763cb7e`, 35 files)

Extends the drawer work in `29` to the rest of the site. All 35 files were pulled from
live and diffed against the previous commit right before the push: zero drift.

**Motion tokens moved.** `--e-out`, `--e-in`, `--e-emph`, `--d-press`, `--d-hover` and
`--d-media` now live in `snippets/css-variables.liquid`, which `layout/theme.liquid`
renders inline in `<head>` ahead of every stylesheet, so the section stylesheets Shopify
bundles into `styles.css` can use them with no load-order risk and no `var()` fallbacks.
`polish.css` keeps a pointer rather than a second copy, so the two cannot drift.

**96 hover declarations retimed**, across 33 files. The section stylesheets transitioned
`color`, `background-color`, `border-color` and the `background` shorthand over
`0.3s ease` - 300ms on a near-symmetric curve, for a hover. Now
`var(--d-hover) var(--e-out)`: 150ms, decelerating. Only those properties were touched:
no layout, no crossfade, nothing that changes what is on screen.

**`polish.css` section 30**, three pieces:

- `.gold-link`'s underline wipe, 500ms near-symmetric to 260ms decelerating in and 180ms
  accelerating out.
- Accordion markers given a 60ms delay so they trail the panel instead of competing with
  it (`product-faq`, `page-faq`, `home-faq`, `main-product__accordion-icon`). The CHAM
  page's fourth accordion swaps `+` for `-` via `::after` content, which cannot be
  transitioned.
- `scale(.985)` press on buttons under `hover: hover`; section 19 had only covered
  `hover: none`, so desktop clicks went unacknowledged.

Verified on live with the preview cookie cleared (no cookie, no preview bar, no link
carrying the parameter), sampled per animation frame in Chrome:

    tokens resolve     --d-hover 150ms, --e-out cubic-bezier(0, 0, 0.2, 1)
    swept rule         colour lands at ~150ms, decelerating
    gold underline     scaleX 0 -> .486 -> .889 -> .97 -> 1 over 260ms; retract 180ms
    accordion marker   t=59 panel .54 icon 0deg | t=126 panel .86 icon 23deg
                       t=259 panel 1.00 icon 43deg | t=326 icon 45deg

Not checked: a real phone, dark mode, `prefers-reduced-motion`.

Left alone on purpose: the `1.2s ease` image zooms on cards (a deliberate slow pan), the
hero crossfade (`--hero-fade-ms`, 800ms), and the marquee. And the scroll reveals, which
do not run at all - see "Still outstanding on the live site" above.

### Mobile motion: rail settle, header retreat, sticky bar timing — deployed 2026-11-29 (`305fd1b`)

`assets/polish.css` section 31 and `sections/header.liquid`. Pulled from live and diffed
against the previous commit before the push: zero drift.

Sections 26-30 are hover and press timing, and **a phone fires no hover**, so almost none
of that work reaches one. This is the motion a phone actually gets.

**Two of the three planned items already existed**, and the audit changed what was built:

- `sections/home-hero.liquid` holds a complete continuous-zoom (Ken Burns) system with
  Liquid settings and its own mobile kill switch - and **`home-hero` is not used on the
  homepage**. The top of the homepage is `home_promo_grid`. That system animates nothing
  today. The planned "hero drift" went to the section that is actually the hero.
- The product page's sticky bar already slid, at `transform 0.35s ease` - symmetric, so
  it left as slowly as it arrived. That became a retime. It does fire correctly: measured
  `is-visible` and `--sticky-atc-h: 73px` once `[data-atc]` passes the top of the
  viewport. (Its observer watches `[data-atc]`, the Add to cart button - not the site
  header, despite the variable being named `header`.)

**1. The promo grid is the homepage's real hero.** The first 705px - the whole first
screen on a phone - was four scroll-snap slides with no transition on the slide, none on
the image and no auto-advance: 3.2s of live observation produced not one changed style.
The image in each slide now settles as its slide reaches the middle of the rail, 1.10 at
the edges and 1.00 centred, so the slide being looked at is the one at rest.

Driven by a scroll-progress timeline: no listener, no IntersectionObserver, runs on the
compositor. **Two traps, each of which silently pinned the scale at 1:**

- Use the longhands, not the `animation` shorthand. The shorthand resets
  `animation-duration` to `0s` and `animation-timeline` to `auto`, and a scroll-progress
  animation needs duration `auto`.
- Declare a **named** view timeline on `.pgrid__slide`; `view(inline)` on the image
  resolves to `.pgrid__media`, because that box is `overflow: hidden` and **any overflow
  other than `visible` makes an element a scroll container** whether or not a user can
  scroll it. That box never scrolls, so progress never changed.

Phones only. Wider up the section lays out as a grid that does not overflow, so the
nearest scrollport becomes the document, whose inline axis never scrolls - and the image
would sit at 1.10 permanently. Uses `scale`, not `transform`, so the section's own styles
are untouched; sits behind `@supports` and `prefers-reduced-motion`.

    scrollLeft   img1    img2    img3    img4
    0            1.005   1.092   1.100   1.100
    348          1.100   1.005   1.092   1.100
    696          1.100   1.100   1.005   1.092
    1009         1.100   1.100   1.092   1.005

**2. The header retreats on phones.** It is `position: fixed`, so it cost ~56px of an
~844px screen on every scroll. It now leaves on the way down and returns the moment the
finger goes up. Extends the existing `data-scrolled` handler rather than adding a second
scroll listener, and coalesces it to one run per frame now that it reads `scrollY` and
`matchMedia`. Hiding accelerates away on `--e-in` over 240ms; returning decelerates in
over 200ms, because coming back answers a gesture and anything slower reads as lag.

Phones only: on a desktop the header sits beside the content, and the product page's
sticky bar docks to `top: 0` there, so a moving header would collide with it. **It never
hides while the mobile menu or the cart drawer is open** - the control that closes them
lives in the header.

    scrollY    data-hidden   translateY       guard
    0          -             0                menu open, scrolled down:   shown
    120        -             0                drawer open, scrolled down: shown
    700        true          -65              both closed, down again:    hidden
    1400       true          -65
    1250 up    -             0

**3. The sticky bar** is placed on `--e-emph` over 320ms and taken away on `--e-in` over
220ms, the same asymmetry as the cart drawer in section 29:

    in    73 -> 70.5 -> 34.8 -> 16.9 -> 8 -> 3.1 -> 0.7 -> 0
    out    0 -> 4.1 -> 17.9 -> 35.9 -> 56.3 -> 72.8

All three measured on **preview** at a true 390x844. On **live**, the rail settle was
confirmed directly (at `scrollLeft 696` the third image read 1.005 against 1.100 for its
neighbours, matching preview) in the one sample where Playwright produced a frame; the
header and sticky bar are gated to mobile media queries, so they cannot run in real
Chrome at 1536px, and the evidence for them on live is the pull-and-diff showing the
deployed files are byte-identical to the ones measured on preview. See the frames note
above before taking any measurement in Playwright.

Not checked: a real phone, dark mode, `prefers-reduced-motion`, iOS Safari (which has no
scroll-progress timelines, so the rail settle is simply absent there - the `@supports`
guard means it degrades to today's static image).

### Product gallery on phones — deployed 2026-11-29 (`a4830dc`)

`assets/polish.css` section 32. Pulled from live and diffed against the previous commit
before the push: zero drift.

**The progress bar was fighting its own script.** `updateProgress()` in
`sections/main-product.liquid` runs on every `scroll` event on the track and sets
`transform: translateX(...)` straight from `scrollLeft`, so the bar's position was
already continuous and already right on every event. The section stylesheet then put
`transition: transform 0.2s ease, width 0.2s ease` on it, so **each of those events
started a fresh 200ms transition** from wherever the bar had got to. It never arrived, it
chased - permanently about 200ms behind the thumb. `transition: none` is the fix. The
width is set inline to the same `100/slides %` on every call, so it had nothing to
transition either, and on resize an instant change is correct.

Worth remembering as a pattern: a transition on a property that a scroll handler already
updates continuously does not smooth anything, it adds lag.

**The image settles as its tile reaches the middle of the track** - 1.06 at the edges,
1.00 centred. Deliberately smaller than the promo grid's 1.10 in section 31: this is a
product photo people examine, and a heavier zoom crops it.

Same two traps as section 31, both of which silently pin the scale at its start value and
look like the feature simply not working:

- Longhands, not the `animation` shorthand (it resets `animation-duration` to `0s` and
  `animation-timeline` to `auto`; a scroll-progress animation needs duration `auto`).
- The timeline named on `.main-product__tile`, not `view(inline)` on the image. The tile
  is `overflow: hidden`, which makes it a scroll container - but a view timeline measures
  the **declaring** element inside **its** nearest scrollport, which is the track. So the
  tile is the right place to declare it, and its own overflow is irrelevant.

Phones only: at 1024px and up the track becomes a two-column grid that does not scroll
horizontally, so progress would never advance and every image would sit at 1.06
permanently. The progress bar is `display: none` there anyway.

Measured at a true 390x844 with snapping disabled for the duration and restored after
(mandatory snap will not let `scrollTo` park between tiles). On live, preview cookie
cleared, every sampled frame landed:

    scrollLeft   img1    img2    fill
    0            1.000   1.060   0%
    164          1.030   1.030   50.1%
    327          1.060   1.000   100%

On preview the full curve was linear and symmetric about the crossover: 1.012/1.048 at
19.8%, 1.024/1.036 at 40.1%, 1.036/1.024 at 59.9%, 1.048/1.012 at 80.2%.

Not checked: a real phone, dark mode, `prefers-reduced-motion`. iOS Safari has no
scroll-progress timelines, so the settle is absent there and the `@supports` guard leaves
today's static image - but the progress-bar fix applies everywhere.

### Contact email → hello@theeditpk.com — deployed 2026-11-30 (`a487153`, `e6d03a0`)

Three files, one line each.

| file | what it is |
|---|---|
| `config/settings_schema.json` | `brand_email` default. **This one renders**: there is no `brand_email` in `config/settings_data.json` (checked against live), so the default applies, and `snippets/schema-organization.liquid` publishes it as the Organization `contactPoint.email` in JSON-LD. This is the address Google sees. |
| `templates/page.contact.json` | the Care block on the Contact page - the only one a customer reads. |
| `sections/contact-form.liquid` | the `info_block` schema default, previously `hi@example.com`. Only used when a new block is added in the editor. |

**Not changed:** `email_placeholder` in `locales/en.default.json`, which is `your@email.com`. That is the newsletter input's placeholder - it tells the customer what to type. There is also no `mailto:` anywhere in the theme, so the Contact page address is plain text rather than a tappable link.

**The pull-and-diff caught a real divergence.** `templates/page.contact.json` came back 9 added / 1 removed against live where 1/1 was expected. The extra lines were ours: live has no `b3` info_block, and this repo still carried one holding "DHA PHASE 3 Y block, Lahore". It had been removed on live through the theme editor and the repo never caught up. Pushing our copy would have quietly republished a street address. The file was synced to live and the email reapplied on top, bringing the diff back to the single intended line. Whether that address belongs on the Contact page is the owner's call; it was not re-added.

Verified on live (`server-timing` header confirming theme `160960577764`, not the preview theme): new address present, old address gone, street address absent.

## Sending customer email as hello@theeditpk.com — NOT configured, and not safe to switch yet

The theme change above only fixes what is **displayed**. Using the address to *send* is an admin and DNS job, and the DNS says switching today would make deliverability worse, not better. Checked 2026-11-30 against 8.8.8.8:

```
MX      smtp.secureserver.net, mailstore1.secureserver.net   (GoDaddy hosts the mailbox)
SPF     v=spf1 include:secureserver.net -all                 (ONLY GoDaddy; -all = hard fail)
DMARC   v=DMARC1; p=quarantine; adkim=r; aspf=r              (unauthenticated mail → spam)
kl._domainkey.theeditpk.com        does not exist            (Klaviyo not authenticated)
kl2._domainkey.theeditpk.com       does not exist
shopify1._domainkey.theeditpk.com  does not exist            (Shopify not authenticated)
shopify2._domainkey.theeditpk.com  does not exist
```

Set `hello@theeditpk.com` as the sender in Shopify or Klaviyo right now and those emails fail SPF, carry no DKIM, and meet `p=quarantine` - so they go to the spam folder. That is worse than the current Gmail sender, which at least authenticates as itself.

What has to happen first, all of it outside this repo:

1. **The mailbox must exist.** MX points at GoDaddy, so `hello@theeditpk.com` needs to be a real mailbox or alias in that account, or customer replies bounce.
2. **Shopify**: Settings → Notifications → Sender email → enter the address; Shopify then lists DNS records to add at GoDaddy and will not authenticate until they resolve.
3. **Klaviyo**: set up a dedicated sending domain (Settings → Domains), which issues its own CNAMEs including `kl._domainkey` and a bounce/return-path host. This is also the fix for the flagged Gmail sender on the abandoned-checkout flow.
4. **SPF stays one record.** A domain may publish only one SPF TXT record; adding a second breaks both. Merge rather than append, e.g. `v=spf1 include:secureserver.net include:shops.shopify.com -all`. Klaviyo normally needs no SPF change because it signs its own return-path subdomain.
5. Leave DMARC at `p=quarantine` through the rollout - it is only a problem while SPF and DKIM are missing.
## Assurance grid on CeraVe and La Roche-Posay — deployed 2026-12-22 (`d05e963`)

Two files, pushed with `--only` to the live theme #160960577764.

The 2x2 grid under Buy now (free delivery, cash on delivery, 7-day returns,
fake or damaged) lived in `sections/main-product.liquid` behind
`product.vendor == 'CHAM'`. It now renders for the two imported pharmacy
brands as well, and on those pages the three-badge "Shop With Confidence"
card in `sections/product-trust-info.liquid` is skipped, because it repeated
the same promises in weaker words.

| what | CHAM | CeraVe / La Roche-Posay | every other vendor |
|---|---|---|---|
| assurance grid under Buy now | yes | yes | no |
| ships-today countdown | yes | no | no |
| delivery estimate | 2-5 calendar days, rendered as dates | plain text, `7-14 business days` | none |
| returns card | "Sealed packs, plus skin reaction guarantee" | "Sealed, unopened packs" | n/a |
| three-badge trust card | n/a (section not on its template) | hidden | unchanged |
| disclaimer paragraph | n/a | kept, with trimmed padding | unchanged |

**Vendor matching is loose on purpose.** `product.vendor | downcase` then
`contains 'cerave'` or `contains 'roche'`. The catalogue spells the brand
`La Roche-Posay`, `La Roche Posay` and `LA ROCHE-POSAY` in different places,
and an exact-string gate would silently miss products. The live vendor
strings as of this deploy are `CeraVe` (16 products) and `La Roche-Posay`
(23). The seven vendors left out are ACM, Aveeno, Avene, COSRX, Dermalogica,
ISDIN and Medicube.

**A dead early return was removed.** The estimate script opened with
`var el = document.querySelector('[data-cham-eta] strong'); if (!el) return;`
and `el` was never used again. On the pharmacy brands that element does not
exist, so a second estimate line would never have run. Each line is now
looked up on its own.

**Follow-up the same day (`597d10b`), also pushed live.** The pharmacy
estimate first rendered a computed business-day date range and read
`31st December - 11th January`. The owner rejected it: the arrival date
depends on when the import batch lands, so dates promise something the shop
cannot hold to. It is now plain text, `7-14 business days`, with no script
behind it, and the business-day arithmetic is gone. The first grid card also
changed from "Free delivery / Included in the price" to
"Free delivery / All over Pakistan" — that line is shared markup, so it
changed on the CHAM pages too, where it is equally true.

**The grid is one column below 420px.** That is the pre-existing CHAM rule,
so on a phone these pages show four stacked rows rather than a 2x2. Not
changed here.

### How it was verified

`shopify theme dev` on a development theme first, then pull-and-diff against
live (both files byte-identical), then the rendered live pages with
`server-timing` confirming theme `160960577764` rather than a preview:

- CeraVe 454gm and hyaluronic serum, La Roche-Posay Effaclar Mat: grid
  present, no countdown, estimate reading `7-14 business days`, zero trust
  badges, disclaimer still there.
- CHAM Brightening Face Mask: countdown, `2-5 days`, skin reaction guarantee
  — all unchanged.
- COSRX Snail Mucin Essence (control, out of scope): no grid, all three
  badges, unchanged.

**`templates/product.json` was left alone.** It carries an uncommitted
one-line change from an earlier live pull (badge subtitle `14-21` →
`7-14 Business Days`) that is not part of this work.

### Extended to every vendor the same day (`b280e78`), pushed live

The three-brand gate is gone. All 132 products show the grid, and the
three-badge card is hidden wherever the grid appears — which is everywhere
except CHAM, whose template does not render that section anyway.

Each promise was checked against the whole catalogue before opening it up.
The cheapest variant in the store is PKR 2,299 (CHAM), and the cheapest per
vendor runs CeraVe 3,499 up to ISDIN 14,599 — every one of them above the
PKR 1,000 `free_shipping_threshold`, so "free delivery all over Pakistan"
holds for all of them. Cash on delivery, the 7-day window and the
fake-or-damaged refund are store-wide policy already.

The flag is renamed `assure_import`, which is what actually divides the two
cases: CHAM is held in stock here (countdown, 2-5 days, skin reaction
guarantee), everything else arrives with an import batch (no countdown,
7-14 business days, sealed unopened packs).

Verified one product per vendor on a dev theme, then the live pages with
`server-timing` confirming theme `160960577764`: ACM, Aveeno, Avene, COSRX,
Dermalogica, ISDIN, Medicube, CeraVe and La Roche-Posay all show the grid
with `7-14 business days`, "All over Pakistan", "Sealed, unopened packs",
zero badges and the disclaimer intact. CHAM keeps its countdown, `2-5 days`
and the skin reaction guarantee.

**The trust section is now disclaimer-only on every page.** Its `eyebrow`
and `heading` settings ("The Edit Promise", "Shop With Confidence") and its
three badge blocks are still configured in `templates/product.json` but no
longer render. They are left in place deliberately: deleting them would
destroy the copy, and the badges come back the moment `hide_badges` is
flipped.

### The disclaimer band became three notes (`e3f96fb`), pushed live

Follow-on from the section above. Once the badge card was hidden, the band
was a 172px grey slab holding one centred 13px paragraph under the word
DISCLAIMER, with no heading. It is now three left-aligned notes under
"What to expect" — *Where it comes from*, *Check it yourself*, *Packaging
can differ* — three columns on desktop, stacked under 750px.

**The notes are section settings with defaults, not blocks.** Same reasoning
as `brand_email`: the defaults render without anything being written to
`templates/product.json`, which the theme editor rewrites and which has
already drifted from this repo once. All six strings plus the heading are
editable in the theme editor. Clearing all three bodies falls back to the
old `disclaimer_text` paragraph, which is still in the schema and still in
the template — it simply no longer renders anywhere, because every page that
used it now shows the notes.

**Two copy decisions worth keeping a record of.**

The barcode note is the owner's idea, worded so it does not overclaim. A
barcode proves nothing by itself — counterfeiters copy barcodes — so the
note states what the shop actually does (leaves the original barcode and
batch code on the pack instead of relabelling) and invites the customer to
look either one up. The batch code is the one that returns a real
manufacture date.

The old closing sentence, "Every item is 100% genuine and sealed unless
listed otherwise", was dropped. Every counterfeit seller writes that line
too, so it persuades nobody. "Sealed" survives inside the note that can be
checked.

**The UAE scoping question was raised and answered.** The old text opened
"Our pharmacy brands are bought from licensed pharmacies in the UAE", which
was showing under COSRX and Medicube — Korean brands. The owner confirmed
those are bought on the same UAE trips, so the line is accurate on every
page and only needed rewording, not branching. The same UAE claim appears in
`templates/index.json`, `sections/footer-group.json`, `sections/footer.liquid`,
`sections/home-announcement-bar.liquid` and `locales/en.default.json`; those
were left alone.

Verified live (`server-timing` theme `160960577764`, `cf-cache-status:
DYNAMIC`) on CeraVe, La Roche-Posay, COSRX, ISDIN and Avene: notes present
with the right three titles, old disclaimer gone. Pull-and-diff after the
push came back byte-identical. CHAM renders no trust section at all, so it
is unaffected — and a dev-theme check confirmed neither CHAM product uses
`templates/product.cham.json`, which means the badge path `hide_badges`
guards is dormant.

### Sibling sizes became priced cards (`8709d18`), pushed live 2026-12-22

`sections/main-product.liquid` + new `snippets/product-size-card.liquid`,
pushed with `--only` on both paths.

Sizes on this store are not variants. Each size is a separate product,
linked through the `custom.other_sizes` product-list metafield, so the size
picker used to be a row of small pill links beside the price that said
nothing about what another size costs. Now, when a product has at least one
sibling, the pills come out of the price line and a card list renders under
the price in the same visual language as the CHAM pack cards lower down the
same template: a radio-style card per size with that size's own price and
compare-at price. Sorted by price so the list reads small to large and keeps
the same order whichever size is open; the product on screen is slotted into
that order at its own price point. A sold-out sibling is dimmed and tagged.

`snippets/product-size-card.liquid` repeats both discount routes from the
section (a real `compare_at` sale, or the storewide automatic discount read
from settings), because a sibling's card price has to match what that
sibling's own page charges.

Products with a single size are untouched: `size_count == 0` keeps the old
inline volume pill, which is what the CHAM pack script reads through
`.main-product__volume--current`. `.main-product__volume--link` is now dead
CSS and was left in place.

**This changes three pages today.** All 132 product pages were checked: only
Cerave Moisturizing Cream 50ml / 340gm / 454gm has `custom.other_sizes`
filled in. Seven more size families exist in the catalogue with the metafield
empty, so each sits alone with no route to its other size: CeraVe Moisturizing
Lotion (236/473ml), CeraVe Hydrating Facial Cleanser (236/473ml), CeraVe
Foaming Facial Cleanser (236/473ml), La Roche-Posay Cicaplast Baume B5
(40/100ml), Dermalogica Special Cleansing Gel (8oz + one unsized),
Dermalogica Active Moist (100ml + one unsized), and CeraVe AM Lotion
(SPF30/SPF50, a strength pair rather than a size pair). Filling the metafield
in the Shopify admin is all those need — no further theme work. The two
Dermalogica pairs also need `custom.volume` set on the unsized half.

Verified live (`server-timing` theme `160960577764`, `cf-cache-status:
DYNAMIC`): three cards on each of the three CeraVe cream pages, identical
order and identical prices across all three (PKR 3,079 / 7,655 / 9,591, the
12% storewide discount), no `main-product__volume--link` left anywhere, and
the inline pill still present on single-size pages (CeraVe Hydrating Cleanser
473ml, ISDIN K-Ox, CHAM Brightening Face Mask). Pull-and-diff after the push
came back byte-identical on both files. Checked at 375x812 before the deploy:
cards stack full width and the price column stacks under the strikethrough.

### The other six size families wired up — 2026-12-22, store data only

No theme change. `custom.other_sizes` was filled in the Shopify admin on
twelve products, so the size cards shipped in `8709d18` now render on
fifteen product pages instead of three.

| Family | Sizes linked |
|---|---|
| CeraVe Moisturizing Lotion | 236ml, 473ml |
| CeraVe Hydrating Facial Cleanser | 236ml, 473ml |
| CeraVe Foaming Facial Cleanser | 236ml, 473ml |
| La Roche-Posay Cicaplast Baume B5 | 40ml, 100ml |
| Dermalogica Special Cleansing Gel | 237ml ("8oz"), 500ml |
| Dermalogica Active Moist | 50ml, 100ml |

**Two things in the previous entry were wrong and are corrected here.**

First, the definition already existed. "Other Sizes" (`custom.other_sizes`,
type `list.product_reference`) is a normal product metafield definition — it
is simply unpinned, and both the product page's metafield panel and the
definitions list render only the pinned ones, so reading either misses it.
The store is at its 50-pin limit, which is why it is unpinned. Nothing was
created and no store setting was changed.

Second, the two Dermalogica products were not missing a volume. Both have
`custom.volume` set (500ml and 50ml); the titles are what omit the size, not
the metafield. No volume needed filling.

Because unpinned definitions have no field on the product page, the values
were set through the bulk editor instead:
`/bulk?resource_name=Product&edit=metafields.custom.other_sizes&ids[]=…`,
which exposes any definition as a column whether or not it is pinned. Twelve
rows, one sibling each, saved in a single operation.

**CeraVe AM Lotion SPF30 / SPF50 was deliberately left alone.** Both are
52ml, so the cards would read "52ml" twice — that pair differs by SPF, not
by size, and the picker has no wording for it.

Verified live on all twelve pages: two cards each, the open size marked
active, the other linking to its sibling, no self-links, and prices matching
each page's own price at the 12% storewide discount. The CeraVe Moisturizing
Cream trio still renders its three cards unchanged.

### CeraVe AM SPF30 / SPF50 paired — `4ec0418`, live 2026-12-22

**The live theme and the store data disagree right now.** Read this before
touching the AM lotion pages.

The owner asked for the two CeraVe AM Facial Moisturizing Lotion products to
appear as options on each other. They are one 52ml tube at two strengths, so
the volume cannot name the cards: the picker would render "52ml" twice.

Two things were needed and only one of them landed.

1. **Store data — done and live.** `custom.other_sizes` was set on both
   products so each points at the other, and `custom.spf` was filled in on
   the SPF50 product, which had it blank (the SPF30 one already read 30).
   Both through the bulk editor.
2. **Theme — committed, not deployed.** `4ec0418` teaches the picker to label
   by SPF when a size group's volumes collide, and to order such a group by
   SPF rather than price (the two tubes cost the same, so price left the pair
   listed in opposite orders on its two pages). The Shopify CLI push was
   refused by the session's auto-mode classifier, so it never reached the
   live theme.

**Consequence until `4ec0418` is pushed:** both
`/products/cerave-am-facial-moisturizing-lotion-spf30-52ml` and
`/products/cerave-am-facial-moisturizing-lotion-spf50-52ml` show two cards
that both read "52ml". Verified on the live site. Nothing else regressed:
the other seven families use distinct volumes, so they are unaffected.

To finish it:

    shopify theme push --theme 160960577764 --allow-live --force \
      --only sections/main-product.liquid \
      --only snippets/product-size-card.liquid

Verified on a dev theme before the push was refused: SPF30 and SPF50 pages
both list "SPF 30" then "SPF 50" with the open one active, the group is
announced as "Choose a strength", and the CeraVe cream trio, Cicaplast and
Active Moist still read their volumes in small-to-large order.

**Resolved the same day: the pairing was undone, not left broken.** Rather
than leave two "52ml" cards on the live site waiting for a push, the owner
chose to unlink the pair. `custom.other_sizes` was cleared on both AM lotion
products through the bulk editor, so those two pages are back to the plain
`52ml` volume pill with no card list — correct, just not paired. Verified
live on theme `160960577764`; the CeraVe cream trio, Cicaplast and Active
Moist still show their cards unchanged.

`custom.spf = 50` on the SPF50 product was **kept**. It was missing and it is
simply true, so filling it is right regardless of the picker.

`4ec0418` stays on `seo-fixes`, unpushed to the live theme and harmless there:
with no size group whose volumes collide, `size_by_spf` is never true and the
code it guards never runs. To pair the two lotions later, push that commit
first, then set `custom.other_sizes` on both products again — in that order,
and the pages will read "SPF 30" and "SPF 50".

**Finished the same day, in the right order.** The owner re-ran the deploy,
the auto-mode classifier allowed it this time, and `4ec0418` went to the live
theme with `--only` on both paths. Pull-and-diff after the push: byte-identical
on `sections/main-product.liquid` (83,005 bytes) and
`snippets/product-size-card.liquid` (2,499 bytes).

With the theme code live, `custom.other_sizes` was set on both AM lotion
products again through the bulk editor. The order mattered: theme first, data
second, so the "52ml / 52ml" window never reopened.

Verified live on theme `160960577764`. Both AM lotion pages list "SPF 30" then
"SPF 50" in that order whichever is open, the open one is marked active, each
links to the other, and the group is announced as "Choose a strength". Checked
alongside them that nothing else moved: CeraVe Moisturizing Cream still reads
50ml / 340gm / 454gm, Cicaplast 40ml / 100ml, Special Cleansing Gel 237ml /
500ml, all announced as "Choose a size", and the CHAM mask keeps its inline
"5 Masks" pill.

Fifteen product pages now carry the size cards. The two paragraphs above
supersede the unlink note; nothing is left half-applied.
