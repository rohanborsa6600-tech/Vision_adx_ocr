"""Poll unchanged predicates through Playwright without eval inside a CSP-protected page."""
import time


def wait_until(page, predicate, timeout=30000):
    deadline = time.monotonic() + timeout / 1000
    while not page.evaluate(predicate):
        if time.monotonic() >= deadline:
            raise TimeoutError(predicate)
        page.wait_for_timeout(16)
