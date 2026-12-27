import asyncio
import json
import mimetypes
import uuid

mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("image/webp", ".webp")
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, HTTPException, Query, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy.orm import Session

from backend import commerce, group_orders, observability, optimizer
from backend.agent import run_agent_stream
from backend.auth import (
    create_access_token,
    create_user_with_cart,
    get_current_user,
    get_user_from_token,
    verify_password,
)
from backend.commerce import CommerceError
from backend.database import Base, SessionLocal, engine, get_db
from backend.guardrails import get_city_coords, normalize_allergen, normalize_diet, parse_allergens
from backend.mcp_server import create_mcp_asgi_app
from backend.models import Cart, User
from backend.schemas import (
    AddComboRequest,
    AddGroupItemRequest,
    AddToCartRequest,
    ChatRequest,
    CreateGroupOrderRequest,
    EvalTokenRequest,
    LoginRequest,
    PlaceOrderRequest,
    ProfileUpdateRequest,
    SignupRequest,
    UpdateCartItemRequest,
)
from backend.seed import seed_database
from backend.simulator import order_simulator_loop, subscribe_order, unsubscribe_order

mcp_starlette_app, authenticated_mcp_app = create_mcp_asgi_app()


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_database(db)
    finally:
        db.close()

    fresh_starlette_app, _ = create_mcp_asgi_app()
    authenticated_mcp_app.inner_app = fresh_starlette_app

    stop_event = asyncio.Event()
    sim_task = asyncio.create_task(order_simulator_loop(stop_event))
    async with fresh_starlette_app.router.lifespan_context(fresh_starlette_app):
        try:
            yield
        finally:
            stop_event.set()
            sim_task.cancel()
            try:
                await sim_task
            except asyncio.CancelledError:
                pass


app = FastAPI(title="Twiggy Genie API", version="1.0.0", lifespan=lifespan)

from backend.config import get_settings
_origins_raw = get_settings().allowed_origins.strip()
_allowed_origins = ["*"] if _origins_raw == "*" else [o.strip() for o in _origins_raw.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins,
    allow_credentials=_allowed_origins != ["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(CommerceError)
async def commerce_error_handler(_request: Request, exc: CommerceError):
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.message})


def _serialize_user(user: User) -> dict[str, Any]:
    return {
        "id": user.id,
        "email": user.email,
        "name": user.name,
        "city": user.city,
        "address": user.address,
        "lat": user.lat,
        "lng": user.lng,
        "diet": user.diet,
        "allergens": parse_allergens(user.allergens_json),
        "default_budget": user.default_budget,
    }


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/api/auth/signup")
def signup(req: SignupRequest, db: Session = Depends(get_db)):
    existing = db.query(User).filter(User.email == req.email.lower().strip()).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email already registered")
    user = create_user_with_cart(
        db,
        email=req.email,
        password=req.password,
        name=req.name,
        city=req.city,
        address=req.address,
        diet=req.diet,
        allergens=req.allergens,
        default_budget=req.default_budget,
    )
    return {"token": create_access_token(user.id), "user": _serialize_user(user)}


