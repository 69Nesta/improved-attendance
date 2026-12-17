# Improved Attendance – build, test, sign and publish
#
#   make help            list the targets
#
# Secrets for signing and publishing go in a .env file (never committed),
# see .env.example.

SHELL := /bin/bash
.DEFAULT_GOAL := help

-include .env
export WEB_EXT_API_KEY WEB_EXT_API_SECRET EXTENSION_ID PUBLISHER_ID CLIENT_ID CLIENT_SECRET REFRESH_TOKEN

SRC        := extension
DIST       := dist
VERSION    := $(shell sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' $(SRC)/manifest.json | head -n1)
PACKAGE    := $(DIST)/improved-attendance-$(VERSION).zip
START_URL  := https://attendance.42lyon.fr/me

WEB_EXT    := npx --yes web-ext@10
CWS        := npx --yes chrome-webstore-upload-cli@4
WEB_EXT_OPTS := --source-dir $(SRC) --artifacts-dir $(DIST)

# ---------------------------------------------------------------- dev

.PHONY: help
help: ## Show this help
	@echo "Improved Attendance v$(VERSION)"
	@echo
	@grep -hE '^[a-zA-Z_-]+:.*## ' $(MAKEFILE_LIST) | \
		awk 'BEGIN {FS = ":.*## "}; {printf "  \033[36m%-16s\033[0m %s\n", $$1, $$2}'

.PHONY: icons
icons: ## Regenerate the PNG icons
	python3 scripts/make-icons.py

.PHONY: check
check: ## Syntax-check the JS and the manifest
	node --check $(SRC)/content.js
	python3 -m json.tool $(SRC)/manifest.json > /dev/null
	@echo "ok"

.PHONY: lint
lint: check ## Lint with Mozilla's web-ext (same checks as addons.mozilla.org)
	$(WEB_EXT) lint --source-dir $(SRC)

.PHONY: run-firefox
run-firefox: ## Open a fresh Firefox with the extension loaded (reloads on save)
	$(WEB_EXT) run --source-dir $(SRC) --target firefox-desktop --start-url $(START_URL)

.PHONY: run-chrome
run-chrome: ## Open a fresh Chromium/Chrome with the extension loaded (reloads on save)
	$(WEB_EXT) run --source-dir $(SRC) --target chromium --start-url $(START_URL)

# ---------------------------------------------------------------- build

.PHONY: build
build: check ## Package dist/improved-attendance-<version>.zip (Firefox + Chromium)
	./scripts/build.sh

.PHONY: clean
clean: ## Delete dist/
	rm -rf $(DIST)

.PHONY: bump
bump: ## Set the version: make bump V=0.2.0
	@test -n "$(V)" || { echo "usage: make bump V=x.y.z"; exit 1; }
	@echo "$(V)" | grep -Eq '^[0-9]+(\.[0-9]+){0,3}$$' || { echo "invalid version: $(V)"; exit 1; }
	sed -i.bak -E 's/("version": *")[^"]*"/\1$(V)"/' $(SRC)/manifest.json && rm -f $(SRC)/manifest.json.bak
	@echo "version: $(VERSION) -> $(V)"

.PHONY: tag
tag: ## Create the git tag v<version> and push it
	@git diff --quiet && git diff --cached --quiet || { echo "working tree not clean, commit first"; exit 1; }
	git tag -a v$(VERSION) -m "v$(VERSION)"
	git push origin v$(VERSION)

# ---------------------------------------------------------------- firefox

.PHONY: sign
sign: lint ## Firefox: sign a self-hosted .xpi (unlisted on AMO), needs WEB_EXT_API_KEY/SECRET
	@test -n "$$WEB_EXT_API_KEY" -a -n "$$WEB_EXT_API_SECRET" || { echo "set WEB_EXT_API_KEY and WEB_EXT_API_SECRET in .env (https://addons.mozilla.org/developers/addon/api/key/)"; exit 1; }
	$(WEB_EXT) sign $(WEB_EXT_OPTS) --channel=unlisted

.PHONY: publish-firefox
publish-firefox: lint ## Firefox: submit to addons.mozilla.org (listed, goes to review)
	@test -n "$$WEB_EXT_API_KEY" -a -n "$$WEB_EXT_API_SECRET" || { echo "set WEB_EXT_API_KEY and WEB_EXT_API_SECRET in .env"; exit 1; }
	$(WEB_EXT) sign $(WEB_EXT_OPTS) --channel=listed $(if $(wildcard amo-metadata.json),--amo-metadata amo-metadata.json)

# ---------------------------------------------------------------- chrome

CWS_VARS := EXTENSION_ID PUBLISHER_ID CLIENT_ID CLIENT_SECRET REFRESH_TOKEN

.PHONY: _cws-env
_cws-env:
	@missing=""; for v in $(CWS_VARS); do [ -n "$${!v}" ] || missing="$$missing $$v"; done; \
	[ -z "$$missing" ] || { echo "missing in .env:$$missing (https://github.com/fregante/chrome-webstore-upload-keys)"; exit 1; }

.PHONY: upload-chrome
upload-chrome: build _cws-env ## Chrome Web Store: upload the zip as a draft
	$(CWS) upload --source $(PACKAGE)

.PHONY: publish-chrome
publish-chrome: build _cws-env ## Chrome Web Store: upload and submit for review
	$(CWS) --source $(PACKAGE)

# ---------------------------------------------------------------- all

.PHONY: publish
publish: publish-firefox publish-chrome ## Publish on both stores
