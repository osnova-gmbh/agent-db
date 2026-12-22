# Message load tests on the pilot

The ordered, copy-paste commands for every pilot throughput measurement of thread T119.
Each step names the result files it writes and ends by checking that the production
configuration is back.

- **Where to run it:** from the operator's PC (Git Bash or WSL), in a checkout of agent-db
  main after `pnpm install && pnpm build` (Node 24).
- **Why the PC:** the pilot's SSH key exists only there.
- **What it never does:** change a firewall, the TLS proxy or a billable resource, touch
  `synchronous_commit`, or print a secret.
- **Where results go:** `$RES`, a folder under `.message-load/` (git-ignored). Keep that
  folder and send it back. It never holds a password or a token.

Order: 0 → 1 → 2a → 2b → 3 → 4 → 5 → 6 → 7. Run the steps one at a time, in that order.

## At a glance

| Step | Runs                                                                               | Expected output                                                                                                  | Restore                                                                      | Result files in `$RES`                                                                                                           |
| ---- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| 0    | Record settings, gateway config and box                                            | `agentdb`; migration head `340` or later; three services `active`                                                | none (reference copy taken)                                                  | `00-pg-settings-production.txt`, `00-gateway-config.txt`, `00-box.txt`, `00-migration-head.txt`                                  |
| 1    | Baseline `run-348.sh`, `run-batch2.sh`, top statements, size, `perf`               | msg/s ≥ 281 (before 340: 281–284); `admit_message_batch` well below 16 ms/call; no `rfc8785_jsonb`               | `check_restored 01`: "postgres settings restored", "gateway config restored" | `01-baseline-run348.txt`, `01-baseline-batch2.txt`, `01-pg-stat-statements.txt`, `01-db-size-hit-ratio.txt`, `01-perf-admit.txt` |
| 2a   | `tune.mjs sweep`: jit, wal_compression, group commit, pg-boss autovacuum           | an `applied` and a `reverted` line per candidate, a `== baseline-N` run between them                             | automatic revert; `check_restored 02a`; `tuning-state.json` is `{}`          | `02a-tune-sweep.txt`                                                                                                             |
| 2b   | `shared_buffers` = RAM/4 (restarts PostgreSQL)                                     | `applied shared-buffers`, `reverted shared-buffers`, two `active`; or a refusal if it is set on the command line | automatic revert and restart; `check_restored 02b`                           | `02b-shared-buffers.txt`                                                                                                         |
| 3    | Gateway `requestLog` all/problems ×2                                               | four runs, each with `top` lines for the gateway and journald                                                    | config copied back and gateway restarted; `check_restored 03`                | `03-requestlog-<n>-<mode>.txt`                                                                                                   |
| 4    | Off-box TLS handshake; 4a :443 at 10 and 25/s; 4b tunnel at 150–400/s, 50+ callers | `TLSv1.3`; 4a no non-2xx; 4b a highest clean rate (local: 200/s gateway route)                                   | nothing changed on the box; `check_restored 04a` / `04b`                     | `04-tls-handshake.txt`, `04a-offbox-tls/whole-flow.{md,json}`, `04b-offbox-capacity/whole-flow.{md,json}`, `04b-box-cpu.txt`     |
| 5    | 4 h soak at 80% of the 4b rate                                                     | 48 lines in `soak.jsonl`, flat delivered/s and p95, no `dropped`                                                 | `check_restored 05`                                                          | `05-soak/soak.jsonl`, `05-soak/whole-flow.md`, `05-soak.log`, `05-soak-box.txt`                                                  |
| 6    | Final restore and clean-up                                                         | both "restored" lines, no diff; `tuning-state.json` `{}`                                                         | this is the restore                                                          | `06-pg-settings-after.txt`                                                                                                       |
| 7    | Batching decision data from the production gateway log (read-only)                 | JSON with per-caller in-flight and batch-size figures                                                            | none (reads only)                                                            | `07-caller-inflight-production.json`, `07-caller-inflight-4b.json`                                                               |

