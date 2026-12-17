# Improved Attendance – build, test, sign and release
#
#   make help            list the targets
#
# Releases go through GitHub: `make release V=x.y.z` bumps the version, commits,
# tags and pushes; the GitHub Action (.github/workflows/release.yml) then builds,
# signs the Firefox .xpi and publishes the GitHub release.
#
# Local signing needs WEB_EXT_API_KEY / WEB_EXT_API_SECRET in .env (see .env.example).

SHELL := /bin/bash
.DEFAULT_GOAL := help

-include .env
export WEB_EXT_API_KEY WEB_EXT_API_SECRET

SRC        := extension
DIST       := dist
VERSION    := $(shell sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' $(SRC)/manifest.json | head -n1)
START_URL  := https://attendance.42lyon.fr/me
WEB_EXT    := npx --yes web-ext@10

# ---------------------------------------------------------------- dev

.PHONY: help
help: ## Show this help
	@echo "Improved Attendance v$(VERSION)"
	@echo
	@grep -hE '^[a-zA-Z_-]+:.*## ' $(MAKEFILE_LIST) | \
		awk 'BEGIN {FS = ":.*## "}; {printf "  \033[36m%-14s\033[0m %s\n", $$1, $$2}'

.PHONY: icons
icons: ## Regenerate the PNG icons
	python3 scripts/make-icons.py

.PHONY: check
check: ## Syntax-check the JS and the manifest
	node --check $(SRC)/content.js
	python3 -m json.tool $(SRC)/manifest.json > /dev/null
	@echo "ok"

.PHONY: lint
lint: check ## Lint with Mozilla's web-ext
	$(WEB_EXT) lint --source-dir $(SRC) --self-hosted

.PHONY: run-firefox
run-firefox: ## Open a fresh Firefox with the extension loaded (reloads on save)
	$(WEB_EXT) run --source-dir $(SRC) --target firefox-desktop --start-url $(START_URL)

.PHONY: run-chrome
run-chrome: ## Open a fresh Chromium/Chrome with the extension loaded (reloads on save)
	$(WEB_EXT) run --source-dir $(SRC) --target chromium --start-url $(START_URL)

# ---------------------------------------------------------------- build

.PHONY: build
build: check ## Package dist/improved-attendance-<version>.zip (Chromium, and Firefox unsigned)
	./scripts/build.sh

.PHONY: sign
sign: lint ## Sign dist/improved-attendance-<version>.xpi for Firefox (not published on AMO)
	./scripts/sign.sh
	python3 scripts/updates-json.py $(DIST)/improved-attendance-$(VERSION).xpi > $(DIST)/updates.json
	@echo "wrote $(DIST)/updates.json"

.PHONY: clean
clean: ## Delete dist/
	rm -rf $(DIST)

# ---------------------------------------------------------------- release

.PHONY: bump
bump: ## Set the version: make bump V=0.2.0
	@test -n "$(V)" || { echo "usage: make bump V=x.y.z"; exit 1; }
	@echo "$(V)" | grep -Eq '^[0-9]+(\.[0-9]+){0,3}$$' || { echo "invalid version: $(V)"; exit 1; }
	sed -i.bak -E 's/("version": *")[^"]*"/\1$(V)"/' $(SRC)/manifest.json && rm -f $(SRC)/manifest.json.bak
	@echo "version: $(VERSION) -> $(V)"

.PHONY: release
release: ## Bump to V, commit, tag and push: the GitHub Action does the rest (make release V=0.2.0)
	@test -n "$(V)" || { echo "usage: make release V=x.y.z"; exit 1; }
	@git diff --quiet && git diff --cached --quiet || { echo "working tree not clean, commit first"; exit 1; }
	@! git rev-parse -q --verify "refs/tags/v$(V)" >/dev/null || { echo "tag v$(V) already exists"; exit 1; }
	$(MAKE) --no-print-directory lint
	$(MAKE) --no-print-directory bump V=$(V)
	git commit -am "Release v$(V)"
	git tag -a "v$(V)" -m "v$(V)"
	git push origin HEAD "v$(V)"
	@echo "pushed v$(V): https://github.com/69Nesta/improved-attendance/actions"
