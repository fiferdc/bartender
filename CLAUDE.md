# Bartender: notes for Claude

## Recipes (data/cocktails/*.yaml)

- **Bottle callouts (`bottle:`) come from the owner, not inference.** Add one only when:
  - the owner asks for a specific bottle in that recipe (e.g. "use my Woodford Double Oaked for the rye"), or
  - the owner agrees that a craft or bar cocktail was built around a specific spirit and that bottle is part of its identity (e.g. the Revolver and Bulleit Bourbon). Free text is fine when it isn't in the bar.
  - the owner gives a link (a video, a page) they followed, and that recipe names a specific bottle (Anders Erickson's La Louisiane names Rittenhouse 100 and Cocchi di Torino). Still use the generic type for the ingredient (`rye_whiskey`), with the named bottle as the callout. If the owner says they used something else ("the Cognac I had on hand"), don't call out the recipe's bottle for that line.
- **Don't add one for brand-centric recipes**, where a brand publishes a recipe to sell its product (e.g. Mr Black's Coffee Negroni). Other bottles work just as well. Credit the brand with `source: { brand: Mr Black }` instead.
- Don't infer a callout from the bar, from a brand-namesake ingredient (Aperol, Campari), or from a guide that names a product (Difford's naming Hayman's). When a new craft cocktail looks built around a spirit, ask the owner rather than adding it.
- A callout is a tribute and a hint, never a requirement. Readiness only checks whether any bar bottle fills the ingredient slot. Keep it that way: a called-out bottle the owner doesn't have must never count against the drink.
