extends GutTest
## The contest: the crew's time, what a missed fire or cat costs, and when a
## run is kept. (The panel and the board are the shared Extras'.)

const Rig := preload("res://tests/helpers/level_rig.gd")
const Rules := preload("res://scripts/level/rules.gd")
const DemoDriver := preload("res://scripts/demo_driver.gd")
const JoinScreen := preload("res://scripts/screens/join.gd")


func before_each() -> void:
	Extras.board = []
	Extras.contest = true
	Rig.seat(3)


func after_each() -> void:
	Extras.run_hide()
	Extras.contest = false
	Extras.board = []
	Rig.cleanup()
	Game.current = null


func _park_home(lvl: Node) -> void:
	lvl.truck.place(lvl.map.station.bay, PI)
	Rig.run(lvl, Rules.PARTY_DELAY + 0.5)
	assert_eq(lvl.next_screen, "party")


func test_a_full_run_is_its_time_until_parked_recorded_once() -> void:
	Game.level_preset = "home"
	var lvl := Rig.make_level(self)
	Rig.step(lvl)
	var before: float = lvl.time
	_park_home(lvl)
	assert_eq(Extras.board.size(), 1, "once, however long the party takes to open")
	assert_almost_eq(Extras.board[0].value, before + Rig.DT, 0.05, "no penalty, and not the wait after parking")


func test_an_idle_crew_gets_a_minute_per_fire_and_cat() -> void:
	var lvl := Rig.make_level(self)
	Rig.activate(lvl, lvl.order[0])  # this one fizzles out, the others never came
	lvl.time = Rules.RUN_SECONDS - 0.01
	assert_lt(lvl.contest_seconds(), Rules.RUN_SECONDS, "nothing is added while they can still do it")
	Rig.step(lvl)
	_park_home(lvl)
	assert_gt(Extras.board[0].value, Rules.RUN_SECONDS + 9 * Rules.MISSED_SECONDS)


func test_a_cat_that_hops_down_by_itself_counts_as_missed() -> void:
	Game.level_preset = "cat"  # 2 fires out, the first cat waiting
	var lvl := Rig.make_level(self)
	lvl.go_home()
	assert_almost_eq(lvl.contest_seconds(), lvl.time + 7 * Rules.MISSED_SECONDS, 0.01, "4 fires and 3 cats")


func test_pauses_do_not_count() -> void:
	var lvl := Rig.make_level(self)
	Rig.step(lvl, {"demo:0": {"start": true}})
	Rig.run(lvl, 3.0)
	assert_eq(lvl.contest_seconds(), 0.0)


func test_a_run_left_from_the_pause_is_not_kept() -> void:
	var lvl := Rig.make_level(self)
	assert_true(Extras.running)
	Rig.step(lvl, {"demo:0": {"start": true}})
	Rig.step(lvl)
	Rig.step(lvl, {"demo:0": {"b": true}})
	assert_eq(lvl.next_screen, "join")
	assert_false(Extras.running)
	assert_eq(Extras.board, [])


func test_switched_off_nothing_is_kept() -> void:
	Extras.contest = false
	Game.level_preset = "home"
	var lvl := Rig.make_level(self)
	_park_home(lvl)
	assert_false(Extras.running)
	assert_eq(Extras.board, [])


func test_the_join_screen_waits_while_the_panel_is_open() -> void:
	Extras.contest = false
	var join: Node = JoinScreen.new()
	join.auto_goto = false
	add_child_autofree(join)
	join.set_process(false)
	var up := {"move": Vector2.UP}
	for s in [{}, up, {}, {"a": true}, {}, {"start": true}, {}]:
		Players.set_scripted("demo:0", s)
		Players.poll()
		join._process(Rig.DT)
	assert_true(Extras.contest, "A switched it on")
	assert_eq(join.next_screen, "", "start only closed the panel")
	for s in [{}, {"start": true}]:
		Players.set_scripted("demo:0", s)
		Players.poll()
		join._process(Rig.DT)
	assert_eq(join.next_screen, "select")


func test_the_demo_run_gives_a_strong_time() -> void:
	var dd: Node = DemoDriver.new()
	dd.use_goto = false
	add_child_autofree(dd)
	dd.set_process(false)
	dd.start("level")
	var lvl := Rig.make_level(self)
	lvl.next_fire_t = Rules.FIRST_FIRE_DELAY
	Game.current = lvl
	var t := 0.0
	while t < Rules.RUN_SECONDS + 60.0 and lvl.next_screen == "":
		dd.drive("level", t, Rig.DT)
		Players.poll()
		lvl.step(Rig.DT)
		t += Rig.DT
	assert_eq(Extras.board.size(), 1)
	assert_lt(Extras.board[0].value, Rules.RUN_SECONDS)
	gut.p("contest: the demo crew's time is %s" % Extras.text_of(Extras.board[0].value))
