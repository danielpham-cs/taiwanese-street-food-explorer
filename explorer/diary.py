"""Accounts and the food diary (營養頁): who someone is, how much they need in a day, what they ate, and the
dishes stamped in their 小吃護照.

Everything is kept in one SQLite file, explorer/var/diary.db (EXPLORER_DB to put it elsewhere), which is not
committed. Passwords are stored as scrypt hashes with a salt of their own (hashlib.scrypt, n=2^14, r=8, p=1, the
parameters RFC 7914 gives for interactive logins). Logging in sets a random session token in an HttpOnly cookie; the
database keeps only its SHA-256, so a copy of the file cannot be used to log in.

A day's needs:
- energy: the Mifflin-St Jeor equation for resting energy (Mifflin et al., "A new predictive equation for resting
  energy expenditure in healthy individuals", Am J Clin Nutr 51(2), 1990) times an activity factor, less 15% to lose
  weight or plus 10% to gain;
- the three nutrients that give it, as shares of that energy inside the ranges Taiwan's Health Promotion
  Administration (國民健康署) gives for adults in its daily dietary guidelines (每日飲食指南): carbohydrate 50-60%,
  protein 10-20%, fat 20-30%. Protein gives 4 kcal a gram, carbohydrate 4, fat 9.
These are estimates for healthy adults; the page says so.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import hmac
import os
import pathlib
import re
import secrets
import sqlite3
import threading
import time
from contextlib import contextmanager

HERE = pathlib.Path(__file__).resolve().parent
DB_PATH = pathlib.Path(os.environ.get("EXPLORER_DB", HERE / "var/diary.db"))
SESSION_DAYS = 30
SCRYPT = {"n": 2**14, "r": 8, "p": 1, "dklen": 32}
MIN_PASSWORD = 8
USERNAME = re.compile(r"^[^\s<>&\"']{2,24}$")
LOCKOUT = (5, 60)  # this many wrong passwords for a name, then it waits this many seconds

KCAL_PER_GRAM = {"protein": 4, "fat": 9, "carbs": 4}
ACTIVITY = {"sedentary": 1.2, "light": 1.375, "moderate": 1.55, "active": 1.725, "very": 1.9}
# goal: (change in energy, share of energy from protein, fat, carbohydrate), each share inside the HPA's range
GOALS = {
    "lose": (-0.15, {"protein": 0.20, "fat": 0.25, "carbs": 0.55}),
    "keep": (0.0, {"protein": 0.15, "fat": 0.30, "carbs": 0.55}),
    "gain": (0.10, {"protein": 0.18, "fat": 0.27, "carbs": 0.55}),
}
MACROS = ("protein", "fat", "carbs")

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, salt BLOB NOT NULL, hash BLOB NOT NULL,
  created REAL NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires REAL NOT NULL);
CREATE TABLE IF NOT EXISTS profiles (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, sex TEXT NOT NULL, age INTEGER NOT NULL,
  height REAL NOT NULL, weight REAL NOT NULL, activity TEXT NOT NULL, goal TEXT NOT NULL, updated REAL NOT NULL);
CREATE TABLE IF NOT EXISTS meals (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, day TEXT NOT NULL,
  at REAL NOT NULL, source TEXT NOT NULL, dish TEXT, name_zh TEXT NOT NULL, name_en TEXT NOT NULL,
  portion REAL NOT NULL, kcal REAL NOT NULL, protein REAL NOT NULL, fat REAL NOT NULL, carbs REAL NOT NULL);
CREATE INDEX IF NOT EXISTS meals_by_day ON meals (user_id, day);
CREATE TABLE IF NOT EXISTS stamps (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, dish TEXT NOT NULL, kind TEXT NOT NULL,
  at REAL NOT NULL, PRIMARY KEY (user_id, dish, kind));
"""


class DiaryError(Exception):
    """Something the person can fix (a taken name, a wrong password); `code` is what the page words."""

    def __init__(self, code: str, status: int = 400) -> None:
        super().__init__(code)
        self.code, self.status = code, status


