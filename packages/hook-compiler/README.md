# `@agentdb/hook-compiler`

Compiles a declarative `HookSpec` into a self-contained, stdlib-only Python
hook gate (`python -I -S`) with embedded SHA-256 integrity self-verification
and native host adapters (`--codex`, `--claude`, `--agy`, `--pi`).

## Security Scope and Guardrail Boundary

The compiled hook gate's static shell command scanner is a **defense-in-depth
guardrail** designed to catch accidental policy violations and common command
bypasses (such as directory-level writes, flag-attached paths, archive/VCS
writes, wrapper commands, alternate IP encodings, and unresolvable network
invocations).

Static shell parsing is **not** a substitute for OS, container, or network
sandboxing against adversarial or arbitrary shell obfuscation — including
backslash-escaped command names (`c\url`), command substitution (`$(echo ...)`),
dynamic `eval`, or runtime shell variable indirection. Enforce hard isolation
boundaries at the OS/container and network egress layers whenever executing
untrusted or adversarial code.

For release-level security notes and deferred core migration items, see
[`docs/normative-index.md#release-security`](../../docs/normative-index.md#release-security).
