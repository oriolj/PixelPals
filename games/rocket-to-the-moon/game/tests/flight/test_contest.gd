extends "res://tests/flight/helpers.gd"
## The contest (shared Extras): what counts, recorded once, and nothing when it
## is off or the trip is left. Under GUT the top five lives in memory only.

const JoinScreen := preload("res://scripts/screens/join.gd")
const Rules := preload("res://scripts/logic/rules.gd")


func before_each() -> void:
	super()
	Extras.contest = true
	Extras.board = []


func after_each() -> void:
	Extras.run_hide()
	Extras.contest = false
	Extras.board = []
	super()


func _flight() -> Node:
	seat(3)
	var f := open("flight")
	f.rocket_pos = Vector2(160, 128)
	return f


func _finish_trip(f: Node) -> void:
	f.stage = f.Stage.LANDED
	f.flags_planted = true
	run(f, f.FLAG_SECONDS + 0.5)


func test_cans_balloons_and_planets_count() -> void:
	var f := _flight()
	for i in 3:
		f.collect(f.spawn_pickup("fuel", f.rocket_pos))
	f.collect(f.spawn_pickup("balloon", f.rocket_pos))
	f.collect(f.spawn_pickup("planet", f.rocket_pos, 6))
	f.collect(f.spawn_pickup("planet", f.rocket_pos, 6))
	assert_eq(f.score(), 3 + 1 + 2 * Rules.PLANET_POINTS, "a planet found again counts too")
	f.bump(f.spawn_asteroid(f.rocket_pos))
	assert_eq(f.score(), 8, "a bump costs the two cans that float out")


func test_the_booster_earns_nothing() -> void:
	var f := _flight()
	for i in 200:
		if i % 20 == 0:
			f.spawn_asteroid(f.rocket_pos + Vector2(0, -60))
		drive("demo:2", {"a": i % 2 == 0}, f)
	assert_eq(f.score(), 0)


func test_landing_points_fall_with_every_bounce() -> void:
	assert_eq([0, 1, 2, 3, 7].map(Rules.landing_points), [5, 3, 1, 0, 0])
	var f := _flight()
	f.stage = f.Stage.LANDING
	assert_eq(f.score(), 0, "not before it has landed")
	f.stage = f.Stage.LANDED
	assert_eq(f.score(), 5)


func test_a_trip_is_recorded_once_and_the_board_goes_with_the_party() -> void:
	var f := _flight()
	f.fuel_count = 7
	_finish_trip(f)
	assert_eq(Game.current_name, "party")
	assert_eq(Extras.board.map(func(r): return int(r.value)), [12])
	assert_eq(Extras._showing, "board")
	var p: Node = Game.current
	p.set_process(false)
	run(p, p.STAY_SECONDS + 0.5)
	assert_eq(Game.current_name, "select")
	assert_eq(Extras._showing, "")
	assert_eq(Extras.board.size(), 1)


func test_a_trip_left_from_the_pause_is_not_kept() -> void:
	var f := _flight()
	f.fuel_count = 7
	tap("demo:0", "start", f)
	tap("demo:0", "b", f)
	assert_eq(Game.current_name, "join")
	assert_eq(Extras.board, [])
	assert_eq(Extras._showing, "")


func test_off_shows_and_keeps_nothing() -> void:
	Extras.contest = false
	var f := _flight()
	f.fuel_count = 7
	f.step(DT)
	assert_eq(Extras._showing, "")
	_finish_trip(f)
	assert_eq(Game.current_name, "party")
	assert_eq(Extras._showing, "")
	assert_eq(Extras.board, [])


func test_the_panel_takes_the_join_screens_input() -> void:
	Extras.contest = false
	var j: Node = JoinScreen.new()
	j.auto_goto = false
	add_child_autofree(j)
	j.set_process(false)
	Players.join("demo:0")
	for state in [{}, {"move": Vector2.UP}, {}, {"a": true}, {}, {"start": true}, {"start": true}, {}]:
		Players.set_scripted("demo:0", state)
		Players.poll()
		j._process(DT)
	assert_true(Extras.contest, "A switched it on")
	assert_false(Extras.open, "start closed the panel")
	assert_eq(j.next_screen, "", "and did not leave the join screen")
