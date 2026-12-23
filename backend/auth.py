import json
import uuid
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from backend.config import get_settings
from backend.database import get_db
from backend.guardrails import get_city_coords, normalize_allergen, normalize_diet
from backend.models import Cart, User

settings = get_settings()
bearer_scheme = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))


def create_access_token(user_id: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user_id,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(hours=settings.jwt_expire_hours)).timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> str:
    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
        user_id = payload.get("sub")
        if not user_id:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token subject")
        return str(user_id)
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid bearer token")


def get_user_from_token(token: str, db: Session) -> User:
    user_id = decode_access_token(token)
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")
    return user


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if not credentials or credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing bearer token")
    return get_user_from_token(credentials.credentials, db)


def create_user_with_cart(
    db: Session,
    *,
    email: str,
    password: str,
    name: str,
    city: str,
    address: str,
    diet: str,
    allergens: list[str],
    default_budget: int,
    is_eval: bool = False,
) -> User:
    lat, lng = get_city_coords(city)
    clean_allergens = sorted({normalize_allergen(a) for a in allergens if a and a.strip()})
    user = User(
        id=f"usr_{uuid.uuid4().hex[:16]}",
        email=email.lower().strip(),
        password_hash=hash_password(password),
        name=name.strip() or "Twiggy User",
        city=city.strip() or "Bengaluru",
        address=address.strip() or f"Central {city or 'Bengaluru'}",
        lat=lat,
        lng=lng,
        diet=normalize_diet(diet),
        allergens_json=json.dumps(clean_allergens),
        default_budget=max(1, int(default_budget or 500)),
        is_eval=is_eval,
    )
    db.add(user)
    db.flush()
    cart = Cart(id=f"cart_{uuid.uuid4().hex[:16]}", user_id=user.id, version=1)
    db.add(cart)
    db.commit()
    db.refresh(user)
    return user
