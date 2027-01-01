
const { describe, test } = require("node:test");
const assert = require("node:assert/strict");

const core = require("../plugin/lib/core.js");

const {
  isWindowsDrivePath,
  isWindowsStylePath,
  canonicalPath,
  pathRoot,
  samePath,
  pathsOverlap,
  leafName,
  parseApiLocation,
  fold,
  initialOf,
  deriveTitle,
  previewText,
  modelKeyOf,
  projectKeyOf,
  modelCacheKey,
  variantLabel,
  snapshotModel,
  normalizeModels,
  hasBusyConflict,
  compareQueued,
  appendToQueue,
  moveQueuedTask,
  compareTasksInColumn,
  homeTaskOrder,
} = core;

// ---------------------------------------------------------------------------
// paths
// ---------------------------------------------------------------------------

describe("isWindowsDrivePath / isWindowsStylePath", () => {
  test("detects drive-letter paths", () => {
    assert.equal(isWindowsDrivePath("C:"), true);
    assert.equal(isWindowsDrivePath("c:/Users"), true);
    assert.equal(isWindowsDrivePath("Z:\\x"), true);
    assert.equal(isWindowsDrivePath(""), false);
    assert.equal(isWindowsDrivePath("C"), false);
    assert.equal(isWindowsDrivePath("/C:/x"), false);
    assert.equal(isWindowsDrivePath("1:/x"), false);
  });

  test("detects Windows-style paths (drive, UNC or backslash)", () => {
    assert.equal(isWindowsStylePath("C:foo"), true);
    assert.equal(isWindowsStylePath("//server/share"), true);
    assert.equal(isWindowsStylePath("\\\\server\\share"), true);
    assert.equal(isWindowsStylePath("a\\b"), true);
    assert.equal(isWindowsStylePath("/foo/bar"), false);
    assert.equal(isWindowsStylePath("foo/bar"), false);
    assert.equal(isWindowsStylePath(""), false);
  });
});

describe("canonicalPath", () => {
  test("Windows drive paths: backslashes, repeated slashes, trailing slash", () => {
    assert.equal(canonicalPath("C:\\Users\\Alice\\Docs\\"), "C:/Users/Alice/Docs");
    assert.equal(canonicalPath("C:\\\\Users\\\\\\Alice"), "C:/Users/Alice");
    assert.equal(canonicalPath("C:\\Users/Alice\\\\Docs"), "C:/Users/Alice/Docs");
    assert.equal(canonicalPath("c:/users/alice"), "c:/users/alice");
  });

  test("bare drive and drive root become C:/", () => {
    assert.equal(canonicalPath("C:"), "C:/");
    assert.equal(canonicalPath("C:\\"), "C:/");
    assert.equal(canonicalPath("C:/"), "C:/");
    assert.equal(canonicalPath("c:/"), "c:/");
    assert.equal(canonicalPath("C:/a/b/.."), "C:/a");
    assert.equal(canonicalPath("C:/a/../.."), "C:/");
    assert.equal(canonicalPath("C:/../../x"), "C:/x");
  });

  test("resolves . and .. on drive paths", () => {
    assert.equal(canonicalPath("C:/a/b/../c/./d/"), "C:/a/c/d");
    assert.equal(canonicalPath("C:\\work\\app\\..\\other\\.\\src"), "C:/work/other/src");
  });

  test("POSIX paths: collapse, dot segments, roots", () => {
    assert.equal(canonicalPath("/a//b///c/"), "/a/b/c");
    assert.equal(canonicalPath("/"), "/");
    assert.equal(canonicalPath("///"), "/");
    assert.equal(canonicalPath("////a"), "/a");
    assert.equal(canonicalPath("/a/./b/../c"), "/a/c");
    assert.equal(canonicalPath("/../.."), "/");
    assert.equal(canonicalPath("/a/b/"), "/a/b");
  });

  test("UNC paths keep the leading //server/share root", () => {
    assert.equal(canonicalPath("//server/share/dir/"), "//server/share/dir");
    assert.equal(canonicalPath("//server/share"), "//server/share");
    assert.equal(canonicalPath("\\\\server\\share\\dir\\sub\\.."), "//server/share/dir");
    assert.equal(canonicalPath("//server//share///dir//"), "//server/share/dir");
    assert.equal(canonicalPath("//server/share/a/../b"), "//server/share/b");
    assert.equal(canonicalPath("//server/share/.."), "//server/share");
    assert.equal(canonicalPath("//"), "//");
  });

  test("relative paths and empty input", () => {
    assert.equal(canonicalPath("foo/bar/../baz"), "foo/baz");
    assert.equal(canonicalPath("./a/./b"), "a/b");
    assert.equal(canonicalPath("../a"), "a");
    assert.equal(canonicalPath("a/.."), "");
    assert.equal(canonicalPath("."), "");
    assert.equal(canonicalPath(""), "");
  });
});

describe("pathRoot", () => {
  test("returns drive, POSIX, UNC or empty root", () => {
    assert.equal(pathRoot("C:\\Users\\A"), "C:/");
    assert.equal(pathRoot("C:"), "C:/");
    assert.equal(pathRoot("C:\\"), "C:/");
    assert.equal(pathRoot("c:/x"), "c:/");
    assert.equal(pathRoot("/foo/bar"), "/");
    assert.equal(pathRoot("///foo"), "/");
    assert.equal(pathRoot("//server/share/dir"), "//server/share");
    assert.equal(pathRoot("\\\\server\\share"), "//server/share");
    assert.equal(pathRoot("//server"), "//");
    assert.equal(pathRoot("//"), "//");
    assert.equal(pathRoot("foo/bar"), "");
    assert.equal(pathRoot(""), "");
  });

  test("agrees with canonicalPath roots", () => {
    for (const input of ["C:\\a\\b", "C:", "/a/b", "///a", "//srv/share/a", "a/b", ""]) {
      const canonical = canonicalPath(input);
      const root = pathRoot(canonical);
      const ok =
        root === ""
          ? !canonical.startsWith("/") && !/^[a-zA-Z]:\//.test(canonical)
          : canonical === root || canonical.startsWith(root.endsWith("/") ? root : `${root}/`);
      assert.equal(ok, true, `canonicalPath(${JSON.stringify(input)}) = ${canonical}, pathRoot = ${root}`);
    }
  });
});

