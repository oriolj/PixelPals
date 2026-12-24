extends "res://tests/helpers.gd"
## The contest: how a mission's points are made up, and which missions are kept.

const DemoDriver := preload("res://scripts/demo_driver.gd")
const SelectScreen := preload("res://scripts/screens/select.gd")


func before_each() -> void:
	super()
	Extras.contest = true
	Extras.board = []


func after_each() -> void:
	super()
	Extras.run_hide()
	Extras.contest = false
	Extras.board = []


## Plays the whole mission with the demo's crew; only `players` touch anything.
func _play(players: Array) -> int:
	Players.reset()
	seat(3)
	Game.new_mission()
	Game.mission_scale = 0.35
	Game.begin_contest()
	var dd := DemoDriver.new()
	dd.use_goto = false
	add_child_autofree(dd)
	dd.set_process(false)
	for scr_name in Game.STAGES:
		if is_instance_valid(Game.current):
			Game.current.free()
		var scr := open(scr_name)
		var t := 0.0
		while scr.next_screen == "" and t < 300.0:
			dd.drive(scr_name, t)
			for i in 3:
				if not players.has(i):
					Players.set_scripted("demo:%d" % i, {})
			Players.poll()
			scr.step(DT)
			t += DT
	return Game.score


func test_a_crew_that_plays_scores_and_an_idle_one_does_not() -> void:
	assert_eq(_play([]), 0, "everything done by itself is worth nothing")
	assert_eq(_play([2]), 0, "nor is the toddler's button")
	var pilot := _play([0])
	var all := _play([0, 1, 2])
	assert_gt(pilot, 0)
	assert_gt(all, pilot)
	var values := Extras.board.map(func(r): return int(r.value))
	assert_eq(values, [all, pilot], "each mission is kept once, one worth nothing is not")
	assert_eq(Extras._showing, "board")


func test_quick_work_is_worth_up_to_double() -> void:
	var quick := Vector2(5, 25)
	for c in [[0.0, 40], [5.0, 40], [15.0, 30], [25.0, 20], [90.0, 20]]:
		Game.score = 0
		Game.add_score(20, c[0], quick)
		assert_eq(Game.score, c[1], "after %d s" % c[0])


func _begin_from_select(stage: int) -> void:
	seat(3)
	Game.score = 99
	Game.start_stage = stage
	var sel := SelectScreen.new()
	sel.auto_goto = false
	add_child_autofree(sel)
	sel.set_process(false)
	sel._advance()


func test_only_a_whole_mission_is_measured() -> void:
	for stage in [1, 2]:
		Players.reset()
		_begin_from_select(stage)
		assert_false(Extras.running, "started at stage %d" % stage)
		open("mars")._finish()
		assert_eq(Extras.board.size(), 0)
		Game.current.free()
	Players.reset()
	_begin_from_select(0)
	assert_true(Extras.running)
	assert_eq(Game.score, 0)


func test_a_mission_left_in_the_pause_is_not_kept() -> void:
	seat(3)
	Game.begin_contest()
	var o := open("orbit")
	tap("demo:0", "start", o)
	tap("demo:0", "b", o)
	assert_eq(o.next_screen, "join")
	Game.goto("join")
	assert_false(Extras.running)
	assert_eq(Extras._showing, "")
	assert_eq(Extras.board.size(), 0)


func test_the_top_five_goes_with_the_party() -> void:
	seat(3)
	Game.begin_contest()
	open("mars")._finish()
	Game.goto("party")
	assert_eq(Extras._showing, "board")
	Game.goto("select")
	assert_eq(Extras._showing, "")


func test_switched_off_nothing_shows_or_is_kept() -> void:
	Extras.contest = false
	seat(3)
	Game.begin_contest()
	open("mars")._finish()
	assert_eq(Extras._showing, "")
	assert_eq(Extras.board.size(), 0)
