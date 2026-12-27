"""Browser smoke test against a disposable local full-stack deployment.

Run only against an isolated test database; creates a test account and order.
"""
import os
import json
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
            nav.get_by_role("button", name="Genie AI", exact=True).click()
            expect(page.locator(".genie-chat-markdown strong").first).to_have_text("Genie")
            fixture = "## Recommended meals\n\n**Safe options**\n\n- Masala Dosa\n- Idli Sambar\n\n1. Choose a meal\n2. Preview order\n\n| Dish | Price |\n| --- | --- |\n| Dosa | ₹120 |\n\n<script>window.chatUnsafe = true</script>"
            def mock_chat(route):
                body = "data: " + json.dumps({"type": "text", "delta": fixture}) + "\n\n"
                body += "data: " + json.dumps({"type": "done", "reply": fixture, "latency_ms": 27432, "usage": {"input_tokens": 140900, "output_tokens": 15000}}) + "\n\n"
                route.fulfill(status=200, content_type="text/event-stream", body=body)
            page.route("**/api/chat", mock_chat)
            page.get_by_placeholder("Ask Genie in English, Hindi, Hinglish, or Tamil...").fill("Show meals")
            page.get_by_role("button", name="Send", exact=True).click()
            rendered = page.locator(".genie-chat-markdown").last
            expect(rendered.get_by_role("heading", name="Recommended meals")).to_be_visible()
            expect(rendered.locator("strong")).to_have_text("Safe options")
            expect(rendered.locator("ul li")).to_have_count(2)
            expect(rendered.locator("ol li")).to_have_count(2)
            expect(rendered.get_by_role("table")).to_be_visible()
            expect(rendered.get_by_role("cell", name="₹120")).to_be_visible()
            expect(rendered.locator("script")).to_have_count(0)
            assert not page.evaluate("Boolean(window.chatUnsafe)")
            page.screenshot(path=str(OUT / "chat-formatting.png"))
            page.unroute("**/api/chat", mock_chat)
            # Reproduce the narrow desktop sidebar and large live metrics.
            for width in (1440, 1280, 1120):
                page.set_viewport_size({"width": width, "height": 900})
                sidebar = page.locator(".genie-sidebar")
                expect(sidebar).to_be_visible()
                expect(sidebar.locator(".genie-sidebar-metrics dd").nth(1)).to_have_text("27.4 s")
                expect(sidebar.locator(".genie-sidebar-metrics dd").nth(2)).to_have_text("155.9K")
                for selector in (".genie-header", ".genie-sidebar", ".genie-sidebar-insights", ".genie-sidebar-metrics"):
                    assert page.locator(selector).evaluate("(el) => el.scrollWidth <= el.clientWidth + 1"), f"{selector} overflows at {width}px"
                assert sidebar.locator("button").count() >= 7
            page.screenshot(path=str(OUT / "sidebar-narrow-desktop.png"))
            page.set_viewport_size({"width": 1440, "height": 900})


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
            for width in (390, 320):
                page.set_viewport_size({"width": width, "height": 844})
                assert nav.evaluate("(el) => el.scrollWidth <= el.clientWidth + 1"), f"Mobile navigation overflows at {width}px"
                assert page.locator(".genie-header").evaluate("(el) => el.scrollWidth <= el.clientWidth + 1"), f"Mobile header overflows at {width}px"
                for label in ("Genie AI", "Discover", "Restaurants", "Orders", "Group Order", "MCP Connect", "Insights"):
                    expect(nav.get_by_role("button", name=label, exact=True)).to_be_visible()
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
