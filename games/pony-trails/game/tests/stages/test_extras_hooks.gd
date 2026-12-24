extends "res://tests/helpers.gd"
## The contest and the stable cat's switch, as this game uses the shared Extras.

const DemoDriver := preload("res://scripts/demo_driver.gd")
const Grooming := preload("res://scripts/logic/grooming.gd")
const SelectScreen := preload("res://scripts/screens/select.gd")


func before_each() -> void:
	super()
	_reset_extras()


func after_each() -> void:
	super()
	_reset_extras()


func _reset_extras() -> void:
	Extras.run_hide()
	Extras.contest = false
	Extras.helper = true
	Extras.board = []


func _begin(stage := 0) -> void:
	var sel := SelectScreen.new()
	sel.auto_goto = false
	add_child_autofree(sel)
	sel.set_process(false)
	sel.start_stage = stage
	sel._advance()


## Plays a stage to its end with the demo's three seats. mode: "good" (the demo's hands),
## "idle" (nobody touches anything), "mash" (only the toddler, all the time).
func _play(stage: String, mode: String, gait := 2) -> void:
	var dd := DemoDriver.new()
	dd.use_goto = false
	add_child_autofree(dd)
	dd.set_process(false)
	dd._on_screen_changed(stage)
	var scr := open(stage)
	var i := 0
	while scr.next_screen == "" and i < 600 / DT:
		dd.t += DT
		dd._flick_cool = maxf(0.0, dd._flick_cool - DT)
		if mode == "good":
			dd.drive(stage, dd.t, DT)
		else:
			Players.set_scripted("demo:2", {"a": mode == "mash" and i % 2 == 0})
		if stage == "trail" and mode == "good":
			scr.mare.throttle = float(gait)
		Players.poll()
		scr.step(DT)
		i += 1
	assert_ne(scr.next_screen, "", stage + " ends")
	scr.free()
	Game.current = null


func _day(mode: String, gait := 2) -> int:
	_begin()
	for stage in Game.STAGES:
		_play(stage, mode, gait)
	return int(Game.day.points)


func test_only_what_the_crew_does_counts() -> void:
	seat(3)
	Game.day_scale = 0.4
	var idle := _day("idle")
	var mash := _day("mash")
	var walk := _day("good", 0)
	var canter := _day("good", 2)
	gut.p("points: idle %d, toddler mashing %d, played at a walk %d, at a canter %d" % [idle, mash, walk, canter])
	assert_lte(idle, 3, "the assists earn nothing")
	assert_eq(mash, idle, "nor does the toddler")
	assert_gt(canter, 50)
	assert_gt(canter, walk, "riding slowly does not pay")


func test_a_foal_that_steers_itself_earns_nothing() -> void:
	seat(1)
	var tr := open("trail")
	run(tr, 40.0)
	assert_gt(int(Game.day.apples) + int(Game.day.flowers), 0)
	assert_eq(Game.day.points, 0)


func test_a_whole_day_is_kept_once() -> void:
	seat(2)
	Extras.contest = true
	_begin()
	assert_true(Extras.running)
	Game.score(12)
	Game.wall.reset()
	var p := open("party")
	assert_eq(Extras.board.size(), 1)
	assert_eq(int(Extras.board[0].value), 12)
	assert_eq(Extras.board[0].crew, [true, true, false])
	p.record_day()
	run(p, 1.0)
	assert_eq(Extras.board.size(), 1)
	assert_eq(Extras._showing, "board")
	Game.goto("select")
	assert_eq(Extras._showing, "", "the top five goes with the party")
	Game.wall.reset()


func test_a_shorter_day_is_not_a_contest() -> void:
	seat(2)
	Extras.contest = true
	Game.wall.reset()
	for stage in [1, 2]:
		_begin(stage)
		assert_false(Extras.running)
		Game.score(99)
		open("party")
		assert_eq(Extras.board, [])
		assert_eq(Extras._showing, "")
	Game.wall.reset()


func test_a_day_that_is_left_is_not_kept() -> void:
	seat(2)
	Extras.contest = true
	_begin()
	var tr := open("trail")
	tr.auto_goto = true
	tap("demo:0", "start", tr)
	drive({"demo:0": {"b": true}}, tr)
	await wait_process_frames(2)
	assert_eq(Game.current_name, "join")
	assert_false(Extras.running)
	assert_eq(Extras._showing, "")
	assert_eq(Extras.board, [])


func test_off_nothing_shows_or_is_kept() -> void:
	seat(2)
	_begin()
	Game.score(12)
	assert_eq(Extras._showing, "")
	Game.wall.reset()
	open("party")
	assert_eq(Extras._showing, "")
	assert_eq(Extras.board, [])
	Game.wall.reset()


func test_the_panel_has_the_riders_input_on_the_join_screen() -> void:
	seat(1)
	var j := open("join")
	for m in [{}, {"move": Vector2.UP}, {}, {"start": true}, {"start": true}]:
		Players.set_scripted("demo:0", m)
		Players.poll()
		j._handle_input(DT)
	assert_eq(j.next_screen, "", "the press that closes the panel does not start the day")
	assert_false(Extras.open)
	for m in [{}, {}, {"start": true}]:
		Players.set_scripted("demo:0", m)
		Players.poll()
		j._handle_input(DT)
	assert_eq(j.next_screen, "select")


func test_no_cat_and_the_stable_still_finishes() -> void:
	var g := Grooming.new()
	g.cat_comes = false
	for i in 100:
		assert_eq(g.cat_step(90.0 + i, 1.0), "")
	# One idle seat, then three; the cat would come at once, but it is switched off.
	Extras.helper = false
	for n in [1, 3]:
		Players.reset()
		seat(n)
		Game.new_day()
		Game.day_scale = 0.01
		var st := open("stable")
		var took := run_until(st, func(): return st.next_screen != "", 90.0)
		gut.p("stable with no cat, %d idle seats: %.0f s" % [n, took])
		assert_lt(took, 90.0)
		assert_false(st.groom.cat_active)
		assert_false(st._cat.visible)
		st.free()
		Game.current = null
