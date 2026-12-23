# Every target of a Three.js game. Its own Makefile sets SLUG, PORT, SHOT_SCREEN and LOOK, then includes this.
ROOT         := ../..
BIN          := ../../../node_modules/.bin
SHOT_SECONDS ?= 8

C := \033[36m
G := \033[32m
R := \033[0m

.PHONY: help setup start window demo dev test pads look shot shots audio build clean

help: ## Show this help
	@grep -hE '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  $(C)%-10s$(R) %s\n", $$1, $$2}'

$(ROOT)/node_modules/.modules.yaml: $(ROOT)/pnpm-lock.yaml
	@cd $(ROOT) && pnpm install --frozen-lockfile --silent && touch node_modules/.modules.yaml

setup: $(ROOT)/node_modules/.modules.yaml ## Install the shared Node packages
	@echo -e "$(G)Ready. make start$(R)"

start: setup ## Play fullscreen, like the TV launcher does (pads and/or keyboard)
	@echo -e "$(C)Pads: press any button to join. Keyboard: WASD+Shift, arrows+Enter. Hold Back+Start (or Ctrl+Q) to leave.$(R)"
	@node $(ROOT)/shared/web/host/play.mjs $(SLUG)

window: setup ## Play in a window
	@node $(ROOT)/shared/web/host/play.mjs $(SLUG) --windowed

demo: setup ## Watch it play itself
	@node $(ROOT)/shared/web/host/play.mjs $(SLUG) --windowed --query "demo=$(SHOT_SCREEN)"

dev: setup ## Live development server: open it in Chrome, every save reloads (PORT=$(PORT))
	@cd web && $(BIN)/vite --port $(PORT) --strictPort

test: setup ## Typecheck and run the tests
	@cd web && $(BIN)/tsc -p . && $(BIN)/vitest run

pads: setup ## Virtual gamepads against a real browser (Linux, /dev/uinput)
	@node $(ROOT)/shared/web/tests/pads.e2e.mjs
	@if [ -f web/tests/pads.game.mjs ]; then node web/tests/pads.game.mjs; fi

look: setup ## Quick stills, about a second each (LOOK="roll@12 party@6") -> shots/look/
	@node $(ROOT)/shared/web/tools/shot.mjs $(SLUG) look $(LOOK)

shot: setup ## Every frame of a scripted run -> shots/<screen>/ (SHOT_SCREEN, SHOT_SECONDS)
	@node $(ROOT)/shared/web/tools/shot.mjs $(SLUG) film $(SHOT_SCREEN) --seconds=$(SHOT_SECONDS)
	@cd $(ROOT) && uv run --quiet python shared/tools/shots.py games/$(SLUG)/shots/$(SHOT_SCREEN) --count 4 --scale 1

shots: look ## Alias of look

audio: setup ## Render every sound to shots/audio/*.wav and measure it
	@node $(ROOT)/shared/web/tools/render-audio.mjs $(SLUG)

build: setup ## Production build -> web/dist
	@cd web && $(BIN)/vite build

clean: ## Remove captures and builds
	@command rm -rf shots web/dist
