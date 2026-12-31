# Bartender

A mobile-first static site for your home bar, hosted on GitHub Pages. It has four views:

- **Cocktails** (the default): compact recipe cards with ingredients and instructions. Search by name, ingredient or brand. The filter button opens a sheet with a "Can make" switch and ingredient sections (spirits, liqueurs, …) where you can pick several ingredients; drinks using any of them are listed, most matches first. Tap a card for the full recipe sheet. The link button in its top-right corner copies a link to that recipe (and the version on screen), for whichever site you're on: localhost or GitHub Pages.
- **Families**: classic cocktails grouped by shared template (Old Fashioned, Negroni, Sidecar…). Each shows a glass icon (set by `glass:` and `garnish:` in the data file). Tap a family to see its variants and what each one swaps. Each variant's dot shows whether your bar can make it, worked out from its `needs:` (ingredient ids) against your bottles. Variants you have a recipe for link to it and use the recipe's ingredients instead.
- **Bar**: your bottles, grouped by category, with photos, details, your notes, rating links, and suggested cocktails for each bottle.
- **Essentials**: what a well-stocked bar needs, in tiers (must haves, nice to haves, level up). Each slot shows whether your bar covers it, your preferred bottle, other good buys, and how many cocktails use it.

All data is plain YAML. Edit it, push, and the site checks it and redeploys.

```
data/ingredients.yaml    ← every generic ingredient (ids, display names, categories)
data/bar.yaml            ← your bottles, one entry each
data/cocktails/*.yaml    ← one file per cocktail
data/essentials.yaml     ← the bottles a stocked bar needs, in tiers, with your picks
data/families.yaml       ← cocktail families and their variants
images/bottles/          ← bottle photos
schemas/*.schema.json    ← JSON Schemas for the five file types
```

Each data file starts with a `# yaml-language-server: $schema=…` line. With the **YAML** extension (Red Hat) in VS Code, that gives you checking as you type, plus autocomplete for fields like `method`, `glass`, `ice` and `application`.

## Cocktails

```yaml
# yaml-language-server: $schema=../../schemas/cocktail.schema.json
name: Sazerac
description: New Orleans' rye cocktail, with an absinthe rinse.
family: old_fashioned
method: stir                 # shake | dry_shake | reverse_dry_shake | stir | throw | build | swizzle | blend | heat
glass: rocks
ice: none                    # none (served up) | large_cube | cubes | crushed | pebble | spear
ingredients:
  - item: absinthe
    application: rinse
    bottle: Pernod Absinthe  # free text: something you don't own
  - item: rye_whiskey
    amount: 2 oz
    bottle: sazerac-rye      # a bar.yaml id: links to your bottle
    alternatives: [cognac]
  - item: simple_syrup
    amount: 0.25 oz
  - item: peychauds_bitters
    amount: 3 dashes
  - item: lemon_peel
    application: garnish
    prep: expressed over the drink and discarded
technique: Optional tips, shown under the steps.
notes: Optional history or tasting notes.
```

**Steps are generated in the browser** from `method`, `ice`, `glass` and each ingredient's `application`. The order is: chill glass → smoke → rim → rinse → muddle → mix → strain → top → float → garnish. The example above becomes:

1. Chill a rocks glass, then rinse it with absinthe and pour out the excess.
2. Add rye whiskey (or Cognac), simple syrup and Peychaud's bitters to a mixing glass, fill with ice, and stir until well chilled, about 20–30 seconds.
3. Strain into the rocks glass.
4. Garnish with lemon peel, expressed over the drink and discarded.

Ingredient fields:

| field | |
|---|---|
| `item` | **required.** A generic ingredient id from `data/ingredients.yaml`. |
| `amount` | Number plus unit, as written: `2 oz`, `3/4 oz`, `1 1/2 oz`, `1 barspoon`, `3 dashes`, `1 wheel`. Use oz in quarters or thirds, or barspoons, so it measures with an oz jigger; the validator flags ml, cl, tsp (except butter, in pats) and odd fractions. A bare number is a count. Required for `mix`, `muddle` and `float`. |
| `application` | `mix` (default), `muddle`, `smoke`, `rim`, `rinse`, `top`, `float`, `garnish`. |
| `role` | `base`, `sweet`, `sour`, `bitter`, `modifier`, `aromatic`, `lengthener`, `texture`. Defaults from the ingredients file, so set it only to override. |
| `bottle` | Your recommended bottle: a `bar.yaml` id, which links to it, or free text. Only set it when you want that specific bottle; otherwise your bar is matched to the generic ingredient. |
| `alternatives` | Other ingredient ids that also work, e.g. `[rye_whiskey]` on a bourbon line. |
| `prep` | `fresh`, `expressed and discarded`, `on half the rim`… |
| `optional` | `true` to leave it out of "can I make it". |