describe("samePath", () => {
  test("Linux paths are case-sensitive", () => {
    assert.equal(samePath("/A/b", "/a/b"), false);
    assert.equal(samePath("/A/b", "/A/b"), true);
    assert.equal(samePath("/A/b", "/A/b/"), true);
    assert.equal(samePath("/foo/../bar", "/bar"), true);
  });

  test("Windows drive paths are case-insensitive and accept backslashes", () => {
    assert.equal(samePath("C:/Users/A", "c:/users/a"), true);
    assert.equal(samePath("C:\\Users\\A\\", "c:/users/a"), true);
    assert.equal(samePath("C:/Users/A", "D:/Users/A"), false);
    assert.equal(samePath("C:/", "C:\\"), true);
    assert.equal(samePath("C:/foo/../bar", "c:/bar/"), true);
  });

  test("UNC paths are case-insensitive", () => {
    assert.equal(samePath("//SERVER/share/Dir", "//server/share/dir"), true);
    assert.equal(samePath("\\\\server\\share\\dir", "//SERVER/share/dir/"), true);
    assert.equal(samePath("//server/share/a", "//server/other/a"), false);
  });

  test("empty strings never match, mixed roots do not match", () => {
    assert.equal(samePath("", ""), false);
    assert.equal(samePath("", "/"), false);
    assert.equal(samePath("", "C:/"), false);
    assert.equal(samePath("/tmp/a", "C:/tmp/a"), false);
    assert.equal(samePath("/foo", "foo"), false);
    assert.equal(samePath("a/b", "a/b"), true);
  });
});

describe("pathsOverlap", () => {
  test("equal paths overlap", () => {
    assert.equal(pathsOverlap("/a/b", "/a/b"), true);
    assert.equal(pathsOverlap("/a/b/", "/a/b"), true);
    assert.equal(pathsOverlap("C:/Work", "c:/work"), true);
    assert.equal(pathsOverlap("C:/", "C:/"), true);
    assert.equal(pathsOverlap("//server/share", "//server/share/"), true);
  });

  test("nested directories overlap in both directions", () => {
    assert.equal(pathsOverlap("/foo", "/foo/bar"), true);
    assert.equal(pathsOverlap("/foo/bar/baz", "/foo"), true);
    assert.equal(pathsOverlap("C:/work/app", "C:/work/app/src/deep"), true);
    assert.equal(pathsOverlap("//server/share/a", "//server/share/a/b"), true);
  });

  test("sibling prefix trap does not overlap", () => {
    assert.equal(pathsOverlap("/foo", "/foobar"), false);
    assert.equal(pathsOverlap("/foo", "/foobar/x"), false);
    assert.equal(pathsOverlap("C:/foo", "C:/foobar"), false);
    assert.equal(pathsOverlap("//server/share", "//server/share2"), false);
  });

  test("drive roots overlap their children only on the same drive", () => {
    assert.equal(pathsOverlap("C:/", "C:/x"), true);
    assert.equal(pathsOverlap("C:/x/y", "C:/"), true);
    assert.equal(pathsOverlap("C:/", "D:/x"), false);
  });

  test("Linux root overlaps POSIX paths but not UNC paths", () => {
    assert.equal(pathsOverlap("/", "/foo"), true);
    assert.equal(pathsOverlap("/foo", "/"), true);
    assert.equal(pathsOverlap("/", "/"), true);
    assert.equal(pathsOverlap("/", "//server/share"), false);
    assert.equal(pathsOverlap("//server/share", "/"), false);
    assert.equal(pathsOverlap("/", "foo"), false);
  });

  test("UNC root and shares", () => {
    assert.equal(pathsOverlap("//server/share", "//server/share/x"), true);
    assert.equal(pathsOverlap("//server/share/x", "//server/share"), true);
    assert.equal(pathsOverlap("//server/share/a", "//server/other/a"), false);
    assert.equal(pathsOverlap("//server/share", "/server/share"), false);
  });

  test("Windows paths are case-insensitive, Linux paths are case-sensitive", () => {
    assert.equal(pathsOverlap("C:/Work/App", "c:/work/app/sub"), true);
    assert.equal(pathsOverlap("C:\\Work\\App", "c:/work/app"), true);
    assert.equal(pathsOverlap("C:/work/app", "c:/work/app2"), false);
    assert.equal(pathsOverlap("//SERVER/Share/Dir", "//server/share/dir/sub"), true);
    assert.equal(pathsOverlap("/Work/App", "/work/app"), false);
    assert.equal(pathsOverlap("/work/app", "/work/app/sub"), true);
  });

  test("canonicalizes . and .. before comparing", () => {
    assert.equal(pathsOverlap("/foo/bar/../baz", "/foo/baz"), true);
    assert.equal(pathsOverlap("/foo/./bar", "/foo/bar/x"), true);
    assert.equal(pathsOverlap("C:/foo/../bar", "c:/bar"), true);
    assert.equal(pathsOverlap("/foo/bar/../baz", "/foo/qux"), false);
  });

  test("non-overlapping roots and empty/relative paths", () => {
    assert.equal(pathsOverlap("/foo", "foo"), false);
    assert.equal(pathsOverlap("foo", "bar"), false);
    assert.equal(pathsOverlap("a", "ab"), false);
    assert.equal(pathsOverlap("", "/foo"), false);
    assert.equal(pathsOverlap("/foo", ""), false);
    assert.equal(pathsOverlap("", ""), false);
    assert.equal(pathsOverlap("C:/a", "/a"), false);
    assert.equal(pathsOverlap("C:/a", "//server/share/a"), false);
  });
});

