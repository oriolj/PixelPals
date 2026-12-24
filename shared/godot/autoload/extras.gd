extends CanvasLayer
## Optional extras every game shares: a score or timer with a local top five
## ("the contest", OFF by default) and a switch for the game's helper character.
## The browser twin is shared/web/runtime/extras.ts (same panel, same rules).
##
## The grown-up pushes UP on the join screen: a panel of pictures opens. Left /
## right choose, A switches, DOWN / B / Start close it. No words anywhere.
## A result belongs to the whole crew, never to one child.
##
##   Extras.setup({"kind": "points"})      once, in the game's own autoload _ready.
##       kind    "points" (more is better), "time" (less is better), "" = no contest
##       helper  the helper's picture (rows of INK characters); leave out = no helper
##       hint_at, hud_at, board_at   Vector2 on a 320x180 screen, whatever the real size
##   if Extras.join_step(dt): return       first thing in the join screen's input
##   Extras.helper                         may the helper character come?
##   Extras.run_begin()                    a real run starts
##   Extras.run_show(value)                every frame: the score, or seconds
##   Extras.run_end(value)                 finished: remember it, show the top five
##   Extras.run_hide()                     leaving the run or the party screen
##
## Every run_ call does nothing while the contest is off, so games call them
## unconditionally. An abandoned run (run_hide without run_end) is not kept.
## Demos and tests never read or write the family's file; `-- --contest` and
## `-- --no-helper` set the switches for a demo or a capture.

signal changed

const TOP := 5
const IDLE_CLOSE := 12.0
const VERSION := 1
const INK := {
	"k": Color("#1a1c2c"), "w": Color("#f4f4f4"), "e": Color("#8b9bb4"), "r": Color("#e43b44"), "o": Color("#f77622"),
	"y": Color("#ffcd3c"), "g": Color("#63c74d"), "b": Color("#41a6f6"), "p": Color("#8d5bd6"), "q": Color("#ff9db4"), "n": Color("#8a5a3c"),
}
const TROPHY: Array[String] = ["yyyyyyyyy", "y.yywyy.y", "y.yywyy.y", ".yyywyyy.", "...yyy...", "....y....", "..nnnnn.."]
const CLOCK: Array[String] = ["..eeeee..", ".ewwkwwe.", "ewwwkwwwe", "ewwwkkkwe", "ewwwwwwwe", ".ewwwwwe.", "..eeeee.."]
const UP: Array[String] = ["..w..", ".www.", "wwwww"]
const GLYPHS := {
	"0": ["###", "#.#", "#.#", "#.#", "###"], "1": [".#.", "##.", ".#.", ".#.", "###"], "2": ["###", "..#", "###", "#..", "###"],
	"3": ["###", "..#", "###", "..#", "###"], "4": ["#.#", "#.#", "###", "..#", "..#"], "5": ["###", "#..", "###", "..#", "###"],
	"6": ["###", "#..", "###", "#.#", "###"], "7": ["###", "..#", "..#", "..#", "..#"], "8": ["###", "#.#", "###", "#.#", "###"],
	"9": ["###", "#.#", "###", "..#", "###"], ":": [".", "#", ".", "#", "."],
}

var contest := false
var helper := true
## Best first: {"value": float, "crew": [bool, bool, bool]}
var board: Array = []
var kind := ""
var helper_icon: Array = []
var open := false
var running := false
## Where the switches and the top five are kept. "" = memory only.
var path := "user://extras.json"
var hint_at := Vector2(308, 9)
var hud_at := Vector2(160, 10)
var board_at := Vector2(160, 90)

var _cursor := 0
var _idle := 0.0
var _settling := false
var _seat_device := ""
var _was_x := 0
var _was_up := true
var _hint := false
var _hint_frame := 0
var _value := 0.0
var _place := -1
var _showing := ""   # "", "hud", "board"
var _canvas: _Canvas


class _Canvas extends Control:
	var extras: CanvasLayer

	func _draw() -> void:
		extras._paint(self)


