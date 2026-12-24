extends Node
## Flow between screens, the rider roster, run results and demo mode.
##
## Screens are scripts in res://scripts/screens/<name>.gd extending Node2D
## (built in code, no .tscn). Game.goto("join") swaps the current screen.
## Flow: join -> select -> play -> party -> select ...

signal screen_changed(screen_name: String)

const SCREENS := ["join", "select", "play", "party"]

## Original cast: committed, shippable.
const ORIGINAL_RIDERS := ["penguin", "monkey", "fox", "frog", "robot"]
## Towers per run (then the party screen).
const TOWERS_PER_RUN := 3
## Seconds of building before the big button lights on its own.
const DEFAULT_TOWER_SECONDS := 100.0

## Rider ids: the original cast plus the private pack's riders.json.
var roster: Array[String] = []

## Results of the last run, for the party screen: per tower, the height reached
## in flags (0..8), and the stars earned in the whole run.
var tower_heights: Array[int] = []
var stars := 0
## Seconds of building before the button lights (the demo shortens it).
var tower_seconds := DEFAULT_TOWER_SECONDS
## Which wrecker comes next (ball, elephant, whale, boot); keeps cycling across runs.
var wrecker_index := 0

## Demo mode: `godot -- --demo` or --demo=<screen>. Scripted input, used by
## `make shot` and `make demo` to show real gameplay with nobody at the controls.
var demo := false
var demo_start := "join"
## `-- --quit-after-seconds=N` for unattended captures.
var quit_after := 0.0

var current: Node = null
var current_name := ""
var _root: Node


func _ready() -> void:
	# Under the tower counter (the crane owns the top centre); right of the party's towers.
	Extras.setup({"kind": "points", "hud_at": Vector2(288, 50), "board_at": Vector2(265, 61)})
	roster.assign(ORIGINAL_RIDERS)
	var private_path := "res://private_pack/riders.json"
	if FileAccess.file_exists(private_path):
		var extra = JSON.parse_string(FileAccess.get_file_as_string(private_path))
		if extra is Array:
			for r in extra:
				if not roster.has(str(r)):
					roster.append(str(r))
	for arg in OS.get_cmdline_user_args():
		if arg == "--demo":
			demo = true
		elif arg.begins_with("--demo="):
			demo = true
			demo_start = arg.substr(7)
		elif arg.begins_with("--quit-after-seconds="):
			quit_after = float(arg.substr(21))
		elif arg == "--mute":
			Sfx.muted = true
	if quit_after > 0.0:
		get_tree().create_timer(quit_after).timeout.connect(get_tree().quit)


## Called by main.gd once the tree is ready.
func boot(root: Node) -> void:
	_root = root
	if demo:
		var dm = load("res://scripts/demo_driver.gd").new()
		dm.name = "DemoDriver"
		root.add_child(dm)
		dm.start(demo_start)
	else:
		goto("join")


## Tests: point screens at a throwaway root (and restore with set_root(null)).
func set_root(root: Node) -> void:
	_root = root


func goto(screen_name: String) -> void:
	if _root == null:
		# No tree to show it in (unit tests that only check the requested screen).
		current_name = screen_name
		screen_changed.emit(screen_name)
		return
	if current and is_instance_valid(current):
		current.queue_free()
	var script: GDScript = load("res://scripts/screens/%s.gd" % screen_name)
	current = script.new()
	current.name = screen_name.capitalize()
	current_name = screen_name
	_root.add_child(current)
	screen_changed.emit(screen_name)


func reset_results() -> void:
	tower_heights.clear()
	stars = 0


func rider_color(rider: String) -> Color:
	# Placeholder tint per rider when a PNG is missing.
	var palette := [Color("#333c57"), Color("#b13e53"), Color("#ef7d57"), Color("#38b764"), Color("#94b0c2"),
		Color("#5d275d"), Color("#29366f"), Color("#73eff7"), Color("#ffcd75"), Color("#257179")]
	return palette[absi(rider.hash()) % palette.size()]
