extends GutTest
## Crew filters: the pure logic, the pictograms' sizes, and the launcher's own
## up/down filtering, selection and memory (the real main.gd on a fixture tree).

const Crews := preload("res://scripts/crews.gd")
const CrewBadge := preload("res://scripts/crew_badge.gd")
const Card := preload("res://scripts/card.gd")
const Main := preload("res://scripts/main.gd")

var root := ""
var prefs := ""


func _game(slug: String, crew: String, playable := true) -> void:
	var p := root.path_join("games").path_join(slug)
	DirAccess.make_dir_recursive_absolute(p.path_join("game"))
	_write(p.path_join("PLAN.md"), "# %s\n\nIt is about %s.\n" % [slug.capitalize(), slug])
	_write(p.path_join("game.json"), JSON.stringify({"crew": crew, "engine": "godot"}))
	if playable:
		_write(p.path_join("game/project.godot"), "config_version=5\n")


func _write(p: String, text: String) -> void:
	var f := FileAccess.open(p, FileAccess.WRITE)
	f.store_string(text)
	f.close()


func before_each() -> void:
	root = OS.get_user_data_dir().path_join("crew_fixture")
	prefs = root.path_join("prefs.cfg")
	OS.execute("rm", ["-rf", root])
	_game("ant", Crews.FAMILY)
	_game("bee", Crews.FRIENDS)
	_game("cat", Crews.FAMILY)
	_game("dog", Crews.FRIENDS, false)


func after_all() -> void:
	OS.execute("rm", ["-rf", root])


func _launcher(extra := {}) -> Main:
	var m := Main.new()
	m._args = {"root": root, "prefs": prefs, "mute": ""}
	m._args.merge(extra)
	add_child_autofree(m)
	return m


func _slugs(m: Main) -> Array:
	return m.games.map(func(g): return g.slug)


func _selected(m: Main) -> String:
	return m.games[m.carousel.index()].slug


func test_filters_only_when_there_are_two_crews() -> void:
	var a := {"crew": Crews.FAMILY}
	var b := {"crew": Crews.FRIENDS}
	assert_eq(Crews.filters_for([a, b] as Array[Dictionary]), ["all", "grownup-5-2", "grownup-5-5"] as Array[String])
	assert_eq(Crews.filters_for([a, a] as Array[Dictionary]), ["all"] as Array[String])
	assert_eq(Crews.filters_for([] as Array[Dictionary]), ["all"] as Array[String])


func test_filters_cycle_both_ways() -> void:
	var f: Array[String] = ["all", Crews.FAMILY, Crews.FRIENDS]
	assert_eq(Crews.next_filter(f, "all", 1), Crews.FAMILY)
	assert_eq(Crews.next_filter(f, Crews.FRIENDS, 1), "all")
	assert_eq(Crews.next_filter(f, "all", -1), Crews.FRIENDS)
	assert_eq(Crews.next_filter(f, "nonsense", 1), Crews.FAMILY)


func test_the_crews_look_different() -> void:
	var family: Dictionary = Crews.INFO[Crews.FAMILY]
	var friends: Dictionary = Crews.INFO[Crews.FRIENDS]
	assert_ne(family.color, friends.color)
	assert_eq(friends.people[1], friends.people[2], "two equal kids")
	assert_lt(family.people[2][0], family.people[1][0] * 0.7, "the smallest is clearly smaller")


func test_the_crew_badge_stays_clear_of_the_text_badges() -> void:
	for crew: String in Crews.INFO:
		var c := Card.new()
		c.setup({"slug": "x", "title": "X", "playable": false, "crew": crew}, ThemeDB.fallback_font)
		add_child_autofree(c)
		c.set_recent(true)
		var badge := Rect2(c._crew.position, c._crew.size)
		assert_true(Rect2(Vector2(Card.PAD, Card.PAD), Card.COVER).encloses(badge), "inside the cover")
		assert_gt(badge.position.y, Card.PAD + 16 + 60, "below the top corners, where the text badges are")


