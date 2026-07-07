APP_DIR  := app
PORT     := 5173
# Your Tailscale HTTPS URL for phone testing, e.g. make phone TS_URL=https://<machine>.<tailnet>.ts.net/
TS_URL   ?= (set TS_URL to your Tailscale hostname)
LIVE_URL := https://bunny-hunt.skulp.workers.dev

.PHONY: help install dev phone phone-stop build preview test deploy

help:
	@echo "make install     - install npm dependencies"
	@echo "make dev         - start Vite dev server (LAN-accessible, port $(PORT))"
	@echo "make phone       - start dev server + expose via Tailscale HTTPS for iPhone"
	@echo "make phone-stop  - stop the Tailscale serve proxy"
	@echo "make build       - typecheck + production build"
	@echo "make preview     - serve the production build locally"
	@echo "make test        - run vitest"
	@echo "make deploy      - build + deploy to Cloudflare Workers ($(LIVE_URL))"

install:
	cd $(APP_DIR) && npm install

dev:
	cd $(APP_DIR) && npm run dev

phone:
	tailscale serve --bg $(PORT)
	@echo ""
	@echo "Open on iPhone (Tailscale app connected): $(TS_URL)"
	@echo ""
	@trap 'tailscale serve reset' EXIT; cd $(APP_DIR) && npm run dev

phone-stop:
	tailscale serve reset

build:
	cd $(APP_DIR) && npm run build

preview:
	cd $(APP_DIR) && npm run preview

test:
	cd $(APP_DIR) && npm run test

deploy: build
	cd $(APP_DIR) && npx wrangler deploy
	@echo ""
	@echo "Live: $(LIVE_URL)"