describe("leafName", () => {
  test("returns the final path segment", () => {
    assert.equal(leafName("/a/b/c"), "c");
    assert.equal(leafName("/a/b/c/"), "c");
    assert.equal(leafName("/a/b/c///"), "c");
    assert.equal(leafName("C:\\Users\\Alice"), "Alice");
    assert.equal(leafName("C:/Users/Alice/"), "Alice");
    assert.equal(leafName("relative/dir/"), "dir");
    assert.equal(leafName("single"), "single");
  });

  test("UNC paths return the last segment", () => {
    assert.equal(leafName("//server/share/dir"), "dir");
    assert.equal(leafName("//server/share"), "share");
    assert.equal(leafName("\\\\server\\share\\dir\\"), "dir");
  });

  test("roots and empty input return empty string", () => {
    assert.equal(leafName("C:/"), "");
    assert.equal(leafName("C:\\"), "");
    assert.equal(leafName("C:"), "");
    assert.equal(leafName("/"), "");
    assert.equal(leafName("///"), "");
    assert.equal(leafName(""), "");
  });
});

describe("parseApiLocation", () => {
  test("flat response", () => {
    const parsed = parseApiLocation({
      directory: " /work/a ",
      project: { id: "proj-1", directory: " /work/a ", canonical: "/work/a", name: "Alpha" },
    });
    assert.equal(parsed.location, "/work/a");
    assert.equal(parsed.projectDirectory, "/work/a");
    assert.equal(parsed.project.id, "proj-1");
    assert.equal(parsed.project.name, "Alpha");
  });

  test("response wrapped in data", () => {
    const parsed = parseApiLocation({
      data: { directory: "/work/b", project: { id: "proj-2", canonical: "/work/b" } },
    });
    assert.equal(parsed.location, "/work/b");
    assert.equal(parsed.projectDirectory, "/work/b");
    assert.equal(parsed.project.id, "proj-2");
  });

  test("projectDirectory falls back from project.directory to project.canonical", () => {
    const canonical = parseApiLocation({
      data: { directory: "/work/c", project: { id: "p3", directory: "   ", canonical: " /work/canonical " } },
    });
    assert.equal(canonical.location, "/work/c");
    assert.equal(canonical.projectDirectory, "/work/canonical");

    const dirOnly = parseApiLocation({ directory: "/x", project: { directory: " /proj/dir " } });
    assert.equal(dirOnly.projectDirectory, "/proj/dir");

    const neither = parseApiLocation({ data: { directory: "/work/d", project: { id: "p4" } } });
    assert.equal(neither.projectDirectory, "");

    const badProject = parseApiLocation({ data: { directory: "/work/e", project: "not-an-object" } });
    assert.equal(badProject.location, "/work/e");
    assert.equal(badProject.projectDirectory, "");
    assert.equal(badProject.project, undefined);
  });

  test("flat response with directory keeps its own fields even if data is present", () => {
    const parsed = parseApiLocation({ directory: "/outer", data: { directory: "/inner" } });
    assert.equal(parsed.location, "/outer");
    assert.equal(parsed.projectDirectory, "");
    assert.equal(parsed.project, undefined);
  });

  test("invalid input yields empty result", () => {
    for (const bad of [undefined, null, {}, "nope", 42, { data: null }, { directory: 123 }, { directory: "   " }]) {
      const parsed = parseApiLocation(bad);
      assert.equal(parsed.location, "", `location for ${JSON.stringify(bad)}`);
      assert.equal(parsed.projectDirectory, "", `projectDirectory for ${JSON.stringify(bad)}`);
      assert.equal(parsed.project, undefined, `project for ${JSON.stringify(bad)}`);
    }
  });
});

// ---------------------------------------------------------------------------
// text
// ---------------------------------------------------------------------------

describe("fold", () => {
  test("folds Vietnamese đ/Đ and removes diacritics", () => {
    assert.equal(fold("Đặng Văn Đức"), "dang van duc");
    assert.equal(fold("đ"), "d");
    assert.equal(fold("Đ"), "d");
    assert.equal(fold("Tiếng Việt"), "tieng viet");
    assert.equal(fold("LÊ NGUYỄN"), "le nguyen");
    assert.equal(fold("Café"), "cafe");
  });

  test("lowercases, keeps punctuation and does not trim", () => {
    assert.equal(fold("  Foo BAR  "), "  foo bar  ");
    assert.equal(fold("ABC-123_x"), "abc-123_x");
    assert.equal(fold(""), "");
    assert.equal(fold("日本語"), "日本語");
  });
});

describe("initialOf", () => {
  test("empty or whitespace returns ?", () => {
    assert.equal(initialOf(""), "?");
    assert.equal(initialOf("   "), "?");
    assert.equal(initialOf(undefined), "?");
  });

  test("returns the uppercased first unicode character", () => {
    assert.equal(initialOf("  kanban"), "K");
    assert.equal(initialOf("đức"), "Đ");
    assert.equal(initialOf("Đức"), "Đ");
    assert.equal(initialOf("über"), "Ü");
    assert.equal(initialOf("日本語"), "日");
    assert.equal(initialOf("😀 smile"), "😀");
  });
});

