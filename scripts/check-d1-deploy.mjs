import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const configPath = resolve(process.cwd(), "wrangler.toml");
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function inspectD1Binding(config) {
  const lines = config.split(/\r?\n/);
  const start = lines.findIndex((line) => line.trim() === "[[d1_databases]]");
  if (start < 0) return { ok: false, reason: "missing_binding" };
  const end = lines.findIndex((line, index) => index > start && /^\s*\[/.test(line));
  const section = lines.slice(start + 1, end < 0 ? lines.length : end).join("\n");
  const id = section.match(/^database_id\s*=\s*["']([^"']*)["']\s*$/m)?.[1];
  if (!id) return { ok: false, reason: "missing_id" };
  if (id === "00000000-0000-0000-0000-000000000000") return { ok: false, reason: "placeholder_id" };
  if (!uuidPattern.test(id)) return { ok: false, reason: "invalid_id" };
  return { ok: true, id };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = inspectD1Binding(await readFile(configPath, "utf8"));
  if (!result.ok) {
    const reason = {
      missing_binding: "wrangler.toml hat keine D1-Bindung namens DB.",
      missing_id: "Die D1-Bindung DB hat keine database_id.",
      placeholder_id: "Die D1-Bindung DB verwendet noch die lokale Null-Platzhalter-ID.",
      invalid_id: "Die D1 database_id ist keine gültige UUID.",
    }[result.reason];
    console.error(`D1-Prüfung fehlgeschlagen: ${reason}`);
    console.error("Lege die D1-Datenbank im vorgesehenen Cloudflare-Konto an und trage deren UUID in wrangler.toml ein. Danach die Migrationen anwenden und die Prüfung erneut starten.");
    process.exitCode = 1;
  } else {
    console.log("D1-Konfiguration vorhanden. Vor einem Deploy muss außerdem bestätigt sein, dass diese UUID zur vorgesehenen Umgebung gehört.");
  }
}
