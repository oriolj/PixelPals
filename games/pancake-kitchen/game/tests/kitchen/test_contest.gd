extends GutTest
## The contest: how the crew's points are made up, and when a round is kept.

const Rules := preload("res://scripts/kitchen/rules.gd")
const Kitchen := preload("res://scripts/screens/kitchen.gd")
const JoinScreen := preload("res://scripts/screens/join.gd")
const Party := preload("res://scripts/screens/party.gd")
const DT := 1.0 / 30.0
const COOK := "demo:0"

var r: Rules


func before_each() -> void:
	Players.reset()
	Players.clear_scripted()
	Players.set_scripted(COOK, {})
	Players.poll()
	Extras.contest = true
	Extras.board = []
	Game.round_customers = 1
	Game.round_limit = 420.0
	r = Rules.new(42)
	r.start()


func after_each() -> void:
	Extras.run_hide()
	Extras.contest = false
	Extras.board = []
	Extras.open = false
	Game.round_customers = 6
	Game.round_limit = 420.0
	Game.plates = []
	Players.reset()
	Players.clear_scripted()


# ---------------------------------------------------------------- the points

func _run(seconds: float) -> void:
	for i in int(seconds / DT):
		r.step(DT)


## One flip from `from`, with the pan `off` px from the pancake at the catch line.
func _flip(off: float, from := 380.0, vx := 40.0) -> int:
	r = Rules.new(42)
	r.start()
	_run(Rules.POUR_TIME + 0.1)
	r.pan_x = from
	r.next_flip_vx = vx
	r.try_flip()
	r.pan_x = clampf(r.flight_pos(r.time_to_y(Rules.CATCH_LINE)).x + off, Rules.PAN_MIN_X, Rules.PAN_MAX_X)
	for i in 5:
		r.try_flip()  # spins in the air
	_run(1.8)
	assert_false(r.in_air())
	return r.points


func test_a_centred_catch_is_worth_more() -> void:
	assert_eq(_flip(0.0), 3)
	assert_eq(_flip(25.0), 2)
	assert_eq(_flip(50.0), 1)
	assert_eq(_flip(-110.0), 0, "a miss")


func test_a_flip_no_pan_could_reach_is_an_average_catch() -> void:
	assert_eq(_flip(0.0, 500.0, 80.0), Rules.POINTS_NO_CHANCE, "the shelf cat has it")
	assert_eq(_flip(0.0, 255.0, -90.0), Rules.POINTS_NO_CHANCE, "left of the stove")


func test_only_different_toppings_count() -> void:
	for i in 10:
		r.drop_topping("cream")
	_run(0.5)
	assert_eq(r.points, Rules.POINTS_TOPPING)
	r.drop_topping("banana")
	_run(0.5)
	assert_eq(r.points, 2 * Rules.POINTS_TOPPING)


func test_customers_own_sprinkles_do_not_count() -> void:
	r.self_sprinkle = true
	_run(2.0)
	r.stack.assign([{"cook": 1.0}, {"cook": 1.0}, {"cook": 1.0}])
	assert_true(r.serve())
	_run(2.5)
	assert_gt(r.customer.toppings.size(), 0)
	assert_eq(r.points, 0)


## A whole round with a cook who always gets under it.
func _round(mash: bool) -> Rules:
	r = Rules.new(5)
	r.start()
	for i in int(400.0 / DT):
		if r.in_air():
			r.pan_x = clampf(r.predict_landing_x(), Rules.PAN_MIN_X, Rules.PAN_MAX_X)
		else:
			r.pan_x = 380.0
		if mash or (r.can_flip() and r.pancake.cook_bottom >= 1.0):
			r.try_flip()
		r.serve()
		r.step(DT)
		if r.round_over:
			break
	return r


func test_mashing_the_flips_neither_adds_nor_costs_points() -> void:
	var slow := _round(false)
	var mashed := _round(true)
	assert_lt(mashed.time, slow.time, "it is faster...")
	assert_eq(slow.points, 6 * 3 * 2 * 3)
	assert_eq(mashed.points, slow.points, "...and worth the same")


# ---------------------------------------------------------------- the round

func _open() -> Node2D:
	Players.join(COOK)
	var k := Kitchen.new()
	k.auto_goto = false
	add_child_autofree(k)
	k.set_process(false)
	return k


func _step(node: Node2D, state := {}) -> void:
	Players.set_scripted(COOK, state)
	Players.poll()
	node.step(DT)


func test_a_finished_round_is_kept_once_until_the_party_ends() -> void:
	Game.round_limit = 1.0
	var k := _open()
	k.rules.points = 12
	for i in int(8.0 / DT):
		_step(k)
	assert_eq(k.next_screen, "party")
	assert_eq(Extras.board.map(func(b): return int(b.value)), [12])
	assert_eq(Extras._showing, "board")
	var p := Party.new()
	add_child_autofree(p)
	p.set_process(false)
	var root: Node = Game._root
	Game.set_root(null)
	for i in int(13.0 / DT):
		_step(p)
	Game.set_root(root)
	assert_true(p.done)
	assert_eq(Extras._showing, "")
	assert_eq(Extras.board.size(), 1)


func test_a_round_left_from_the_pause_is_not_kept() -> void:
	var k := _open()
	for state in [{"start": true}, {}, {"b": true}]:
		_step(k, state)
	assert_eq(k.next_screen, "join")
	assert_eq(Extras.board, [])
	assert_eq(Extras._showing, "")


func test_switched_off_shows_and_keeps_nothing() -> void:
	Extras.contest = false
	Game.round_limit = 1.0
	var k := _open()
	assert_eq(Extras._showing, "")
	for i in int(8.0 / DT):
		_step(k)
	assert_eq(k.next_screen, "party")
	assert_eq(Extras._showing, "")
	assert_eq(Extras.board, [])


func test_the_panel_on_the_join_screen_holds_the_cook_there() -> void:
	Extras.contest = false
	var s := JoinScreen.new()
	s.auto_goto = false
	add_child_autofree(s)
	s.set_process(false)
	Players.join(COOK)
	for state in [{}, {}, {"move": Vector2.UP}, {}, {"a": true}, {}, {"start": true}, {}]:
		for i in 2:
			Players.set_scripted(COOK, state)
			Players.poll()
			s._process(DT)
	assert_true(Extras.contest, "switched on")
	assert_false(Extras.open)
	assert_true(Extras._hint)
	assert_eq(s.next_screen, "", "the Start that closed the panel does not go on")
	Players.set_scripted(COOK, {"start": true})
	Players.poll()
	s._process(DT)
	assert_eq(s.next_screen, "select")
	assert_false(Extras._hint, "no hint on the chef screen")