describe("deriveTitle", () => {
  test("uses the first non-empty trimmed line", () => {
    assert.equal(deriveTitle("\n\n  First line  \nSecond line"), "First line");
    assert.equal(deriveTitle("Line one\r\nLine two"), "Line one");
    assert.equal(deriveTitle("   \n\t  Second \n Third"), "Second");
    assert.equal(deriveTitle("Single line"), "Single line");
  });

  test("falls back when the prompt has no text", () => {
    assert.equal(deriveTitle(""), "Task");
    assert.equal(deriveTitle("   \n\t  "), "Task");
    assert.equal(deriveTitle("", "Fallback"), "Fallback");
    assert.equal(deriveTitle("  \n  ", "Custom fallback"), "Custom fallback");
  });

  test("truncates titles longer than 64 chars to 61 chars plus ...", () => {
    const exactly64 = "a".repeat(64);
    assert.equal(deriveTitle(exactly64), exactly64);

    const len65 = "b".repeat(65);
    const truncated = deriveTitle(len65);
    assert.equal(truncated, "b".repeat(61) + "...");
    assert.equal(truncated.length, 64);
    assert.equal(truncated.endsWith("..."), true);

    assert.equal(deriveTitle(`${exactly64}\nsecond line`), exactly64);
    assert.equal(deriveTitle("  " + "c".repeat(70) + "  \nnext"), "c".repeat(61) + "...");
  });
});

describe("previewText", () => {
  test("collapses whitespace and trims", () => {
    assert.equal(previewText("  Hello   world\n\n  again \t now "), "Hello world again now");
    assert.equal(previewText(""), "");
    assert.equal(previewText("   \n\t "), "");
    assert.equal(previewText("one"), "one");
  });

  test("truncates text longer than 240 chars to 237 chars plus ...", () => {
    const exactly240 = "x".repeat(240);
    assert.equal(previewText(exactly240), exactly240);

    const p241 = previewText("y".repeat(241));
    assert.equal(p241, "y".repeat(237) + "...");
    assert.equal(p241.length, 240);

    const rawLong = "z ".repeat(150);
    const flat = rawLong.replace(/\s+/g, " ").trim();
    assert.equal(previewText(rawLong), flat.slice(0, 237) + "...");
    assert.equal(previewText(rawLong).length, 240);
  });
});

// ---------------------------------------------------------------------------
// models
// ---------------------------------------------------------------------------

function makeTranslator() {
  const calls = [];
  const t = (key, args) => {
    calls.push({ key, args });
    if (key === "variant.default") return "Default";
    return key;
  };
  t.calls = calls;
  return t;
}

describe("key builders", () => {
  test("modelKeyOf, projectKeyOf, modelCacheKey formats", () => {
    assert.equal(modelKeyOf("openai", "gpt-5"), "openai::gpt-5");
    assert.equal(modelKeyOf("", ""), "::");
    assert.equal(projectKeyOf("local", "proj-1"), "local\nproj-1");
    assert.equal(projectKeyOf("ssh:box", "p 1"), "ssh:box\np 1");
    assert.equal(modelCacheKey("local", "C:/work"), "local\nC:/work");
    assert.equal(modelCacheKey("ssh:box", "/home/me/app"), "ssh:box\n/home/me/app");
  });
});

describe("variantLabel", () => {
  test("known effort ids map to display labels", () => {
    assert.equal(variantLabel("none"), "None");
    assert.equal(variantLabel("minimal"), "Minimal");
    assert.equal(variantLabel("low"), "Low");
    assert.equal(variantLabel("medium"), "Medium");
    assert.equal(variantLabel("high"), "High");
    assert.equal(variantLabel("xhigh"), "XHigh");
    assert.equal(variantLabel("max"), "Max");
  });

  test("unknown ids are capitalized", () => {
    assert.equal(variantLabel("ultra"), "Ultra");
    assert.equal(variantLabel("custom-effort"), "Custom-effort");
  });

  test("prototype property names are not treated as known labels", () => {
    assert.equal(variantLabel("constructor"), "Constructor");
    assert.equal(variantLabel("toString"), "ToString");
    assert.equal(variantLabel("__proto__"), "__proto__");
  });

  test("empty/undefined use the fallback", () => {
    assert.equal(variantLabel(""), "Default");
    assert.equal(variantLabel(undefined), "Default");
    assert.equal(variantLabel("", "Mặc định"), "Mặc định");
    assert.equal(variantLabel(undefined, "Fallback"), "Fallback");
    assert.equal(variantLabel("high", "Fallback"), "High");
  });
});

