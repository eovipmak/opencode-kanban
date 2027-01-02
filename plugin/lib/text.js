const text = (() => {
  function fold(text) {
    let out = (text || "").replace(/[đĐ]/g, "d");
    try {
      out = out.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    } catch {
      // Environment without String.normalize: fall back to basic accent-insensitive matching.
    }
    return out.toLowerCase();
  }

  function initialOf(text) {
    const trimmed = (text || "").trim();
    if (!trimmed) return "?";
    return Array.from(trimmed)[0].toUpperCase();
  }

  function deriveTitle(prompt, fallback = "Task") {
    const firstLine =
      prompt
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find((line) => line.length > 0) ?? fallback;
    return firstLine.length > 64 ? `${firstLine.slice(0, 61)}...` : firstLine;
  }

  function previewText(prompt) {
    const flat = prompt.replace(/\s+/g, " ").trim();
    return flat.length > 240 ? `${flat.slice(0, 237)}...` : flat;
  }

  return { fold, initialOf, deriveTitle, previewText };
})();

module.exports = text;