For your own drinks or your own versions of classics, add `custom: true` and optionally `based_on: Paper Plane` (shown as "a riff on Paper Plane") and `inspired_by: Twin Peaks` (shown as "inspired by Twin Peaks"). They get a "Custom" stamp, and searching "custom" finds them.

For fun, `tint: red` (or blue, green, purple, amber) gives a drink's card and recipe a subtle colour wash, and `banner: us_flag` adds a faint, rippled U.S. flag along the bottom of its recipe. `banner: zigzag_floor` adds a black-and-white chevron floor in perspective instead.

**Variations.** Several versions of one drink (a classic and a modern spec, or a swapped spirit) live in the same file instead of as separate cards. The main recipe's `version:` names it on the switch (default "Original"), and each entry under `variations:` inherits every field except `source`, changing only what differs:

```yaml
name: La Louisiane
version: Classic
ingredients: [...]
variations:
  - name: Modern
    ingredients: [...]       # its own list; method, glass and the rest are inherited
    source: https://www.youtube.com/watch?v=9XLtsOKT6oY
```

The list still shows one card, marked "2 versions". It counts as makeable if any version is, and search and filters see every version's ingredients. The recipe opens on the best version you can make, with tabs under the name to switch; `#/cocktails/la-louisiane/modern` links straight to one.

`source` records where you got the recipe. It shows at the very bottom of the recipe card as one short credit plus a muted descriptor, and search covers it:

```yaml
source: Harry Craddock, The Savoy Cocktail Book, 1930   # Harry Craddock · The Savoy Cocktail Book, 1930
source: { brand: Mr Black }                             # Mr Black · house recipe (a company's recipe for its product)
source:                                                 # Anders Erickson ↗ · YouTube
  name: La Louisiane - 2 ways to enjoy a whiskey classic  #   a video's title is kept as the link's tooltip
  by: Anders Erickson
  url: https://www.youtube.com/watch?v=9XLtsOKT6oY
source:                                                 # Difford's Guide ↗
  name: Difford's Guide
  url: https://www.diffordsguide.com/cocktails/recipe/239/blackthorn-english
  note: Shown in small italics underneath
```

Mark a drink you love with `favorite: true`. Searching "favorite" finds it, and the **Favorites** switch in Filters shows only favorites.

Add your own photo of a drink as `images/cocktails/<slug>.jpg` and point to it with `photo: images/cocktails/<slug>.jpg`. Photos appear only in the gallery, not on the recipe: the **Photos** switch in Filters shows only drinks with photos, each card leading with its photo. Add `?photos` to the address (`https://<user>.github.io/<repo>/?photos`) to open that gallery directly, for sharing.

`strain` and `chilled_glass` have sensible defaults (for example, shaken and served up means double strain and a chilled glass). Set them only to override.

## Ingredients

`data/ingredients.yaml` is the list of generic ingredients. Recipes and bottles refer to these ids, so the names stay consistent and brands never become ingredients.

```yaml
rye_whiskey:      { name: rye whiskey, kind: spirit, parent: american_whiskey }
orange_liqueur:   { name: orange liqueur, kind: liqueur, role: sweet, examples: [Cointreau, Grand Marnier] }
green_chartreuse: { name: green Chartreuse, kind: liqueur, proprietary: true }
```

- **`kind`** groups ingredients. Kinds marked `shelf: true` (spirits, liqueurs, amari, fortified wines, bitters) are what you track in `bar.yaml`. They decide "can I make it". Juices, syrups and garnishes aren't tracked. Set `shelf: false` on a kind to stop tracking it.
- **`parent`** makes matching smarter. A London dry gin covers a recipe that asks for `gin`. Items with the same parent count as close swaps (bourbon for rye), shown as "Ready with a swap".
- **`proprietary`** is for one-of-a-kind products with no generic equivalent (Chartreuse, Bénédictine, specific amari). They only match exactly.
- **`examples`** is where brand names go. They show as hints and are searchable.

To add an ingredient, add a line here, then use its id.

## House-made preparations

