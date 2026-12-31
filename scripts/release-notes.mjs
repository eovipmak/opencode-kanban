#!/usr/bin/env node
// Dependency-free release-notes extractor for CHANGELOG.md.
//
// Usage:
//   node scripts/release-notes.mjs <version>   Print the body of `## [<version>]` (heading excluded)
//   node scripts/release-notes.mjs --list      Print every release version from CHANGELOG.md, oldest first
//
// Exits non-zero when the version is missing or the arguments are invalid.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const changelogPath = path.join(root, "CHANGELOG.md");
const VERSION_RE = /^[0-9]+\.[0-9]+\.[0-9]+$/;
const HEADING_RE = /^## \[([0-9]+\.[0-9]+\.[0-9]+)\](?:\s|$)/;
const NEXT_SECTION_RE = /^##\s/;

function compareVersions(a, b) {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  return pa[0] - pb[0] || pa[1] - pb[1] || pa[2] - pb[2];
}

function readSections() {
  const text = fs.readFileSync(changelogPath, "utf8");
  const lines = text.split(/\r?\n/);
  const sections = [];
  for (let i = 0; i < lines.length; i++) {
    const match = HEADING_RE.exec(lines[i]);
    if (!match) continue;
    let end = lines.length;
    for (let j = i + 1; j < lines.length; j++) {
      if (NEXT_SECTION_RE.test(lines[j])) {
        end = j;
        break;
      }
    }
    const body = lines.slice(i + 1, end).join("\n").trim();
    sections.push({ version: match[1], body });
  }
  return sections;
}

function usage() {
  console.error("Usage: node scripts/release-notes.mjs <version> | --list");
  process.exit(2);
}

const args = process.argv.slice(2);
if (args.length !== 1) usage();

const sections = readSections();

if (args[0] === "--list") {
  const versions = sections.map((section) => section.version).sort(compareVersions);
  if (versions.length) process.stdout.write(`${versions.join("\n")}\n`);
} else if (VERSION_RE.test(args[0])) {
  const section = sections.find((entry) => entry.version === args[0]);
  if (!section) {
    const available = sections.map((entry) => entry.version).sort(compareVersions).join(", ");
    console.error(`CHANGELOG.md has no section for version ${args[0]} (available: ${available || "none"})`);
    process.exit(1);
  }
  if (!section.body) {
    console.error(`CHANGELOG.md section for version ${args[0]} is empty`);
    process.exit(1);
  }
  process.stdout.write(`${section.body}\n`);
} else {
  usage();
}
