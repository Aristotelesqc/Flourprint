# CLI protocol and recovery

Initially verified on 2026-10-11 and re-verified with Antigravity CLI **1.5.3** on 2026-11-07.
Recheck `agy --help` and `agy models` when flags or models differ; this is not a frozen vendor API.

## Invocation

- Launch from the intended checkout. `--project` selects an AGY project identity, not a filesystem
  path; omit it unless an actual project ID/name has been established. Do not invent one.
- `--mode plan` is the review/default mode. Use `accept-edits` only for an assigned implementation
  with permitted paths and working permissions. `--sandbox` restricts terminal execution; it is
  not an assertion that all reads/writes are allowed or that the checkout is read-only.
- Optional session flags forwarded by `run_agy.py` when supplied: `--effort`
  (`low|medium|high|xhigh|max`, session-only without changing saved defaults), repeatable
  `--add-dir <dir>` (grants workspace file reads in additional approved directories without
  disabling permission checks), and `--json-schema <json|file>` (enforces a JSON object schema on
  the final `result` in `stream-json`). `run_agy.py` intentionally does not forward `--settings`;
  session-only permission overrides stay explicit in
  [permissions-and-browser.md](permissions-and-browser.md).
- The installed CLI warned that `--mode` has no effect with `--disable-slash-commands`. The helper
  therefore does not combine them. Do not copy that combination and describe it as enforced plan
  mode. Because slash and mention expansion stay enabled, never begin the first line of a prompt
  with `/word` (which invokes a slash command or skill rather than a prompt turn), and be aware
  that `@path/to/file` tokens matching existing workspace paths attach those files automatically
  (relevant when pasting source with `@` syntax or running `--snapshot` in a populated directory).
  Treat prompts/corpora as input and inspect the initialization event for actual mode.
- Antigravity discovers `mcp_config.json` only in `~/.gemini/config/mcp_config.json` or inside
  enabled plugins (`plugins/<name>/mcp_config.json`), never in a workspace `.agents/mcp_config.json`.
- Model discovery and `/usage` queries require normal host access to AGY's existing account/session
  storage (and executable directory on Windows). A restricted-sandbox "not found" or "not logged
  in" result may be a filesystem denial. Use the host's approved execution mechanism; do not read
  credentials yourself or conclude the account is logged out.
- Pass an explicit log path in private scratch space. Do not commit local account diagnostics.
- `-p` takes the next token as its prompt, so put it last:
  `agy --model <id> --output-format json -p "<prompt>"`. With `agy -p --model <id> ...`, the
  string `--model` becomes the prompt.
- In Git Bash (MSYS), a leading `/` argument is rewritten into a Windows path, so `agy -p "/usage"`
  becomes an ordinary model turn about a missing file. Use `agy usage`, PowerShell, or
  `MSYS_NO_PATHCONV=1`. The same applies to any slash command passed as an argument.
- `--mode auto` was refused on the owner's account in 1.5.25 ("not available for this account";
  the run continued in the default mode). Read the warning on `stderr` rather than assuming it.

## Terminal execution and the sandbox

Verified on Windows with CLI **1.5.25** on 2026-12-06, print mode, `gemini-4-hydrogen-low`, in a
throwaway workspace that was a subfolder of a checkout. The init event's `permission_mode` gives
the effective `toolPermission`; record it with each run.

| Setting                                                         | Observed                                                                                                                                                          |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `proceed-in-sandbox`, `enableTerminalSandbox: true`             | `run_command` ran without a prompt: `git --version`, `cmd /c echo`, `cargo --version`, `node --version`.                                                          |
| Session-only `--settings` with `toolPermission: request-review` | `permission_mode: request-review` in the init event; a harmless `cmd /c echo` still ran without a prompt. Which commands it holds for review was not established. |
| Writes                                                          | Inside the workspace: allowed. Outside (`..\file`): access denied, exit 1.                                                                                        |
| Reads outside the workspace                                     | Denied, including other files of the same checkout.                                                                                                               |
| Network                                                         | `git ls-remote https://…` failed (`schannel: the revocation status is unknown`).                                                                                  |
| User-profile shims                                              | `pnpm` (a PowerShell shim under `%APPDATA%\npm`) was denied.                                                                                                      |

Every command also printed a harmless PowerShell `InitializeDefaultDrives` warning in its output.
A sandbox denial appears inside the command output and the turn continues; it is not a tool
permission denial. Host or user instructions can still make the model decline a state-changing
command (one `cargo new` request in this test was declined that way); that is a policy stop,
neither a sandbox nor a permission denial.

