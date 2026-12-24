extends GutTest
## The contest: what a found toy is worth, and when a round is remembered.

const DT := 1.0 / 30.0
const PartyScreen := preload("res://scripts/screens/party.gd")
const JoinScreen := preload("res://scripts/screens/join.gd")

var root: Node2D
var _saved_root: Node


func before_each() -> void:
	Players.reset()
	Players.clear_scripted()
	for i in 3:
		Players.set_scripted("demo:%d" % i, {})
		Players.join("demo:%d" % i)
	Players.poll()
	Extras.contest = true
	Extras.board = []
	_saved_root = Game._root
	root = Node2D.new()
	add_child(root)
	Game._root = root
	Game.current = null


func after_each() -> void:
	Extras.run_hide()
	Extras.contest = false
	Extras.board = []
	root.free()
	Game._root = _saved_root
	Game.current = null
	Game.current_name = ""
	Game.round_seconds = Game.ROUND_SECONDS
	Players.reset()
	Players.clear_scripted()


func _fort() -> Node:
	Game.goto("fort")
	var f: Node = Game.current
	f.set_process(false)
	f.auto_goto = false
	f.rng.seed = 7
	f.hide_toys()
	return f


func _idle(f: Node, seconds: float) -> void:
	for i in int(round(seconds / DT)):
		Players.poll()
		f.step(DT)


func _tap(f: Node, button: String) -> void:
	Players.set_scripted("demo:0", {button: true})
	_idle(f, DT)
	Players.set_scripted("demo:0", {})
	_idle(f, DT)


## Finds all eight, `every` seconds apart, with the light on each or far away.
func _play(every: float, lit: bool) -> Node:
	var f := _fort()
	for i in f.spots.size():
		if f.spots[i].toy == "":
			continue
		var at := Vector2(f.spots[i].pos)
		f.light_pos = at if lit else Vector2(314 if at.x < 160 else 6, 90)
		_idle(f, every)
		f.lift(i)
	return f


func test_a_toy_is_worth_more_soon_and_in_the_light() -> void:
	assert_eq(_play(5.1, false).score, 8 * 40)
	assert_eq(_play(5.1, true).score, 8 * 80)
	assert_eq(_play(44.0, false).score, 8 * 5, "waiting for the glow gives the least")


func test_empty_spots_and_the_toddler_change_nothing() -> void:
	var f := _fort()
	for i in f.spots.size():
		if f.spots[i].toy == "":
			f.lift(i)
	for i in 200:
		Players.set_scripted("demo:2", {"a": i % 2 == 0})
		_idle(f, DT)
	assert_eq(f.score, 0)


func test_a_finished_round_is_remembered_once() -> void:
	var f := _play(1.0, true)
	assert_eq(Extras.board.size(), 0, "not before the lamp is on")
	_idle(f, 10.0)
	assert_eq(f.next_screen, "party")
	assert_eq(Extras.board.size(), 1)
	assert_eq(int(Extras.board[0].value), f.score)


func test_toys_that_walk_out_give_nothing() -> void:
	Game.round_seconds = 2.0
	var f := _fort()
	_idle(f, 20.0)
	assert_eq(f.basket.size(), 8)
	assert_eq(Extras.board.size(), 0, "shown, but not among the best")


func test_a_round_left_from_the_pause_is_not_remembered() -> void:
	var f := _fort()
	_tap(f, "start")
	_tap(f, "b")
	assert_eq(f.next_screen, "join")
	assert_false(Extras.running)
	assert_eq(Extras._showing, "")
	assert_eq(Extras.board.size(), 0)


func test_switched_off_nothing_shows_or_is_kept() -> void:
	Extras.contest = false
	var f := _play(1.0, true)
	assert_eq(Extras._showing, "")
	_idle(f, 10.0)
	assert_eq(f.next_screen, "party")
	assert_eq(Extras._showing, "")
	assert_eq(Extras.board.size(), 0)


func test_the_top_five_goes_when_the_lamp_dims_or_the_party_is_skipped() -> void:
	for skip in [false, true]:
		_idle(_play(1.0, true), 10.0)
		var p: Node2D = PartyScreen.new()
		root.add_child(p)
		p.set_process(false)
		_idle(p, 2.0)
		assert_eq(Extras._showing, "board")
		if skip:
			Players.set_scripted("demo:0", {"a": true})
			_idle(p, DT)
			Players.set_scripted("demo:0", {})
		else:
			_idle(p, p.DIM_FROM - 2.0 + 0.1)
		assert_eq(Extras._showing, "")
		await get_tree().process_frame  # the deferred goto("select")
		if not skip:
			p.free()


func test_the_panel_takes_the_join_screen_input() -> void:
	Extras.contest = false
	var j: Node2D = JoinScreen.new()
	j.auto_goto = false
	add_child_autofree(j)
	j.set_process(false)
	var step := func(state: Dictionary) -> void:
		for s in [state, {}, {}]:
			Players.set_scripted("demo:0", s)
			Players.poll()
			j._process(DT)
	step.call({})
	step.call({"move": Vector2.UP})
	assert_true(Extras.open)
	step.call({"a": true})
	assert_true(Extras.contest)
	step.call({"start": true})
	assert_false(Extras.open)
	assert_eq(j.next_screen, "", "the press that closes the panel does not continue")
	Players.set_scripted("demo:0", {"start": true})
	Players.poll()
	j._process(DT)
	assert_eq(j.next_screen, "select")
	assert_false(Extras._hint, "the corner hint stays behind")
