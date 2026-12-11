# Message load tests on the pilot

How to run the throughput measurements on the pilot VM from a PC, one change at a time.
Pilot-only: the SSH key is on the operator's PC. Nothing here changes a firewall or a
billable resource, and every test restores the production configuration.

Placeholders: `<key>` and `<known_hosts>` are the pilot's SSH key and known_hosts file,
`<pilot>` is `root@178.104.137.202`, `<pg>` is the PostgreSQL container, `<repo>` is a
checkout of agent-db main (`pnpm install && pnpm build`, Node 24). Run the commands in a
POSIX shell (Git Bash or WSL on Windows). Keep tokens and admin URLs out of the repository
and out of the shell history; delete the tokens file afterwards.

```sh
SSH='ssh -i <key> -o UserKnownHostsFile=<known_hosts> <pilot>'
```

## 0. Before every test

```sh
$SSH 'cd /root/loadtest && ls; docker ps --format "{{.Names}} {{.Status}}"; uptime; df -h / | tail -1'
$SSH "docker exec <pg> psql -U postgres -Atc \"select name,setting from pg_settings where name in ('shared_buffers','jit','wal_compression','commit_delay','commit_siblings','synchronous_commit','autovacuum')\""
```

Write the output down: it is the production configuration to compare against afterwards.

## 1. Confirm migration 340 (admission cost)

After the deploy of agent-db main (`161ad095` or later):

```sh
$SSH "docker exec <pg> psql -U postgres -d agentdb -Atc \"select max(sequence) from core.schema_migrations\""   # expect 340
$SSH 'cd /root/loadtest && ./run-348.sh'        # 4 callers: compare with 281-284 msg/s, 5.7 ms PG CPU per message
$SSH 'cd /root/loadtest && ./run-batch2.sh'
```

Profile the admission (needs `perf`; stop when the run ends):

```sh
$SSH 'cd /root/loadtest && (setsid nohup ./run-348.sh > run-348.out 2>&1 &) ; sleep 20; perf record -g -F 499 -a -o /root/perf-admit.data -- sleep 10; perf report -i /root/perf-admit.data --no-children --sort symbol --stdio 2>/dev/null | head -60'
$SSH "docker exec <pg> psql -U postgres -d agentdb -c \"select calls, round(mean_exec_time::numeric,2) mean_ms, left(query,80) from pg_stat_statements order by total_exec_time desc limit 15\""
```

If `pg_stat_statements` is in another schema, qualify it (find it with
`select extnamespace::regnamespace from pg_extension where extname='pg_stat_statements'`).

Expected on the pilot: `admit_message_batch` well below 16 ms per call, and no
`rfc8785_jsonb` rows (it was 8.7 calls per message; it is 0 on the local stack).

## 2. PostgreSQL tuning, one candidate at a time

`tune.mjs` records the current value of each setting (and whether `postgresql.auto.conf`
set it) before changing it, writes that record to a state file first, and puts it back
after the measurement, also when the measurement fails. `revert <candidate>` works after a
crash. `synchronous_commit`, `fsync` and `full_page_writes` are refused.

Open a port forward for the administrative connection (no firewall change):

```sh
ssh -i <key> -o UserKnownHostsFile=<known_hosts> -N -L 55432:127.0.0.1:5432 <pilot> &
export PGADMIN_URL='postgres://<admin>:<password>@127.0.0.1:55432/agentdb'   # do not echo it
```

If PostgreSQL does not listen on 127.0.0.1:5432 on the box, forward to the container's
address instead.

Measure the candidates with the existing pilot script as the measurement command, with
the unchanged configuration between all of them (sweep):

```sh
cd <repo>
node scripts/message-load/pg-tuning/tune.mjs list
node scripts/message-load/pg-tuning/tune.mjs sweep jit-off,wal-compression,group-commit,pgboss-autovacuum \
  --admin-url "$PGADMIN_URL" --state tuning-state.json \
  -- $SSH 'cd /root/loadtest && ./run-348.sh'
```

`shared_buffers` needs a restart of the PostgreSQL container, so run it alone and in a
window the operator accepts (the message host reconnects; check it afterwards):

```sh
node scripts/message-load/pg-tuning/tune.mjs run shared-buffers --set shared_buffers=<about 25% of RAM> \
  --restart-cmd "$SSH docker restart <pg>" --admin-url "$PGADMIN_URL" --state tuning-state.json \
  -- $SSH 'cd /root/loadtest && ./run-348.sh'
```

Afterwards, compare the settings with step 0 and `rm tuning-state.json` only once they
match. Decide each candidate on PostgreSQL CPU per message and msg/s against the
neighbouring baselines, not against one number.

## 3. Gateway request logging

cogit-core PR #247 adds `"requestLog": "problems"` to the gateway config. After it is
merged and deployed, set it in the gateway's config file (keep a copy of the original),
restart the gateway, run `run-348.sh`, compare the gateway cores per message with the run
on `"all"`, and restore the config:

```sh
$SSH 'cp /etc/cogit-messaging/gateway.json /root/gateway.json.orig'   # path: wherever the gateway reads its config
# edit "requestLog": "problems", restart the gateway, run, then:
$SSH 'cp /root/gateway.json.orig /etc/cogit-messaging/gateway.json && systemctl restart cogit-messaging'
```

## 4. Off-box, fixed arrival rate, 50+ callers, through TLS

Run from a machine that is not the pilot (the PC, or another VM), so the load generator
does not take CPU from the box. It needs `tokens.json` with at least 50 callers (the same
way `/root/loadtest` makes its callers and their grants; they must hold send and read
grants for the test recipient) and the CA file of the proxy certificate if it is not a
public CA.

```sh
cd <repo>
node scripts/message-load/run.mjs \
  --base https://<pilot host name>:443 --ca <proxy-ca.pem> \
  --tokens tokens.json --recipient <test recipient> --operation <op> --input '<json>' \
  --admin-url "$PGADMIN_URL" --db-deliveries --min-callers 50 \
  --pg-cpu docker:<pg> --pg-cpu-ssh "[\"ssh\",\"-i\",\"<key>\",\"-o\",\"UserKnownHostsFile=<known_hosts>\",\"<pilot>\"]" \
  --rate 150,200,250,300,350 --step-ms 60000 --warmup-ms 10000 \
  --out results/offbox-$(date +%F)
```

The highest rate with no `dropped`, no non-2xx and a flat end-to-end p95 is the sustainable
rate. Read the host and gateway CPU on the box in another terminal
(`$SSH 'pidstat -u -p <host pid>,<gateway pid> 10 6'`).

## 5. Soak

```sh
node scripts/message-load/run.mjs <the same options as step 4, without --rate> \
  --rate <80% of the sustainable rate> --soak-ms 14400000 --interval-ms 300000 --warmup-ms 10000 \
  --out results/soak-$(date +%F)
```

Run it with `setsid nohup ... > soak.log 2>&1 &` so it survives the terminal. Each of the
48 intervals is appended to `results/soak-*/soak.jsonl`; look for a falling delivered/s, a
rising p95 or PostgreSQL CPU per message, `dropped`, and non-2xx. On the box watch
`pgboss.job` bloat, `core.message_outbound` size and disk. A soak of several hours is
the same command with a larger `--soak-ms`.

## 6. After every test

Compare `pg_settings` with the step 0 output, confirm the gateway config equals the
saved copy, and delete `tokens.json`.
