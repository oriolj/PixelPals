extends GutTest
## The shared extras (shared/godot/autoload/extras.gd): the grown-up's panel and the top five.
## The browser twin's tests are shared/web/tests/extras.test.ts.

const Script_ := preload("res://autoload/extras.gd")
const PATH := "user://test_extras.json"
const DEV := "demo:7"
const BIRD: Array[String] = ["pp", "yy"]
const DT := 1.0 / 60.0

var ex: CanvasLayer


func before_each() -> void:
	Players.reset()
	Players.clear_scripted()
	Players.set_scripted(DEV, {})
	Players.poll()
	Players.join(DEV)
	ex = _make()


func after_each() -> void:
	Players.reset()
	Players.clear_scripted()
	if FileAccess.file_exists(PATH):
		DirAccess.remove_absolute(PATH)


func _make(kind := "points") -> CanvasLayer:
	var e: CanvasLayer = Script_.new()
	add_child_autofree(e)
	e.path = PATH
	e.load_file()
	e.setup({"kind": kind, "helper": BIRD})
	return e


func _tap(state: Dictionary) -> bool:
	var busy := false
	for s in [state, state, {}, {}]:
		Players.set_scripted(DEV, s)
		Players.poll()
		busy = ex.join_step(DT)
	return busy


func test_the_family_file_is_never_used_under_gut() -> void:
	assert_eq(Extras.path, "")


func test_switches_are_kept() -> void:
	assert_false(ex.contest)
	assert_true(ex.helper)
	_tap({})
	_tap({"move": Vector2.UP})
	assert_true(ex.open)
	_tap({"a": true})
	_tap({"move": Vector2.RIGHT})
	_tap({"a": true})
	assert_false(_tap({"b": true}), "closed, and the button is up again")
	assert_false(ex.open)
	var again := _make()
	assert_true(again.contest)
	assert_false(again.helper)


func test_the_push_that_closes_is_swallowed() -> void:
	_tap({})
	_tap({"move": Vector2.UP})
	for i in 60:
		Players.set_scripted(DEV, {"move": Vector2.DOWN})
		Players.poll()
		assert_true(ex.join_step(DT))
	assert_false(ex.open)


func test_top_five() -> void:
	ex.run_begin()
	assert_eq(ex.run_end(10), -1, "off: nothing is kept")
	ex.contest = true
	var places := []
	for v in [10, 30, 20, 30, 5, 1, 40]:
		ex.run_begin()
		ex.run_show(v)
		places.append(ex.run_end(v))
	assert_eq(places, [0, 0, 1, 1, 4, -1, 0])
	assert_eq(_make().board.map(func(r): return int(r.value)), [40, 30, 30, 20, 10])


func test_times_and_abandoned_runs() -> void:
	ex = _make("time")
	ex.contest = true
	for v in [90.0, 60.0]:
		ex.run_begin()
		ex.run_end(v)
	assert_eq(ex.board[0].value, 60.0)
	assert_eq(ex.text_of(75.9), "1:15")
	ex.run_begin()
	ex.run_hide()
	assert_eq(ex.run_end(1.0), -1)
	assert_eq(ex.board.size(), 2)


func test_a_broken_file_is_an_empty_board() -> void:
	for text in ["{", "[]", "{\"version\":1,\"board\":[null,{\"value\":\"x\"}]}"]:
		var f := FileAccess.open(PATH, FileAccess.WRITE)
		f.store_string(text)
		f.close()
		assert_eq(_make().board, [])


func test_the_hint_goes_with_the_join_screen() -> void:
	_tap({})
	_tap({"move": Vector2.UP})
	assert_true(ex.open)
	await wait_process_frames(6)
	assert_false(ex.open)
	assert_false(ex._hint)


func test_a_run_that_did_nothing_is_not_among_the_best() -> void:
	ex.contest = true
	ex.run_begin()
	assert_eq(ex.run_end(0), -1)
	assert_eq(ex.board, [])
