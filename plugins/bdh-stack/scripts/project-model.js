// .bdh-stack/project.md as data for the planet's Project tab: the project's title, the facts
// at its top ("Concept: ...", "Stack: ..."), and each "## Section" as a list of points. A
// point is a bullet, a numbered line or a plain line; "Key: value" gives it a key ("Fast:
// node --test", "designer: never flatten..."). Pure: no I/O here; planet.js reads the file.

export const MAX_SECTIONS = 24
export const MAX_POINTS = 60
export const MAX_TEXT = 600
const MAX_KEY = 32

/** @typedef {{ key: string, text: string }} Point */
/** @typedef {{ name: string, points: Point[] }} Section */

/** @param {string} s */
const clip = s => (s.length > MAX_TEXT ? s.slice(0, MAX_TEXT - 1) + '…' : s)
/** Control characters out, spaces folded. @param {string} s */
const clean = s => s.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim()

/** "Key: value" when the key is a short plain name, else the whole text. @param {string} body @returns {Point} */
function pointOf(body) {
  const m = /^([A-Za-z][\w .&/+-]*?):\s+(\S.*)$/.exec(body)
  if (m && (m[1] ?? '').length <= MAX_KEY) return { key: clean(m[1] ?? ''), text: clip(clean(m[2] ?? '')) }
  return { key: '', text: clip(clean(body)) }
}

/**
 * The project file as { title, facts, sections }. Lines before the first "## " heading
 * that read "Key: value" are facts; any other line there goes to a section with no name.
 * Each section keeps at most MAX_POINTS points, and there are at most MAX_SECTIONS.
 * @param {string} text
 * @returns {{ title: string, facts: Point[], sections: Section[] }}
 */
export function parseProject(text) {
  let title = ''
  /** @type {Point[]} */
  const facts = []
  /** @type {Section[]} */
  const sections = []
  /** @type {Section | null} */
  let cur = null
  let fence = false
  for (const raw of String(text ?? '').replace(/^﻿/, '').split(/\r?\n/)) {
    const line = raw.trim()
    if (/^(```|~~~)/.test(line)) {
      fence = !fence
      continue
    }
    if (fence || !line || /^<!--.*-->$/.test(line)) continue
    const h1 = /^#\s+(.+)$/.exec(line)
    if (h1 && !title && !cur && !facts.length) {
      title = clip(clean(h1[1] ?? ''))
      continue
    }
    const h = /^#{1,6}\s+(.+)$/.exec(line)
    if (h) {
      if (sections.length >= MAX_SECTIONS) break
      cur = { name: clip(clean(h[1] ?? '')), points: [] }
      sections.push(cur)
      continue
    }
    const bullet = /^(?:[-*+]|\d{1,3}[.)])\s+(.*)$/.exec(line)
    const p = pointOf(bullet ? (bullet[1] ?? '') : line)
    if (!p.text) continue
    if (!cur && !bullet && p.key) {
      if (facts.length < MAX_POINTS) facts.push(p)
      continue
    }
    if (!cur) {
      cur = { name: '', points: [] }
      sections.push(cur)
    }
    if (cur.points.length < MAX_POINTS) cur.points.push(p)
  }
  return { title, facts, sections: sections.filter(s => s.points.length) }
}
