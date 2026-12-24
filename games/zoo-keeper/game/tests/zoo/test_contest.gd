extends GutTest
## The optional contest: the crew's points come from meals only, and a run is
## remembered once, when it ends by itself. (The panel and the top five are
## tested in PixelPals.)

const Rules := preload("res://scripts/zoo/rules.gd")
const ZooScreen := preload("res://scripts/screens/zoo.gd")
const PartyScreen := preload("res://scripts/screens/party.gd")
const JoinScreen := preload("res://scripts/screens/join.gd")
const DT := 1.0 / 30.0


func before_each() -> void:
	_clean()
	Extras.contest = true


func after_each() -> void:
	_clean()


func _clean() -> void:
	Players.reset()
	Players.clear_scripted()
	Players.poll()
	Extras.run_hide()
	Extras.contest = false
	Extras.open = false
	Extras.board = []
	Game.run_seconds = 0.0
	Game.stars = 0
	Game.meals = 0


func _zoo(seats := 3) -> Node2D:
	for i in seats:
		Players.join("demo:%d" % i)
	var z: Node2D = ZooScreen.new()
	z.auto_goto = false
	add_child_autofree(z)
	z.set_process(false)
	z.rng.seed = 1
	return z


func _step(z: Node2D, seconds := DT) -> void:
	for i in maxi(1, roundi(seconds / DT)):
		Players.poll()
		z.step(DT)


## Plays a whole run: walks at the keeper's speed, thinks for `think` seconds in
## front of each animal and throws `wrong` wrong foods first.
func _play(z: Node2D, think: float, wrong: int) -> int:
	var thought := 0.0
	var guard := 0
	while z.phase != z.Phase.DONE and guard < 15000:
		guard += 1
		if z.phase == z.Phase.RUN and not z.hungry_ids.is_empty():
			var a: Node2D = z.animals[z.hungry_ids[0]]
			z.keeper_pos = z.keeper_pos.move_toward(a.spot, z.KEEPER_SPEED * DT)
			if z.keeper_pos == a.spot and z.at_animal == a.kind and not z.throw_lock:
				thought += DT
				if thought >= think:
					var right := Rules.right_food(a.kind)
					var food: String = right if a.wrong_tries >= wrong else Rules.FOODS[(Rules.FOODS.find(right) + 1) % 4]
					if z.throw_food(food):
						thought = 0.0
		_step(z)
	return z.points


func test_sooner_is_more_and_every_meal_counts() -> void:
	assert_eq(Rules.meal_points(0.0), 35)
	assert_eq(Rules.meal_points(10.0), 25)
	assert_eq(Rules.meal_points(30.0), 5)
	assert_eq(Rules.meal_points(400.0), 5)


func test_a_wrong_food_never_takes_points() -> void:
	var z := _zoo()
	z.points = 40
	z.gap_t = 999.0
	z.animals["monkey"].make_hungry()
	z.hungry_ids.append("monkey")
	z.keeper_pos = z.animals["monkey"].spot
	_step(z)
	assert_true(z.throw_food("hay"))
	_step(z, 2.2)
	assert_eq(z.points, 40)
	assert_true(z.throw_food("banana"))
	_step(z, 0.6)
	assert_between(z.points, 40 + 30, 40 + 34, "only the seconds of the joke are gone")


func test_singing_and_mashing_score_nothing() -> void:
	var z := _zoo()
	for i in 300:
		var on := {"a": i % 2 == 0}
		Players.set_scripted("demo:1", on)
		Players.set_scripted("demo:2", on)
		_step(z)
	assert_eq(z.points, 0)


func test_a_pause_costs_nothing() -> void:
	var z := _zoo()
	_step(z, 2.0)
	var a: Node2D = z.animals[z.hungry_ids[0]]
	z.paused = true
	var before: float = a.waited
	assert_gt(before, 0.0)
	_step(z, 5.0)
	assert_eq(a.waited, before)


func test_a_quick_crew_beats_a_slow_one_and_each_run_is_kept_once() -> void:
	var quick := _play(_zoo(), 1.0, 0)
	var jokers := _play(_zoo(), 1.0, 2)
	var slow := _play(_zoo(), 10.0, 1)
	gut.p("quick %d, two wrong foods for every animal %d, slow %d" % [quick, jokers, slow])
	assert_gt(quick, jokers)
	assert_gt(jokers, slow)
	assert_gte(slow, 12 * Rules.MEAL_POINTS)
	assert_eq(Extras.board.map(func(r): return int(r.value)), [quick, jokers, slow])
	assert_eq(Extras.board[0].crew, [true, true, true])


func test_the_bell_gives_an_idle_crew_nothing() -> void:
	var z := _zoo()
	z.run_len = 3.0
	_step(z, 9.0)
	assert_eq(z.next_screen, "party")
	assert_eq(z.points, 0, "the bell's snacks are not meals")
	assert_eq(Extras._showing, "board")
	assert_eq(Extras.board, [], "nothing fed: not among the best")


func test_a_run_left_from_the_pause_is_not_kept() -> void:
	var z := _zoo()
	z.points = 50
	Players.set_scripted("demo:0", {"start": true})
	_step(z)
	Players.set_scripted("demo:0", {})
	_step(z)
	Players.set_scripted("demo:0", {"b": true})
	_step(z)
	assert_eq(z.next_screen, "join")
	assert_false(Extras.running)
	assert_eq(Extras._showing, "")
	assert_eq(Extras.board, [])


func test_off_shows_and_keeps_nothing() -> void:
	Extras.contest = false
	var z := _zoo()
	assert_eq(Extras._showing, "")
	_play(z, 1.0, 0)
	assert_eq(z.next_screen, "party")
	assert_eq(Extras._showing, "")
	assert_eq(Extras.board, [])


func test_the_top_five_goes_with_the_party() -> void:
	_play(_zoo(), 1.0, 0)
	assert_eq(Extras._showing, "board")
	var p: Node2D = PartyScreen.new()
	p.auto_goto = false
	add_child_autofree(p)
	p.set_process(false)
	p.step(DT)
	assert_eq(Extras._showing, "board")
	p.step(p.end_time())
	assert_eq(p.next_screen, "select")
	assert_eq(Extras._showing, "")


func test_the_open_panel_has_the_input_and_the_hint_stays_on_the_join_screen() -> void:
	Extras.contest = false
	Players.join("demo:0")
	var j: Node2D = JoinScreen.new()
	j.auto_goto = false
	add_child_autofree(j)
	j.set_process(false)
	for s in [{}, {"move": Vector2.UP}, {}, {"a": true}, {}, {"start": true}]:
		Players.set_scripted("demo:0", s)
		Players.poll()
		j._process(DT)
	assert_true(Extras.contest, "a switched it on")
	assert_false(Extras.open, "start closed the panel")
	assert_eq(j.next_screen, "", "and did not also start the game")
	for s in [{}, {}, {"start": true}]:
		Players.set_scripted("demo:0", s)
		Players.poll()
		j._process(DT)
	assert_eq(j.next_screen, "select")
	assert_false(Extras._hint)
