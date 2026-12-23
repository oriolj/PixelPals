extends Control
## Crew pictograms, no words: one coloured pill per crew with its people drawn
## by size (big + medium + tiny, or big + two equal mediums). Used on the cards
## and, with up/down arrows, as the active filter in the header, where "all"
## shows every crew's pill side by side.

const Pal := preload("res://scripts/palette.gd")
const Crews := preload("res://scripts/crews.gd")

const GAP := 14.0        # between two pills
const ARROW_ROOM := 24.0 # above and below the pills, when arrows are on

var crews: Array[String] = []
var pill_h := 88.0
var arrows := false


func setup(shown: Array[String], height: float, with_arrows := false) -> void:
	crews = shown
	pill_h = height
	arrows = with_arrows
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	var w := GAP * maxi(0, crews.size() - 1)
	for c in crews:
		w += pill_width(c, pill_h)
	size = Vector2(w, pill_h + (ARROW_ROOM * 2 if arrows else 0.0))
	queue_redraw()


static func _body_w(person: Array, h: float) -> float:
	return person[0] * h * 0.44 + h * 0.05


static func pill_width(crew: String, height: float) -> float:
	var h := height * 0.74
	var people: Array = Crews.INFO[crew].people
	var w := height * 0.56 + h * 0.10 * (people.size() - 1)
	for p in people:
		w += _body_w(p, h)
	return w


func _draw() -> void:
	var x := 0.0
	var top := ARROW_ROOM if arrows else 0.0
	for crew in crews:
		var w := pill_width(crew, pill_h)
		_draw_pill(crew, Rect2(x, top, w, pill_h))
		x += w + GAP
	if arrows:
		_draw_arrow(Vector2(size.x / 2, 2), 1.0)
		_draw_arrow(Vector2(size.x / 2, size.y - 2), -1.0)


func _draw_pill(crew: String, r: Rect2) -> void:
	var sb := StyleBoxFlat.new()
	sb.bg_color = Crews.INFO[crew].color
	sb.set_corner_radius_all(int(r.size.y * 0.36))
	sb.set_border_width_all(4)
	sb.border_color = Pal.NIGHT
	sb.shadow_size = 6
	sb.shadow_color = Color(0, 0, 0, 0.35)
	draw_style_box(sb, r)
	var h := r.size.y * 0.74
	var x := r.position.x + r.size.y * 0.28
	var feet := r.position.y + r.size.y * 0.87
	for p in Crews.INFO[crew].people:
		var w := _body_w(p, h)
		_draw_person(Vector2(x + w / 2, feet), p[0] * h, p[1] * h, w)
		x += w + h * 0.10


## A pawn: a head over a round-shouldered body standing flat on `feet`.
func _draw_person(feet: Vector2, h: float, head: float, w: float) -> void:
	draw_circle(feet - Vector2(0, h - head), head, Pal.NIGHT, true, -1.0, true)
	var body := h - head * 2.0 - h * 0.05
	var round_h := minf(w / 2, body * 0.9)
	var pts := PackedVector2Array([feet + Vector2(w / 2, 0)])
	for i in 17:
		var a := PI * i / 16.0
		pts.append(feet + Vector2(cos(a) * w / 2, -(body - round_h) - sin(a) * round_h))
	pts.append(feet - Vector2(w / 2, 0))
	draw_colored_polygon(pts, Pal.NIGHT)
	draw_polyline(pts, Pal.NIGHT, 1.5, true)


func _draw_arrow(tip: Vector2, down: float) -> void:
	var pts := PackedVector2Array([tip, tip + Vector2(17, 15 * down), tip + Vector2(-17, 15 * down)])
	draw_colored_polygon(pts, Pal.WHITE)