def hash_password(password: str, salt: bytes) -> bytes:
    return hashlib.scrypt(password.encode("utf-8"), salt=salt, maxmem=64 * 1024 * 1024, **SCRYPT)


def token_key(token: str) -> str:
    return hashlib.sha256(token.encode("ascii", "ignore")).hexdigest()


def targets(profile: dict) -> dict:
    """A day's energy and nutrients for a profile (see the module's notes)."""
    sex_term = 5 if profile["sex"] == "male" else -161
    resting = 10 * profile["weight"] + 6.25 * profile["height"] - 5 * profile["age"] + sex_term
    change, shares = GOALS[profile["goal"]]
    kcal = resting * ACTIVITY[profile["activity"]] * (1 + change)
    grams = {m: round(kcal * shares[m] / KCAL_PER_GRAM[m]) for m in MACROS}
    bmi = profile["weight"] / (profile["height"] / 100) ** 2
    return {"kcal": round(kcal), **grams, "shares": shares, "resting": round(resting), "bmi": round(bmi, 1)}


def clean_profile(body: dict) -> dict:
    try:
        profile = {"sex": str(body["sex"]), "age": int(body["age"]), "height": float(body["height"]),
                   "weight": float(body["weight"]), "activity": str(body["activity"]), "goal": str(body["goal"])}
    except (KeyError, TypeError, ValueError) as error:
        raise DiaryError("profile") from error
    if (profile["sex"] not in ("male", "female") or profile["activity"] not in ACTIVITY or profile["goal"] not in GOALS
            or not 13 <= profile["age"] <= 100 or not 120 <= profile["height"] <= 230 or not 30 <= profile["weight"] <= 250):
        raise DiaryError("profile")
    return profile


def valid_day(day: str) -> str:
    try:
        return dt.date.fromisoformat(day).isoformat()
    except (TypeError, ValueError) as error:
        raise DiaryError("day") from error


