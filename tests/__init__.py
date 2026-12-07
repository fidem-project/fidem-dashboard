import pytest

# The helpers assert, and pytest rewrites asserts only in the tests and conftest without it.
pytest.register_assert_rewrite("tests.agents")