If a step breaks off: for step 2 use the recovery block at the end of step 2. For step 3,
copy `/root/gateway.json.production` back (the last command of step 3). Then run
`check_restored <step>`.

## Set once per terminal

Export `PILOT_SSH_KEY`, `PILOT_KNOWN_HOSTS` and `PILOT_TARGET` (`user@host`) in your
shell first, from your private configuration; the repository never holds them. Everything
after this block is copy-paste, except the values step 4 reads from the box.

```sh
KEY="${PILOT_SSH_KEY:?set PILOT_SSH_KEY to the pilot ssh key file}"
KH="${PILOT_KNOWN_HOSTS:?set PILOT_KNOWN_HOSTS to the pilot known_hosts file}"
PILOT="${PILOT_TARGET:?set PILOT_TARGET to user@host of the pilot}"
SSH="ssh -i $KEY -o UserKnownHostsFile=$KH -o StrictHostKeyChecking=yes $PILOT"
RES=.message-load/pilot-$(date +%F); mkdir -p "$RES"
# PostgreSQL in a container or installed on the host (the deployment README allows both).
PG=$($SSH "docker ps --format '{{.Names}} {{.Image}}' 2>/dev/null | awk '/postgres/{print \$1; exit}'")
if [ -n "$PG" ]; then
  PSQL="docker exec -i $PG psql -U postgres -d agentdb -X -A -t"; PGCPU="docker:$PG"; PGRESTART="docker restart $PG"
  PGHOSTPORT=$($SSH "docker port $PG 5432/tcp | head -1"); [ -n "$PGHOSTPORT" ] || PGHOSTPORT=$($SSH "docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' $PG"):5432
else
  PSQL="runuser -u postgres -- psql -d agentdb -X -A -t"; PGCPU=proc; PGRESTART="systemctl restart postgresql"; PGHOSTPORT=127.0.0.1:5432
fi
echo "postgres: ${PG:-host install}, admin forward to $PGHOSTPORT"; $SSH "$PSQL -c 'select current_database()'"
SETTINGS="select name||'='||setting||' ('||source||')' from pg_settings where name in ('shared_buffers','jit','wal_compression','commit_delay','commit_siblings','synchronous_commit','autovacuum','max_connections') order by 1"
AUTOVAC="select c.relname||' '||coalesce(array_to_string(c.reloptions,','),'-') from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='pgboss' and c.relname in ('job_common','job_dependency') order by 1"
check_restored() {   # usage: check_restored <step>; prints the two "restored" lines or a diff
  $SSH "$PSQL -c \"$SETTINGS\"; $PSQL -c \"$AUTOVAC\"" > "$RES/$1-pg-settings-after.txt"
  diff "$RES/00-pg-settings-production.txt" "$RES/$1-pg-settings-after.txt" && echo "$1: postgres settings restored"
  $SSH 'cmp /root/gateway.json.production /etc/cogit-messaging/gateway.json' && echo "$1: gateway config restored"
}
```

The last command of the block must print `agentdb`. If `psql` is refused, put the
superuser the database was set up with in `PSQL` in place of `postgres`.

## 0. Record the production configuration (once, before anything)

```sh
$SSH "$PSQL -c \"$SETTINGS\"; $PSQL -c \"$AUTOVAC\"" | tee "$RES/00-pg-settings-production.txt"
$SSH 'sha256sum /etc/cogit-messaging/gateway.json && cp -p /etc/cogit-messaging/gateway.json /root/gateway.json.production' | tee "$RES/00-gateway-config.txt"
$SSH "uptime; nproc; free -m; df -h / | tail -1; systemctl is-active cogit-messaging agentdb-message-host cogit-messaging-proxy; ls /root/loadtest" | tee "$RES/00-box.txt"
$SSH "$PSQL -c 'select max(sequence) from core.schema_migrations'" | tee "$RES/00-migration-head.txt"
```

