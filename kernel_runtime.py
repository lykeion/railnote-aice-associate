"""Local Jupyter execution for Railnote. Each active exercise owns its kernel.

This is a trusted local coding tool, not an operating-system security sandbox.
Only the paired Railnote client can submit code. Originals are never the working cwd.
"""
from __future__ import annotations

import atexit
import json
import os
import queue
import re
import shutil
import sys
import threading
import time
import uuid
from pathlib import Path

from jupyter_client import KernelManager

ANSI = re.compile(r"\x1b\[[0-?]*[ -/]*[@-~]")


class BusyError(Exception):
    pass


class ExecutionError(Exception):
    pass


class Job:
    def __init__(self, session_id, question_id=None, kind=None, mode=None):
        self.id = uuid.uuid4().hex
        self.session_id = session_id
        self.question_id, self.kind, self.mode = question_id, kind, mode
        self.status = "running"
        self.events = []
        self.error = None
        self.cancelled = False
        self.lock = threading.Lock()
        self.created = time.time()
        self.bytes = 0

    def add(self, kind, **values):
        with self.lock:
            if self.bytes > 6_000_000 and kind not in ("error", "status"):
                return
            event = {"type": kind, **values}
            self.bytes += len(json.dumps(event))
            self.events.append(event)

    def read(self, after=0):
        with self.lock:
            return {"job_id": self.id, "status": self.status,
                    "events": self.events[max(0, after):], "cursor": len(self.events),
                    "error": self.error}


class Session:
    def __init__(self, ident):
        self.id = ident
        self.lock = threading.Lock()
        self.km = None
        self.client = None
        self.mode = None
        self.question_id = None
        self.round = None
        self.ready = False
        self.work = None
        self.variables = []
        self.active_job = None
        self.used = time.time()

    def close(self):
        self.ready = False
        if self.client:
            self.client.stop_channels()
            self.client = None
        if self.km:
            try:
                self.km.shutdown_kernel(now=True)
            except Exception:
                pass
            self.km = None


