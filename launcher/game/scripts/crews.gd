extends RefCounted
## Who a game is made for (games/<slug>/game.json, "crew") and the carousel
## filter built on it. Pure data and logic; crew_badge.gd draws the pictograms.
##
##   grownup-5-2   a grown-up, a 5-year-old and a 2-year-old (the first batch)
##   grownup-5-5   a grown-up and two 5-year-olds (the second batch)

const Pal := preload("res://scripts/palette.gd")

const FAMILY := "grownup-5-2"
const FRIENDS := "grownup-5-5"
const DEFAULT := FAMILY
const ALL := "all"

## Badge colour (not the green / orange of "Last played" / "Coming soon") and
## the people, biggest first, as [height, head radius] fractions of the grown-up.
## Smaller children get relatively bigger heads.
const ADULT := [1.0, 0.19]
const FIVE := [0.70, 0.165]
const TWO := [0.43, 0.135]
const INFO := {
	FAMILY: {"color": Pal.SKY, "people": [ADULT, FIVE, TWO]},
	FRIENDS: {"color": Pal.YELLOW, "people": [ADULT, FIVE, FIVE]},
}


static func known(crew: Variant) -> bool:
	return crew is String and INFO.has(crew)


## The filters worth offering: All, then each crew that has a game. With games
## of a single crew there is nothing to choose, so only All.
static func filters_for(games: Array[Dictionary]) -> Array[String]:
	var out: Array[String] = [ALL]
	for crew: String in INFO:
		if games.any(func(g): return g.get("crew", "") == crew):
			out.append(crew)
	if out.size() < 3:
		out = [ALL]
	return out


static func next_filter(filters: Array[String], current: String, dir: int) -> String:
	return filters[posmod(maxi(0, filters.find(current)) + dir, filters.size())]


## The power card (no crew) passes every filter.
static func passes(entry: Dictionary, filter: String) -> bool:
	return filter == ALL or entry.get("kind", "") == "power" or entry.get("crew", "") == filter