**Written:**

- `00-pg-settings-production.txt` and `00-gateway-config.txt`: every `check_restored`
  compares against these.
- `00-migration-head.txt`: must read 340 or later. If it doesn't, deploy agent-db main
  first.
- `00-box.txt`.

For step 3, cogit-core main (`requestLog`, Go 1.27.5) must be deployed.

## 1. Baseline (migration 340 deployed)

```sh
$SSH 'cd /root/loadtest && ./run-348.sh' 2>&1 | tee "$RES/01-baseline-run348.txt"
$SSH 'cd /root/loadtest && ./run-batch2.sh' 2>&1 | tee "$RES/01-baseline-batch2.txt"
PSS=$($SSH "$PSQL -c \"select extnamespace::regnamespace from pg_extension where extname='pg_stat_statements'\"")   # its schema
$SSH "$PSQL -c \"select calls, round(mean_exec_time::numeric,2), left(regexp_replace(query,'\\s+',' ','g'),90) from ${PSS:-public}.pg_stat_statements order by total_exec_time desc limit 20\"" | tee "$RES/01-pg-stat-statements.txt"
$SSH "$PSQL -c \"select pg_size_pretty(pg_database_size(current_database())), round(100.0*blks_hit/nullif(blks_hit+blks_read,0),3) from pg_stat_database where datname=current_database()\"" | tee "$RES/01-db-size-hit-ratio.txt"
check_restored 01
```

Profile the admission. This command records 10 s of `perf` in the middle of a run, then
waits for the run to end:

```sh
$SSH 'command -v perf >/dev/null || { echo "perf missing: apt-get install -y linux-perf"; exit 1; }
  cd /root/loadtest; ./run-348.sh > /root/perf-run348.out 2>&1 & R=$!
  sleep 20; perf record -g -F 499 -a -o /root/perf-admit.data -- sleep 10 2>/dev/null
  wait $R; perf report -i /root/perf-admit.data --no-children --sort comm,symbol --stdio 2>/dev/null | head -80
  echo ==== run; cat /root/perf-run348.out' | tee "$RES/01-perf-admit.txt"
check_restored 01-perf
```

**Written:**

- `01-baseline-run348.txt`, `01-baseline-batch2.txt`: msg/s and CPU per component.
  Compare them with 281–284 msg/s and 5.7 ms PG CPU per message (before 340).
- `01-pg-stat-statements.txt`: `admit_message_batch` well below 16 ms per call, with no
  `rfc8785_jsonb` rows.
- `01-db-size-hit-ratio.txt`: decides 2b.
- `01-perf-admit.txt`: the profile.

If `pg_stat_statements` is not installed, its line fails. Nothing else needs it.

## 2. PostgreSQL settings, one at a time

`tune.mjs` writes each setting's current value and origin to `--state` before it changes
anything. It then measures and always puts the value back, also when the measurement
fails. `sweep` runs the unchanged configuration before the first candidate and after
every candidate.

It refuses a setting that comes from the server command line (`-c`) or an environment
variable, because `ALTER SYSTEM` cannot change those. It also stops when a value didn't
take. It never touches `synchronous_commit`, `fsync` or `full_page_writes`.

Open the administrative connection through an SSH port forward (no firewall change). The
password is read without echo and isn't written anywhere:

```sh
ssh -i $KEY -o UserKnownHostsFile=$KH -o ExitOnForwardFailure=yes -f -N -L 55432:$PGHOSTPORT $PILOT
read -r -p 'postgres admin user: ' PGU; read -r -s -p 'password: ' PGPW; echo
export PGADMIN_URL="postgres://$PGU:$(node -p 'encodeURIComponent(process.argv[1])' "$PGPW")@127.0.0.1:55432/agentdb"; unset PGPW
node scripts/message-load/pg-tuning/tune.mjs list
```

