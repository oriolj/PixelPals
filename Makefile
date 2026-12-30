# Couch co-op games monorepo. Each game lives in games/<slug>/ with its own
# Makefile; this one holds the shared tools and forwards to a game with G=<slug>.
# Godot games have game/, Three.js games web/; games/<slug>/game.json tags each
# one with its crew (grownup-5-2, grownup-5-5) and engine (godot, threejs).
GODOT_VERSION := 4.7.2
# No G: `make start` opens the TV launcher. G=<slug> picks one game.
G             ?=
GAME_G        := $(or $(G),pixelpals)
SESSION       := pixelpals
# make list CREW=grownup-5-5 shows only that crew's games.
CREW          ?=
# How many games `make test` runs at once (each is its own headless process).
JOBS          ?= $(shell n=$$(nproc); echo $$((n < 8 ? n : 8)))
# Games that are built (have a Makefile); the rest are plans only.
BUILT         := $(patsubst games/%/Makefile,%,$(wildcard games/*/Makefile))

C  := \033[36m
G_ := \033[32m
Y  := \033[33m
R  := \033[0m

.PHONY: help list setup setup-tools setup-web look-models mirror playground start demo test shots launcher launcher-window covers install-desktop tmux tmux-d tmux-n tmux-new-session

help: ## Show this help
	@echo -e "  $(G_)On the TV: make launcher$(R)  (any pad or keyboard picks a game; hold Back+Start or Ctrl+Q to leave a game)"
	@grep -hE '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  $(C)%-16s$(R) %s\n", $$1, $$2}'
	@echo -e "  Per game: $(Y)make -C games/<slug> help$(R)   (built: $(BUILT))"
	@echo -e "  Who plays: $(Y)grownup-5-2$(R) = grown-up + 5 + 2 years, $(Y)grownup-5-5$(R) = grown-up + two of 5 (make list CREW=...)"

list: ## List every game and adventure: status, crew, engine (CREW=grownup-5-5 for one crew)
	@printf "  $(C)%-22s %-9s %-12s %-8s %s$(R)\n" GAME STATUS CREW ENGINE TITLE
	@for d in games/*/ $(wildcard adventures/*/); do s=$$(basename $$d); \
		tag() { sed -n "s/.*\"$$1\"[[:space:]]*:[[:space:]]*\"\([^\"]*\)\".*/\1/p" $$d/game.json 2>/dev/null | head -1; }; \
		crew=$$(tag crew); engine=$$(tag engine); \
		if [ -n "$(CREW)" ] && [ "$$crew" != "$(CREW)" ]; then continue; fi; \
		if [ -f $$d/Makefile ]; then st=playable; col="$(G_)"; else st=plan; col="$(Y)"; fi; \
		t=$$(grep -hm1 '^# ' $$d/PLAN.md $$d/README.md 2>/dev/null | head -1 | sed 's/^# //'); \
		printf "  %-22s %b%-9s%b %-12s %-8s %s\n" "$$s" "$$col" "$$st" "$(R)" "$${crew:--}" "$${engine:--}" "$$t"; done

setup-tools: ## Download the pinned Godot binary into .tools/ and sync the Python venv
	@mkdir -p .tools
	@if [ ! -x .tools/Godot_v$(GODOT_VERSION)-stable_linux.x86_64 ]; then \
		echo -e "$(C)Godot $(GODOT_VERSION) -> .tools/$(R)"; \
		curl -sSLo .tools/godot.zip https://github.com/godotengine/godot/releases/download/$(GODOT_VERSION)-stable/Godot_v$(GODOT_VERSION)-stable_linux.x86_64.zip && \
		unzip -qo .tools/godot.zip -d .tools && command rm -f .tools/godot.zip; fi
	@ln -sf Godot_v$(GODOT_VERSION)-stable_linux.x86_64 .tools/godot
	@uv sync --quiet

setup-web: ## Install the Three.js games' shared node_modules (pnpm, exact lockfile)
	@command -v pnpm >/dev/null || { echo -e "$(Y)pnpm is missing: the Three.js games need Node and pnpm$(R)"; exit 1; }
	@pnpm install --frozen-lockfile

POSE_MODEL    := .tools/models/pose_landmarker_lite.task
POSE_SHA256   := 59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a
$(POSE_MODEL):
	@mkdir -p $(@D)
	@echo -e "$(C)Pose model -> $@$(R)"
	@curl -fsSLo $@.part https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task
	@echo "$(POSE_SHA256)  $@.part" | sha256sum -c --quiet && mv $@.part $@

# Blinks, mouths and smiles (Google's Face Landmarker with expression scores, 4 MB).
FACE_MODEL    := .tools/models/face_landmarker.task
$(FACE_MODEL): URL := https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task
$(FACE_MODEL): SHA := 64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff
# Open hands and fists: the half of Google's Hand Landmarker that reads a close-up (5 MB). The skeleton says where to look.
HAND_MODEL    := .tools/models/hand_landmarks_detector.tflite
$(HAND_MODEL): URL := https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task
$(HAND_MODEL): SHA := fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1
$(HAND_MODEL):
	@mkdir -p $(@D)
	@echo -e "$(C)Model -> $@$(R)"
	@curl -fsSLo $@.task $(URL)
	@echo "$(SHA)  $@.task" | sha256sum -c --quiet && unzip -p $@.task $(@F) > $@.part && mv $@.part $@ && command rm -f $@.task
# What the camera reads an avatar from (shared/web/body/look): 368 MB, so only for the pages that use it.
PARTS_MODEL   := .tools/models/selfie_multiclass_256x256.tflite
WORDS_MODEL   := .tools/models/clip_vit_b32_image.tflite
$(PARTS_MODEL): URL := https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/1/selfie_multiclass_256x256.tflite
$(PARTS_MODEL): SHA := c6748b1253a99067ef71f7e26ca71096cd449baefa8f101900ea23016507e0e0
$(WORDS_MODEL): URL := https://huggingface.co/mlboydaisuke/clip-vit-b32-litert/resolve/e8818330cc5d972143b875d3185d57aef5490907/clip_image_encoder.tflite
$(WORDS_MODEL): SHA := 554a15497738b986b08a5f81f5bc910e08be32cd47005b77fcf9eb960e64fcde
$(PARTS_MODEL) $(WORDS_MODEL) $(FACE_MODEL):
	@mkdir -p $(@D)
	@echo -e "$(C)Model -> $@$(R)"
	@curl -fsSLo $@.part $(URL)
	@echo "$(SHA)  $@.part" | sha256sum -c --quiet && mv $@.part $@

look-models: $(PARTS_MODEL) $(WORDS_MODEL) ## Download the models that dress an avatar from the camera (368 MB)

mirror: setup-web $(POSE_MODEL) $(FACE_MODEL) $(HAND_MODEL) ## Try body tracking in this room: camera, lanes, skeletons, delay (ARGS="--windowed")
	@shared/web/body/start.sh mirror $(ARGS)

playground: setup-web $(POSE_MODEL) $(FACE_MODEL) $(HAND_MODEL) look-models ## Bubble playground: a small game that tries the whole body-tracking stack (ARGS="--windowed")
	@shared/web/body/start.sh playground $(ARGS)

setup: setup-tools setup-web ## Shared tools (Godot, Python, web), then set up every built game
	@for g in $(BUILT); do $(MAKE) --no-print-directory -C games/$$g setup; done

start: ## Open the TV launcher (or play one game directly: make start G=<slug>)
	@if [ -n "$(G)" ]; then $(MAKE) --no-print-directory -C games/$(G) start; \
	else $(MAKE) --no-print-directory -C launcher start; fi

demo: ## Watch a game play itself (G=pixelpals)
	@$(MAKE) --no-print-directory -C games/$(GAME_G) demo

test: ## Run every test: shared/web, every built game (JOBS at a time), then the launcher's
	@echo -e "$(C)== shared/web$(R)"; pnpm exec vitest run shared/web
	@printf '%s\n' $(BUILT) | xargs -P $(JOBS) -I{} sh -c 'out=$$($(MAKE) --no-print-directory -C games/{} test 2>&1); code=$$?; \
		if [ $$code = 0 ]; then echo "== {}: ok"; else printf "== %s: FAILED\n%s\n" "{}" "$$out"; exit 1; fi'
	@echo -e "$(C)== launcher$(R)"; $(MAKE) --no-print-directory -C launcher test

shots: ## Capture every screen of a game (G=pixelpals)
	@$(MAKE) --no-print-directory -C games/$(GAME_G) shots

launcher: ## Play on the TV: the game launcher, fullscreen (any pad or the keyboard)
	@$(MAKE) --no-print-directory -C launcher start

launcher-window: ## The launcher in a 1280x720 window, games windowed too (development)
	@$(MAKE) --no-print-directory -C launcher window

covers: ## Capture each committed game's cover.png from its demo (then LOOK at launcher/shots/covers.png)
	@uv run --quiet python launcher/tools/covers.py

install-desktop: ## Add "Couch Games" to the desktop app menu (~/.local/share/applications)
	@mkdir -p $(HOME)/.local/share/applications
	@printf '%s\n' '[Desktop Entry]' 'Type=Application' 'Name=Couch Games' \
		'Comment=Pick a couch co-op game with a controller' \
		'Exec=make -C $(CURDIR) launcher' 'Icon=$(CURDIR)/launcher/game/icon.png' \
		'Terminal=false' 'Categories=Game;' 'StartupNotify=false' \
		> $(HOME)/.local/share/applications/couch-games.desktop
	@command -v update-desktop-database >/dev/null && update-desktop-database -q $(HOME)/.local/share/applications || true
	@echo -e "$(G_)~/.local/share/applications/couch-games.desktop$(R) (icon: launcher/game/icon.png)"

tmux: ## Attach to (or create) the pixelpals tmux session
	@tmux new-session -A -s $(SESSION)

tmux-d: ## Same, detaching every other client first
	@tmux new-session -A -D -s $(SESSION)

tmux-n: ## Grouped session: shared windows, independent navigation
	@tmux has-session -t $(SESSION) 2>/dev/null && tmux new-session -t $(SESSION) \; set-option destroy-unattached on || tmux new-session -A -s $(SESSION)

tmux-new-session: tmux-n