describe("snapshotModel", () => {
  const model = {
    key: "openai::gpt-5",
    providerID: "openai",
    modelID: "gpt-5",
    name: "GPT-5",
    providerName: "OpenAI",
    label: "GPT-5 — OpenAI",
    variants: [
      { id: "low", label: "Low" },
      { id: "high", label: "High" },
    ],
    defaultVariant: "high",
  };

  test("keeps identity fields and resolves variantName", () => {
    const snap = snapshotModel(model, "high");
    assert.deepEqual(snap, {
      key: "openai::gpt-5",
      providerID: "openai",
      modelID: "gpt-5",
      name: "GPT-5",
      providerName: "OpenAI",
      variant: "high",
      variantName: "High",
    });
    assert.deepEqual(Object.keys(snap).sort(), [
      "key",
      "modelID",
      "name",
      "providerID",
      "providerName",
      "variant",
      "variantName",
    ]);
    assert.notEqual(snap, model);
  });

  test("empty variant yields empty variant and undefined variantName", () => {
    const empty = snapshotModel(model, "");
    assert.deepEqual(empty, {
      key: "openai::gpt-5",
      providerID: "openai",
      modelID: "gpt-5",
      name: "GPT-5",
      providerName: "OpenAI",
      variant: "",
      variantName: undefined,
    });
    assert.equal(Object.prototype.hasOwnProperty.call(empty, "variantName"), true);
    assert.equal(empty.variantName, undefined);

    const undef = snapshotModel(model, undefined);
    assert.equal(undef.variant, "");
    assert.equal(undef.variantName, undefined);
  });

  test("unknown variant ids are titled via variantLabel", () => {
    const snap = snapshotModel(model, "turbo");
    assert.equal(snap.variant, "turbo");
    assert.equal(snap.variantName, "Turbo");
  });
});

describe("normalizeModels", () => {
  test("filters disabled, non-chat, missing-id and duplicate entries", () => {
    const raw = [
      null,
      undefined,
      { providerID: "p", modelID: "ok-chat", name: "OK Chat", type: "chat" },
      { providerID: "p", modelID: "disabled", name: "Disabled", enabled: false },
      { providerID: "p", modelID: "enabled", name: "Enabled", enabled: true },
      { providerID: "p", modelID: "embed", name: "Embed", type: "embedding" },
      { providerID: "p", modelID: "untyped", name: "Untyped" },
      { modelID: "no-provider", name: "No Provider" },
      { providerID: 123, modelID: "bad-provider", name: "Bad Provider" },
      { providerID: "p", name: "No ID" },
      { providerID: "p", modelID: "", name: "Empty ID" },
      { providerID: "p", modelID: "ok-chat", name: "Duplicate Chat" },
      { providerID: "p", id: "legacy", name: "Legacy" },
      { providerID: "p", modelID: "", id: "fallback-id", name: "Fallback" },
      { providerID: "p", modelID: "both", id: "ignored-id", name: "Both" },
    ];
    const t = makeTranslator();
    const out = normalizeModels(raw, () => undefined, t);

    assert.deepEqual(out.map((m) => m.key).sort(), [
      "p::both",
      "p::enabled",
      "p::fallback-id",
      "p::legacy",
      "p::ok-chat",
      "p::untyped",
    ]);
    assert.equal(out.find((m) => m.key === "p::ok-chat").name, "OK Chat");
    assert.equal(out.find((m) => m.key === "p::legacy").modelID, "legacy");
    assert.equal(out.find((m) => m.key === "p::fallback-id").modelID, "fallback-id");
    assert.equal(out.find((m) => m.key === "p::both").modelID, "both");
    assert.equal(t.calls.some((c) => c.key === "variant.default"), true);
  });

  test("non-array input yields an empty list", () => {
    for (const bad of [null, undefined, "nope", {}, 42]) {
      assert.deepEqual(normalizeModels(bad, () => undefined, makeTranslator()), []);
    }
  });

  test("uses host info names with fallbacks to API names, providerID and modelID", () => {
    const infoMap = {
      "openai::gpt-5": { providerName: "OpenAI", modelName: "GPT-5 (host)" },
      "openai::gpt-5-mini": { providerName: "OpenAI", modelName: "Host Mini" },
      "anthropic::claude": { providerName: "  Anthropic  ", modelName: "  Claude Host  " },
      "blank::model": { providerName: "   ", modelName: "   " },
    };
    const infoOf = (providerID, modelID) => infoMap[`${providerID}::${modelID}`];
    const raw = [
      { providerID: "openai", modelID: "gpt-5", name: "GPT-5 API", type: "chat" },
      { providerID: "openai", modelID: "gpt-5-mini", name: "  GPT-5 Mini  " },
      { providerID: "anthropic", modelID: "claude" },
      { providerID: "blank", modelID: "model", name: "  " },
      { providerID: "nohost", modelID: "m1" },
    ];
    const byKey = Object.fromEntries(normalizeModels(raw, infoOf, makeTranslator()).map((m) => [m.key, m]));

    assert.deepEqual(byKey["openai::gpt-5"], {
      key: "openai::gpt-5",
      providerID: "openai",
      modelID: "gpt-5",
      name: "GPT-5 API",
      providerName: "OpenAI",
      label: "GPT-5 API — OpenAI",
      variants: [],
      defaultVariant: "",
    });
    assert.equal(byKey["openai::gpt-5-mini"].name, "GPT-5 Mini");
    assert.equal(byKey["openai::gpt-5-mini"].providerName, "OpenAI");
    assert.equal(byKey["openai::gpt-5-mini"].label, "GPT-5 Mini — OpenAI");
    assert.equal(byKey["anthropic::claude"].name, "Claude Host");
    assert.equal(byKey["anthropic::claude"].providerName, "Anthropic");
    assert.equal(byKey["anthropic::claude"].label, "Claude Host — Anthropic");
    assert.equal(byKey["blank::model"].providerName, "blank");
    assert.equal(byKey["blank::model"].name, "model");
    assert.equal(byKey["blank::model"].label, "model — blank");
    assert.equal(byKey["nohost::m1"].name, "m1");
    assert.equal(byKey["nohost::m1"].providerName, "nohost");
    assert.equal(byKey["nohost::m1"].label, "m1 — nohost");

    const [nullInfo] = normalizeModels([{ providerID: "x", modelID: "y" }], () => null, makeTranslator());
    assert.equal(nullInfo.name, "y");
    assert.equal(nullInfo.providerName, "x");
  });

  test("dedupes variants, filters invalid ones and labels them", () => {
    const t = makeTranslator();
    const raw = [
      {
        providerID: "p",
        modelID: "m",
        name: "Variants",
        variants: [
          { id: "low" },
          { id: "high" },
          { id: "low" },
          { id: "turbo" },
          { id: "" },
          { id: 42 },
          null,
          {},
        ],
        experimental: { defaultVariant: "high" },
      },
      {
        providerID: "p",
        modelID: "m2",
        name: "Missing default",
        variants: [{ id: "low" }],
        experimental: { defaultVariant: "max" },
      },
      {
        providerID: "p",
        modelID: "m3",
        name: "No default",
        variants: [{ id: "medium" }, { id: "none" }, { id: "minimal" }, { id: "xhigh" }, { id: "max" }, { id: "low" }],
      },
      { providerID: "p", modelID: "m4", name: "No variants array", variants: "nope", experimental: { defaultVariant: "high" } },
    ];
    const byKey = Object.fromEntries(normalizeModels(raw, () => undefined, t).map((m) => [m.key, m]));

    assert.deepEqual(byKey["p::m"].variants, [
      { id: "low", label: "Low" },
      { id: "high", label: "High" },
      { id: "turbo", label: "Turbo" },
    ]);
    assert.equal(byKey["p::m"].defaultVariant, "high");
    assert.equal(byKey["p::m2"].defaultVariant, "");
    assert.equal(byKey["p::m3"].defaultVariant, "");
    assert.equal(byKey["p::m4"].defaultVariant, "");
    assert.deepEqual(byKey["p::m3"].variants, [
      { id: "medium", label: "Medium" },
      { id: "none", label: "None" },
      { id: "minimal", label: "Minimal" },
      { id: "xhigh", label: "XHigh" },
      { id: "max", label: "Max" },
      { id: "low", label: "Low" },
    ]);
    assert.deepEqual(byKey["p::m4"].variants, []);
    assert.equal(t.calls.filter((c) => c.key === "variant.default").length, 1);
  });

  test("sorts by model name then provider name", () => {
    const raw = [
      { providerID: "p2", modelID: "g", name: "Gamma" },
      { providerID: "p1", modelID: "a", name: "Alpha" },
      { providerID: "p0", modelID: "b", name: "Beta" },
      { providerID: "pz", modelID: "same1", name: "Same" },
      { providerID: "pa", modelID: "same2", name: "Same" },
    ];
    const providerNames = {
      p2: "P2",
      p1: "P1",
      p0: "P0",
      pz: "Zeta Provider",
      pa: "Acme Provider",
    };
    const infoOf = (providerID) => ({ providerName: providerNames[providerID] });
    const out = normalizeModels(raw, infoOf, makeTranslator());
    assert.deepEqual(out.map((m) => m.key), ["p1::a", "p0::b", "p2::g", "pa::same2", "pz::same1"]);
    assert.deepEqual(out.map((m) => m.label), [
      "Alpha — P1",
      "Beta — P0",
      "Gamma — P2",
      "Same — Acme Provider",
      "Same — Zeta Provider",
    ]);
  });
});