func _ready() -> void:
	layer = 100
	process_mode = Node.PROCESS_MODE_ALWAYS
	_canvas = _Canvas.new()
	_canvas.extras = self
	_canvas.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_canvas.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(_canvas)
	var args := OS.get_cmdline_user_args()
	var scripted := false
	for a in args:
		scripted = scripted or a.begins_with("--demo")
	for a in OS.get_cmdline_args():
		scripted = scripted or a.contains("gut_cmdln")
	if scripted:
		path = ""
	else:
		load_file()
	if args.has("--contest"):
		contest = true
	if args.has("--no-helper"):
		helper = false


func setup(options: Dictionary) -> void:
	kind = options.get("kind", "")
	helper_icon = options.get("helper", [])
	hint_at = options.get("hint_at", hint_at)
	hud_at = options.get("hud_at", hud_at)
	board_at = options.get("board_at", board_at)
	_redraw()


func _switches() -> Array[String]:
	var out: Array[String] = []
	if kind != "":
		out.append("contest")
	if not helper_icon.is_empty():
		out.append("helper")
	return out


# ---------------------------------------------------------------- the panel

## One frame of the join screen. True = the panel has the grown-up's input
## (and the push that closed it is still held): handle no other input.
func join_step(dt: float) -> bool:
	var device: String = Players.device_of(0)
	if device != _seat_device:
		_seat_device = device
		_was_up = true  # a push that sat somebody down opens nothing
		_settling = false
		open = false
	if device == "" or _switches().is_empty():
		_set_hint(false)
		return false
	_set_hint(true)
	var v: Vector2 = Players.move(0)
	if _settling:
		_settling = v != Vector2.ZERO or Players.pressed(0, "a") or Players.pressed(0, "b") or Players.pressed(0, "start")
		_was_up = true
		return _settling
	var up := v.y < -0.6 and absf(v.y) > absf(v.x)
	if not open:
		if up and not _was_up:
			open = true
			_cursor = 0
			_idle = 0.0
			_was_x = 0
			_redraw()
		_was_up = up
		return open
	_idle += dt
	var x := int(signf(v.x)) if absf(v.x) > 0.6 and absf(v.x) >= absf(v.y) else 0
	if x != 0 and x != _was_x:
		_cursor = posmod(_cursor + x, _switches().size())
		_idle = 0.0
	_was_x = x
	if Players.just_pressed(0, "a"):
		_toggle(_switches()[_cursor])
		_idle = 0.0
	var down := v.y > 0.6 and absf(v.y) > absf(v.x)
	if down or Players.just_pressed(0, "b") or Players.just_pressed(0, "start") or _idle > IDLE_CLOSE:
		open = false
		_settling = true
	_redraw()
	return true


func _toggle(which: String) -> void:
	if which == "contest":
		contest = not contest
	else:
		helper = not helper
	save_file()
	changed.emit()


## The hint and the panel belong to the screen that calls join_step: gone two frames after it stops.
func _process(_delta: float) -> void:
	if _hint and Engine.get_process_frames() > _hint_frame + 2:
		_hint = false
		open = false
		_seat_device = ""
		_redraw()


func _set_hint(on: bool) -> void:
	_hint_frame = Engine.get_process_frames()
	if _hint != on:
		_hint = on
		_redraw()


# ---------------------------------------------------------------- a run

func run_begin() -> void:
	open = false
	_settling = false
	_hint = false
	_seat_device = ""
	running = contest and kind != ""
	_value = 0.0
	_place = -1
	_showing = "hud" if running else ""
	_redraw()


func run_show(value: float) -> void:
	if not running or int(value) == int(_value):
		return
	_value = value
	_redraw()


