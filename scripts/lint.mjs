#!/usr/bin/env node
// Dependency-free static lint for the opencode-kanban plugin.
// Usage: node scripts/lint.mjs
//
// TODO/FIXME/HACK/XXX are matched case-insensitively as whole words, but only when they read as
// markers (first word of the comment text, or followed by ":", "(" or "!"); this keeps prose
// about the "todo" task status/column from being flagged.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const findings = [];

function rel(full) {
  return path.relative(root, full).split(path.sep).join("/");
}

function report(file, line, message) {
  const display = path.isAbsolute(file) ? rel(file) : file.split(path.sep).join("/");
  findings.push({ file: display, line: Math.max(1, line | 0), message });
}

// ------------------------------ scanner ------------------------------------

function lineLocator(src) {
  const starts = [0];
  for (let i = 0; i < src.length; i++) {
    if (src[i] === "\n") starts.push(i + 1);
  }
  return (pos) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= pos) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
}

const REGEX_KEYWORDS = new Set([
  "return",
  "typeof",
  "instanceof",
  "in",
  "of",
  "new",
  "delete",
  "void",
  "throw",
  "case",
  "do",
  "else",
  "yield",
  "await",
]);

function canStartRegex(prevSignificant, prevWord) {
  if (!prevSignificant) return true;
  if ("([{,;:=!&|?+-*%^~<>".includes(prevSignificant)) return true;
  return REGEX_KEYWORDS.has(prevWord);
}

/**
 * Single-pass lexer producing:
 *  - structural: source with comments and string/regex/template contents blanked (newlines kept)
 *  - noComments: source with comments blanked
 *  - comments: [{ start, end, text, line }]
 */
function scan(src) {
  const n = src.length;
  const structural = src.split("");
  const noComments = src.split("");
  const comments = [];
  const lineOf = lineLocator(src);

  const blankBoth = (from, to) => {
    for (let k = from; k < to && k < n; k++) {
      if (src[k] !== "\n") {
        structural[k] = " ";
        noComments[k] = " ";
      }
    }
  };
  const blankStructural = (from, to) => {
    for (let k = from; k < to && k < n; k++) {
      if (src[k] !== "\n") structural[k] = " ";
    }
  };

  let i = 0;
  let mode = "code";
  let braceDepth = 0;
  const templateStack = [];
  let prevSignificant = "";
  let prevWord = "";

  while (i < n) {
    if (mode === "template") {
      const ch = src[i];
      if (ch === "\\") {
        blankStructural(i, i + 2);
        i += 2;
      } else if (ch === "`") {
        structural[i] = " ";
        i++;
        mode = "code";
        prevSignificant = "`";
        prevWord = "";
      } else if (ch === "$" && src[i + 1] === "{") {
        structural[i] = " ";
        structural[i + 1] = " ";
        i += 2;
        templateStack.push(braceDepth);
        mode = "code";
        prevSignificant = "{";
        prevWord = "";
      } else {
        if (ch !== "\n") structural[i] = " ";
        i++;
      }
      continue;
    }

    const ch = src[i];
    const next = src[i + 1];

    if (ch === "/" && next === "/") {
      let end = src.indexOf("\n", i);
      if (end === -1) end = n;
      comments.push({ start: i, end, text: src.slice(i, end), line: lineOf(i) });
      blankBoth(i, end);
      i = end;
      continue;
    }

    if (ch === "/" && next === "*") {
      let end = src.indexOf("*/", i + 2);
      end = end === -1 ? n : end + 2;
      comments.push({ start: i, end, text: src.slice(i, end), line: lineOf(i) });
      blankBoth(i, end);
      i = end;
      continue;
    }

    if (ch === "'" || ch === '"') {
      let j = i + 1;
      while (j < n) {
        if (src[j] === "\\") {
          j += 2;
          continue;
        }
        if (src[j] === ch || src[j] === "\n") {
          j++;
          break;
        }
        j++;
      }
      blankStructural(i, j);
      prevSignificant = ch;
      prevWord = "";
      i = j;
      continue;
    }

    if (ch === "`") {
      structural[i] = " ";
      i++;
      mode = "template";
      prevSignificant = "`";
      prevWord = "";
      continue;
    }

    if (ch === "/" && canStartRegex(prevSignificant, prevWord)) {
      let j = i + 1;
      let inClass = false;
      while (j < n) {
        const c = src[j];
        if (c === "\\") {
          j += 2;
          continue;
        }
        if (c === "\n") break;
        if (inClass) {
          if (c === "]") inClass = false;
        } else if (c === "[") {
          inClass = true;
        } else if (c === "/") {
          j++;
          break;
        }
        j++;
      }
      while (j < n && /[a-z]/i.test(src[j])) j++;
      blankStructural(i, j);
      prevSignificant = "/";
      prevWord = "";
      i = j;
      continue;
    }

    if (/[A-Za-z_$]/.test(ch)) {
      const start = i;
      while (i < n && /[\w$]/.test(src[i])) i++;
      const word = src.slice(start, i);
      prevWord = word;
      prevSignificant = word[word.length - 1];
      continue;
    }

    if (ch === "{") {
      braceDepth++;
      prevSignificant = "{";
      prevWord = "";
      i++;
      continue;
    }

    if (ch === "}") {
      if (templateStack.length && templateStack[templateStack.length - 1] === braceDepth) {
        templateStack.pop();
        structural[i] = " ";
        i++;
        mode = "template";
        continue;
      }
      braceDepth = Math.max(0, braceDepth - 1);
      prevSignificant = "}";
      prevWord = "";
      i++;
      continue;
    }

    if (!/\s/.test(ch)) {
      prevSignificant = ch;
      prevWord = "";
    }
    i++;
  }

  return { structural: structural.join(""), noComments: noComments.join(""), comments };
}

