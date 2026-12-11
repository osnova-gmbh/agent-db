// Streams an artifact into a filesystem store and stalls mid-body so the parent
// test can kill the process during the write.
// Usage: node slow-writer.mjs <artifact-store dist entry> <root> <handle>
import { pathToFileURL } from 'node:url';

const [entry, root, handle] = process.argv.slice(2);
if (!entry || !root || !handle) {
  process.stderr.write('usage: slow-writer.mjs <entry> <root> <handle>\n');
  process.exit(2);
}

const { createFilesystemArtifactStore } = await import(pathToFileURL(entry).href);
const store = createFilesystemArtifactStore(root);
const chunk = Buffer.alloc(64 * 1024, 0x61);
const keepAlive = setInterval(() => undefined, 1_000);

async function* stalledBody() {
  for (let index = 0; index < 16; index += 1) yield chunk;
  process.stdout.write('streaming\n');
  await new Promise(() => undefined);
}

try {
  await store.writeStream(handle, stalledBody());
} finally {
  clearInterval(keepAlive);
}
