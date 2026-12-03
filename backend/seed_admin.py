from getpass import getpass

from werkzeug.security import generate_password_hash

from database import db_cursor


def create_initial_admin():
    full_name = input("Admin full name: ").strip()
    username = input("Admin username: ").strip()
    password = getpass("Admin password (at least 10 characters): ")
    confirmation = getpass("Confirm admin password: ")

    if not full_name or len(full_name) > 100:
        raise ValueError("Full name must be between 1 and 100 characters")
    if not username or len(username) > 50:
        raise ValueError("Username must be between 1 and 50 characters")
    if len(password) < 10:
        raise ValueError("Password must be at least 10 characters")
    if password != confirmation:
        raise ValueError("The passwords do not match")

    with db_cursor() as (connection, cursor):
        cursor.execute(
            "SELECT id FROM users WHERE role = 'admin' AND is_active = TRUE LIMIT 1"
        )
        if cursor.fetchone():
            raise RuntimeError(
                "An active admin already exists; create other accounts after signing in."
            )
        cursor.execute(
            """
            INSERT INTO users (full_name, username, password, role, is_active)
            VALUES (%s, %s, %s, 'admin', TRUE)
            """,
            (full_name, username, generate_password_hash(password)),
        )
        connection.commit()

    print("Initial admin account created.")


if __name__ == "__main__":
    create_initial_admin()
