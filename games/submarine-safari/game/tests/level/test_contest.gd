extends GutTest
## The contest (shared Extras) in the dive: points shown, recorded once, off by default.

const LevelScreen := preload("res://scripts/screens/level.gd")
const JoinScreen := preload("res://scripts/screens/join.gd")
const AlbumModel := preload("res://scripts/album.gd")
const DT := 1.0 / 30.0

var L
var _saved_album


func before_each() -> void:
	_saved_album = Game.album
	Game.album = AlbumModel.new("user://test_album_contest.json")
	Game.album.reset()
	Players.reset()
	Players.clear_scripted()
	Extras.board = []
	Extras.contest = true


func after_each() -> void:
	Game.album.reset()
	Game.album = _saved_album
	Game.new_session()
	Extras.run_hide()
	Extras.contest = false
	Extras.board = []
	Players.reset()
	Players.clear_scripted()


func _dive() -> void:
	for i in 3:
		Players.set_scripted("demo:%d" % i, {})
		Players.join("demo:%d" % i)
	Players.poll()
	L = LevelScreen.new()
	add_child_autofree(L)
	L.set_process(false)


func _step(state := {}, n := 1) -> void:
	for i in n:
		Players.set_scripted("demo:0", state)
		Players.poll()
		L.step(DT)


func test_a_dive_is_recorded_once_and_the_board_goes_with_the_sunset() -> void:
	_dive()
	Game.album.record("eel")  # known from an earlier dive: worth the same today
	L.photograph(L.by_id["eel"])
	L.photograph(L.by_id["eel"])
	L.photograph_bonus()
	_step()
	assert_between(L.points, 10, 15, "one creature, repeats and bonuses add nothing")
	assert_eq(Extras.board.size(), 0)
	var points: int = L.points
	L.time = 360.0
	_step({}, 60)
	assert_eq(L.state, L.State.SUNSET)
	assert_eq(Extras._showing, "board")
	_step({}, 30 * 8)
	assert_eq(L.state, L.State.DONE)
	assert_eq(Extras._showing, "")
	assert_eq(Extras.board.map(func(r): return int(r.value)), [points])


func test_a_dive_left_from_the_pause_is_not_recorded() -> void:
	_dive()
	L.photograph(L.by_id["eel"])
	_step({"start": true})
	_step({})
	_step({"b": true})
	assert_eq(L.state, L.State.DONE)
	assert_eq(Extras._showing, "")
	assert_eq(Extras.board, [])


func test_off_nothing_shows_and_the_sunset_is_as_short_as_ever() -> void:
	Extras.contest = false
	_dive()
	_step()
	assert_eq(Extras._showing, "")
	L.time = 360.0
	_step({}, 30 * 5)
	assert_eq(L.state, L.State.DONE)
	assert_eq(Extras.board, [])


func test_the_join_panel_switches_it_and_b_only_closes_the_panel() -> void:
	Extras.contest = false
	var join = JoinScreen.new()
	join.auto_goto = false
	add_child_autofree(join)
	join.set_process(false)
	for s in [{"a": true}, {}, {"move": Vector2.UP}, {}, {"a": true}, {}, {"b": true}, {"b": true}, {}, {}]:
		Players.set_scripted("demo:0", s)
		Players.poll()
		join._process(DT)
	assert_true(Extras.contest)
	assert_false(Extras.open)
	assert_true(Players.is_seated(0), "the b that closed the panel does not leave the seat")
	assert_eq(join.next_screen, "")
	for s in [{"start": true}, {}]:
		Players.set_scripted("demo:0", s)
		Players.poll()
		join._process(DT)
	assert_eq(join.next_screen, "select")
	assert_false(Extras._hint, "the hint stays on the join screen")