// ---------------------------------------------------------------------------
// tasks
// ---------------------------------------------------------------------------

describe("hasBusyConflict", () => {
  const serverOf = (t) => t.server || "local";
  const starting = (...ids) => new Set(ids);
  const task = (over = {}) => ({ id: "t", status: "todo", directory: "/work/app", ...over });

  test("same server + same directory doing conflicts", () => {
    assert.equal(
      hasBusyConflict([task({ id: "a", status: "doing" })], starting(), "b", "local", "/work/app", serverOf),
      true,
    );
  });

  test("nested directories conflict in both directions", () => {
    const parent = task({ id: "a", status: "doing", directory: "/work/app" });
    assert.equal(hasBusyConflict([parent], starting(), "b", "local", "/work/app/sub", serverOf), true);
    const child = task({ id: "a", status: "doing", directory: "/work/app/sub" });
    assert.equal(hasBusyConflict([child], starting(), "b", "local", "/work/app", serverOf), true);
    assert.equal(hasBusyConflict([parent], starting(), "b", "local", "/work/app2", serverOf), false);
  });

  test("a task in the starting set conflicts even when not yet doing", () => {
    assert.equal(
      hasBusyConflict([task({ id: "a", status: "todo" })], starting("a"), "b", "local", "/work/app", serverOf),
      true,
    );
    assert.equal(
      hasBusyConflict([task({ id: "a", status: "queued" })], starting("a"), "b", "local", "/work/app", serverOf),
      true,
    );
    assert.equal(
      hasBusyConflict([task({ id: "a", status: "todo" })], starting("other"), "b", "local", "/work/app", serverOf),
      false,
    );
  });

  test("other server never conflicts", () => {
    assert.equal(
      hasBusyConflict([task({ id: "a", status: "doing", server: "ssh:box" })], starting(), "b", "local", "/work/app", serverOf),
      false,
    );
    assert.equal(
      hasBusyConflict([task({ id: "a", status: "doing", server: "local" })], starting(), "b", "ssh:box", "/work/app", serverOf),
      false,
    );
  });

  test("the task itself is ignored", () => {
    assert.equal(
      hasBusyConflict([task({ id: "a", status: "doing" })], starting("a"), "a", "local", "/work/app", serverOf),
      false,
    );
  });

  test("non-doing, non-starting tasks are ignored", () => {
    for (const status of ["todo", "queued", "done", "failed"]) {
      assert.equal(
        hasBusyConflict([task({ id: "a", status })], starting(), "b", "local", "/work/app", serverOf),
        false,
        `status ${status} should not conflict`,
      );
    }
  });

  test("Windows paths compare case-insensitively and across slash styles", () => {
    assert.equal(
      hasBusyConflict([task({ id: "a", status: "doing", directory: "C:\\Work\\App" })], starting(), "b", "local", "c:/work/app", serverOf),
      true,
    );
    assert.equal(
      hasBusyConflict([task({ id: "a", status: "doing", directory: "C:/Work/App" })], starting(), "b", "local", "c:/work/app/sub", serverOf),
      true,
    );
    assert.equal(
      hasBusyConflict([task({ id: "a", status: "doing", directory: "C:/Work/App" })], starting(), "b", "local", "c:/work/apple", serverOf),
      false,
    );
  });

  test("Linux paths compare case-sensitively", () => {
    assert.equal(
      hasBusyConflict([task({ id: "a", status: "doing", directory: "/Work/App" })], starting(), "b", "local", "/work/app", serverOf),
      false,
    );
    assert.equal(
      hasBusyConflict([task({ id: "a", status: "doing", directory: "/work/app" })], starting(), "b", "local", "/work/app/sub", serverOf),
      true,
    );
  });

  test("matches any other active task in the list; empty directories do not conflict", () => {
    const tasks = [
      task({ id: "a", status: "done" }),
      task({ id: "c", status: "doing" }),
    ];
    assert.equal(hasBusyConflict(tasks, starting(), "b", "local", "/work/app", serverOf), true);
    assert.equal(
      hasBusyConflict([task({ id: "a", status: "doing", directory: "" })], starting(), "b", "local", "", serverOf),
      false,
    );
    assert.equal(
      hasBusyConflict([task({ id: "a", status: "doing", server: undefined })], starting(), "b", "local", "/work/app", serverOf),
      true,
    );
  });
});

