from functools import wraps
import hmac
import secrets

from flask import g, jsonify, session
from werkzeug.security import check_password_hash

from database import db_cursor

ALLOWED_ROLES = {"admin", "teacher"}


def new_csrf_token():
    token = secrets.token_urlsafe(32)
    session["csrf_token"] = token
    return token


def validate_csrf_token(token):
    expected = session.get("csrf_token")
    return bool(expected and token and hmac.compare_digest(expected, token))


def public_user(user):
    return {
        "id": user["id"],
        "full_name": user["full_name"],
        "username": user["username"],
        "role": user["role"].lower(),
    }


def current_user():
    user_id = session.get("user_id")
    if not user_id:
        return None

    with db_cursor() as (_, cursor):
        cursor.execute(
            """
            SELECT id, full_name, username, role, is_active
            FROM users
            WHERE id = %s
            """,
            (user_id,),
        )
        user = cursor.fetchone()

    role = user["role"].lower() if user and user["role"] else ""
    if not user or not user["is_active"] or role not in ALLOWED_ROLES:
        session.clear()
        return None

    user["role"] = role
    return user


def login_required(roles=None):
    allowed = set(roles) if roles else None

    def decorator(view):
        @wraps(view)
        def wrapped(*args, **kwargs):
            user = current_user()
            if user is None:
                return jsonify({"error": "Authentication required"}), 401
            if allowed and user["role"] not in allowed:
                return jsonify({"error": "You do not have permission"}), 403
            g.current_user = user
            return view(*args, **kwargs)

        return wrapped

    return decorator


def verify_password(user, password):
    stored_hash = user.get("password")
    if not stored_hash:
        return False
    try:
        return check_password_hash(stored_hash, password)
    except (TypeError, ValueError):
        return False
