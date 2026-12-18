"""Paired, loopback-only Python companion for the Railnote AICE screen."""
from __future__ import annotations

import argparse
import hashlib
import hmac
import html
import importlib.metadata
import json
import logging
import os
import secrets
import threading
import time
from pathlib import Path

from flask import Flask, Response, jsonify, redirect, request, send_from_directory
from werkzeug.exceptions import HTTPException

from kernel_runtime import BusyError, Runtime
from reference_guide import explain_reference

VERSION = "1.2.0"
SOURCE = Path(__file__).resolve().parent
DEFAULT_ORIGINS = {"http://127.0.0.1:8766", "http://localhost:8766"}


def package_version(name):
    try:
        return importlib.metadata.version(name)
    except importlib.metadata.PackageNotFoundError:
        return "not installed"


def write_json(path, value):
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(temp, path)


def read_json(path, default):
    if not path.exists():
        return default
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        # Keep a recoverable copy; do not silently overwrite a damaged answer file.
        backup = path.with_name(path.name + f".recovery-{int(time.time())}")
        path.replace(backup)
        return default


def create_app(state_dir=None, port=8766):
    app = Flask(__name__, static_folder=None)
    app.config["MAX_CONTENT_LENGTH"] = 2_000_000
    app.json.ensure_ascii = False
    state_dir = Path(state_dir or os.environ.get("AICE_DATA_HOME") or SOURCE / "user-data").resolve()
    state_dir.mkdir(parents=True, exist_ok=True)
    catalog = json.loads((SOURCE / "catalog.json").read_text(encoding="utf-8"))
    runtime = Runtime(SOURCE, state_dir, catalog)
    answers_path = state_dir / "answers.json"
    clients_path = state_dir / "trusted-clients.json"
    answers = read_json(answers_path, {"answers": {}, "session": {}})
    clients = read_json(clients_path, {})
    save_lock = threading.RLock()
    pair_state = {"code": None, "expires": 0, "failures": []}
    own_origins = {f"http://127.0.0.1:{port}", f"http://localhost:{port}"}
    origins = DEFAULT_ORIGINS | own_origins
    # Additional local preview origins must be explicitly supplied by the launcher.
    origins.update(x.strip().rstrip("/") for x in os.environ.get("AICE_ALLOWED_ORIGINS", "").split(",") if x.strip())
    app.extensions["aice_runtime"] = runtime
    app.extensions["aice_pair"] = pair_state

    def paired_request():
        token = request.headers.get("X-AICE-Token", "")
        digest = hashlib.sha256(token.encode()).hexdigest()
        with save_lock:
            client = clients.get(digest)
        return bool(token and client and client["origin"] == (
            request.headers.get("Origin") or f"http://127.0.0.1:{port}"))

    @app.before_request
    def access():
        host = request.host.lower()
        if host not in {f"127.0.0.1:{port}", f"localhost:{port}"}:
            return jsonify(error="로컬 실행부 주소가 올바르지 않습니다."), 403
        origin = request.headers.get("Origin")
        if origin and origin not in origins:
            return jsonify(error="허용되지 않은 화면의 요청입니다."), 403
        if request.method == "OPTIONS":
            return Response(status=204)
        if request.path == "/api/exam":
            request.max_content_length = 8_000_000
        if request.method == "POST" and request.mimetype != "application/json":
            return jsonify(error="JSON 형식의 요청만 허용합니다."), 415
        if request.path in ("/", "/aice/", "/aice/index.html", "/aice/app.js", "/aice/style.css", "/aice/function-reference.json", "/aice/prompt-revisions.json"):
            return None
        if request.path == "/pair":
            if origin and origin not in own_origins:
                return jsonify(error="연결 확인 창을 직접 열어 주세요."), 403
            return None
        if request.path in ("/api/health", "/api/pair"):
            return None
        if not paired_request():
            return jsonify(error="이 브라우저와 실행 환경을 먼저 연결해 주세요.", code="pair_required"), 401

    @app.after_request
    def headers(response):
        origin = request.headers.get("Origin")
        if origin in origins:
            response.headers["Access-Control-Allow-Origin"] = origin
            response.headers["Vary"] = "Origin"
            response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
            response.headers["Access-Control-Allow-Headers"] = "Content-Type, X-AICE-Token"
            response.headers["Access-Control-Allow-Private-Network"] = "true"
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Content-Security-Policy"] = "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"
        if request.path.startswith("/aice/"):
            response.headers["Content-Security-Policy"] = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-src 'self' blob:; base-uri 'none'; frame-ancestors 'none'"
        return response

    @app.errorhandler(Exception)
    def errors(exc):
        if isinstance(exc, HTTPException):
            return jsonify(error=exc.description), exc.code
        if isinstance(exc, BusyError):
            return jsonify(error=str(exc)), 409
        if isinstance(exc, (ValueError, KeyError, TypeError)):
            return jsonify(error=str(exc)), 400
        logging.exception("AICE request failed")
        return jsonify(error="실행 환경에서 오류가 발생했습니다. 실행부 로그를 확인하거나 다시 시작하세요."), 500

    @app.get("/api/health")
    def health():
        # A person opening the diagnostic URL should see the next step, not JSON.
        # fetch() and launch scripts still receive the machine-readable response.
        if request.accept_mimetypes["text/html"] > request.accept_mimetypes["application/json"]:
            return redirect("/pair", code=302)
        return jsonify(app="railnote-aice", version=VERSION, ready=True,
                       questions=len(catalog["questions"]), platform="windows", paired=paired_request())

    @app.get("/pair")
    def pairing_page():
        with save_lock:
            pair_state["code"] = f"{secrets.randbelow(1000000):06d}"
            pair_state["expires"] = time.time() + 600
            code = pair_state["code"]
        local_screen = f"http://127.0.0.1:{port}/aice/"
        destination = request.args.get("next", local_screen)
        allowed_destinations = {local_screen}
        if destination not in allowed_destinations:
            destination = local_screen
        destination = html.escape(destination, quote=True)
        return Response(f'''<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>레일노트 AICE · 실행 환경 켜짐</title><style>body{{font-family:system-ui,sans-serif;background:#edf3f8;color:#153047;padding:5vh 20px}}main{{max-width:580px;margin:auto;background:white;padding:32px;border-radius:20px;box-shadow:0 18px 60px #18384c18}}h1{{font-size:26px}}p,li{{line-height:1.8}}ol{{padding-left:24px}}.status{{color:#007d78;font-weight:700}}.code{{font:700 40px monospace;letter-spacing:8px;color:#007d78;background:#eef9f6;padding:20px;text-align:center;border-radius:12px;user-select:all}}.button{{display:block;background:#007d78;color:white;padding:16px;text-align:center;border-radius:10px;text-decoration:none;font-weight:700}}small{{display:block;line-height:1.7;color:#536879}}a{{color:#007d78}}@media(max-width:420px){{main{{padding:22px}}.code{{letter-spacing:5px;font-size:34px}}}}</style>
<main><p class="status">● 이 PC의 실행 환경이 켜져 있습니다 · v{VERSION}</p><h1>이제 브라우저를 연결하세요.</h1>
<p>실행 터미널을 열어 둔 채 연습실에 연결하세요.</p>
<ol><li>아래 버튼으로 레일노트 AICE 연습실을 엽니다.</li><li>브라우저가 로컬 네트워크 또는 이 기기 연결 권한을 물으면 허용합니다.</li><li>처음 연결하는 브라우저에서는 아래 번호를 연습실에 입력하고 <strong>연결</strong>을 누릅니다. 이미 연결되어 있으면 바로 연습을 시작합니다.</li></ol>
<p><strong>이 브라우저에 입력할 6자리 연결번호</strong></p><div class="code">{code}</div><p>번호는 10분 동안 한 번 사용할 수 있습니다. 만료되면 이 페이지를 새로고침하세요.</p>
<p><a class="button" href="{destination}" target="_blank" rel="noopener noreferrer">레일노트 AICE 연습실 열기 ↗</a></p>
<small>실행 터미널에서 Ctrl+C를 누르면 종료합니다. 학습 기록은 이 PC에 저장됩니다.</small></main></html>''', mimetype="text/html")

    @app.post("/api/pair")
    def pair():
        body = request.get_json() or {}
        supplied = str(body.get("code", "")).strip()
        with save_lock:
            now = time.time()
            pair_state["failures"] = [t for t in pair_state["failures"] if now-t < 60]
            if len(pair_state["failures"]) >= 8:
                return jsonify(error="연결번호 입력을 여러 번 실패했습니다. 1분 뒤 다시 시도하세요."), 429
            expected = pair_state["code"] or ""
            if not expected or now > pair_state["expires"] or not hmac.compare_digest(supplied, expected):
                pair_state["failures"].append(now)
                return jsonify(error="연결번호가 올바르지 않거나 만료되었습니다. 연결 확인 창을 다시 여세요."), 400
            token = secrets.token_urlsafe(32)
            digest = hashlib.sha256(token.encode()).hexdigest()
            clients[digest] = {"origin": request.headers.get("Origin") or f"http://127.0.0.1:{port}", "created": now}
            pair_state["code"] = None
            write_json(clients_path, clients)
        return jsonify(token=token, version=VERSION)

    @app.get("/api/catalog")
    def get_catalog():
        public = {k: v for k, v in catalog.items() if k != "questions"}
        private_fields = {"reference_code", "original_code", "preparation_code", "setup_steps"}
        public["questions"] = [{k: v for k, v in q.items() if k not in private_fields} for q in catalog["questions"]]
        public["examGrading"] = 1
        public["examScoring"] = 2
        public["runtime"] = {"label": "로컬 연습 환경 · 시험 환경과 버전이 다를 수 있습니다.",
                             "versions": {n: package_version(n) for n in ("pandas", "numpy", "scikit-learn", "tensorflow", "keras")}}
        return jsonify(public)

    @app.get("/api/question/<qid>")
    def get_question(qid):
        question = runtime.questions[qid]
        annotated, guide = explain_reference(question["reference_code"])
        return jsonify({**question, "annotated_reference_code": annotated, "function_guide": guide})

    @app.get("/api/state")
    def get_state():
        with save_lock:
            return jsonify(answers)

    @app.post("/api/state")
    def save_state():
        body = request.get_json() or {}
        with save_lock:
            for qid, value in body.get("answers", {}).items():
                if qid not in runtime.questions or not isinstance(value, dict):
                    continue
                allowed = {k: v for k, v in value.items() if k in ("code", "status", "note", "bookmark", "updatedAt", "hintUsed")}
                if len(str(allowed.get("code", ""))) > 150000 or len(str(allowed.get("note", ""))) > 20000:
                    raise ValueError("답안 또는 메모가 너무 깁니다.")
                answers["answers"].setdefault(qid, {}).update(allowed)
            if "session" in body:
                session = body["session"]
                if not isinstance(session, dict):
                    raise ValueError("연습 세트 형식이 올바르지 않습니다.")
                answers["session"] = session
            write_json(answers_path, answers)
        return jsonify(ok=True)

    @app.post("/api/prepare")
    def prepare():
        body = request.get_json() or {}
        mode = body.get("mode", "practice")
        job = runtime.prepare(body["session_id"], body["question_id"], mode,
                              restart_exam=mode == "exam" and body.get("reset") is True)
        return jsonify(job_id=job.id, kind=job.kind)

    @app.post("/api/run")
    def run():
        body = request.get_json() or {}
        job = runtime.run(body["session_id"], body["question_id"], body["code"], body.get("mode", "practice"))
        return jsonify(job_id=job.id)

    @app.get("/api/jobs/<ident>")
    def job(ident):
        active = runtime.jobs.get(ident)
        if active is None:
            return jsonify(error="이전 실행을 찾을 수 없습니다. 실행 환경이 다시 시작되었을 수 있습니다."), 404
        return jsonify(active.read(int(request.args.get("after", 0))))

    @app.post("/api/interrupt")
    def interrupt():
        return jsonify(runtime.interrupt(request.get_json()["session_id"]))

    @app.post("/api/replay")
    def replay():
        body = request.get_json() or {}
        with save_lock:
            saved = json.loads(json.dumps(answers["answers"]))
        job = runtime.replay(body["session_id"], body["question_id"], saved)
        return jsonify(job_id=job.id)

    @app.get("/api/variables")
    def variables():
        return jsonify(runtime.variables(request.args["session_id"]))

    @app.get("/")
    def home():
        return redirect("/aice/")

    @app.get("/aice/")
    def screen():
        return send_from_directory(SOURCE / "static", "index.html")

    @app.get("/aice/<name>")
    def assets(name):
        if name not in {"index.html", "app.js", "style.css", "function-reference.json", "prompt-revisions.json"}:
            return jsonify(error="Not found"), 404
        return send_from_directory(SOURCE / "static", name)

    return app


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8766)
    parser.add_argument("--state-dir")
    args = parser.parse_args()
    app = create_app(args.state_dir, args.port)
    print(f"Railnote AICE {VERSION} http://127.0.0.1:{args.port}", flush=True)
    app.run(host="127.0.0.1", port=args.port, threaded=True, debug=False, use_reloader=False)