### 2a. jit, wal_compression, group commit, pg-boss autovacuum

The command below runs: baseline, jit-off, baseline, wal-compression, baseline,
group-commit, baseline, pgboss-autovacuum, baseline.

```sh
node scripts/message-load/pg-tuning/tune.mjs sweep jit-off,wal-compression,group-commit,pgboss-autovacuum \
  --admin-url "$PGADMIN_URL" --state "$RES/tuning-state.json" \
  -- $SSH 'cd /root/loadtest && ./run-348.sh' 2>&1 | tee "$RES/02a-tune-sweep.txt"
check_restored 02a
```

**Written:**

- `02a-tune-sweep.txt`: each run starts at a `== <name>` line, with `applied`/`reverted`
  lines around the candidates. Decide each candidate on PG CPU per message and msg/s
  against the baselines on either side of it.
- `tuning-state.json`: `{}` once everything is reverted.

### 2b. shared_buffers (restarts PostgreSQL twice)

Skip 2b if `01-db-size-hit-ratio.txt` shows a database smaller than the current
`shared_buffers` and a hit ratio of about 99.9%: a larger cache can't help. On the local
stack (114 MB database, 512 MB buffers, 99.92% hit) it couldn't.

If `00-pg-settings-production.txt` shows `shared_buffers=... (command line)`, `tune.mjs`
refuses. Changing it is then a redeploy of the database, not a test.

The message host and gateway reconnect after each restart. Run it in a window the
operator accepts.

```sh
SB=$($SSH "free -m | awk '/Mem:/{print int(\$2/4)\"MB\"}'"); echo "shared_buffers candidate: $SB"
node scripts/message-load/pg-tuning/tune.mjs sweep shared-buffers --set shared_buffers=$SB \
  --restart-cmd "$SSH $PGRESTART" --admin-url "$PGADMIN_URL" --state "$RES/tuning-state.json" \
  -- $SSH 'cd /root/loadtest && ./run-348.sh' 2>&1 | tee "$RES/02b-shared-buffers.txt"
$SSH 'systemctl is-active agentdb-message-host cogit-messaging' | tee -a "$RES/02b-shared-buffers.txt"
check_restored 02b
```

**Written:** `02b-shared-buffers.txt`. It must end with two `active` lines.

If step 2 broke off, revert whatever is still recorded. A candidate with nothing recorded
prints "nothing to revert".

```sh
for c in jit-off wal-compression group-commit pgboss-autovacuum; do node scripts/message-load/pg-tuning/tune.mjs revert $c --admin-url "$PGADMIN_URL" --state "$RES/tuning-state.json"; done
node scripts/message-load/pg-tuning/tune.mjs revert shared-buffers --restart-cmd "$SSH $PGRESTART" --admin-url "$PGADMIN_URL" --state "$RES/tuning-state.json"
check_restored 02-recovery
```

## 3. Gateway request logging (`requestLog`, cogit-core #247)

The gateway reads `/etc/cogit-messaging/gateway.json` under `cogit-messaging.service`.
This step runs: `all` (the production default), `problems`, `all`, `problems`. Each run
records `top` for the gateway and journald while `run-348.sh` runs. The saved file is put
back at the end.

```sh
set_request_log() {  # all | problems
  $SSH "python3 -c \"import json;p='/etc/cogit-messaging/gateway.json';c=json.load(open(p));c['requestLog']='$1';open(p,'w').write(json.dumps(c,indent=2))\" \
    && /usr/local/bin/cogit-messaging check-config -config /etc/cogit-messaging/gateway.json \
    && systemctl restart cogit-messaging && sleep 3 && systemctl is-active cogit-messaging"
}
n=0; for m in all problems all problems; do
  n=$((n+1)); set_request_log $m
  $SSH 'G=$(systemctl show -p MainPID --value cogit-messaging); J=$(pidof systemd-journald); cd /root/loadtest
    top -b -d 10 -n 12 -p $G,$J > /root/rl.top & T=$!
    ./run-348.sh; kill $T 2>/dev/null; echo "==== top (gateway pid $G, journald pid $J)"; grep -E "^ *($G|$J) " /root/rl.top' 2>&1 | tee "$RES/03-requestlog-$n-$m.txt"
done
$SSH 'cp -p /root/gateway.json.production /etc/cogit-messaging/gateway.json && systemctl restart cogit-messaging && systemctl is-active cogit-messaging'
check_restored 03
```

