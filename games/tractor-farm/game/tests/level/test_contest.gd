extends GutTest
## The contest (shared Extras): the crew's time to fill the barn, kept once per finished run.

const LevelScreen := preload("res://scripts/screens/level.gd")
const PartyScreen := preload("res://scripts/screens/party.gd")
const JoinScreen := preload("res://scripts/screens/join.gd")
const DT := 1.0 / 30.0

var lv
var _saved_root: Node
var _saved_mute := false


func before_each() -> void:
	Players.reset()
	Players.clear_scripted()
	Players.set_scripted("demo:0", {})
	Players.poll()
	Players.join("demo:0")
	_saved_mute = Sfx.muted
	Sfx.muted = true
	_saved_root = Game._root
	Game._root = null  # goto only records the screen name
	Game.run_limit = 360.0
	Game.level_preset = ""
	Extras.contest = true
	Extras.board = []


func after_each() -> void:
	Extras.run_hide()
	Extras.contest = false
	Extras.board = []
	Game._root = _saved_root
	Game.current_name = ""
	Game.run_limit = 360.0
	Game.level_preset = ""
	Sfx.muted = _saved_mute
	Players.reset()
	Players.clear_scripted()


func _open() -> void:
	lv = LevelScreen.new()
	add_child_autofree(lv)
	lv.set_process(false)


func _step(state := {}) -> void:
	Players.set_scripted("demo:0", state)
	Players.poll()
	lv.step(DT)


func _to_the_end() -> void:
	for k in 60 * 30:
		_step()
		if lv.state == lv.State.DONE:
			return


func test_the_time_to_the_last_tip_is_kept_once() -> void:
	_open()
	lv.field.elapsed = 90.0
	_step()
	assert_eq(Extras._showing, "hud")
	lv.field.barn.assign([10, 10, 5, 0])
	lv.field.trailer.assign([0, 1, 2, 3, 3])
	lv.tip()
	_to_the_end()
	assert_eq(lv.state, lv.State.DONE)
	assert_eq(Extras.board.size(), 1)
	assert_almost_eq(float(Extras.board[0].value), 90.0 + DT, 0.001, "landing crops and the finale are free")
	for k in 10:
		_step()
	assert_eq(Extras.board.size(), 1)
	assert_eq(Extras._showing, "board")


func test_pauses_do_not_count() -> void:
	_open()
	_step()
	_step({"start": true})
	for k in 90:
		_step()
	assert_true(lv.paused)
	assert_almost_eq(lv.run_time, DT, 0.001)


func test_the_time_limit_is_the_worst_time() -> void:
	_open()
	lv.field.elapsed = 359.99
	_to_the_end()
	assert_eq(Extras.board.size(), 1)
	assert_eq(Extras.board[0].value, 360.0)


func test_a_run_left_from_the_pause_is_not_kept() -> void:
	_open()
	_step()
	_step({"start": true})
	_step()
	_step({"b": true})
	assert_eq(Game.current_name, "join")
	assert_eq(Extras.board, [])
	assert_eq(Extras._showing, "")


func test_off_shows_and_keeps_nothing() -> void:
	Extras.contest = false
	_open()
	_step()
	assert_eq(Extras._showing, "")
	lv.field.barn.assign([10, 10, 5, 5])
	_to_the_end()
	assert_eq(lv.state, lv.State.DONE)
	assert_eq(Extras.board, [])
	assert_eq(Extras._showing, "")


func test_the_finale_preset_is_no_run() -> void:
	Game.level_preset = "finale"
	_open()
	_to_the_end()
	assert_eq(lv.state, lv.State.DONE)
	assert_eq(Extras.board, [])


func test_the_top_five_goes_with_the_party() -> void:
	Extras.run_begin()
	Extras.run_end(80.0)
	var party = PartyScreen.new()
	add_child_autofree(party)
	party.set_process(false)
	party.step(DT)
	assert_eq(Extras._showing, "board")
	party.step(party.STAY_SECONDS)
	assert_eq(Game.current_name, "select")
	assert_eq(Extras._showing, "")


func test_join_panel_switches_and_takes_the_input() -> void:
	Extras.contest = false
	var join = JoinScreen.new()
	join.auto_goto = false
	add_child_autofree(join)
	join.set_process(false)
	for s in [{}, {}, {"move": Vector2.UP}, {}, {"a": true}, {}]:
		_join(join, s)
	assert_true(Extras.open)
	assert_true(Extras.contest)
	for k in 60:
		_join(join, {"a": true})
	assert_eq(join.next_screen, "", "holding A in the panel does not continue")
	for s in [{}, {"b": true}, {}, {}]:
		_join(join, s)
	assert_false(Extras.open)
	assert_true(Players.is_seated(0), "the B that closes does not leave the seat")
	assert_true(Extras._hint)
	_join(join, {"start": true})
	assert_eq(join.next_screen, "select")
	assert_false(Extras._hint, "the hint stays on the join screen")


func _join(join, state: Dictionary) -> void:
	Players.set_scripted("demo:0", state)
	Players.poll()
	join._process(DT)