// ------------------------------ checks -------------------------------------

function commentContentStart(text) {
  let i = 0;
  while (i < text.length && /\s/.test(text[i])) i++;
  if (text.startsWith("//", i)) {
    i += 2;
    while (text[i] === "/") i++;
    if (text[i] === "!") i++;
  } else if (text.startsWith("/*", i)) {
    i += 2;
    while (text[i] === "*") i++;
    if (text[i] === "!") i++;
  } else if (text[i] === "*") {
    while (text[i] === "*") i++;
    if (text[i] === "/") i++;
  }
  while (i < text.length && /\s/.test(text[i])) i++;
  return i;
}

function collectTsFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectTsFiles(full));
    else if (entry.isFile() && (entry.name.endsWith(".ts") || entry.name.endsWith(".js"))) out.push(full);
  }
  return out.sort();
}

const HAS_ANY_PATTERNS = [
  /:\s*any\b/,
  /\bas\s+any\b/,
  /<\s*any\b/,
  /=>\s*any\b/,
  /\bany\s*\[\s*\]/,
];

function checkTsFile(file, src) {
  const { structural, noComments, comments } = scan(src);
  const structuralLines = structural.split("\n");
  const noCommentLines = noComments.split("\n");
  const lineOf = lineLocator(src);

  const markerRe = /\b(TODO|FIXME|HACK|XXX)\b/gi;
  for (const comment of comments) {
    const lines = comment.text.split("\n");
    for (let idx = 0; idx < lines.length; idx++) {
      const text = lines[idx];
      const line = comment.line + idx;
      const start = commentContentStart(text);
      markerRe.lastIndex = 0;
      let marker;
      while ((marker = markerRe.exec(text))) {
        const after = text.slice(marker.index + marker[0].length);
        const atStart = marker.index === start;
        const leadsToken = /^\s*[:(!]/.test(after);
        if (atStart || leadsToken) report(file, line, `forbidden marker "${marker[1]}"`);
      }
      if (/@ts-ignore\b|@ts-expect-error\b/.test(text)) {
        report(file, line, "disallowed TypeScript suppression comment (@ts-ignore / @ts-expect-error)");
      }
    }
  }

  const isRuntime = rel(file).startsWith("plugin/");
  for (let idx = 0; idx < structuralLines.length; idx++) {
    const line = idx + 1;
    const code = structuralLines[idx];
    if (/\bdebugger\b/.test(code)) report(file, line, "forbidden `debugger` statement");
    if (/console\.log\b/.test(code)) report(file, line, "forbidden console.log");
    if (HAS_ANY_PATTERNS.some((re) => re.test(code))) report(file, line, "disallowed `any` type annotation");
    if (isRuntime) {
      const raw = noCommentLines[idx] ?? "";
      if (/label\s*:\s*["']Project["']/.test(raw)) {
        report(file, line, 'hardcoded UI label "Project" (use tr("compose.projectLabel"))');
      }
      if (/label\s*:\s*["']Model["']/.test(raw)) {
        report(file, line, 'hardcoded UI label "Model" (use tr("compose.modelLabel"))');
      }
      if (/label\s*:\s*["']Prompt["']/.test(raw)) {
        report(file, line, 'hardcoded UI label "Prompt" (use tr("compose.promptLabel"))');
      }
      if (/label\s*:\s*["']Effort["']/.test(raw)) {
        report(file, line, 'hardcoded UI label "Effort" (use tr("compose.effortLabel"))');
      }
      if (/ui\.text\(\s*["']Prompt["']/.test(raw)) {
        report(file, line, 'hardcoded UI label "Prompt" (use tr("compose.promptLabel"))');
      }
      if (/ui\.text\(\s*["']Effort["']/.test(raw)) {
        report(file, line, 'hardcoded UI label "Effort" (use tr("compose.effortLabel"))');
      }
    }
  }

  // Empty catch blocks: allowed only when the body holds a comment.
  const tryCatchRe = /\bcatch\b/g;
  let match;
  while ((match = tryCatchRe.exec(structural))) {
    let j = match.index + match[0].length;
    while (j < structural.length && /\s/.test(structural[j])) j++;
    if (structural[j] === "(") {
      let depth = 0;
      for (; j < structural.length; j++) {
        const c = structural[j];
        if (c === "(") depth++;
        else if (c === ")") {
          depth--;
          if (depth === 0) {
            j++;
            break;
          }
        }
      }
      while (j < structural.length && /\s/.test(structural[j])) j++;
    }
    if (structural[j] !== "{") continue;
    const open = j;
    let depth = 0;
    let k = open;
    for (; k < structural.length; k++) {
      const c = structural[k];
      if (c === "{") depth++;
      else if (c === "}") {
        depth--;
        if (depth === 0) break;
      }
    }
    if (depth !== 0) break;
    const close = k;
    const bodyCode = structural.slice(open + 1, close).trim();
    if (bodyCode === "") {
      const hasComment = comments.some((c) => c.start > open && c.end <= close);
      if (!hasComment) report(file, lineOf(open), "empty catch block (log the failure or explain why it is ignored)");
    }
    tryCatchRe.lastIndex = close + 1;
  }
}

function jsonErrorLine(text, err) {
  const m = /position (\d+)/.exec(String(err && err.message));
  if (!m) return 1;
  return text.slice(0, Number(m[1])).split("\n").length;
}

function checkLocales() {
  const files = ["plugin/locales/en.json", "plugin/locales/vi.json"];
  const catalogs = {};
  for (const file of files) {
    const full = path.join(root, file);
    let text;
    try {
      text = fs.readFileSync(full, "utf8");
    } catch (err) {
      report(file, 1, `cannot read file: ${err.message}`);
      continue;
    }
    try {
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        report(file, 1, "expected a JSON object of translation keys");
        continue;
      }
      catalogs[file] = parsed;
    } catch (err) {
      report(file, jsonErrorLine(text, err), `invalid JSON: ${err.message}`);
    }
  }
  const en = catalogs[files[0]];
  const vi = catalogs[files[1]];
  if (!en || !vi) return;
  const enKeys = Object.keys(en);
  const viKeys = Object.keys(vi);
  if (enKeys.length !== viKeys.length) {
    report(files[1], 1, `key count mismatch: en.json has ${enKeys.length}, vi.json has ${viKeys.length}`);
  }
  const missingInVi = enKeys.filter((key) => !(key in vi));
  const missingInEn = viKeys.filter((key) => !(key in en));
  if (missingInVi.length) report(files[1], 1, `missing keys present in en.json: ${missingInVi.join(", ")}`);
  if (missingInEn.length) report(files[0], 1, `missing keys present in vi.json: ${missingInEn.join(", ")}`);
}

function versionLine(text, pattern) {
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    if (pattern.test(lines[i])) return i + 1;
  }
  return 1;
}

function checkVersions() {
  const entries = [];

  for (const file of ["package.json", "plugin/package.json"]) {
    const full = path.join(root, file);
    let text;
    try {
      text = fs.readFileSync(full, "utf8");
    } catch (err) {
      report(file, 1, `cannot read file: ${err.message}`);
      continue;
    }
    try {
      const parsed = JSON.parse(text);
      const line = versionLine(text, /"version"\s*:/);
      if (typeof parsed.version !== "string" || !parsed.version) {
        report(file, line, "missing version field");
        continue;
      }
      entries.push({ file, line, version: parsed.version });
    } catch (err) {
      report(file, jsonErrorLine(text, err), `invalid JSON: ${err.message}`);
    }
  }

  const tomlFile = "plugin/plugin.toml";
  try {
    const text = fs.readFileSync(path.join(root, tomlFile), "utf8");
    const m = /^\s*version\s*=\s*"([^"]+)"/m.exec(text);
    const line = versionLine(text, /^\s*version\s*=/);
    if (!m) report(tomlFile, line, "missing version field");
    else entries.push({ file: tomlFile, line, version: m[1] });
  } catch (err) {
    report(tomlFile, 1, `cannot read file: ${err.message}`);
  }

  const reference = entries.find((entry) => entry.file === "package.json");
  if (!reference) return;
  for (const entry of entries) {
    if (entry.file === reference.file) continue;
    if (entry.version !== reference.version) {
      report(entry.file, entry.line, `version "${entry.version}" does not match package.json "${reference.version}"`);
    }
  }
}

// --------------------------- docs / manifest checks ------------------------

function readTextFile(file) {
  try {
    return fs.readFileSync(path.join(root, file), "utf8");
  } catch (err) {
    report(file, 1, `cannot read file: ${err.message}`);
    return null;
  }
}

function stripMarkdown(value) {
  return value.replace(/[`*_~]/g, "").trim();
}

function isVersionLabel(label, candidate) {
  const text = stripMarkdown(candidate).toLowerCase();
  if (label === "version") return text === "version" || text === "phiên bản";
  return text === "prompt version" || text === "promptversion" || text === "prompt_version" || text === "prompt-version";
}

const VERSION_RE = /\d+\.\d+\.\d+/;

function extractDocVersions(text, label) {
  const found = [];
  const lineOf = lineLocator(text);
  const badgePath = label === "version" ? /^version-(\d+\.\d+\.\d+)(?:-[A-Za-z0-9_]+)?$/ : /^prompt(?:%20|_|-)?version-(\d+\.\d+\.\d+)(?:-[A-Za-z0-9_]+)?$/i;
  for (const match of text.matchAll(/https?:\/\/img\.shields\.io\/badge\/[^)\s]+/g)) {
    const rawUrl = match[0];
    const pathPart = rawUrl.slice(rawUrl.indexOf("/badge/") + "/badge/".length).split("?")[0];
    const badge = badgePath.exec(pathPart);
    if (badge) found.push({ value: badge[1], line: lineOf(match.index) });
  }
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const cleaned = stripMarkdown(line);
    const bullet = /^\s*[-*+]\s+([^:]+):\s*(?:v)?(\d+\.\d+\.\d+)\b/.exec(cleaned);
    if (bullet && isVersionLabel(label, bullet[1])) found.push({ value: bullet[2], line: i + 1 });
    if (!line.trim().startsWith("|") || !line.trim().endsWith("|")) continue;
    const cells = line.split("|").slice(1, -1).map(stripMarkdown);
    for (let c = 0; c < cells.length - 1; c++) {
      if (!isVersionLabel(label, cells[c])) continue;
      const version = VERSION_RE.exec(cells[c + 1]);
      if (version) found.push({ value: version[0], line: i + 1 });
    }
  }
  return found;
}

function checkReadmes() {
  const pkgText = readTextFile("package.json");
  if (!pkgText) return;
  let expected;
  try {
    expected = JSON.parse(pkgText).version;
  } catch {
    return;
  }
  if (!expected) return;
  for (const file of ["README.md", "README.vi.md"]) {
    const text = readTextFile(file);
    if (!text) continue;
    const lineOf = lineLocator(text);
    for (const match of text.matchAll(/https?:\/\/img\.shields\.io\/badge\/[^)\s]+/g)) {
      if (!/[?&]style=flat-square\b/.test(match[0])) {
        report(file, lineOf(match.index), "shields.io badge must use ?style=flat-square");
      }
    }
    for (const [label, display] of [
      ["version", "version"],
      ["promptVersion", "promptVersion"],
    ]) {
      const values = extractDocVersions(text, label);
      if (!values.length) {
        report(file, 1, `missing ${display} metadata (badge, bullet or table)`);
        continue;
      }
      for (const item of values) {
        if (item.value !== expected) {
          report(file, item.line, `${display} "${item.value}" does not match package.json "${expected}"`);
        }
      }
    }
  }
}

function checkBilingualPairs() {
  const pairs = [];
  const docsDir = path.join(root, "docs");
  for (const en of ["README.md", "CONTRIBUTORS.md"]) {
    pairs.push({ en, vi: en.replace(/\.md$/, ".vi.md") });
  }
  if (fs.existsSync(docsDir)) {
    const files = fs.readdirSync(docsDir).filter((name) => name.endsWith(".md")).sort();
    const seen = new Set();
    for (const name of files) {
      if (name.endsWith(".vi.md")) {
        const enName = name.replace(/\.vi\.md$/, ".md");
        if (!seen.has(enName)) {
          report(`docs/${name}`, 1, `missing English companion docs/${enName}`);
        }
        continue;
      }
      const vi = name.replace(/\.md$/, ".vi.md");
      seen.add(name);
      pairs.push({ en: `docs/${name}`, vi: `docs/${vi}` });
    }
  }
  for (const pair of pairs) {
    const enText = readTextFile(pair.en);
    const viText = readTextFile(pair.vi);
    const enName = path.basename(pair.en);
    const viName = path.basename(pair.vi);
    if (enText) {
      const head = enText.split(/\r?\n/).slice(0, 5).join("\n");
      const linkRe = new RegExp(`\\*\\*English\\*\\*\\s*·\\s*\\[Tiếng Việt\\]\\((?:[^)]*/)?${viName.replace(/\./g, "\\.")}\\)`);
      if (!linkRe.test(head)) {
        report(pair.en, 1, `missing language switcher near the top pointing to ${viName}`);
      }
    }
    if (viText) {
      const head = viText.split(/\r?\n/).slice(0, 5).join("\n");
      const linkRe = new RegExp(`\\[English\\]\\((?:[^)]*/)?${enName.replace(/\./g, "\\.")}\\)\\s*·\\s*\\*\\*Tiếng Việt\\*\\*`);
      if (!linkRe.test(head)) {
        report(pair.vi, 1, `missing language switcher near the top pointing to ${enName}`);
      }
    }
  }
}

function checkRuntimeFiles() {
  const libDir = path.join(root, "plugin", "lib");
  let libFiles = [];
  try {
    libFiles = fs.readdirSync(libDir).filter((name) => name.endsWith(".js")).sort();
  } catch (err) {
    report("plugin/lib", 1, `cannot read lib folder: ${err.message}`);
    return;
  }
  const initText = readTextFile("plugin/init.ts");
  if (initText) {
    for (const match of initText.matchAll(/require\("\.\/lib\/([^"]+)"\)/g)) {
      if (!fs.existsSync(path.join(libDir, match[1]))) {
        report("plugin/init.ts", 1, `required local module lib/${match[1]} does not exist`);
      }
    }
  }
  const installText = readTextFile("install.ps1");
  if (installText) {
    const block = /\$required\s*=\s*@\(([\s\S]*?)\)/.exec(installText);
    if (!block) {
      report("install.ps1", 1, "missing $required file list");
    } else {
      const listed = new Set([...block[1].matchAll(/"([^"]+)"/g)].map((m) => m[1].replace(/\\/g, "/")));
      for (const name of libFiles) {
        if (!listed.has(`lib/${name}`)) report("install.ps1", 1, `$required is missing lib/${name}`);
      }
      for (const entry of listed) {
        if (entry.startsWith("lib/") && !libFiles.includes(entry.slice(4))) {
          report("install.ps1", 1, `$required lists missing file ${entry}`);
        }
      }
    }
  }
  for (const file of ["README.md", "README.vi.md"]) {
    const text = readTextFile(file);
    if (!text) continue;
    for (const name of libFiles) {
      if (!text.includes(name)) report(file, 1, `project structure is missing runtime module ${name}`);
    }
  }
}

// ------------------------------- main --------------------------------------

const pluginDir = path.join(root, "plugin");
let tsFiles = [];
try {
  tsFiles = collectTsFiles(pluginDir);
} catch (err) {
  report("plugin", 1, `cannot read plugin folder: ${err.message}`);
}

for (const file of tsFiles) {
  const src = fs.readFileSync(file, "utf8");
  checkTsFile(file, src);
}
checkLocales();
checkVersions();
checkReadmes();
checkBilingualPairs();
checkRuntimeFiles();

if (findings.length) {
  findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.message.localeCompare(b.message));
  for (const finding of findings) {
    console.error(`${finding.file}:${finding.line}: ${finding.message}`);
  }
  console.error(`lint failed: ${findings.length} finding(s)`);
  process.exit(1);
}

console.log("lint ok");
