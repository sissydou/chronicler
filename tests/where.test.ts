import assert from "node:assert/strict";
import { hostOf, isPrivateAddress } from "../src/lib/providers/where";

console.log("--- where the words go test ---");
for (const url of ["http://localhost:11434", "http://127.0.0.1:1234/v1", "http://[::1]:8080", "http://host.docker.internal:11434", "http://192.168.1.20:11434", "http://10.0.0.4", "http://172.20.0.3:8000/v1", "http://nas.local:11434", "http://ollama:11434", "/api/mcp"])
  assert.equal(isPrivateAddress(url), true, `${url} stays at home`);
for (const url of ["https://api.openai.com/v1", "http://172.32.0.1", "https://192.168.evil.com", "https://localhost.evil.com", "https://10.example.org", "https://ollama.example.com"])
  assert.equal(isPrivateAddress(url), false, `${url} leaves the house`);
assert.equal(isPrivateAddress("not a url at all"), false, "an address nobody can read is not promised to be private");
assert.equal(hostOf("https://api.openai.com/v1"), "api.openai.com");
assert.equal(hostOf("nonsense here"), "");
console.log("\n--- PASS: where ---");