class Diary:
    def __init__(self, engine, path: pathlib.Path = DB_PATH) -> None:
        self.engine, self.path = engine, path
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._failures: dict[str, list[float]] = {}
        self._lock = threading.Lock()
        with self.db() as db:
            db.executescript(SCHEMA)

    @contextmanager
    def db(self):
        connection = sqlite3.connect(self.path, timeout=10)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
        try:
            with connection:
                yield connection
        finally:
            connection.close()

    # ------------------------------------------------------------------------------------------- accounts

    def register(self, username: str, password: str) -> tuple[dict, str]:
        username = (username or "").strip()
        if not USERNAME.fullmatch(username):
            raise DiaryError("username")
        if len(password or "") < MIN_PASSWORD:
            raise DiaryError("password")
        salt = secrets.token_bytes(16)
        try:
            with self.db() as db:
                cursor = db.execute("INSERT INTO users (username, salt, hash, created) VALUES (?, ?, ?, ?)",
                                    (username, salt, hash_password(password, salt), time.time()))
        except sqlite3.IntegrityError as error:
            raise DiaryError("taken", 409) from error
        return {"id": cursor.lastrowid, "username": username}, self.new_session(cursor.lastrowid)

    def login(self, username: str, password: str) -> tuple[dict, str]:
        username = (username or "").strip()
        key = username.lower()
        with self._lock:
            recent = [t for t in self._failures.get(key, []) if time.time() - t < LOCKOUT[1]]
            self._failures[key] = recent
        if len(recent) >= LOCKOUT[0]:
            raise DiaryError("locked", 429)
        with self.db() as db:
            row = db.execute("SELECT id, username, salt, hash FROM users WHERE username = ?", (username,)).fetchone()
        # a name that doesn't exist costs the same scrypt as a wrong password, so the two can't be told apart
        given = hash_password(password or "", row["salt"] if row else b"\0" * 16)
        if not row or not hmac.compare_digest(given, row["hash"]):
            with self._lock:
                self._failures.setdefault(key, []).append(time.time())
            raise DiaryError("wrong", 401)
        with self._lock:
            self._failures.pop(key, None)
        return {"id": row["id"], "username": row["username"]}, self.new_session(row["id"])

    def new_session(self, user_id: int) -> str:
        token = secrets.token_urlsafe(32)
        with self.db() as db:
            db.execute("DELETE FROM sessions WHERE expires < ?", (time.time(),))
            db.execute("INSERT INTO sessions VALUES (?, ?, ?)", (token_key(token), user_id, time.time() + SESSION_DAYS * 86400))
        return token

    def logout(self, token: str | None) -> None:
        if token:
            with self.db() as db:
                db.execute("DELETE FROM sessions WHERE token = ?", (token_key(token),))

    def user(self, token: str | None) -> dict | None:
        """Who holds this session token, or None."""
        if not token:
            return None
        with self.db() as db:
            row = db.execute("SELECT users.id, users.username FROM sessions JOIN users ON users.id = sessions.user_id "
                             "WHERE sessions.token = ? AND sessions.expires > ?", (token_key(token), time.time())).fetchone()
        return {"id": row["id"], "username": row["username"]} if row else None

    # ------------------------------------------------------------------------------------------- profile

    def profile(self, user_id: int) -> dict | None:
        with self.db() as db:
            row = db.execute("SELECT sex, age, height, weight, activity, goal FROM profiles WHERE user_id = ?", (user_id,)).fetchone()
        return dict(row) if row else None

    def save_profile(self, user_id: int, body: dict) -> dict:
        profile = clean_profile(body)
        with self.db() as db:
            db.execute("INSERT OR REPLACE INTO profiles VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                       (user_id, *profile.values(), time.time()))
        return profile

    def me(self, user: dict) -> dict:
        profile = self.profile(user["id"])
        return {"user": user, "profile": profile, "targets": targets(profile) if profile else None}

    # ------------------------------------------------------------------------------------------- meals

    def add_meal(self, user_id: int, body: dict) -> dict:
        """A meal: one of the site's dishes (its serving as sold, times the portion), or what the photo estimate or
        the person gave, with its own numbers."""
        day = valid_day(body.get("day", ""))
        try:
            portion = float(body.get("portion", 1))
        except (TypeError, ValueError) as error:
            raise DiaryError("portion") from error
        if not 0.1 <= portion <= 10:
            raise DiaryError("portion")
        engine, dish = self.engine, body.get("dish")
        if dish:
            if dish not in engine.dishes:
                raise DiaryError("dish", 404)
            serving = engine.dish_nutrition[dish]["serving"]
            names = engine.dishes[dish]
            values = {"kcal": serving["kcal"], **{m: serving[m] for m in MACROS}}
            source, name_zh, name_en = body.get("source") if body.get("source") == "photo" else "site", names["zh"], names["en"]
        else:
            try:
                values = {k: float(body[k]) for k in ("kcal", *MACROS)}
            except (KeyError, TypeError, ValueError) as error:
                raise DiaryError("meal") from error
            name_zh = str(body.get("name_zh") or body.get("name_en") or "").strip()[:60]
            name_en = str(body.get("name_en") or name_zh).strip()[:60]
            source = "claude" if body.get("source") == "claude" else "manual"
            if not name_zh or not 0 <= values["kcal"] <= 5000 or any(not 0 <= values[m] <= 500 for m in MACROS):
                raise DiaryError("meal")
        scaled = {k: round(v * portion, 1) for k, v in values.items()}
        with self.db() as db:
            cursor = db.execute(
                "INSERT INTO meals (user_id, day, at, source, dish, name_zh, name_en, portion, kcal, protein, fat, carbs) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (user_id, day, time.time(), source, dish, name_zh, name_en, portion, scaled["kcal"], scaled["protein"], scaled["fat"], scaled["carbs"]))
            new_stamp = False
            if dish:
                new_stamp = db.execute("INSERT OR IGNORE INTO stamps VALUES (?, ?, 'ate', ?)", (user_id, dish, time.time())).rowcount > 0
        return {"id": cursor.lastrowid, "new_stamp": dish if new_stamp else None}

    def delete_meal(self, user_id: int, meal_id: int) -> None:
        with self.db() as db:
            if not db.execute("DELETE FROM meals WHERE id = ? AND user_id = ?", (meal_id, user_id)).rowcount:
                raise DiaryError("meal", 404)

    def day(self, user_id: int, day: str) -> dict:
        """One day: its meals, their sum, the day's needs and what is left, and dishes that would fill it."""
        day = valid_day(day)
        with self.db() as db:
            rows = db.execute("SELECT id, at, source, dish, name_zh, name_en, portion, kcal, protein, fat, carbs FROM meals "
                              "WHERE user_id = ? AND day = ? ORDER BY at", (user_id, day)).fetchall()
            week = db.execute("SELECT day, SUM(kcal) AS kcal FROM meals WHERE user_id = ? AND day BETWEEN ? AND ? GROUP BY day",
                              (user_id, (dt.date.fromisoformat(day) - dt.timedelta(days=6)).isoformat(), day)).fetchall()
        meals = [dict(row) for row in rows]
        for meal in meals:
            if meal["dish"]:
                meal["photo"] = self.engine.dish_card(meal["dish"])["photo"]
        eaten = {k: round(sum(m[k] for m in meals), 1) for k in ("kcal", *MACROS)}
        profile = self.profile(user_id)
        need = targets(profile) if profile else None
        left = {k: round(need[k] - eaten[k], 1) for k in ("kcal", *MACROS)} if need else None
        return {"day": day, "meals": meals, "eaten": eaten, "targets": need, "left": left,
                "week": {row["day"]: round(row["kcal"]) for row in week},
                "suggestions": self.suggest(left, {m["dish"] for m in meals if m["dish"]}) if left else []}

    def suggest(self, left: dict, eaten: set[str], k: int = 6) -> list[dict]:
        """Dishes that fill what is left of the day best: the share of a dish's energy that goes to a nutrient
        still missing, less the share that would go over, less any energy past what is left. With under 150 kcal
        left, only the lightest dishes are offered."""
        engine, room = self.engine, max(left["kcal"], 0)
        gaps = {m: max(left[m], 0) for m in MACROS}
        scored = []
        for dish_id in engine.dishes:
            serving = engine.dish_nutrition[dish_id]["serving"]
            if dish_id in eaten or (room < 150 and serving["kcal"] > 160):
                continue
            energy = max(serving["kcal"], 1)
            fill = sum(min(serving[m], gaps[m]) * KCAL_PER_GRAM[m] for m in MACROS) / energy
            over = sum(max(serving[m] - gaps[m], 0) * KCAL_PER_GRAM[m] for m in MACROS) / energy
            past = max(serving["kcal"] - room, 0) / max(room, 200)
            scored.append((fill - 0.6 * over - past, dish_id, serving))
        scored.sort(key=lambda item: -item[0])
        out = []
        for score, dish_id, serving in scored[:k]:
            card = engine.dish_card(dish_id)
            # the nutrient it gives the most of that is still missing, in kcal
            fills = max(MACROS, key=lambda m: min(serving[m], gaps[m]) * KCAL_PER_GRAM[m])
            out.append({"dish": dish_id, "zh": card["zh"], "en": card["en"], "photo": card["photo"], "category": card["category"],
                        "serving": {key: serving[key] for key in ("kcal", *MACROS)}, "fills": fills, "score": round(score, 3)})
        return out

    # ------------------------------------------------------------------------------------------- 小吃護照

    def stamp(self, user_id: int, dish: str, kind: str) -> bool:
        if dish not in self.engine.dishes or kind not in ("ate", "cooked"):
            raise DiaryError("dish", 404)
        with self.db() as db:
            return db.execute("INSERT OR IGNORE INTO stamps VALUES (?, ?, ?, ?)", (user_id, dish, kind, time.time())).rowcount > 0

    def passport(self, user_id: int) -> dict:
        with self.db() as db:
            rows = db.execute("SELECT dish, kind, at FROM stamps WHERE user_id = ? ORDER BY at", (user_id,)).fetchall()
        stamps: dict[str, dict] = {}
        for row in rows:
            stamps.setdefault(row["dish"], {})[row["kind"]] = row["at"]
        return {"stamps": stamps}
