import os
from datetime import timedelta

import mysql.connector
from dotenv import load_dotenv
from flask import Flask, jsonify, request
from flask_cors import CORS
from werkzeug.exceptions import HTTPException

from auth import validate_csrf_token
from api import register_routes

load_dotenv()


def create_app():
    secret_key = os.getenv("FLASK_SECRET_KEY")
    if not secret_key:
        raise RuntimeError(
            "Set FLASK_SECRET_KEY in backend/.env before starting the API."
        )

    app = Flask(__name__)
    app.config.update(
        SECRET_KEY=secret_key,
        SESSION_COOKIE_NAME="attendance_session",
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE=os.getenv("SESSION_COOKIE_SAMESITE", "Lax"),
        SESSION_COOKIE_SECURE=os.getenv("SESSION_COOKIE_SECURE", "false").lower()
        == "true",
        PERMANENT_SESSION_LIFETIME=timedelta(hours=8),
        MAX_CONTENT_LENGTH=1_000_000,
    )

    origins = [
        origin.strip()
        for origin in os.getenv(
            "FRONTEND_ORIGINS",
            "http://localhost:5173,http://127.0.0.1:5173",
        ).split(",")
        if origin.strip()
    ]
    CORS(
        app,
        origins=origins,
        supports_credentials=True,
        allow_headers=["Content-Type", "X-CSRF-Token"],
    )

    @app.before_request
    def require_csrf_token():
        if request.method in {"POST", "PUT", "PATCH", "DELETE"}:
            if not validate_csrf_token(request.headers.get("X-CSRF-Token")):
                return jsonify({"error": "Invalid or missing CSRF token"}), 403
        return None

    @app.errorhandler(HTTPException)
    def handle_http_error(error):
        return jsonify({"error": error.description}), error.code

    @app.errorhandler(mysql.connector.IntegrityError)
    def handle_integrity_error(error):
        app.logger.info("A database constraint rejected an API request")
        return jsonify({"error": "The record conflicts with existing data"}), 409

    @app.errorhandler(Exception)
    def handle_unexpected_error(error):
        app.logger.exception("Unhandled API error", exc_info=error)
        return jsonify({"error": "An unexpected server error occurred"}), 500

    @app.get("/")
    def home():
        return {"message": "Smart School Attendance API is running"}

    register_routes(app)
    return app


app = create_app()


if __name__ == "__main__":
    app.run(
        debug=os.getenv("FLASK_DEBUG", "false").lower() == "true",
        port=int(os.getenv("PORT", "5001")),
    )