## Remembers the result and shows the top five. Returns its place (0 = best), -1 = not in it.
func run_end(value: float) -> int:
	if not running:
		return -1
	running = false
	_value = value
	var row := {"value": value, "crew": [Players.is_seated(0), Players.is_seated(1), Players.is_seated(2)]}
	_place = 0
	while _place < board.size() and not _better(value, board[_place].value):
		_place += 1
	if kind == "points" and value < 1.0:
		_place = TOP  # nothing done: shown, but not among the best
	else:
		board.insert(_place, row)
		board.resize(mini(board.size(), TOP))
	if _place >= TOP:
		_place = -1
	save_file()
	_showing = "board"
	_redraw()
	return _place


func run_hide() -> void:
	running = false
	_showing = ""
	_hint = false
	_redraw()


func _better(a: float, b: float) -> bool:
	return a < b if kind == "time" else a > b


# ---------------------------------------------------------------- the file

func load_file() -> void:
	if path == "" or not FileAccess.file_exists(path):
		return
	var json := JSON.new()
	if json.parse(FileAccess.get_file_as_string(path)) != OK or not (json.data is Dictionary):
		return
	var d: Dictionary = json.data
	if int(d.get("version", 0)) != VERSION:
		return
	contest = d.get("contest") == true
	helper = d.get("helper") != false
	board = []
	var rows: Variant = d.get("board")
	if rows is Array:
		for r in rows:
			if r is Dictionary and r.get("value") is float and r.get("crew") is Array and r.crew.size() == 3 and board.size() < TOP:
				board.append({"value": r.value, "crew": r.crew.map(func(c): return c == true)})


func save_file() -> void:
	if path == "":
		return
	var f := FileAccess.open(path + ".tmp", FileAccess.WRITE)
	if f == null:
		return
	f.store_string(JSON.stringify({"version": VERSION, "contest": contest, "helper": helper, "board": board}))
	f.close()
	DirAccess.rename_absolute(path + ".tmp", path)


# ---------------------------------------------------------------- pictures

func text_of(value: float) -> String:
	var n := maxi(0, int(value))
	return "%d:%02d" % [n / 60, n % 60] if kind == "time" else str(n)


func _redraw() -> void:
	if _canvas:
		_canvas.queue_redraw()


func _paint(c: Control) -> void:
	var size := c.get_viewport_rect().size
	var u := size.y / 180.0
	c.draw_set_transform(Vector2((size.x - 320.0 * u) / 2.0, 0), 0.0, Vector2(u, u))
	if open:
		_paint_panel(c)
	elif _hint:
		_paint_hint(c)
	elif _showing == "hud":
		_paint_hud(c)
	elif _showing == "board":
		_paint_board(c)


func _icon_of(which: String) -> Array:
	return helper_icon if which == "helper" else CLOCK if kind == "time" else TROPHY


func _is_on(which: String) -> bool:
	return helper if which == "helper" else contest


func _plate(c: Control, r: Rect2, edge := Color("#f4f4f4")) -> void:
	c.draw_rect(r.grow(1), edge)
	c.draw_rect(r, Color("#262b44"))


## A picture around `at`; off = grey.
func _picture(c: Control, rows: Array, at: Vector2, cell: float, on := true) -> void:
	var w := 0
	for row: String in rows:
		w = maxi(w, row.length())
	var tl := (at - Vector2(w, rows.size()) * cell / 2.0).round()
	for j in rows.size():
		for i in rows[j].length():
			if INK.has(rows[j][i]):
				var col: Color = INK[rows[j][i]]
				if not on:
					col = Color.from_hsv(0.62, 0.15, 0.25 + 0.3 * col.v)
				c.draw_rect(Rect2(tl + Vector2(i, j) * cell, Vector2(cell, cell)), col)


func _text_width(text: String, cell: float) -> float:
	var w := 0
	for ch in text:
		w += GLYPHS[ch][0].length() + 1
	return (w - 1) * cell


func _text(c: Control, text: String, at: Vector2, cell: float, col: Color) -> void:
	var x := at.x
	for ch in text:
		var rows: Array = GLYPHS[ch]
		for j in rows.size():
			for i in rows[j].length():
				if rows[j][i] == "#":
					c.draw_rect(Rect2(x + i * cell, at.y + j * cell, cell, cell), col)
		x += (rows[0].length() + 1) * cell


