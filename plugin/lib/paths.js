// Plain CommonJS (no TypeScript syntax) so the host runtime can load it without a compiler.

const paths = (() => {
  function isWindowsDrivePath(value) {
    return value.length >= 2 && /^[a-zA-Z]:/.test(value);
  }

  // Windows drive, UNC and backslash paths are matched case-insensitively.
  function isWindowsStylePath(value) {
    return isWindowsDrivePath(value) || value.startsWith("//") || value.includes("\\");
  }

  // Collapses duplicate slashes except a leading UNC "//" where both slashes are significant.
  function normalizePathInput(input) {
    const value = (input || "").replace(/\\/g, "/");
    const collapse = (s) => {
      let out = "";
      for (const ch of s) {
        if (!(ch === "/" && out.endsWith("/"))) out += ch;
      }
      return out;
    };
    let out = value.startsWith("//") && !value.startsWith("///") ? `//${collapse(value.slice(2))}` : collapse(value);
    if (/^[a-zA-Z]:$/.test(out)) out += "/";
    return out;
  }

  function pathRoot(input) {
    const value = normalizePathInput(input);
    if (value.startsWith("//")) {
      const parts = value.slice(2).split("/");
      return parts[0] && parts[1] ? `//${parts[0]}/${parts[1]}` : "//";
    }
    if (value.startsWith("/")) return "/";
    if (/^[a-zA-Z]:\//.test(value)) return value.slice(0, 3);
    return "";
  }

  function canonicalPath(input) {
    const value = normalizePathInput(input);
    if (!value) return "";
    const root = pathRoot(value);
    const out = [];
    for (const part of value.slice(root.length).split("/")) {
      if (!part || part === ".") continue;
      if (part === "..") out.pop();
      else out.push(part);
    }
    if (!out.length) return root;
    const prefix = root ? (root.endsWith("/") ? root : `${root}/`) : "";
    return prefix + out.join("/");
  }

  function comparePaths(a, b) {
    const x = canonicalPath(a || "");
    const y = canonicalPath(b || "");
    if (isWindowsStylePath(a || "") || isWindowsStylePath(b || "")) {
      return [x.toLowerCase(), y.toLowerCase()];
    }
    return [x, y];
  }

  function samePath(a, b) {
    const [x, y] = comparePaths(a, b);
    return !!x && x === y;
  }

  function isAncestorPath(parent, child) {
    if (parent === "/") return child.startsWith("/") && !child.startsWith("//");
    if (parent === "//") return child.startsWith("//");
    const prefix = parent.endsWith("/") ? parent : `${parent}/`;
    return child.startsWith(prefix);
  }

  function pathsOverlap(a, b) {
    const [x, y] = comparePaths(a, b);
    if (!x || !y) return false;
    return x === y || isAncestorPath(x, y) || isAncestorPath(y, x);
  }

  function leafName(path) {
    const parts = (path || "").split(/[\\/]+/).filter((part) => part.length > 0);
    const last = parts.length ? parts[parts.length - 1] : "";
    if (!last || /^[a-zA-Z]:$/.test(last)) return "";
    return last;
  }

  // Accepts both flat and `data`-wrapped /api/location responses (legacy API envelope).
  function parseApiLocation(raw) {
    let root = raw;
    if (root && root.data && typeof root.data === "object" && !root.directory && !root.project) {
      root = root.data;
    }
    const location = typeof root?.directory === "string" ? root.directory.trim() : "";
    const project = root?.project && typeof root.project === "object" ? root.project : undefined;
    const projectDirectory =
      (typeof project?.directory === "string" && project.directory.trim()) ||
      (typeof project?.canonical === "string" && project.canonical.trim()) ||
      "";
    return { location, projectDirectory, project };
  }

  return {
    isWindowsDrivePath,
    isWindowsStylePath,
    canonicalPath,
    pathRoot,
    samePath,
    pathsOverlap,
    leafName,
    parseApiLocation,
  };
})();

module.exports = paths;
