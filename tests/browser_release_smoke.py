"""Browser smoke test against a disposable local full-stack deployment.

Run only against an isolated test database; creates a test account and order.
"""
import os
import re
import uuid
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get("BROWSER_BASE_URL", "http://127.0.0.1:8000")
OUT = Path("browser-evidence")
OUT.mkdir(exist_ok=True)


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900})
        page.set_default_timeout(30000)
        try:
            page.goto(BASE, wait_until="domcontentloaded")
            page.get_by_role("button", name="Sign Up", exact=True).first.click()
            expect(page.get_by_role("button", name="Create Account", exact=True)).to_be_visible()
            email = f"browser-{uuid.uuid4().hex[:10]}@example.com"
            password = "BrowserTest-only-123!"
            page.get_by_placeholder("Aarav Sharma").fill("Browser Smoke")
            page.get_by_placeholder("you@example.com").fill(email)
            page.locator('input[type="password"]').fill(password)
            page.get_by_role("button", name="Create Account", exact=True).click()
            nav = page.locator("nav.genie-nav")
            expect(nav).to_be_visible()
            page.screenshot(path=str(OUT / "desktop-discover.png"))
            nav.get_by_role("button", name="MCP Connect", exact=True).click()
            expect(page.get_by_role("heading", name="MCP Workflow Studio")).to_be_visible()
            page.get_by_role("button", name="Run guided discovery workflow").click()
            expect(page.get_by_text(re.compile("PASS.*05.*Inspect existing cart"))).to_be_visible(timeout=45000)
            page.screenshot(path=str(OUT / "mcp-workflow.png"))
            nav.get_by_role("button", name="Restaurants", exact=True).click()
            expect(page.get_by_role("heading", name="Explore your city.")).to_be_visible()
            # Use the live API's first eligible restaurant, then click its UI card.
            token = page.evaluate("localStorage.getItem('twiggy_token')")
            headers = {"Authorization": f"Bearer {token}"}
            response = page.request.get(f"{BASE}/api/restaurants?open_only=true&limit=5", headers=headers)
            assert response.ok, response.text()
            restaurants = response.json()["restaurants"]
            assert restaurants
            page.get_by_role("button", name=re.compile(re.escape(restaurants[0]["name"]), re.I)).first.click()
            add = page.get_by_role("button", name="Add", exact=True).first
            expect(add).to_be_enabled()
            add.click()
            page.get_by_role("button", name="Preview Order", exact=True).click()
            expect(page.get_by_text(re.compile("Confirm Order \\(conf_"))).to_be_visible()
            with page.expect_response(lambda res: res.request.method == "POST" and res.url.endswith("/api/orders")) as placed:
                page.get_by_role("button", name=re.compile("Yes, Place Order")).click()
            assert placed.value.ok, placed.value.text()
            orders_response = page.request.get(f"{BASE}/api/orders", headers=headers)
            assert orders_response.ok and len(orders_response.json()["orders"]) == 1
            nav.get_by_role("button", name="Orders", exact=True).click()
            expect(page.get_by_role("heading", name="Every order, in one place.")).to_be_visible()
            page.screenshot(path=str(OUT / "order-history.png"))
            page.get_by_title("Log out").click()
            expect(page.get_by_role("button", name="Log In", exact=True).first).to_be_visible()
            page.get_by_role("button", name="Log In", exact=True).first.click()
            page.get_by_placeholder("you@example.com").fill(email)
            page.locator('input[type="password"]').fill(password)
            page.locator('form button[type="submit"]').click()
            expect(nav).to_be_visible()
            page.set_viewport_size({"width": 390, "height": 844})
            page.screenshot(path=str(OUT / "mobile-discover.png"))
            print("PASS: real browser signup, MCP discovery, restaurant add, preview, order, logout, login, mobile render")
        except Exception:
            page.screenshot(path=str(OUT / "failure.png"))
            raise
        finally:
            browser.close()


if __name__ == "__main__":
    main()