describe("compareTasksInColumn", () => {
  const task = (over) => ({ id: "x", status: "todo", directory: "/d", ...over });

  test("doing: ascending startedAt (missing = 0), ignores updatedAt", () => {
    const d1 = task({ id: "d1", status: "doing", startedAt: 100, updatedAt: 999 });
    const d2 = task({ id: "d2", status: "doing", startedAt: 200, updatedAt: 1 });
    const d3 = task({ id: "d3", status: "doing" });
    const d4 = task({ id: "d4", status: "doing", startedAt: 100 });

    assert.ok(compareTasksInColumn("doing", d1, d2) < 0);
    assert.ok(compareTasksInColumn("doing", d2, d1) > 0);
    assert.equal(compareTasksInColumn("doing", d1, d4), 0);
    assert.ok(compareTasksInColumn("doing", d3, d1) < 0);
    assert.deepEqual(
      [d2, d3, d1, d4].sort((a, b) => compareTasksInColumn("doing", a, b)).map((x) => x.id),
      ["d3", "d1", "d4", "d2"],
    );
  });

  test("queued: ascending queuedAt with updatedAt fallback", () => {
    const q1 = task({ id: "q1", status: "queued", queuedAt: 500, updatedAt: 10 });
    const q2 = task({ id: "q2", status: "queued", queuedAt: 300, updatedAt: 999 });
    const q3 = task({ id: "q3", status: "queued", updatedAt: 400 });
    const q4 = task({ id: "q4", status: "queued" });
    const q5 = task({ id: "q5", status: "queued", queuedAt: 500, updatedAt: 42 });

    assert.ok(compareTasksInColumn("queued", q1, q2) > 0);
    assert.ok(compareTasksInColumn("queued", q2, q3) < 0);
    assert.ok(compareTasksInColumn("queued", q3, q1) < 0);
    assert.ok(compareTasksInColumn("queued", q4, q2) < 0);
    assert.equal(compareTasksInColumn("queued", q1, q5), 0);
    // queuedAt = 0 is a real value (nullish coalescing, not truthiness)
    assert.ok(
      compareTasksInColumn(
        "queued",
        task({ id: "z", status: "queued", queuedAt: 0, updatedAt: 999 }),
        task({ id: "o", status: "queued", queuedAt: 1, updatedAt: 0 }),
      ) < 0,
    );
    assert.deepEqual(
      [q1, q2, q3, q4].sort((a, b) => compareTasksInColumn("queued", a, b)).map((x) => x.id),
      ["q4", "q2", "q3", "q1"],
    );
  });

  test("todo and done: descending updatedAt (missing = 0)", () => {
    const u1 = task({ id: "u1", updatedAt: 100 });
    const u2 = task({ id: "u2", updatedAt: 300 });
    const u3 = task({ id: "u3", updatedAt: 200 });
    const u4 = task({ id: "u4" });

    assert.ok(compareTasksInColumn("todo", u2, u1) < 0);
    assert.ok(compareTasksInColumn("todo", u1, u2) > 0);
    assert.equal(compareTasksInColumn("todo", task({ id: "a", updatedAt: 5 }), task({ id: "b", updatedAt: 5 })), 0);
    assert.deepEqual(
      [u1, u2, u3, u4].sort((a, b) => compareTasksInColumn("todo", a, b)).map((x) => x.id),
      ["u2", "u3", "u1", "u4"],
    );
    assert.deepEqual(
      [u1, u2, u3, u4].sort((a, b) => compareTasksInColumn("done", a, b)).map((x) => x.id),
      ["u2", "u3", "u1", "u4"],
    );
    assert.ok(
      compareTasksInColumn(
        "done",
        task({ id: "a", status: "done", updatedAt: 10, startedAt: 1 }),
        task({ id: "b", status: "done", updatedAt: 20, startedAt: 5 }),
      ) > 0,
    );
  });
});

