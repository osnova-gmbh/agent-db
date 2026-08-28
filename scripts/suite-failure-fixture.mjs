const suite = process.argv[2];

if (process.env.AGENTDB_FAIL_SUITE === suite) {
  process.stderr.write(`deliberate ${suite} suite failure\n`);
  process.exit(1);
}
