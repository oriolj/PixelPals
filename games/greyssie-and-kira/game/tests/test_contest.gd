extends GutTest
## The contest (shared Extras autoload): the day's search time, kept once, off = nothing.

const House := preload("res://scripts/screens/house.gd")
const JoinScreen := preload("res://scripts/screens/join.gd")
const Party := preload("res://scripts/screens/party.gd")
const DT := 1.0 / 30.0

var root: Node2D
var _saved_root: Node


func before_each() -> void:
	Players.reset()
	Players.clear_scripted()
	Sfx.muted = true
	Extras.board.clear()
	Extras.contest = true
	_saved_root = Game._root
	root = Node2D.new()
	add_child(root)
	Game._root = root


func after_each() -> void:
	Extras.run_hide()
	Extras.contest = false
	Extras.board.clear()
	root.free()
	Game._root = _saved_root
	Game.current = null
	Game.finds.clear()
	Players.reset()
	Players.clear_scripted()


func _level() -> Node:
	Players.set_scripted("demo:0", {})
	Players.join("demo:0")
	var l: Node = House.new()
	l.auto_goto = false
	root.add_child(l)
	l.set_process(false)
	return l


func _run(node: Node, seconds: float) -> void:
	for i in int(roundf(seconds / DT)):
		Players.poll()
		node.step(DT)


func _tap(node: Node, button: String) -> void:
	Players.set_scripted("demo:0", {button: true})
	_run(node, DT)
	Players.set_scripted("demo:0", {})
	_run(node, DT)


## Four rounds with `seconds` of searching each, then dinner.
func _play_day(l: Node, seconds: float) -> void:
	for i in 4:
		_run(l, House.INTRO_TIME + DT)
		_run(l, seconds)
		for c in l.cats:
			c.eat_at(l.house.bowls.x, l.house.bowls.floor)
		_run(l, House.DINNER_TIME + 3 * DT)


func test_a_day_keeps_its_search_time_once() -> void:
	var l := _level()
	_play_day(l, 5.0)
	assert_eq(l.next_screen, "party")
	_run(l, 1.0)
	assert_eq(Extras.board.size(), 1)
	assert_almost_eq(float(Extras.board[0].value), 20.0, 0.5, "no intro, no dinner")
	assert_eq(Extras._showing, "board")


func test_a_pause_does_not_count_and_a_day_left_early_is_not_kept() -> void:
	var l := _level()
	_run(l, House.INTRO_TIME + 1.0)
	_tap(l, "start")
	var before: float = l.search_t
	assert_gt(before, 0.0)
	_run(l, 5.0)
	assert_eq(l.search_t, before)
	_tap(l, "b")
	assert_eq(l.next_screen, "join")
	assert_eq(Extras.board.size(), 0)
	assert_eq(Extras._showing, "", "the clock is gone")


func test_off_shows_and_keeps_nothing() -> void:
	Extras.contest = false
	var l := _level()
	_run(l, House.INTRO_TIME + 1.0)
	assert_eq(Extras._showing, "")
	l.queue_free()
	_play_day(_level(), 1.0)
	assert_eq(Extras._showing, "")
	assert_eq(Extras.board.size(), 0)


func test_the_top_five_goes_with_the_party() -> void:
	Extras.run_begin()
	Extras.run_end(100.0)
	var p: Node2D = Party.new()
	root.add_child(p)
	p.set_process(false)
	_run(p, 2.0)
	assert_eq(Extras._showing, "board")
	_run(p, Party.STAY_SECONDS)
	assert_true(p.done)
	assert_eq(Extras._showing, "")


func test_the_panel_takes_the_join_screens_input() -> void:
	var s: Node2D = JoinScreen.new()
	s.auto_goto = false
	add_child_autofree(s)
	s.set_process(false)
	for state in [{"a": true}, {}, {"move": Vector2.UP}, {}]:
		Players.set_scripted("demo:0", state)
		Players.poll()
		s._process(DT)
	assert_true(Extras.open)
	for state in [{"a": true}, {}, {"start": true}, {}]:
		Players.set_scripted("demo:0", state)
		Players.poll()
		s._process(DT)
	assert_false(Extras.contest, "A switched it off")
	assert_eq(s.next_screen, "", "Start only closed the panel")
	Players.set_scripted("demo:0", {"start": true})
	Players.poll()
	s._process(DT)
	assert_eq(s.next_screen, "select")
	assert_false(Extras._hint, "no hint on the next screen")