Consequences for briefs: print mode can run sandboxed commands, but not the repository checks
that need network, files outside the workspace or `pnpm`. The
[headless rule](../SKILL.md#headless-lessons) that the caller runs commands and checks is
unchanged. `--sandbox` and `--settings` are session-only; never edit the global `toolPermission`
to make a run work.

The helper sends one NDJSON user event to stdin, terminated by a newline:

```json
{ "event": "user", "message": { "role": "user", "content": "The full UTF-8 prompt" } }
```

Use `--input-format stream-json --output-format stream-json`. An object with only `type`,
`event: message`, or a string-valued `message` was rejected by this CLI. Sending the prompt as a
command argument also hit Windows' command-length limit. Structured stdin avoids both problems
without shell interpolation of the source text.

Initialization events may carry `conversation_id` at the top level; retain it even if the turn
fails before its final result. Observed final result shape:

```json
{
  "event": "result",
  "result": {
    "status": "SUCCESS",
    "conversation_id": "session-id",
    "response": "Completed answer",
    "duration_seconds": 4,
    "usage": {}
  }
}
```

The helper keeps `events.ndjson`, `stderr.log`, `agy.log`, `input.ndjson`, `run.json` and, only
for an uncut successful final result, `report.md`. Since CLI 1.4.11, `result` carries
`finished_reason` (`"print_timeout"`, `"interrupted"`, `"error"`) whenever a turn ends early with a
partial or failed answer, and omits `finished_reason` on normal completion; since CLI 1.5.0,
`--print-timeout` also exits with code `3` and logs `[agy] print timeout after ...` to `stderr`.
`run_agy.py` records `finishedReason` in `run.json`, classifies exit code `3` or
`finished_reason == "print_timeout"` as `status: "timeout"`, and rejects any early
`finished_reason` even when exit status is `0`. Metadata records the selected model, optional
effort/schema/added directories, checkout HEAD, working-tree status and tracked diff hash
before/after, prompt hash, exit status and conversation ID. These snapshots do not fingerprint
ignored/untracked file contents or prove that no tools were used; inspect actual artifacts.
Success means a completed AGY response, not verified code or a reliable review.

For a supplied corpus in an isolated directory, add `--snapshot`. `--repo` then names the working
directory (it need not be a Git checkout). Metadata records `inputMode: snapshot`, the prompt hash
and null Git state; source revisions must be in the prompt. Tool permissions still come from
the host/AGY configuration, not this flag. The helper does not silently downgrade checkout mode
to snapshot mode after a Git error.

## Model selection

Verified with Antigravity CLI **1.5.12** on 2026-11-22 using `agy --version`, `agy --help`,
`agy models` and `/usage`. Choose an exact ID from the current `agy models` list. Pass `--model`
explicitly on a new run and retain the recorded model when resuming.

- Hydrogen (`gemini-4-hydrogen-high`, `gemini-4-hydrogen-xhigh`, `gemini-4-hydrogen-medium`,
  `gemini-4-hydrogen-low`). Hydrogen High remains the usual implementation model.
- Argon (`gemini-4-argon-high`, `gemini-4-argon-medium`, `gemini-4-argon-low`). Use the
  [specialist assignment guidance](assignment.md#implementation-and-ordinary-review-owner-decision-of-2026-10-28).
- Neon (`gemini-4-neon-high`, `gemini-4-neon-xhigh`, `gemini-4-neon-medium`, `gemini-4-neon-low`).
  The owner authorizes explicit selection for bounded assignments.
- Orchestrator (Neon) (`gemini-pro-orchestrator-neon`) and Orchestrator (Argon)
  (`gemini-pro-orchestrator-g1-pro`). Verify child-agent capability for the chosen execution mode
  before relying on it and follow the [coordination procedure](assignment.md#coordinated-ui-tranche).

Check `/usage` separately. CLI 1.5.12 reported `Gemini Models`, `Claude and GPT models` and the
`Gemini 4 Argon` weekly group. It exposed no Neon-specific group. Verify which allowance applies
before budgeting a Neon or orchestrator run.

## Recovery

Apply the [bounded review/recovery policy](../SKILL.md#bound-review-and-recovery-costs) before
using these exception paths. A final `ERROR` with response text is still failure; at most one
justified tool-free retrieval may recover a missing report. Another failed retrieval ends that
recovery, without relaunching the review cohort.

| Observation                                                            | Next action                                                                                                                                                                                                                                      |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Nonzero exit / authentication or launch error                          | Inspect retained diagnostics; correct the demonstrated cause before retrying.                                                                                                                                                                    |
| Headless tool call denied (not a sandbox denial in command output)     | Stop dependent access. Use the [interactive permission workflow](permissions-and-browser.md) to obtain a scoped grant, or authorized caller-collected snapshots. Do not repeat a denied request in print mode without a permission-state change. |
| Truncated output / no final result                                     | Treat as incomplete even if some text looks like an answer. Retain raw events and use the recorded conversation ID only after inspecting its state.                                                                                              |
| Completed report invents file paths or cannot cite the supplied source | Verify inputs and request a bounded correction with exact source context; do not treat it as an applied implementation.                                                                                                                          |
| Invalid generated diff                                                 | Keep the original answer; request corrected context or integrate reviewed edits explicitly. Preserve attribution and rerun checks.                                                                                                               |
| Timeout                                                                | The helper stops its CLI invocation; the backend turn may still exist. Inspect the owned session before another run. No automatic replay.                                                                                                        |

Resume with `--conversation ID`, never the global most-recent session. Give resumed reviewers the
new HEAD/diff and stale assumptions to discard. Use a fresh session for independent assessment.
No permission bypass or auto-approval switch is part of this skill. Normal, explicitly authorized
MCP registration and scoped interactive tool grants are described in
[permissions-and-browser.md](permissions-and-browser.md); they do not disable permission checks.

## Helper verification

Run `python -m unittest discover -s .agents/skills/agy/scripts -p 'test_*.py'` from the repository
root. These standard-library tests do not call AGY or consume external model usage; CI runs them
with `python3`. An actual protocol smoke test additionally needs a connected AGY installation.
For a sandbox with an unwritable temporary directory, use the host's permitted scratch directory
or normal approved test execution rather than treating filesystem-denied tests as code failures.

## Host discovery

Canonical repo location: `.agents/skills/agy/`. Codex supports repository skills there and explicit
`$agy` / `/skills` invocation ([official OpenAI documentation](https://learn.chatgpt.com/docs/build-skills)).
Other agents can read the same entrypoint via `AGENTS.md`; native invocation/discovery depends on
the host. A thin `.claude/skills/agy/SKILL.md` exposes `/agy` in Claude Code
([official Claude documentation](https://code.claude.com/docs/en/skills)) and links to the same
canonical entrypoint instead of forking its procedure.