class Runtime:
    def __init__(self, source: Path, state: Path, catalog):
        self.source, self.state, self.catalog = source, state, catalog
        self.questions = {q["id"]: q for q in catalog["questions"]}
        self.sessions = {}
        self.jobs = {}
        self.lock = threading.RLock()
        (state / "runs").mkdir(parents=True, exist_ok=True)
        (state / "kernels").mkdir(exist_ok=True)
        for name in ("ipython", "jupyter", "matplotlib"):
            (state / name).mkdir(exist_ok=True)
        os.environ["IPYTHONDIR"] = str(state / "ipython")
        os.environ["JUPYTER_CONFIG_DIR"] = str(state / "jupyter")
        os.environ["JUPYTER_RUNTIME_DIR"] = str(state / "kernels")
        atexit.register(self.close)

    def session(self, ident):
        if not isinstance(ident, str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,100}", ident):
            raise ValueError("올바른 연습 세션이 아닙니다. 화면을 새로고침하세요.")
        with self.lock:
            if ident not in self.sessions:
                idle = [s for s in self.sessions.values() if not s.lock.locked()]
                if len(self.sessions) >= 4:
                    if not idle:
                        raise BusyError("실행 중인 다른 연습을 먼저 종료해 주세요.")
                    old = min(idle, key=lambda s: s.used)
                    old.close()
                    del self.sessions[old.id]
                self.sessions[ident] = Session(ident)
            session = self.sessions[ident]
            session.used = time.time()
            return session

    def start_job(self, ident, work, question_id=None, kind=None, mode=None):
        session = self.session(ident)
        if not session.lock.acquire(blocking=False):
            raise BusyError("현재 코드나 데이터 준비가 실행 중입니다. 완료하거나 중지한 뒤 시도하세요.")
        job = Job(ident, question_id, kind, mode)
        with self.lock:
            self.jobs[job.id] = job
            # Retain completed jobs only as long as needed for polling.
            completed = [j for j in self.jobs.values() if j.status != "running"]
            for stale in sorted(completed, key=lambda j: j.created)[:-100]:
                self.jobs.pop(stale.id, None)
        session.active_job = job

        def run():
            try:
                work(session, job)
                job.status = "interrupted" if job.cancelled else "done"
            except Exception as exc:
                job.error = str(exc)
                job.status = "interrupted" if job.cancelled else "error"
                job.add("error", text=str(exc))
            finally:
                session.active_job = None
                session.used = time.time()
                session.lock.release()

        threading.Thread(target=run, daemon=True).start()
        return job

    def boot(self, session, question, job):
        session.close()
        run_id = uuid.uuid4().hex[:12]
        session.work = self.state / "runs" / session.id / run_id
        session.work.mkdir(parents=True, exist_ok=True)
        data_dir = self.source / "data" / str(question["round"])
        for name in question["files"]:
            if isinstance(name, dict):
                name = name["name"]
            shutil.copy2(data_dir / Path(name).name, session.work / Path(name).name)
        # Pass only runtime essentials. Parent-process API keys and custom Python
        # import paths must not be inherited by learner code.
        allowed_env = {"SYSTEMROOT", "WINDIR", "PATH", "PATHEXT", "COMSPEC", "TEMP", "TMP",
                       "USERPROFILE", "APPDATA", "LOCALAPPDATA", "PROGRAMDATA", "PROGRAMFILES",
                       "PROGRAMFILES(X86)", "COMMONPROGRAMFILES", "SYSTEMDRIVE", "HOMEDRIVE",
                       "HOMEPATH", "LANG", "LC_ALL", "NUMBER_OF_PROCESSORS"}
        env = {key: value for key, value in os.environ.items() if key.upper() in allowed_env}
        env.update({"MPLBACKEND": "module://matplotlib_inline.backend_inline",
                    "MPLCONFIGDIR": str(self.state / "matplotlib"),
                    "TF_CPP_MIN_LOG_LEVEL": "2", "TF_NUM_INTRAOP_THREADS": "2",
                    "TF_NUM_INTEROP_THREADS": "2", "OMP_NUM_THREADS": "2",
                    "PYTHONUTF8": "1", "PYTHONIOENCODING": "utf-8"})
        session.km = KernelManager(connection_file=str(self.state / "kernels" / f"{session.id}.json"))
        session.km.kernel_spec.argv = [sys.executable, "-I", "-m", "ipykernel_launcher", "-f", "{connection_file}"]
        session.km.start_kernel(cwd=str(session.work), env=env)
        session.client = session.km.blocking_client()
        session.client.start_channels()
        session.client.wait_for_ready(timeout=60)
        self.execute(session, "%matplotlib inline\nimport matplotlib as _aice_mpl\n_aice_mpl.rcParams['font.family'] = 'Malgun Gothic'\n_aice_mpl.rcParams['axes.unicode_minus'] = False", job, quiet=True)
        session.variables = []
        session.round = question["round"]

    def execute(self, session, code, job, quiet=False, timeout=900):
        if job.cancelled:
            raise ExecutionError("실행을 중지했습니다.")
        msg_id = session.client.execute(code, store_history=not quiet, allow_stdin=False, stop_on_error=True)
        deadline = time.monotonic() + timeout
        error = None
        while time.monotonic() < deadline:
            try:
                msg = session.client.get_iopub_msg(timeout=1)
            except queue.Empty:
                if not session.km.is_alive():
                    session.ready = False
                    raise ExecutionError("Python 실행부가 종료되었습니다. 초기화 후 다시 실행하세요.")
                continue
            if msg.get("parent_header", {}).get("msg_id") != msg_id:
                continue
            kind, content = msg["header"]["msg_type"], msg["content"]
            if kind == "status" and content.get("execution_state") == "idle":
                if error:
                    raise ExecutionError(error)
                return
            if kind == "error":
                error = ANSI.sub("", "\n".join(content.get("traceback", []))) or content.get("evalue", "실행 오류")
            elif kind == "stream" and not quiet:
                job.add("stream", text=ANSI.sub("", content.get("text", ""))[:50000])
            elif kind in ("display_data", "execute_result") and not quiet:
                data = content.get("data", {})
                event = {}
                if "image/png" in data:
                    event["image"] = "data:image/png;base64," + data["image/png"]
                elif "text/html" in data:
                    event["html"] = data["text/html"]
                elif "text/plain" in data:
                    event["text"] = data["text/plain"][:50000]
                if event:
                    job.add("display", **event)
            elif kind == "clear_output" and not quiet:
                job.add("clear")
        session.km.interrupt_kernel()
        session.ready = False
        raise ExecutionError("15분 실행 제한에 도달했습니다. 초기화 후 더 작은 작업으로 실행하세요.")

    def inspect_variables(self, session, job):
        code = '''
import json as _aice_json, types as _aice_types
_aice_summary = []
for _aice_name, _aice_val in list(get_ipython().user_ns.items()):
    if _aice_name.startswith('_') or _aice_name in ('In','Out','get_ipython','exit','quit','open') or isinstance(_aice_val, (_aice_types.ModuleType, _aice_types.FunctionType, _aice_types.BuiltinFunctionType, type)):
        continue
    try:
        _aice_shape = str(_aice_val.shape) if hasattr(_aice_val, 'shape') else ''
        _aice_preview = repr(_aice_val)[:260] if not _aice_shape else ''
        _aice_summary.append({'name':_aice_name,'type':type(_aice_val).__name__,'shape':_aice_shape,'preview':_aice_preview})
    except Exception:
        pass
print('__AICE_VARIABLES__' + _aice_json.dumps(_aice_summary, ensure_ascii=False))
'''
        capture = Job(session.id)
        self.execute(session, code, capture, timeout=30)
        for event in capture.events:
            text = event.get("text", "")
            if "__AICE_VARIABLES__" in text:
                session.variables = json.loads(text.split("__AICE_VARIABLES__", 1)[1].strip())

    def prepare(self, ident, question_id, mode="practice", *, restart_exam=False):
        question = self.questions[question_id]
        if mode not in ("practice", "exam"):
            raise ValueError("지원하지 않는 연습 방식입니다.")
        # A page reload can reattach to its own running job instead of losing the
        # stop button while the server continues a long training operation.
        existing = self.session(ident).active_job
        if not restart_exam and existing and existing.status == "running" and existing.question_id == question_id and existing.mode == mode:
            return existing

        def work(session, job):
            reuse = session.ready and session.km and session.km.is_alive() and session.mode == mode and not restart_exam
            if reuse and ((mode == "exam" and session.round == question["round"]) or session.question_id == question_id):
                session.question_id = question_id
                job.add("status", text="현재 실행 상태를 이어서 사용합니다.")
                return
            session.ready = False
            job.add("status", text="이 문항의 원본 데이터 복사본과 Python 실행 환경을 준비합니다.")
            self.boot(session, question, job)
            session.mode, session.question_id = mode, question_id
            if mode == "practice":
                steps = question.get("setup_steps")
                if steps is None:
                    steps = [{"id": qid, "code": self.questions[qid].get("preparation_code", self.questions[qid]["reference_code"])} for qid in question.get("setup_ids", [])]
                for i, step in enumerate(steps):
                    job.add("status", text=f"선행 데이터 준비 {i+1}/{len(steps)} · {step['id']}")
                    self.execute(session, step["code"], job, quiet=True)
                job.add("status", text="시작 상태가 준비되었습니다. 현재 문제의 코드를 작성하세요.")
            else:
                job.add("status", text="회차 모의는 선행 정답을 자동 실행하지 않습니다. 자신의 코드를 순서대로 실행하세요.")
                if question["number"] > 1:
                    job.add("status", text="새 실행 환경입니다. 이전에 저장한 답안을 이어서 쓰려면 '앞선 내 코드 다시 실행'을 눌러 변수를 복원하세요.")
            self.inspect_variables(session, job)
            session.ready = True

        return self.start_job(ident, work, question_id, "prepare", mode)

    def run(self, ident, question_id, code, mode):
        if not isinstance(code, str) or len(code) > 150000 or not code.strip():
            raise ValueError("실행할 코드를 입력하세요. 코드는 150,000자까지 사용할 수 있습니다.")
        session = self.session(ident)
        if not session.ready or session.question_id != question_id or session.mode != mode:
            raise ValueError("선택한 문항의 데이터 준비를 먼저 완료하세요.")

        def work(session, job):
            self.execute(session, code, job)
            self.inspect_variables(session, job)

        return self.start_job(ident, work, question_id, "run", mode)

    def interrupt(self, ident):
        session = self.session(ident)
        if session.active_job:
            session.active_job.cancelled = True
        if session.km:
            session.km.interrupt_kernel()
        return {"ok": True}

    def replay(self, ident, question_id, answers):
        """Explicitly replay saved learner code; never substitute reference answers."""
        session = self.session(ident)
        target = self.questions[question_id]
        if session.mode != "exam" or session.question_id != question_id or not session.ready:
            raise ValueError("회차 모의의 데이터 준비를 먼저 완료하세요.")
        previous = sorted((q for q in self.questions.values() if q["round"] == target["round"] and q["number"] < target["number"]), key=lambda q: q["number"])
        steps = [(q["id"], answers.get(q["id"], {}).get("code", "")) for q in previous]
        steps = [(qid, code) for qid, code in steps if code.strip()]
        if not steps:
            raise ValueError("이 회차에 저장된 앞선 답안이 없습니다. 첫 문항부터 코드를 작성해 주세요.")

        def work(session, job):
            self.boot(session, target, job)
            session.mode, session.question_id = "exam", question_id
            for qid, code in steps:
                job.add("status", text=f"저장된 내 답안 {qid} 실행 중")
                self.execute(session, code, job, quiet=True)
            self.inspect_variables(session, job)
            session.ready = True
            job.add("status", text="저장된 선행 답안을 실행했습니다. 현재 문항을 이어서 풀 수 있습니다.")

        return self.start_job(ident, work, question_id, "replay", "exam")

    def variables(self, ident):
        session = self.session(ident)
        files = sorted(p.name for p in session.work.iterdir() if p.is_file()) if session.work else []
        return {"ready": session.ready, "question_id": session.question_id,
                "variables": session.variables, "files": files}

    def close(self):
        for session in list(self.sessions.values()):
            session.close()
