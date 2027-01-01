import assert from "node:assert/strict";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppContext, type App } from "../src/components/pages/app-context";
import { WelcomePage } from "../src/components/pages/WelcomePage";
import { LoadingScreen } from "../src/components/ui/Loading";
import { defaultConfig } from "../src/lib/config";
import { en } from "../src/lib/i18n/en";
import { zhCN } from "../src/lib/i18n/zh-CN";
import { I18nProvider, LOCALE_LABELS, resolveLocale, translate } from "../src/lib/i18n";

const keys = Object.keys(en) as Array<keyof typeof en>;
function params(value: string) {
  // English can use the count once as a number and again to select a phrase.
  return new Set(Array.from(value.matchAll(/\{(\w+)(?:\|[^|{}]+\|[^|{}]+)?\}/g), m => m[1]));
}

console.log("--- i18n test ---");
assert.deepEqual(Object.keys(zhCN).sort(), keys.slice().sort(), "English and Chinese catalogs have the same keys");
for (const key of keys) {
  const names = params(en[key]);
  assert.deepEqual(names, params(zhCN[key]), `placeholder parity: ${key}`);
  const values = Object.fromEntries([...names].map(name => [name, 2]));
  for (const locale of ["en", "zh-CN"] as const) {
    const text = translate(locale, key, values);
    assert.ok(text.trim(), `empty message: ${locale}/${key}`);
    assert.doesNotMatch(text, /[{}]/, `unresolved placeholder: ${locale}/${key}`);
  }
}
assert.equal(translate("en", "settings.title"), "Settings", "English catalog resolves a key");
assert.equal(translate("zh-CN", "settings.title"), "设置", "Chinese catalog resolves a key");
assert.equal(
  translate("zh-CN", "app.backupRestored", { characters: 3, sessions: 12 }),
  "恢复好了：3 个角色，12 个存档。",
  "Chinese interpolation preserves runtime values",
);
assert.equal(
  translate("en", "app.backupRestored", { characters: 3, sessions: 12 }),
  "Restored 3 characters and 12 saves.",
  "English interpolation preserves runtime values",
);
assert.equal(translate("en", "home.played", { count: 1 }), "1 story", "English singular phrase");
assert.equal(translate("en", "home.played", { count: 2 }), "2 stories", "English plural phrase");
assert.equal(translate("zh-CN", "home.played", { count: 2 }), "聊过 2 次", "Chinese plural does not leak English suffixes");
assert.equal(
  translate("en", "app.newPreferences", { name: "$player", count: 2 }),
  "$player: 2 new likes and dislikes found",
  "special characters are inserted literally",
);
assert.equal(resolveLocale("zh-CN", "en-US"), "zh-CN", "stored locale wins over browser language");
assert.equal(resolveLocale(null, "zh-TW"), "zh-CN", "Chinese browser language selects Chinese");
assert.equal(resolveLocale(null, "en-US"), "en", "non-Chinese browser language selects English");
assert.equal(resolveLocale("fr", "zh-CN"), "zh-CN", "unsupported stored locale falls back to browser language");
assert.equal(resolveLocale("en", "zh-CN"), "en");
assert.equal(resolveLocale(null), "en");

// Smoke-test the first things anyone sees, in each language. No DOM, network
// or persistent browser storage is required for server rendering.
const noop = () => {};
(globalThis as Record<string, unknown>).__APP_VERSION__ = "0.0.0"; // Vite fills this in.
const app = { config: defaultConfig(), go: noop, applyWizardPatch: noop, dismissWizard: noop } as unknown as App;
for (const locale of ["zh-CN", "en"] as const) {
  const storage = { getItem: (key: string) => key === "chronicler:locale" ? locale : null };
  Object.defineProperty(globalThis, "window", { value: { localStorage: storage }, configurable: true });
  try {
    const html = renderToStaticMarkup(h(I18nProvider, null,
      h(LoadingScreen),
      h(AppContext.Provider, { value: app }, h(WelcomePage)),
    ));
    assert.match(html, /Ollama/);
    for (const key of ["load.page", "load.tip", "welcome.say.model", "welcome.skipAll", "welcome.p.ollama", "welcome.p.other"] as const) {
      assert.ok(html.includes(translate(locale, key).replace(/'/g, "&#x27;")), `missing ${locale}/${key}`);
    }
    assert.ok(html.includes(LOCALE_LABELS[locale]), "the picker reflects the active locale");
    assert.doesNotMatch(html, /\b(?:welcome|load|notice|settings)\.[a-zA-Z]+|\{\w+\}/);
  } finally {
    Reflect.deleteProperty(globalThis, "window");
  }
}
console.log(`  ok  ${keys.length} shared translation keys and placeholder checks`);
console.log("\n--- PASS: i18n ---");
