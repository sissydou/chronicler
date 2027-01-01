import assert from "node:assert/strict";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FirstRunWizard } from "../src/components/Onboarding/FirstRunWizard";
import { EmptyState } from "../src/components/Brand/EmptyState";
import { HelpOverlay } from "../src/components/Brand/HelpOverlay";
import { ThemePicker } from "../src/components/Settings/ThemePicker";
import { en } from "../src/lib/i18n/en";
import { zhCN } from "../src/lib/i18n/zh-CN";
import { I18nProvider, resolveLocale, translate } from "../src/lib/i18n";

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
  translate("zh-CN", "notice.updatedBody", { server: "0.6.8", current: "0.6.7" }).includes("0.6.8"),
  true,
  "Chinese interpolation preserves runtime values",
);
assert.equal(
  translate("en", "notice.updatedBody", { server: "0.6.8", current: "0.6.7" }).includes("0.6.7"),
  true,
  "English interpolation preserves runtime values",
);
assert.equal(translate("en", "app.newSkills", { count: 1 }), "+1 skill", "English singular phrase");
assert.equal(translate("en", "app.newSkills", { count: 2 }), "+2 skills", "English plural phrase");
assert.equal(translate("zh-CN", "app.newSkills", { count: 2 }), "+2 项技能", "Chinese plural does not leak English suffixes");
assert.equal(
  translate("en", "app.newPreferences", { name: "$player", count: 2 }),
  "$player: 2 new preferences surfaced",
  "special characters are inserted literally",
);
assert.equal(resolveLocale("zh-CN", "en-US"), "zh-CN", "stored locale wins over browser language");
assert.equal(resolveLocale(null, "zh-TW"), "zh-CN", "Chinese browser language selects Chinese");
assert.equal(resolveLocale(null, "en-US"), "en", "non-Chinese browser language selects English");
assert.equal(resolveLocale("fr", "zh-CN"), "zh-CN", "unsupported stored locale falls back to browser language");
assert.equal(translate("en", "library.sessionStats", { sessions: 2, turns: 1 }), "2 sessions · 1 turn");
assert.equal(translate("zh-CN", "library.sessionStats", { sessions: 2, turns: 1 }), "2 次会话 · 1 轮对话");
assert.equal(resolveLocale("en", "zh-CN"), "en");
assert.equal(resolveLocale(null), "en");

// Smoke-test the initial views with a fresh context for each locale. No DOM,
// network or persistent browser storage is required for server rendering.
const noop = () => {};
for (const locale of ["zh-CN", "en"] as const) {
  const storage = { getItem: (key: string) => key === "chronicler:locale" ? locale : null };
  Object.defineProperty(globalThis, "window", { value: { localStorage: storage }, configurable: true });
  try {
    const html = renderToStaticMarkup(h(I18nProvider, null,
      h(FirstRunWizard, { onComplete: noop, onImportCard: noop, onTryDemo: noop, onSkip: noop }),
      h(EmptyState, { onImport: noop, onDemo: noop, onOpenSettings: noop, hasPriorSessions: false }),
      h(HelpOverlay, { onClose: noop }),
      h(ThemePicker),
    ));
    assert.match(html, /OpenCode Go/);
    for (const key of ["wizard.welcome", "provider.opencode-go.hint", "empty.firstTime", "help.title", "theme.aurora.name"] as const) {
      assert.ok(html.includes(translate(locale, key)), `missing ${locale}/${key}`);
    }
    assert.match(html, new RegExp(`<option [^>]*value="${locale}"[^>]*selected`), "the picker reflects the active locale");
    assert.doesNotMatch(html, /\b(?:wizard|empty|help|theme)\.[a-zA-Z]+|\{\w+\}/);
  } finally {
    Reflect.deleteProperty(globalThis, "window");
  }
}
console.log(`  ok  ${keys.length} shared translation keys and placeholder checks`);
console.log("\n--- PASS: i18n ---");
