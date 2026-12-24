extends GutTest
## The contest (Extras) on the dig: what scores, what is kept, what is not.
## Extras has no file under GUT, so everything here lives in memory.

const Rules := preload("res://scripts/dig/rules.gd")
const DT := 1.0 / 30.0

var root: Node2D
var _saved_root: Node


func before_each() -> void:
	Players.reset()
	Players.clear_scripted()
	Players.set_scripted("demo:0", {})
	Players.poll()
	Players.join("demo:0")
	Extras.contest = true
	Extras.board = []
	Game.demo = false
	Game.run_seconds = 0.0
	_saved_root = Game._root
	root = Node2D.new()
	add_child(root)
	Game._root = root
	Game.current = null


func after_each() -> void:
	if is_instance_valid(root):
		root.free()
	Game._root = _saved_root
	Game.current = null
	Game.current_name = ""
	Game.run_seconds = 0.0
	Game.found.clear()
	Extras.run_hide()
	Extras.contest = false
	Extras.board = []
	Players.reset()
	Players.clear_scripted()


func _dig() -> Node:
	Game.goto("dig")
	Game.current.set_process(false)
	return Game.current


func _run(d: Node, seconds: float) -> void:
	for i in int(seconds / DT):
		Players.poll()
		d.step(DT)


func _tap(d: Node, button: String) -> void:
	for state in [{button: true}, {}]:
		Players.set_scripted("demo:0", state)
		Players.poll()
		d.step(DT)


func test_an_earlier_treasure_is_worth_more() -> void:
	assert_eq(Rules.treasure_points(0.0, 300.0), 50)
	assert_eq(Rules.treasure_points(150.0, 300.0), 20)
	assert_eq(Rules.treasure_points(300.0, 300.0), 10)


func test_a_full_truck_is_recorded_once_and_the_board_leaves_with_the_party() -> void:
	var d := _dig()
	for t in d.treasures:
		d.grid.dig_rect(t.rect)
	_run(d, 1.0)
	assert_eq(d.score, 12 * Rules.treasure_points(DT, 300.0))
	assert_eq(Extras.board.size(), 0, "not before the end")
	_run(d, 5.0)
	assert_eq(Game.current_name, "party")
	assert_eq(Extras.board.map(func(r): return int(r.value)), [d.score])
	assert_eq(Extras._showing, "board")
	var p: Node = Game.current
	p.set_process(false)
	for i in int(14.0 / DT):
		p.step(DT)
	assert_eq(Game.current_name, "select")
	assert_eq(Extras._showing, "")
	assert_eq(Extras.board.size(), 1)


func test_the_fountain_scores_nothing() -> void:
	Game.run_seconds = 3.0
	var d := _dig()
	d.grid.dig_rect(d.treasures[0].rect)
	_run(d, 1.0)
	var dug: int = d.score
	assert_gt(dug, 0)
	_run(d, 12.0)
	assert_eq(Game.current_name, "party")
	assert_eq(Game.found.size(), 12, "the truck is full all the same")
	assert_eq(Extras.board.map(func(r): return int(r.value)), [dug])


func test_a_run_left_from_the_pause_is_not_kept() -> void:
	var d := _dig()
	d.grid.dig_rect(d.treasures[0].rect)
	_run(d, 1.0)
	assert_eq(Extras._showing, "hud")
	_tap(d, "start")
	_tap(d, "b")
	assert_eq(Game.current_name, "join")
	assert_eq(Extras.board.size(), 0)
	assert_eq(Extras._showing, "")


func test_off_shows_and_keeps_nothing() -> void:
	Extras.contest = false
	Game.run_seconds = 1.0
	var d := _dig()
	assert_eq(Extras._showing, "")
	_run(d, 10.0)
	assert_eq(Game.current_name, "party")
	assert_eq(Extras.board.size(), 0)
	assert_eq(Extras._showing, "")


func test_the_join_screen_opens_the_panel_and_a_does_not_continue() -> void:
	Extras.contest = false
	var screen: Node = load("res://scripts/screens/join.gd").new()
	screen.auto_goto = false
	add_child_autofree(screen)
	screen.set_process(false)
	var steps := [[{}, 2], [{"move": Vector2.UP}, 2], [{}, 2], [{"a": true}, 45], [{}, 2]]
	for s in steps:
		for i in s[1]:
			Players.set_scripted("demo:0", s[0])
			Players.poll()
			screen._process(DT)
	assert_true(Extras.open)
	assert_true(Extras.contest, "A switched it on, once")
	assert_eq(screen.next_screen, "", "a held A belongs to the panel")
	for s in [{"start": true}, {}, {"start": true}]:
		Players.set_scripted("demo:0", s)
		Players.poll()
		screen._process(DT)
		if not Extras.open and s.is_empty():
			assert_eq(screen.next_screen, "", "the Start that closes it does not continue")
	assert_eq(screen.next_screen, "select")
	assert_false(Extras._hint, "the hint stays behind")
