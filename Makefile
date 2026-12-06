PYTEST := uv run pytest -n auto --maxprocesses 8

.PHONY: default
default: test

.PHONY: install
install:
	uv sync
	uv run prek install

.PHONY: format
format:
	uv run ruff check --fix
	uv run ruff format

# The same checks as the git hooks. no-commit-to-branch checks the current branch, and CI also runs on main.
.PHONY: lint
lint:
	SKIP=no-commit-to-branch uv run prek run --all-files --show-diff-on-failure

.PHONY: test
test:
	$(PYTEST)

.PHONY: test-cov
test-cov:
	COVERAGE_CORE=ctrace $(PYTEST) --cov --cov-context=test --cov-report=html --cov-fail-under=0

.PHONY: test-ci
test-ci:
	$(PYTEST) --cov --cov-report=term --cov-report=xml