func test_the_power_card_has_no_crew_badge() -> void:
	var c := Card.new()
	c.setup({"kind": "power", "slug": "power", "title": "Turn off"}, ThemeDB.fallback_font)
	add_child_autofree(c)
	assert_null(c._crew)


func test_down_cycles_the_filter_and_the_power_card_stays() -> void:
	var m := _launcher()
	assert_eq(_slugs(m), ["ant", "bee", "cat", "dog", "power"])
	assert_eq(m._filter_badge.crews.size(), 2, "All shows both crews")
	m.cycle_filter(1)
	assert_eq(_slugs(m), ["ant", "cat", "power"])
	assert_eq(m._filter_badge.crews, [Crews.FAMILY] as Array[String])
	m.cycle_filter(1)
	assert_eq(_slugs(m), ["bee", "dog", "power"], "coming-soon games are filtered too")
	assert_false(m.all_cards[0].visible, "a filtered-out card is hidden")
	m.cycle_filter(1)
	assert_eq(_slugs(m).size(), 5)


func test_the_selection_is_kept_when_it_can_be() -> void:
	var m := _launcher()
	m.select_slug("cat")
	m.cycle_filter(1)
	assert_eq(_selected(m), "cat", "still there")
	m.cycle_filter(1)
	assert_eq(_selected(m), "bee", "gone: the first card")
	m.cycle_filter(1)
	assert_eq(_selected(m), "bee")
	m.select_slug("power")
	m.cycle_filter(1)
	assert_eq(_selected(m), "power")


func test_the_filter_is_remembered_with_the_recent_games() -> void:
	var m := _launcher()
	m._remember("cat")
	m.cycle_filter(-1)
	assert_eq(m.filter, Crews.FRIENDS)
	var again := _launcher()
	assert_eq(again.filter, Crews.FRIENDS)
	assert_eq(_slugs(again), ["bee", "dog", "power"])
	assert_eq(again._recent, ["cat"])


func test_a_remembered_filter_with_no_games_left_shows_everything() -> void:
	_launcher().cycle_filter(-1)
	for s in ["bee", "dog"]:
		OS.execute("rm", ["-rf", root.path_join("games").path_join(s)])
	var m := _launcher()
	assert_eq(_slugs(m), ["ant", "cat", "power"])
	assert_false(m._filter_badge.visible, "one crew: nothing to choose")
	m.cycle_filter(1)
	assert_eq(m.filter, Crews.ALL)


func test_selecting_a_hidden_game_drops_the_filter() -> void:
	var m := _launcher({"filter": Crews.FRIENDS})
	m.select_slug("ant")
	assert_eq(_selected(m), "ant")
	assert_eq(m.filter, Crews.ALL)


## Players polls once per frame, so let one pass before reading.
func _push(m: Main, move: Vector2) -> void:
	Players.set_scripted("demo:0", {"move": move})
	await wait_process_frames(2)
	m._read_input(0.016)


func test_a_pad_pressing_down_turns_the_filter_once_per_press() -> void:
	var m := _launcher()
	m.set_process(false)
	await _push(m, Vector2(0.3, 0.9))
	assert_eq(m.filter, Crews.FAMILY)
	m._read_input(0.9)
	assert_eq(m.filter, Crews.FAMILY, "held: no repeat")
	assert_eq(_selected(m), "ant", "a slightly crooked push does not move the row")
	await _push(m, Vector2.ZERO)
	await _push(m, Vector2(0, -1))
	assert_eq(m.filter, Crews.ALL)
	Players.clear_scripted()


func test_a_web_game_shows_the_spinner_until_its_window_takes_over() -> void:
	var m := _launcher()
	var card: Card = m.cards[0]
	m._on_started({"slug": "ant", "title": "Ant", "engine": "threejs"}, 1)
	assert_true(card._spinner.visible)
	m.notification(NOTIFICATION_APPLICATION_FOCUS_OUT)
	assert_false(card._spinner.visible)
	OS.low_processor_usage_mode = false
	Engine.max_fps = 0
