# AgentDb service image

Build the shared Node 22 production image from the repository root:

```text
docker build -f infra/service/Dockerfile -t agentdb .
```

The image has one `agentdb` entrypoint. Run `api` and `coordinator` as
long-lived services, and run `migrate` and `verify` as one-shot jobs:

```text
docker run --rm agentdb api
docker run --rm agentdb coordinator
docker run --rm agentdb migrate
docker run --rm agentdb verify
```

Each command accepts `--version` without requiring database credentials, for
example `docker run --rm agentdb api --version`.
