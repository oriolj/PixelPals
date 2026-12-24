extends GutTest
## The contest in this game: how the points are made, and when a run is recorded.
## The shared panel and top five are tested in test_extras.gd.

const JoinScreen := preload("res://scripts/screens/join.gd")
const DT := 1.0 / 30.0

var root: Node2D
var _saved_root: Node


func before_each() -> void:
	Players.reset()
	Players.clear_scripted()
	Players.poll()
	Extras.contest = true
	Extras.board = []
	Game.run_seconds = 1.0
	_saved_root = Game._root
	root = Node2D.new()
	add_child(root)
	Game._root = root
	Game.current = null


func after_each() -> void:
	root.free()
	Game._root = _saved_root
	Game.current = null
	Game.current_name = ""
	Game.run_seconds = 0.0
	Game.stars = 0
	Extras.run_hide()
	Extras.contest = false
	Extras.board = []
	Players.reset()
	Players.clear_scripted()


func _level(seats: int) -> Node:
	for i in seats:
		Players.join("demo:%d" % i)
		Players.riders[i] = "penguin"
	Game.goto("level")
	var lvl: Node = Game.current
	lvl.set_process(false)
	lvl.spawn_t = 999.0
	lvl.big_t = 999.0
	return lvl


func _drive(device: String, state: Dictionary, lvl: Node) -> void:
	Players.set_scripted(device, state)
	Players.poll()
	lvl.step(DT)


func _finish(lvl: Node) -> void:
	for i in 150:
		lvl.step(DT)


## A shot that is already on its target.
func _hit(lvl: Node) -> void:
	var b: Dictionary = lvl.spawn_balloon(Vector2(250, 60))
	lvl.fire()
	lvl.bullets[-1].pos = lvl._center(b)
	lvl.step(DT)


func _miss(lvl: Node) -> void:
	lvl.fire()
	lvl.bullets[-1].pos = Vector2(400, 60)
	lvl.step(DT)


func test_a_chain_of_hits_is_worth_more_up_to_five() -> void:
	Game.run_seconds = 60.0
	var lvl := _level(2)
	var gains := []
	for i in 6:
		var before: int = lvl.points
		_hit(lvl)
		gains.append(lvl.points - before)
	assert_eq(gains, [1, 2, 3, 4, 5, 5])
	_miss(lvl)
	assert_eq(lvl.chain, 4, "a miss takes one step")
	lvl.hit_tub(lvl.spawn_cloud(Vector2(300, 40)))
	assert_eq(lvl.chain, 0, "a bump ends it")
	assert_eq(lvl.points, 20, "but takes no points")
	_hit(lvl)
	lvl.spawn_balloon(Vector2(-29.9, 60))
	lvl.step(DT)
	assert_eq(lvl.chain, 0, "an escaped balloon ends it")


func test_the_solo_turret_scores_only_for_a_driver_who_steers() -> void:
	Game.run_seconds = 60.0
	var lvl := _level(1)
	_hit(lvl)
	assert_eq(lvl.points, 0)
	_drive("demo:0", {"move": Vector2.UP}, lvl)
	_hit(lvl)
	assert_eq(lvl.points, 1)


func test_honking_away_adds_nothing_but_the_big_star() -> void:
	Game.run_seconds = 60.0
	var lvl := _level(3)
	for i in 60:
		_drive("demo:2", {"a": i % 2 == 0}, lvl)
	assert_eq(lvl.points, 0)
	lvl.spawn_big_star()
	lvl.big_star.pos = Vector2(200, 56)
	for i in 60:
		_drive("demo:2", {"a": i % 2 == 0}, lvl)
	assert_eq(lvl.points, 10)


func test_a_finished_run_is_recorded_once_and_the_end_gives_nothing() -> void:
	var lvl := _level(2)
	_hit(lvl)
	lvl.spawn_balloon(Vector2(250, 60))
	lvl.spawn_big_star()
	_finish(lvl)
	assert_eq(Game.current_name, "party")
	assert_eq(Extras.board.map(func(r): return int(r.value)), [1])
	assert_eq(Extras._showing, "board")
	var party: Node = Game.current
	party.set_process(false)
	for i in 320:
		party.step(DT)
	assert_eq(Game.current_name, "select")
	assert_eq(Extras._showing, "", "the top five goes with the party")
	assert_eq(Extras.board.size(), 1)


func test_a_run_left_through_the_pause_is_not_recorded() -> void:
	var lvl := _level(2)
	_hit(lvl)
	_drive("demo:0", {"start": true}, lvl)
	_drive("demo:0", {"b": true}, lvl)
	assert_eq(Game.current_name, "join")
	assert_eq(Extras._showing, "")
	assert_eq(Extras.board, [])


func test_off_shows_and_records_nothing() -> void:
	Extras.contest = false
	var lvl := _level(2)
	assert_eq(Extras._showing, "")
	_hit(lvl)
	_finish(lvl)
	assert_eq(Game.current_name, "party")
	assert_eq(Extras._showing, "")
	assert_eq(Extras.board, [])


func test_the_panel_takes_the_join_screens_input() -> void:
	Extras.contest = false
	var screen: Node2D = JoinScreen.new()
	screen.auto_goto = false
	add_child_autofree(screen)
	screen.set_process(false)
	for s in [{"a": true}, {}, {}, {"move": Vector2.UP}, {}]:
		_drive_join(screen, s)
	assert_true(Extras.open)
	_drive_join(screen, {"a": true})
	for i in 40:
		_drive_join(screen, {"a": true})
	assert_true(Extras.contest)
	assert_eq(screen.next_screen, "", "holding A in the panel does not continue")
	_drive_join(screen, {})
	_drive_join(screen, {"b": true})
	_drive_join(screen, {"b": true})
	assert_false(Extras.open)
	assert_true(Players.is_seated(0), "the B that closes it does not leave the seat")
	_drive_join(screen, {})
	_drive_join(screen, {"start": true})
	assert_eq(screen.next_screen, "select")
	assert_false(Extras._hint, "the hint stays behind")


func _drive_join(screen: Node2D, state: Dictionary) -> void:
	Players.set_scripted("demo:0", state)
	Players.poll()
	screen._process(DT)