`data/preparations.yaml` holds recipes for anything you make ahead rather than buy: syrups, batters, infusions. Each is keyed by an ingredient id. Every drink that uses that ingredient starts its instructions with a step like **Make the honey syrup ahead**, which opens to show the recipe, so you write each one once.

```yaml
preparations:
  honey_syrup:
    makes: about 1 cup
    ingredients: [1/2 cup honey, 1/2 cup warm water]
    steps:
      - Stir the honey into the warm water until smooth.
      - Let it cool, then bottle it.
    keeps: About a month in the fridge.
    note: Optional variation or tip.
```

Only `ingredients` and `steps` are required. For a new house-made ingredient, add it to `ingredients.yaml` first, then add its recipe here. Don't put sub-recipes in a drink's `technique`.

## Bar

```yaml
  - id: sazerac-rye                 # unique slug that recipes use in "bottle:"
    name: Sazerac Rye
    distillery: Buffalo Trace Distillery   # where it's made, not the parent company
    type: rye_whiskey               # an ingredient id
    abv: 45
    origin: Kentucky, USA
    upc: "012345678905"             # barcode number, quoted
    status: reserve                 # optional: put away, so it doesn't count toward cocktails
    image: images/bottles/sazerac-rye.jpg
    links:
      Whiskybase: https://www.whiskybase.com/whiskies/whisky/12345
    notes: |
      Baking spice and orange peel.
```

## Essentials

```yaml
tiers:
  - name: Must haves
    slots:
      - item: bourbon                                # an ingredient id
        pick: [old-grand-dad-114, wild-turkey-101]   # the bottle(s) you've chosen: bar.yaml ids
        buy: [Evan Williams Bottled-in-Bond, buffalo-trace]   # good-value buys, best first
        why: The workhorse.
```

The list shows each slot with your picks; tap one for its card (what it's for, good buys, other matching bottles you own, and the cocktails that use it). A slot is **Stocked** when any bottle in your bar is that ingredient or a more specific kind of it, and **Swap** when you only have a close substitute (aged rum for white rum). A bottle that isn't in your bar gets a Total Wine search link. Add, remove or reorder tiers and slots freely.

## Bottle photos

Photos live in `images/bottles/<bar id>.<ext>`. `data/image-sources.yaml` records where each one came from, as `bar id: image URL`. To fill gaps, run:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\sync-images.ps1
```

It adds a blank entry for every new bottle and downloads any URL whose photo is missing. It then sets `image:` in `bar.yaml` and lists the bottles that still need a photo, each with a Total Wine search link. To fill one in, open the product page, right-click the bottle photo, choose **Copy image address**, paste it after the bottle's id and run the script again. Your own photo works too: save it as `images/bottles/<id>.jpg` and leave the URL blank. Add `-Force` to download every image again.

## Checking your data

- **In the browser:** problems (unknown ingredient ids, unreadable amounts, missing fields) show in a banner at the top of the page.
- **On GitHub:** every push and pull request runs `scripts/validate.mjs`. It checks all files against the schemas and cross-checks the ids. If anything is wrong, the deploy is blocked.

## Previewing locally

You don't need Node or Python:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\serve.ps1
```

Then open http://localhost:8080/ and refresh after editing.

To try it on your phone, add `-Lan` and open the address it prints (e.g. `http://192.168.x.x:8080/`) on any device on the same network. The first time, run the two administrator commands listed at the top of `scripts/serve.ps1`; the script prints them if they're needed. Opening `index.html` directly from disk doesn't work, because browsers block `fetch` on `file://`.

## Deploying to GitHub Pages

1. Create a GitHub repo and push this folder to the `main` branch.
2. In the repo, go to **Settings → Pages → Build and deployment → Source** and pick **GitHub Actions**.
3. Each push to `main` validates the data, builds `data/cocktails/index.json` (static hosts can't list folders), and publishes to `https://<user>.github.io/<repo>/`.
4. Each deploy stamps its version into the page and into `version.txt`. When the app opens or comes back to the front, it checks `version.txt` and reloads itself if a newer deploy is out, so phones (home-screen apps included) don't stay on old CSS and JS.

## Bottle identifiers and ratings

Spirits have no universal ID that rating sites share. The **UPC/EAN barcode** (`upc`) is the closest thing, but rating sites don't offer public lookup by barcode. **Whiskybase** has stable IDs, but only for whisky. None of these sites offer an open API a static site can call. Instead, each bottle page has search links. Once you find the right page, paste it into `links:` so it's one click away.