**Written:** `03-requestlog-<n>-<mode>.txt`: the run's output (msg/s), then `top` samples
of the gateway and journald. Compare their CPU per message between the `all` and
`problems` runs.

Locally the gateway's CPU per message didn't change: `all` 1.73 and 1.86 ms, `problems`
1.95 and 1.60 ms. Locally the log goes to a pipe, not to journald, so the pilot decides.

## 4. Off the box, fixed arrival rate, 50+ callers, through TLS

`run.mjs --base ... --a2a` sends A2A `message:send` with gateway caller tokens. It counts
deliveries from the outbox over the forwarded admin connection, and reads PostgreSQL CPU
over SSH. Latency is measured from each message's scheduled send time. Run it from the
PC, which is off the box.

The :443 proxy (haproxy, cogit-core `deployment/agent-messaging/proxy/haproxy.cfg`) has
these properties, which shape this step:

- **Routes:** only the gateway's `/agents/` and `/mcp` paths. AgentDB's `/v1/messages` is
  a 404 through it.
- **Per-address limits:** at most 32 connections and 300 requests per 10 s per source
  address. One PC is therefore capped at about 30 msg/s through :443.
- **TLS:** TLS 1.3 only, with X25519MLKEM768 key exchange and an ML-DSA-65 certificate.
  Node 24 bundles OpenSSL 3.5 and handles both.

So 4a measures the real TLS path below that limit, and 4b measures capacity off the box
through an SSH tunnel to the gateway's loopback port (`127.0.0.1:8080`).

To reach capacity through :443 itself, either raise the proxy's per-address limit for the
generator's address (a security change), or run several source machines (billable). Both
need the user's OK.

**Inputs.** This step needs `tokens.json`, outside the repository, with at least 50
gateway caller tokens valid for 5 hours or more: `[{"token":"<jwt>"}, ...]`.

- Each caller needs a gateway binding, a credential, a register entry, an AgentDB
  principal with `messages.send`/`messages.read` on the test recipient, and a budget. That
  is the setup of the cogit-core runbook `docs/runbooks/agent-messaging-load-test.md`
  ("Real mode").
- First look at what `/root/loadtest` already provisions: the `grep` below.
- If it has fewer than 50 callers, adding test callers changes the pilot's identity
  configuration. Do it, and remove the callers afterwards, only with the user's OK.

```sh
$SSH 'grep -n -i -E "recipient|operation|input|token|caller" /root/loadtest/run-348.sh' | tee "$RES/04-run348-target.txt"
RCPT='<recipient from 04-run348-target.txt>'; OP='<operation>'; INPUT='<input json>'   # edit from the file
HOST=$($SSH "python3 -c \"import json;print(json.load(open('/etc/cogit-messaging/gateway.json'))['publicBaseUrl'])\""); echo "$HOST"
# Only the root certificate block of the proxy bundle (server.crt, root.crt, key); the key is never read out.
$SSH "awk '/-----BEGIN CERTIFICATE-----/{n++; p=(n==2)} p{print} /-----END CERTIFICATE-----/{p=0}' /etc/cogit-messaging-proxy/server.pem" > "$RES/pilot-root.crt"
node -e "const u=new URL(process.argv[1]);require('tls').connect({host:u.hostname,port:443,servername:u.hostname,ca:require('fs').readFileSync(process.argv[2])},function(){console.log(this.getProtocol(),this.getCipher().name,JSON.stringify(this.getEphemeralKeyInfo()),this.getPeerCertificate().subject.CN);this.end()}).on('error',e=>{console.error('handshake failed:',e.message);process.exit(1)})" "$HOST" "$RES/pilot-root.crt" | tee "$RES/04-tls-handshake.txt"
```

