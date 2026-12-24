extends GutTest
## The contest (shared Extras): what the crew's score counts, and when a run is kept.

const LevelScreen := preload("res://scripts/screens/level.gd")
const PartyScreen := preload("res://scripts/screens/party.gd")
const JoinScreen := preload("res://scripts/screens/join.gd")
const Sim := preload("res://scripts/level/sim.gd")
const DT := 1.0 / 30.0


func before_each() -> void:
	Players.reset()
	Players.clear_scripted()
	Players.set_scripted("demo:0", {})
	Players.join("demo:0")
	Players.poll()
	Game.seed_value = 11
	Game.level_setup = {}
	Extras.contest = true
	Extras.board = []


func after_each() -> void:
	Players.reset()
	Players.clear_scripted()
	Game.seed_value = 0
	Game.level_setup = {}
	Extras.run_hide()
	Extras.contest = false
	Extras.board = []
	Extras.open = false


func _screen(script: GDScript) -> Node2D:
	var s: Node2D = script.new()
	s.auto_goto = false
	add_child_autofree(s)
	s.set_process(false)
	return s


func _press(s: Node2D, state: Dictionary) -> void:
	for st in [state, {}]:
		Players.set_scripted("demo:0", st)
		Players.poll()
		s._process(DT)


## One passenger for the red station rides there; the stop is perfect or not.
func _bring_home(sim, perfect: bool) -> void:
	var p: Dictionary = sim.spawn(1, 0)
	p.state = "aboard"
	p.seat = 0
	sim._dock(0, perfect)
	sim._exchange_one()


func test_a_perfect_stop_is_worth_more_only_with_a_passenger_for_it() -> void:
	var sim = Sim.new(3, false)
	_bring_home(sim, false)
	assert_eq(sim.score(), 10)
	_bring_home(sim, true)
	assert_eq(sim.score(), 25)
	for i in 5:
		sim._dock(0, true)
	assert_eq(sim.score(), 25, "stopping again and again earns nothing")


func test_daylight_left_counts_only_when_everybody_is_home() -> void:
	var sim = Sim.new(3, false)
	for i in 12:
		sim.deliveries.append(0)
	sim.time = 100.0
	sim.step(DT, {})
	assert_true(sim.ended)
	assert_eq(sim.score(), 120 + 259)
	for i in 60:
		sim.step(DT, {})
	assert_eq(sim.score(), 120 + 259, "the finale changes nothing")
	sim = Sim.new(3, false)
	sim.time = 359.99
	sim.step(DT, {})
	assert_true(sim.ended)
	assert_eq(sim.score(), 0, "an idle crew")


func _play_to_the_party() -> Node2D:
	Game.level_setup = {"deliveries": 11, "time_left": 1.0}
	var s := _screen(LevelScreen)
	var t := 0.0
	while s.next_screen == "" and t < 20.0:
		s._process(DT)
		t += DT
	assert_eq(s.next_screen, "party")
	return s


func test_a_finished_run_is_kept_once_and_shown_until_the_party_ends() -> void:
	var s := _play_to_the_party()
	s._process(DT)
	assert_eq(Extras.board.map(func(r): return int(r.value)), [110])
	assert_eq(Extras._showing, "board")
	var p := _screen(PartyScreen)
	for i in 60:
		p._process(DT)
	assert_eq(Extras._showing, "board")
	_press(p, {"a": true})
	assert_eq(p.next_screen, "select")
	assert_eq(Extras._showing, "")
	assert_eq(Extras.board.size(), 1)


func test_a_run_that_is_left_is_not_kept() -> void:
	var s := _screen(LevelScreen)
	assert_eq(Extras._showing, "hud")
	_press(s, {"start": true})
	_press(s, {"b": true})
	assert_eq(s.next_screen, "join")
	assert_eq(Extras.board, [])
	assert_eq(Extras._showing, "")


func test_off_shows_and_keeps_nothing() -> void:
	Extras.contest = false
	_play_to_the_party()
	assert_eq(Extras.board, [])
	assert_eq(Extras._showing, "")


func test_the_panel_on_the_join_screen_holds_the_drivers_input() -> void:
	Extras.contest = false
	var j := _screen(JoinScreen)
	_press(j, {})
	_press(j, {"move": Vector2.UP})
	assert_true(Extras.open)
	_press(j, {"a": true})
	assert_true(Extras.contest, "A is the switch")
	_press(j, {"b": true})
	assert_false(Extras.open)
	assert_true(Players.is_seated(0), "the b that closed it does not leave the seat")
	assert_eq(j.next_screen, "")
	Players.set_scripted("demo:0", {"start": true})
	Players.poll()
	j._process(DT)
	assert_eq(j.next_screen, "select")
	assert_false(Extras._hint, "the hint goes with the screen")