describe("homeTaskOrder", () => {
  const task = (over) => ({ id: "x", status: "todo", directory: "/d", ...over });

  test("orders doing -> queued -> todo -> failed -> done and sorts within each group", () => {
    const tasks = [
      task({ id: "done-old", status: "done", updatedAt: 10 }),
      task({ id: "todo-old", status: "todo", updatedAt: 100 }),
      task({ id: "failed-new", status: "failed", updatedAt: 700 }),
      task({ id: "doing-late", status: "doing", startedAt: 300, updatedAt: 1 }),
      task({ id: "queued-late", status: "queued", queuedAt: 200, updatedAt: 999 }),
      task({ id: "todo-new", status: "todo", updatedAt: 500 }),
      task({ id: "done-new", status: "done", updatedAt: 600 }),
      task({ id: "queued-early", status: "queued", queuedAt: 100, updatedAt: 5 }),
      task({ id: "doing-early", status: "doing", startedAt: 100, updatedAt: 50 }),
      task({ id: "failed-old", status: "failed", updatedAt: 50 }),
    ];
    const original = tasks.map((x) => x.id);
    const ordered = homeTaskOrder(tasks);

    assert.deepEqual(ordered.map((x) => x.id), [
      "doing-early",
      "doing-late",
      "queued-early",
      "queued-late",
      "todo-new",
      "todo-old",
      "failed-new",
      "failed-old",
      "done-new",
      "done-old",
    ]);
    assert.notEqual(ordered, tasks);
    assert.deepEqual(tasks.map((x) => x.id), original);
  });

  test("queued falls back to updatedAt; unknown statuses rank last; empty list", () => {
    assert.deepEqual(homeTaskOrder([]), []);
    const queued = [
      task({ id: "q-late", status: "queued", updatedAt: 300 }),
      task({ id: "q-early", status: "queued", updatedAt: 100 }),
      task({ id: "q-mid", status: "queued", updatedAt: 200 }),
    ];
    assert.deepEqual(homeTaskOrder(queued).map((x) => x.id), ["q-early", "q-mid", "q-late"]);

    const withUnknown = [
      task({ id: "unknown", status: "archived", updatedAt: 5 }),
      task({ id: "done", status: "done", updatedAt: 1 }),
      task({ id: "todo", status: "todo", updatedAt: 2 }),
    ];
    assert.deepEqual(homeTaskOrder(withUnknown).map((x) => x.id), ["todo", "done", "unknown"]);
  });
});

// ---------------------------------------------------------------------------
// queue ordering
// ---------------------------------------------------------------------------

describe("queue ordering helpers", () => {
  const task = (over) => ({ id: "t", status: "queued", queuedAt: 0, updatedAt: 0, ...over });

  test("compareQueued orders legacy tasks by queuedAt and explicit queueOrder numerically", () => {
    const legacyLate = task({ id: "late", queuedAt: 200 });
    const legacyEarly = task({ id: "early", queuedAt: 100 });
    const ordered2 = task({ id: "o2", queueOrder: 2, queuedAt: 300 });
    const ordered1 = task({ id: "o1", queueOrder: 1, queuedAt: 400 });

    assert.deepEqual(
      [ordered2, legacyLate, ordered1, legacyEarly].sort(compareQueued).map((t) => t.id),
      ["early", "late", "o1", "o2"],
      "legacy tasks come first, then explicit queueOrder",
    );
    assert.ok(compareTasksInColumn("queued", ordered1, ordered2) < 0);
  });

  test("appendToQueue appends at the end and normalizes existing queued tasks", () => {
    const tasks = [
      task({ id: "legacy", queuedAt: 100 }),
      task({ id: "second", queueOrder: 1, queuedAt: 500 }),
      { id: "target", status: "todo", updatedAt: 1, error: "old", finishedAt: 9 },
    ];
    const next = appendToQueue(tasks, "target", 900);
    const byId = Object.fromEntries(next.map((t) => [t.id, t]));

    assert.equal(byId.legacy.queueOrder, 1);
    assert.equal(byId.second.queueOrder, 2);
    assert.equal(byId.target.status, "queued");
    assert.equal(byId.target.queueOrder, 3);
    assert.equal(byId.target.queuedAt, 900);
    assert.equal(byId.target.updatedAt, 900);
    assert.equal(byId.target.error, undefined);
    assert.equal(byId.target.finishedAt, undefined);
  });

  test("moveQueuedTask swaps positions and rejects out-of-range moves", () => {
    const tasks = [
      task({ id: "a", queueOrder: 1 }),
      task({ id: "b", queueOrder: 2 }),
      task({ id: "c", queueOrder: 3 }),
      { id: "done", status: "done", queueOrder: 7 },
    ];

    const up = moveQueuedTask(tasks, "c", -1);
    const order = (list) => Object.fromEntries(list.filter((t) => t.status === "queued").map((t) => [t.id, t.queueOrder]));
    assert.deepEqual(order(up), { a: 1, c: 2, b: 3 });
    assert.equal(up.find((t) => t.id === "done").queueOrder, undefined, "stale order is cleared off other lanes");

    const down = moveQueuedTask(tasks, "a", 1);
    assert.deepEqual(order(down), { b: 1, a: 2, c: 3 });
    assert.equal(moveQueuedTask(tasks, "a", -1), null);
    assert.equal(moveQueuedTask(tasks, "c", 1), null);
    assert.equal(moveQueuedTask(tasks, "done", -1), null);
    assert.equal(moveQueuedTask(tasks, "missing", 1), null);
  });
});