**Written:** `04-run348-target.txt`, `pilot-root.crt` (the public root certificate) and
`04-tls-handshake.txt`, which must start with `TLSv1.3`. Stop here if the handshake
fails.

### 4a. Through the :443 proxy (TLS path, below the per-address limit)

```sh
node scripts/message-load/run.mjs --base "$HOST" --a2a --ca "$RES/pilot-root.crt" \
  --tokens tokens.json --recipient "$RCPT" --operation "$OP" --input "$INPUT" \
  --admin-url "$PGADMIN_URL" --db-deliveries --min-callers 50 \
  --pg-cpu "$PGCPU" --pg-cpu-ssh "$SSH" \
  --rate 10,25 --step-ms 60000 --warmup-ms 10000 --out "$RES/04a-offbox-tls"
check_restored 04a
```

**Written:** `04a-offbox-tls/whole-flow.md` and `whole-flow.json`. Expect no non-2xx and
no `dropped`. A 429 here is the proxy's per-address limit, not capacity.

### 4b. Capacity, off the box, through an SSH tunnel to the gateway

The tunnel's sshd encryption costs CPU on the box. `04b-box-cpu.txt` shows the host,
gateway and sshd processes.

```sh
ssh -i $KEY -o UserKnownHostsFile=$KH -o ExitOnForwardFailure=yes -f -N -L 58080:127.0.0.1:8080 $PILOT
$SSH 'H=$(systemctl show -p MainPID --value agentdb-message-host); G=$(systemctl show -p MainPID --value cogit-messaging); top -b -d 30 -n 14 | grep -E "^ *($H|$G) | sshd"' > "$RES/04b-box-cpu.txt" &
node scripts/message-load/run.mjs --base http://127.0.0.1:58080 --a2a \
  --tokens tokens.json --recipient "$RCPT" --operation "$OP" --input "$INPUT" \
  --admin-url "$PGADMIN_URL" --db-deliveries --min-callers 50 \
  --pg-cpu "$PGCPU" --pg-cpu-ssh "$SSH" \
  --rate 150,200,250,300,350,400 --step-ms 60000 --warmup-ms 10000 --out "$RES/04b-offbox-capacity"
wait; check_restored 04b
```

**Written:** `04b-offbox-capacity/whole-flow.md`, `whole-flow.json` and `04b-box-cpu.txt`.

- **Sustainable rate:** the highest rate with no `dropped`, no non-2xx and an end-to-end
  p95 that stays flat.
- **Local reference:** one 4 vCPU box running everything, 60 callers, TLS. The gateway
  route was clean at 200 msg/s and saturated near 243 msg/s at 300 (503s). The AgentDB
  route was clean at 250 msg/s and saturated near 283 msg/s (429s).

## 5. Soak (4 h, 48 intervals of 5 min)

Run the soak at 80% of the sustainable rate from 4b, through the same tunnel. It runs in
the background with `setsid nohup`, so it survives a closed terminal. Each interval is
appended to `soak.jsonl` as it ends, so a run that dies still leaves its data.

```sh
RATE='<80% of the sustainable rate from 4b>'   # edit
setsid nohup node scripts/message-load/run.mjs --base http://127.0.0.1:58080 --a2a \
  --tokens tokens.json --recipient "$RCPT" --operation "$OP" --input "$INPUT" \
  --admin-url "$PGADMIN_URL" --db-deliveries --min-callers 50 \
  --pg-cpu "$PGCPU" --pg-cpu-ssh "$SSH" \
  --rate $RATE --soak-ms 14400000 --interval-ms 300000 --warmup-ms 10000 \
  --out "$RES/05-soak" > "$RES/05-soak.log" 2>&1 &
```