## The corner of the join screen: an up arrow over the switches as they are now.
func _paint_hint(c: Control) -> void:
	var list := _switches()
	var w := list.size() * 11.0 + 1.0
	var r := Rect2(hint_at.x - w + 8, hint_at.y - 5, w, 16)
	c.draw_rect(r, Color(0.1, 0.11, 0.17, 0.75))
	_picture(c, UP, Vector2(r.get_center().x, r.position.y + 3), 1)
	for i in list.size():
		_picture(c, _icon_of(list[i]), Vector2(r.position.x + 6 + i * 11, r.position.y + 11), 1, _is_on(list[i]))


func _paint_panel(c: Control) -> void:
	c.draw_rect(Rect2(-400, 0, 1120, 180), Color(0.1, 0.11, 0.17, 0.6))
	var list := _switches()
	var w := list.size() * 56.0 + 8.0
	_plate(c, Rect2(160 - w / 2, 52, w, 76))
	for i in list.size():
		var on := _is_on(list[i])
		var x := 160 - w / 2 + 8 + i * 56
		var tile := Rect2(x, 60, 48, 40)
		if i == _cursor:
			c.draw_rect(tile.grow(2), INK.y)
		c.draw_rect(tile, Color("#3a4466"))
		_picture(c, _icon_of(list[i]), tile.get_center(), 3, on)
		# the switch under it: a knob that is right and green, or left and grey
		var bar := Rect2(x + 12, 108, 24, 12)
		c.draw_rect(bar, INK.g if on else INK.e.darkened(0.4))
		c.draw_rect(Rect2(bar.position + Vector2(13 if on else 1, 1), Vector2(10, 10)), INK.w)


func _paint_hud(c: Control) -> void:
	var text := text_of(_value)
	var w := _text_width(text, 2) + 18
	var r := Rect2((hud_at - Vector2(w / 2, 7)).round(), Vector2(w, 14))
	c.draw_rect(r, Color(0.1, 0.11, 0.17, 0.75))
	_picture(c, _icon_of("contest"), r.position + Vector2(7, 7), 1)
	_text(c, text, r.position + Vector2(15, 2), 2, INK.w)


func _paint_board(c: Control) -> void:
	var h := board.size() * 14.0 + 26.0
	if _place < 0:
		h += 16.0
	var r := Rect2(board_at.x - 52, board_at.y - h / 2, 104, h)
	_plate(c, r)
	_picture(c, _icon_of("contest"), Vector2(r.get_center().x, r.position.y + 11), 2)
	for i in board.size():
		_paint_row(c, r, 22.0 + i * 14.0, board[i].value, board[i].crew, i, i == _place)
	if _place < 0:  # not in the top five: shown below it all the same
		_paint_row(c, r, 24.0 + board.size() * 14.0, _value, [], -1, true)


func _paint_row(c: Control, r: Rect2, y: float, value: float, crew: Array, place: int, now: bool) -> void:
	var medal: Array[Color] = [INK.y, Color("#c0cbdc"), Color("#c28569")]
	if now:
		c.draw_rect(Rect2(r.position.x + 2, r.position.y + y - 1, r.size.x - 4, 13), Color("#5a6988"))
	if place >= 0:
		c.draw_circle(r.position + Vector2(10, y + 5.5), 5, medal[place] if place < 3 else INK.e.darkened(0.3))
		_text(c, str(place + 1), r.position + Vector2(8.5, y + 3), 1, INK.k)
	_text(c, text_of(value), r.position + Vector2(22, y + 1), 2, INK.w)
	for s in crew.size():
		if crew[s]:
			c.draw_rect(Rect2(r.position + Vector2(80 + s * 7, y + 3), Vector2(5, 5)), Players.SEAT_COLORS[s])