@app.post("/api/auth/login")
def login(req: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == req.email.lower().strip()).first()
    if not user or not verify_password(req.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")
    return {"token": create_access_token(user.id), "user": _serialize_user(user)}


@app.post("/api/eval/token")
def create_eval_token(req: EvalTokenRequest, db: Session = Depends(get_db)):
    uid = uuid.uuid4().hex[:12]
    user = create_user_with_cart(
        db,
        email=f"eval_{uid}@twiggy.local",
        password=uuid.uuid4().hex,
        name=f"Eval User {uid[:6]}",
        city=req.city,
        address=f"Central {req.city}",
        diet=req.diet,
        allergens=req.allergens,
        default_budget=req.budget,
        is_eval=True,
    )
    return {"token": create_access_token(user.id)}


@app.get("/api/profile")
def get_profile(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return {
        "user": _serialize_user(user),
        "preferences": commerce.get_user_preferences(db, user),
    }


@app.put("/api/profile")
def update_profile(
    req: ProfileUpdateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # Any delivery or safety-profile change invalidates outstanding previews.
    if any(value is not None for value in (req.city, req.address, req.diet, req.allergens, req.default_budget)):
        db.query(Cart).filter(Cart.user_id == user.id).update(
            {Cart.version: Cart.version + 1}, synchronize_session=False
        )
    if req.name is not None:
        user.name = req.name.strip()
    if req.city is not None:
        user.city = req.city.strip()
        user.lat, user.lng = get_city_coords(user.city)
    if req.address is not None:
        user.address = req.address.strip()
    if req.diet is not None:
        user.diet = normalize_diet(req.diet)
    if req.allergens is not None:
        user.allergens_json = json.dumps(sorted({normalize_allergen(a) for a in req.allergens if a.strip()}))
    if req.default_budget is not None:
        user.default_budget = req.default_budget
    db.commit()
    db.refresh(user)
    return {"user": _serialize_user(user)}


@app.get("/api/restaurants")
def list_restaurants(
    city: str | None = None,
    cuisine: str | None = None,
    query: str | None = None,
    veg_only: bool | None = None,
    max_price: int | None = None,
    min_rating: float | None = None,
    max_eta: int | None = None,
    open_only: bool = True,
    limit: int = Query(default=20, ge=1, le=50),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return commerce.search_restaurants(
        db,
        user,
        city=city,
        cuisine=cuisine,
        query=query,
        veg_only=veg_only,
        max_price=max_price,
        min_rating=min_rating,
        max_eta=max_eta,
        open_only=open_only,
        limit=limit,
    )


@app.get("/api/restaurants/{restaurant_id}/menu")
def restaurant_menu(
    restaurant_id: str,
    query: str | None = None,
    max_price: int | None = None,
    max_spice: int | None = None,
    min_spice: int | None = None,
    veg_only: bool | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return commerce.get_menu(
        db,
        user,
        restaurant_id=restaurant_id,
        query=query,
        max_price=max_price,
        max_spice=max_spice,
        min_spice=min_spice,
        veg_only=veg_only,
    )


@app.get("/api/cart")
def get_cart(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return commerce.view_cart(db, user)


@app.post("/api/cart/items")
def add_cart_item(
    req: AddToCartRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return commerce.add_to_cart(db, user, dish_id=req.dish_id, quantity=req.quantity, replace_cart=req.replace_cart)


@app.patch("/api/cart/items/{dish_id}")
def update_cart_item(
    dish_id: str,
    req: UpdateCartItemRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return commerce.add_to_cart(db, user, dish_id=dish_id, quantity=req.quantity, set_quantity=True)


@app.delete("/api/cart")
def delete_cart(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return commerce.clear_cart(db, user)


@app.post("/api/orders/preview")
def create_order_preview(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return commerce.preview_order(db, user)


@app.post("/api/orders")
def create_order(
    req: PlaceOrderRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return commerce.place_order(
        db,
        user,
        confirmation_id=req.confirmation_id,
        high_value_confirmed=req.high_value_confirmed,
    )


@app.get("/api/orders")
def get_orders(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return {"orders": commerce.list_orders(db, user)}


@app.get("/api/orders/{order_id}")
def get_order(order_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return commerce.track_order(db, user, order_id=order_id)


@app.post("/api/orders/{order_id}/cancel")
def cancel_user_order(order_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return commerce.cancel_order(db, user, order_id=order_id)


@app.get("/api/orders/{order_id}/stream")
async def stream_order_status(
    order_id: str,
    token: str | None = None,
    request: Request = None,
    db: Session = Depends(get_db),
):
    auth_header = request.headers.get("authorization", "") if request else ""
    raw_token = token or (auth_header.split(" ", 1)[1].strip() if auth_header.lower().startswith("bearer ") else "")
    if not raw_token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing token")
    user = get_user_from_token(raw_token, db)
    initial = commerce.track_order(db, user, order_id=order_id)

    async def event_gen():
        yield f"data: {json.dumps(initial)}\n\n"
        if initial["status"] in ("DELIVERED", "CANCELLED"):
            return
        q = subscribe_order(order_id)
        try:
            while True:
                try:
                    update = await asyncio.wait_for(q.get(), timeout=15.0)
                    yield f"data: {json.dumps(update)}\n\n"
                    if update["status"] in ("DELIVERED", "CANCELLED"):
                        break
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
        finally:
            unsubscribe_order(order_id, q)

    return StreamingResponse(event_gen(), media_type="text/event-stream")


@app.post("/api/chat")
async def chat_stream(
    req: ChatRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    history = [{"role": t.role, "content": t.content} for t in req.history]

    async def event_gen():
        async for event in run_agent_stream(db, user, req.message, history):
            yield f"data: {json.dumps(event)}\n\n"

    return StreamingResponse(event_gen(), media_type="text/event-stream")


@app.get("/api/recommendations")
def get_recommendations(
    mode: str = "balanced",
    budget: int | None = None,
    max_eta: int | None = None,
    cuisine: str | None = None,
    limit: int = Query(default=12, ge=1, le=30),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return optimizer.rank_meals(
        db,
        user,
        mode=mode,
        budget=budget,
        max_eta=max_eta,
        cuisine=cuisine,
        limit=limit,
    )


@app.get("/api/shield/status")
def shield_status(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return commerce.get_shield_status(db, user)


@app.post("/api/group-orders")
def create_group_order(
    req: CreateGroupOrderRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return group_orders.create_group_session(db, user, restaurant_id=req.restaurant_id)


@app.get("/api/group-orders/{code}")
def get_group_order(code: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return group_orders.get_group_session(db, code)


@app.post("/api/group-orders/{code}/items")
def add_group_order_item(
    code: str,
    req: AddGroupItemRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return group_orders.add_group_item(
        db,
        user=user,
        code=code,
        member_name=req.member_name,
        member_diet=req.member_diet,
        member_allergens=req.member_allergens,
        dish_id=req.dish_id,
        quantity=req.quantity,
    )


@app.delete("/api/group-orders/{code}/items/{item_id}")
def delete_group_order_item(
    code: str,
    item_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return group_orders.remove_group_item(db, user=user, code=code, item_id=item_id)


@app.delete("/api/group-orders/{code}")
def delete_group_order(
    code: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return group_orders.close_group_session(db, user=user, code=code)


@app.get("/api/meal-planner")
def meal_planner(
    budget: int | None = None,
    max_eta: int = Query(default=45, ge=10, le=90),
    cuisine: str | None = None,
    limit: int = Query(default=6, ge=1, le=12),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return optimizer.plan_meal_combos(
        db, user, budget=budget, max_eta=max_eta, cuisine=cuisine, limit=limit
    )


@app.post("/api/cart/combo")
def add_combo_items(
    req: AddComboRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return commerce.add_combo_to_cart(
        db, user, dish_ids=req.dish_ids, replace_cart=req.replace_cart
    )


@app.get("/api/cart/recovery")
def cart_recovery(
    blocked_dish_id: str,
    max_budget: int | None = None,
    limit: int = Query(default=4, ge=1, le=10),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return commerce.recover_cart_alternatives(
        db, user, blocked_dish_id=blocked_dish_id, max_budget=max_budget, limit=limit
    )


@app.get("/api/memory")
def user_memory(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return commerce.get_memory_profile(db, user)


@app.get("/api/insights")
def insights_summary(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return observability.get_insights_summary(db, user)


# Mount authenticated Streamable HTTP MCP server at /mcp
app.mount("/mcp", authenticated_mcp_app)

# Serve built React frontend in production if present
FRONTEND_DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"
if FRONTEND_DIST.exists():
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str):
        if full_path.startswith("api/") or full_path.startswith("mcp"):
            raise HTTPException(status_code=404, detail="Not found")
        candidate = FRONTEND_DIST / full_path
        if full_path and candidate.is_file():
            return FileResponse(str(candidate))
        return FileResponse(str(FRONTEND_DIST / "index.html"))