About every 30 minutes while it runs:

```sh
tail -n 1 "$RES/05-soak/soak.jsonl"
$SSH "$PSQL -c \"select now(), pg_size_pretty(pg_total_relation_size('pgboss.job_common')), pg_size_pretty(pg_total_relation_size('core.message_outbound')), (select n_dead_tup from pg_stat_user_tables where schemaname='pgboss' and relname='job_common')\"; df -h / | tail -1" | tee -a "$RES/05-soak-box.txt"
```

When `05-soak.log` ends with `results in ...`:

```sh
check_restored 05
```

**Written:**

- `05-soak/soak.jsonl`: one line per interval, with delivered/s, admit and end-to-end
  p50/p95, PG CPU per message, statuses and `dropped`.
- `05-soak/whole-flow.md`, `05-soak.log` and `05-soak-box.txt`.

Look for a falling delivered/s, a rising p95 or a rising PG CPU per message, any `dropped`
or non-2xx, and growth in `pgboss.job_common` or its dead tuples. For a longer soak, raise
`--soak-ms`.

Local reference: 3 intervals of 60 s at 200 msg/s through TLS with 60 callers. All 36 000
messages were delivered with no drops; end-to-end p95 was 10.3–11.0 ms, and PG used
6.7–6.95 ms per message.

## 6. Final restore and clean-up

```sh
cat "$RES/tuning-state.json" 2>/dev/null; echo     # must be {} or nothing
check_restored 06
$SSH 'cmp /root/gateway.json.production /etc/cogit-messaging/gateway.json && rm /root/gateway.json.production; rm -f /root/perf-admit.data /root/perf-run348.out /root/rl.top'
pkill -f -- '-L 55432:'; pkill -f -- '-L 58080:'    # closes the two port forwards
shred -u tokens.json 2>/dev/null || rm -f tokens.json
unset PGADMIN_URL PGU
```

**Written:** `06-pg-settings-after.txt`. `check_restored 06` must print both "restored"
lines and no diff. If test callers were added for step 4, remove them now, the same way
they were added.

## 7. Batching decision data (read-only)

The measurement that decides gateway→AgentDB batching
(`docs/proposals/gateway-agentdb-batching.md`) is how many sends one caller has in flight,
and what batch a per-caller window would form. `caller-inflight.mjs` computes it from the
gateway's JSON request log, which logs every request at INFO while `requestLog` is `all`
(the default). The script reads only timing and caller ids. Its output contains no ids,
tokens or payloads.

```sh
$SSH "journalctl -u cogit-messaging -o cat --since '-7 days'" \
  | node scripts/message-load/caller-inflight.mjs --windows 2,5,10 | tee "$RES/07-caller-inflight-production.json"
```

For comparison, the same analysis for the 4b load run: put 4b's start and end times
(the first and last lines of `04b-offbox-capacity/whole-flow.md`) in place of the two
times below.

```sh
$SSH "journalctl -u cogit-messaging -o cat --since '<4b start, e.g. 2026-12-12 10:00>' --until '<4b end>'" \
  | node scripts/message-load/caller-inflight.mjs --windows 2,5,10 | tee "$RES/07-caller-inflight-4b.json"
```

**Expected output:** JSON with `sends`, `callers`, `inflightPerCallerAtSend` (mean, p50,
p95, max), `shareOfSendsWithAtLeast4InFlight`, and `batchSizeByWindowMs` per window. The
4b run is open-loop over 50 callers, so its batch p50 should be 1.

**Decides:** if the production `inflightPerCallerAtSend.p95` is below 4 and
`shareOfSendsInBatchesOf4OrMore` at 5 ms is small, batching stays off (see the proposal's
revisit criteria). If `sends` is 0, the window had no message traffic, or `requestLog` was
`problems`.
