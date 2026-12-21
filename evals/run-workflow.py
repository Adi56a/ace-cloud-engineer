"""Runs the `run:` steps of a generated GitHub Actions workflow exactly as written.

Used by the real-AWS E2E test to prove that the `ace-deploy.yml` ACE generates for a user's repo works,
without a second repository. `uses:` steps are skipped: the E2E job has already run the same actions
(checkout, AWS login over OIDC, ECR login, OpenTofu setup). Expressions are filled from --var values,
the environment and the outcome of earlier steps, the way GitHub does it.

usage: python3 evals/run-workflow.py <workflow.yml> <repo-dir> [--var NAME=VALUE ...]
"""

import os
import re
import subprocess
import sys
import tempfile

import yaml


def main() -> int:
    wf_path, repo = sys.argv[1], os.path.abspath(sys.argv[2])
    vars_ = dict(a.split("=", 1) for a in sys.argv[4::2]) if "--var" in sys.argv else {}
    wf = yaml.safe_load(open(wf_path, encoding="utf8"))
    env = dict(os.environ)
    for k, v in (wf.get("env") or {}).items():
        env[k] = re.sub(r"\$\{\{\s*vars\.(\w+)\s*\}\}", lambda m: vars_.get(m.group(1), ""), str(v))
    job = next(iter(wf["jobs"].values()))
    outcomes: dict[str, str] = {}
    failed = False
    github_env = tempfile.NamedTemporaryFile(delete=False).name

    def expr(m: re.Match) -> str:
        e = m.group(1).strip()
        if e.startswith("vars."):
            return vars_.get(e[5:], "")
        if e.startswith("env."):
            return env.get(e[4:], "")
        if e == "job.status":
            return "failure" if failed else "success"
        m2 = re.fullmatch(r"steps\.([\w-]+)\.outcome", e)
        if m2:
            return outcomes.get(m2.group(1), "")
        raise SystemExit(f"unsupported expression: {e}")

    def should_run(cond: str | None) -> bool:
        if not cond:
            return not failed
        c = cond.replace("${{", "").replace("}}", "").strip()
        c = c.replace("always()", "True").replace("failure()", str(failed)).replace("success()", str(not failed))
        c = re.sub(r"steps\.([\w-]+)\.outcome", lambda m: repr(outcomes.get(m.group(1), "")), c)
        c = re.sub(r"env\.(\w+)", lambda m: repr(env.get(m.group(1), "")), c)
        c = re.sub(r"vars\.(\w+)", lambda m: repr(vars_.get(m.group(1), "")), c)
        c = c.replace("&&", " and ").replace("||", " or ").replace("!=", " != ")
        return bool(eval(c, {"__builtins__": {}}, {"True": True, "False": False}))

    if job.get("if") and not should_run(job["if"]):
        print("job condition is false; nothing to run")
        return 1
    for step in job["steps"]:
        name = step.get("name") or step.get("uses")
        if "uses" in step:
            print(f"--- skip (already done by the E2E job): {name}")
            continue
        if not should_run(step.get("if")):
            print(f"--- skip (condition false): {name}")
            if step.get("id"):
                outcomes[step["id"]] = "skipped"
            continue
        script = re.sub(r"\$\{\{(.*?)\}\}", expr, step["run"])
        cwd = os.path.join(repo, step.get("working-directory", "."))
        print(f"--- run: {name}", flush=True)
        open(github_env, "w").close()
        r = subprocess.run([os.environ.get("RUN_WORKFLOW_BASH", "bash"), "-eo", "pipefail", "-c", script], cwd=cwd, env={**env, "GITHUB_ENV": github_env})
        for line in open(github_env, encoding="utf8"):
            if "=" in line:
                k, v = line.rstrip("\n").split("=", 1)
                env[k] = v
        outcome = "success" if r.returncode == 0 else "failure"
        if step.get("id"):
            outcomes[step["id"]] = outcome
        if outcome == "failure":
            print(f"::error::generated workflow step failed: {name}")
            failed = True
    # Hand results back to the E2E job (image tag for teardown, URL).
    with open(os.environ["GITHUB_ENV"], "a", encoding="utf8") as f:
        for k in ("IMAGE", "URL", "PREVIOUS_IMAGE", "RELEASE", "PREVIOUS_RELEASE", "SITE_BUCKET", "DIST_ID"):
            if env.get(k):
                f.write(f"GEN_{k}={env[k]}\n")
    print("generated workflow result:", "failure" if failed else "success")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
