import os
import unittest
from unittest.mock import patch

os.environ.setdefault("FLASK_SECRET_KEY", "test-only-signing-key")

from app import app, create_app
from werkzeug.security import generate_password_hash


class CursorStub:
    def __init__(self, row):
        self.row = row

    def execute(self, *_args, **_kwargs):
        return None

    def fetchone(self):
        return self.row


class AttendanceApiTests(unittest.TestCase):
    def setUp(self):
        app.config.update(TESTING=True, SECRET_KEY="test-only-signing-key")
        self.client = app.test_client()

    def csrf_token(self):
        return self.client.get("/api/auth/csrf").get_json()["csrf_token"]

    @patch.dict(
        os.environ,
        {
            "FLASK_SECRET_KEY": "test-only-signing-key",
            "SESSION_COOKIE_SECURE": "true",
            "SESSION_COOKIE_SAMESITE": "None",
        },
    )
    def test_cross_site_session_cookie_settings_are_configurable(self):
        test_app = create_app()
        self.assertTrue(test_app.config["SESSION_COOKIE_SECURE"])
        self.assertEqual(test_app.config["SESSION_COOKIE_SAMESITE"], "None")

        response = test_app.test_client().get("/api/auth/csrf")
        cookie = response.headers["Set-Cookie"]
        self.assertIn("SameSite=None", cookie)
        self.assertIn("Secure", cookie)

    def test_health_route_does_not_require_database(self):
        response = self.client.get("/")
        self.assertEqual(response.status_code, 200)

    def test_login_accepts_only_database_admin_and_teacher_accounts(self):
        teacher = {
            "id": 9,
            "full_name": "Teacher Example",
            "username": "teacher.example",
            "password": generate_password_hash("a-strong-password"),
            "role": "teacher",
            "is_active": 1,
        }
        context = patch("api.db_cursor")
        mock_cursor = context.start()
        mock_cursor.return_value.__enter__.return_value = (None, CursorStub(teacher))
        self.addCleanup(context.stop)

        response = self.client.post(
            "/api/auth/login",
            json={"username": teacher["username"], "password": "a-strong-password"},
            headers={"X-CSRF-Token": self.csrf_token()},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["user"]["role"], "teacher")
        self.assertNotIn("password", response.get_json()["user"])

    def test_student_role_cannot_log_in(self):
        student_account = {
            "id": 10,
            "full_name": "Student Example",
            "username": "student.example",
            "password": generate_password_hash("a-strong-password"),
            "role": "student",
            "is_active": 1,
        }
        context = patch("api.db_cursor")
        mock_cursor = context.start()
        mock_cursor.return_value.__enter__.return_value = (
            None,
            CursorStub(student_account),
        )
        self.addCleanup(context.stop)

        response = self.client.post(
            "/api/auth/login",
            json={
                "username": student_account["username"],
                "password": "a-strong-password",
            },
            headers={"X-CSRF-Token": self.csrf_token()},
        )
        self.assertEqual(response.status_code, 401)

    def test_mutating_request_requires_csrf_token(self):
        response = self.client.post("/api/auth/login", json={"username": "x", "password": "y"})
        self.assertEqual(response.status_code, 403)

    def test_teacher_cannot_create_classes(self):
        teacher = {
            "id": 9,
            "full_name": "Teacher Example",
            "username": "teacher.example",
            "role": "teacher",
            "is_active": 1,
        }
        with patch("auth.current_user", return_value=teacher):
            response = self.client.post(
                "/api/classes",
                json={
                    "class_name": "Class 9",
                    "section": "A",
                    "academic_year": "2026-2027",
                },
                headers={"X-CSRF-Token": self.csrf_token()},
            )
        self.assertEqual(response.status_code, 403)

    def test_teacher_class_scope_uses_assignments(self):
        from api import class_access_sql

        clause, params = class_access_sql(
            {"id": 9, "role": "teacher"},
            "s.class_id",
        )
        self.assertIn("teacher_classes", clause)
        self.assertEqual(params, [9])


if __name__ == "__main__":
    unittest.main()
