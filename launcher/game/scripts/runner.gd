extends Node
## Starts one game at a time as a separate process and watches it.
##
##   Godot     IDLE -> (import cache missing) IMPORTING -> RUNNING -> IDLE
##   Three.js  IDLE -> RUNNING -> IDLE
##
## A Three.js game is `node <root>/shared/web/host/play.mjs <slug>`, which
## builds the game when stale, shows it, and lives until the game is quit. A
## non-zero exit (a failed build, no browser) is reported as failed.
##
## request_launch() is refused unless IDLE, so a double press, a second pad or
## a toddler mashing A never starts two games. The process calls go through
## spawn/is_alive callables so the tests can drive the whole flow without
## starting real processes.

signal importing(entry: Dictionary)
signal started(entry: Dictionary, pid: int)
signal finished(entry: Dictionary)
signal failed(entry: Dictionary, reason: String)

enum State { IDLE, IMPORTING, RUNNING }

const POLL_SECONDS := 0.25

var state := State.IDLE
var entry: Dictionary = {}
var pid := -1
## Absolute path of the pinned Godot binary (<root>/.tools/godot).
var godot := ""
## Repo root, for the Three.js host and node_modules.
var root := ""
## Absolute path of node; "" = look for it at launch.
var node := ""
## Launch games fullscreen (off for `make launcher-window`).
var fullscreen := true
## Extra user args for the game, passed after "--" (e.g. --quit-after-seconds=3).
var game_args: PackedStringArray = []
## (path: String, args: PackedStringArray) -> pid, -1 on failure.
var spawn: Callable = func(path: String, args: PackedStringArray) -> int: return OS.create_process(path, args)
## (pid: int) -> bool
var is_alive: Callable = func(p: int) -> bool: return OS.is_process_running(p)
## (pid: int) -> int, asked once the process has ended.
var exit_code: Callable = func(p: int) -> int: return OS.get_process_exit_code(p)

var _poll := 0.0
var _started_ms := 0


static func import_cache_ready(game_dir: String) -> bool:
	return FileAccess.file_exists(game_dir.path_join(".godot/global_script_class_cache.cfg"))


static func import_args(game_dir: String) -> PackedStringArray:
	return PackedStringArray(["--headless", "--path", game_dir, "--import"])


static func launch_args(game_dir: String, full := true, extra: PackedStringArray = []) -> PackedStringArray:
	var a := PackedStringArray(["--path", game_dir])
	if full:
		a.append("--fullscreen")
	if not extra.is_empty():
		a.append("--")
		a.append_array(extra)
	return a


static func is_web(e: Dictionary) -> bool:
	return e.get("engine", "godot") == "threejs"


static func web_host(root_dir: String) -> String:
	return root_dir.path_join("shared/web/host/play.mjs")


static func web_args(root_dir: String, slug: String, full := true, extra: PackedStringArray = []) -> PackedStringArray:
	var a := PackedStringArray([web_host(root_dir), slug])
	if not full:
		a.append("--windowed")
	a.append_array(extra)
	return a


## Absolute path of node, or "". A launcher started from the desktop menu may
## have a minimal PATH, so the usual per-user install places are tried after it.
static func find_node(path_env: String, home: String, system: Array = ["/usr/local/bin", "/usr/bin"]) -> String:
	var dirs := Array(path_env.split(":", false))
	dirs.append_array(system)
	if home != "":
		for d in [".local/bin", ".local/share/pnpm", ".local/share/pnpm/bin", ".volta/bin",
				".local/share/mise/shims", ".asdf/shims", ".local/share/fnm/aliases/default/bin"]:
			dirs.append(home.path_join(d))
		var nvm := home.path_join(".nvm/versions/node")
		if DirAccess.dir_exists_absolute(nvm):
			var versions := Array(DirAccess.get_directories_at(nvm))
			versions.sort_custom(func(a, b): return a.naturalnocasecmp_to(b) > 0)  # newest first
			for v in versions:
				dirs.append(nvm.path_join(v).path_join("bin"))
	for d: String in dirs:
		var p := d.path_join("node")
		if p.is_absolute_path() and FileAccess.file_exists(p):
			return p
	return ""


func busy() -> bool:
	return state != State.IDLE


## Start `e` (a catalog entry). Returns false (and does nothing) when a game is
## already importing or running, or when the entry is not playable.
func request_launch(e: Dictionary) -> bool:
	if busy() or not e.get("playable", false):
		return false
	entry = e
	if is_web(e):
		return _start_web()
	if not import_cache_ready(e.game_dir):
		pid = spawn.call(godot, import_args(e.game_dir))
		if pid <= 0:
			return _fail("import could not start")
		state = State.IMPORTING
		importing.emit(entry)
		return true
	return _start_game()


func _start_web() -> bool:
	if node == "":
		node = find_node(OS.get_environment("PATH"), OS.get_environment("HOME"))
	if node == "":
		return _fail("node not found")
	if not FileAccess.file_exists(web_host(root)):
		return _fail("shared/web/host/play.mjs is missing")
	return _run(node, web_args(root, entry.slug, fullscreen, game_args))


func _start_game() -> bool:
	return _run(godot, launch_args(entry.game_dir, fullscreen, game_args))


func _run(program: String, args: PackedStringArray) -> bool:
	pid = spawn.call(program, args)
	if pid <= 0:
		return _fail("game could not start")
	state = State.RUNNING
	_started_ms = Time.get_ticks_msec()
	print("launcher: started %s pid=%d" % [entry.slug, pid])
	started.emit(entry, pid)
	return true


func _fail(reason: String) -> bool:
	var e := entry
	state = State.IDLE
	pid = -1
	entry = {}
	push_warning("launcher: %s (%s)" % [reason, e.get("slug", "?")])
	failed.emit(e, reason)
	return false


func _process(delta: float) -> void:
	if state == State.IDLE:
		return
	_poll += delta
	if _poll < POLL_SECONDS:
		return
	_poll = 0.0
	check()


## One poll step (tests call it directly).
func check() -> void:
	if state == State.IDLE or is_alive.call(pid):
		return
	if state == State.IMPORTING:
		if import_cache_ready(entry.game_dir):
			_start_game()
		else:
			_fail("import finished without a script cache")
		return
	var e := entry
	print("launcher: %s exited (pid=%d) after %.1f s" % [e.slug, pid, (Time.get_ticks_msec() - _started_ms) / 1000.0])
	if is_web(e):
		var code: int = exit_code.call(pid)
		if code != 0:
			_fail("the web host exited with code %d" % code)
			return
	state = State.IDLE
	pid = -1
	entry = {}
	finished.emit(e)
