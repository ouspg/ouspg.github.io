//! The mutator for the fuzzing demonstration on the Research page.
//!
//! The document lives in this module's memory and every change is made in place, so a mutation costs
//! microseconds and nothing is copied as text. JavaScript writes the file into `buffer()`, calls
//! `mutate()`, and hands the bytes to the browser to draw. `commit()` and `rollback()` keep the last
//! version the browser could read; `keep_original()` and `reset()` return to the starting file.
//!
//! Blind changes know nothing about the format, like those in src/lib/mutate.ts: 0 boundary value,
//! 1 repetition, 2 special characters, 3 bit flip, 4 overlong field. SVG-aware changes edit the drawing
//! with the format's own parts, as a fuzzer with a dictionary of the format would: 5 rotate, 6 scale,
//! 7 skew, 8 mirror, 9 recolour, 10 hide, 11 fade, 12 outline, 13 animate, 14 duplicate, 15 dash,
//! 16 fill rule, 17 gradient, 18 pattern, 19 broken reference, 20 blur, 21 distort, 22 clip,
//! 23 path command, 24 arc, 25 reorder, 26 zoom, 27 text on path, 28 style rule, 29 translate, 30 swap fills,
//! 31 drop shadow. The additional blind changes are 32 delete byte, 33 repeat byte and 34 delete sequence.
//! Build with `vp run wasm`.

#![no_std]

use core::fmt::{self, Write};
use core::ops::Range;
use core::ptr::{addr_of, addr_of_mut, copy, copy_nonoverlapping};

/// Room for each copy of the document. Changes that would grow it past this are skipped.
const CAP: usize = 2 << 20;
/// How far from a random place to look for a number or word.
const SEARCH: usize = 4096;

static mut DOC: [u8; CAP] = [0; CAP];
static mut BACK: [u8; CAP] = [0; CAP];
static mut ORIGINAL: [u8; CAP] = [0; CAP];
static mut LEN: usize = 0;
static mut BACK_LEN: usize = 0;
static mut ORIGINAL_LEN: usize = 0;
static mut STATE: u32 = 0x9e37_79b9;
static mut AT: usize = 0;
static mut SPAN: usize = 0;
static mut AWARE: bool = false;
static mut MOTION: bool = true;
static mut ENABLED: u64 = u64::MAX;
/// The seed file's view box, x, y, width and height, which every zoom is measured from. A width of 0 means none.
static mut VIEW: [f64; 4] = [0.0; 4];

const BOUNDARIES: [&[u8]; 8] = [
    b"0", b"-1", b"255", b"65536", b"2147483648", b"-2147483649", b"4294967296", b"18446744073709551616",
];
// A real null byte and line break: the demonstration shows them as ␀ and ␍␊.
const SPECIALS: [&[u8]; 8] = [b"%n%s%n", b"../../../../", b"%00", b"\0", b"'\"", b"\r\n", b"{{7*7}}", b"\\\\\\"];

/// The elements that SVG-aware changes edit: those that draw.
const ELEMENTS: [&[u8]; 10] =
    [b"path", b"g", b"circle", b"ellipse", b"rect", b"line", b"polyline", b"polygon", b"text", b"use"];
const COLOURS: [&[u8]; 8] = [b"#e6194b", b"#3cb44b", b"#4363d8", b"#f58231", b"#911eb4", b"#42d4f4", b"#f032e6", b"#bfef45"];
/// The commands of path data, in capitals: absolute. Small letters are relative.
const COMMANDS: &[u8] = b"MLHVCSQTAZ";

#[cfg(not(test))]
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

fn doc() -> *mut u8 {
    addr_of_mut!(DOC).cast()
}

fn len() -> usize {
    unsafe { LEN }
}

/// The document, to read only until the next change is written.
fn document() -> &'static [u8] {
    unsafe { core::slice::from_raw_parts(doc().cast_const(), len()) }
}

fn byte(i: usize) -> u8 {
    unsafe { *doc().add(i) }
}

// xorshift32: fast, and good enough to choose places and values.
fn next() -> u32 {
    unsafe {
        let mut x = STATE;
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        STATE = x;
        x
    }
}

fn below(n: usize) -> usize {
    ((next() as u64 * n as u64) >> 32) as usize
}

/// The run of bytes matching `test` nearest after a random place, wrapping at the end.
fn find_run(test: fn(u8) -> bool) -> Option<(usize, usize)> {
    let n = len();
    if n == 0 {
        return None;
    }
    let from = below(n);
    let hit = (0..SEARCH.min(n)).map(|step| (from + step) % n).find(|&i| test(byte(i)))?;
    let mut start = hit;
    while start > 0 && test(byte(start - 1)) {
        start -= 1;
    }
    let mut end = hit + 1;
    while end < n && test(byte(end)) {
        end += 1;
    }
    Some((start, end))
}

fn is_word(b: u8) -> bool {
    b.is_ascii_alphanumeric()
}

fn is_digit(b: u8) -> bool {
    b.is_ascii_digit()
}

/// Replaces `start..end` with `insert`, moving the rest of the document, and records the change.
fn replace(start: usize, end: usize, insert: &[u8]) -> bool {
    let n = len();
    let grown = n - (end - start) + insert.len();
    if grown > CAP || (grown == n && &document()[start..end] == insert) {
        return false;
    }
    unsafe {
        if grown != n { copy(doc().add(end), doc().add(start + insert.len()), n - end); }
        copy_nonoverlapping(insert.as_ptr(), doc().add(start), insert.len());
        LEN = grown;
        AT = start;
        SPAN = insert.len();
    }
    true
}

fn boundary_value() -> bool {
    let Some((start, end)) = find_run(is_digit) else { return false };
    let mut index = below(BOUNDARIES.len());
    if &document()[start..end] == BOUNDARIES[index] {
        index = (index + 1 + below(BOUNDARIES.len() - 1)) % BOUNDARIES.len();
    }
    replace(start, end, BOUNDARIES[index])
}

fn repetition() -> bool {
    let Some((start, end)) = find_run(is_word) else { return false };
    let word = (end - start).min(64);
    let times = 3 + below(6);
    let mut copies = Text::new();
    for _ in 0..times {
        copies.copy(end - word, end);
    }
    copies.write(end, end)
}

fn special_characters() -> bool {
    let Some((start, end)) = find_run(is_word) else { return false };
    let at = if next() & 1 == 0 { start } else { end };
    replace(at, at, SPECIALS[below(SPECIALS.len())])
}

fn bit_flip() -> bool {
    let n = len();
    for _ in 0..12 {
        if n == 0 {
            return false;
        }
        let at = below(n);
        let b = byte(at);
        let flipped = b ^ (1 << below(7));
        // Only ASCII, and only flips that land on a visible character, as in mutate.ts.
        if b != b' ' && b < 0x80 && flipped > 0x20 && flipped < 0x7f {
            unsafe {
                *doc().add(at) = flipped;
                AT = at;
                SPAN = 1;
            }
            return true;
        }
    }
    false
}

fn overlong_field() -> bool {
    let Some((start, end)) = find_run(is_word) else { return false };
    replace(start, end, &[b'A'; 239][..40 + below(200)])
}

fn delete_byte() -> bool {
    if len() == 0 { return false; }
    let at = below(len());
    replace(at, at + 1, &[])
}

fn repeat_byte() -> bool {
    let room = CAP - len();
    if len() == 0 || room == 0 { return false; }
    let at = below(len());
    let copies = 1 + below(room.min(8));
    replace(at, at, &[byte(at); 8][..copies])
}

fn delete_sequence() -> bool {
    if len() < 2 { return false; }
    let size = 2 + below(len().min(64) - 1);
    let at = below(len() - size + 1);
    replace(at, at + size, &[])
}

// SVG-aware changes.

/// A bounded replacement, prepared before the document is changed.
struct Text {
    bytes: [u8; 512],
    len: usize,
    full: bool,
}

impl Text {
    fn new() -> Self {
        Self { bytes: [0; 512], len: 0, full: false }
    }

    fn push(&mut self, bytes: &[u8]) -> &mut Self {
        if let Some(dest) = self.bytes.get_mut(self.len..self.len + bytes.len()) {
            dest.copy_from_slice(bytes);
            self.len += bytes.len();
        } else {
            self.full = true;
        }
        self
    }

    fn number(&mut self, value: i32) -> &mut Self {
        let mut digits = [0u8; 10];
        let mut first = digits.len();
        let mut rest = value.unsigned_abs();
        loop {
            first -= 1;
            digits[first] = b'0' + (rest % 10) as u8;
            rest /= 10;
            if rest == 0 {
                break;
            }
        }
        if value < 0 {
            self.push(b"-");
        }
        self.push(&digits[first..])
    }

    /// Copies a part of the document.
    fn copy(&mut self, start: usize, end: usize) -> &mut Self {
        self.push(&document()[start..end])
    }

    fn coordinate(&mut self, value: f64) -> &mut Self {
        let integer = value as i32;
        if f64::from(integer) == value {
            return self.number(integer);
        }
        // Debug formatting uses scientific notation for very small and very large values.
        let _ = write!(self, "{value:?}");
        self
    }

    /// Puts the text in place of `start..end`, unless it did not fit.
    fn write(&self, start: usize, end: usize) -> bool {
        !self.full && replace(start, end, &self.bytes[..self.len])
    }
}

impl Write for Text {
    fn write_str(&mut self, s: &str) -> fmt::Result {
        self.push(s.as_bytes());
        if self.full { Err(fmt::Error) } else { Ok(()) }
    }
}

struct Edit {
    range: Range<usize>,
    text: Text,
}

impl Edit {
    fn apply(&self) -> bool {
        self.text.write(self.range.start, self.range.end)
    }
}

/// All ranges refer to the original document and are disjoint. Multiple insertions may share a point.
fn apply_edits<const N: usize>(mut edits: [Edit; N]) -> bool {
    let removed: usize = edits.iter().map(|e| e.range.len()).sum();
    let added: usize = edits.iter().map(|e| e.text.len).sum();
    if edits.iter().any(|e| e.text.full) || len() - removed + added > CAP {
        return false;
    }
    // Applying shrinking edits first ensures that every intermediate length fits too.
    let mut order: [usize; N] = core::array::from_fn(|i| i);
    order.sort_unstable_by_key(|&i| (edits[i].text.len > edits[i].range.len(), i));
    let mut changed = false;
    for (step, &i) in order.iter().enumerate() {
        let edit = &edits[i];
        let (end, removed, added) = (edit.range.end, edit.range.len(), edit.text.len);
        changed |= edit.apply();
        for &pending in &order[step + 1..] {
            let range = &mut edits[pending].range;
            if range.start >= end {
                range.start = range.start - removed + added;
                range.end = range.end - removed + added;
            }
        }
    }
    changed
}

fn pick<T: Copy>(choices: &[T]) -> T {
    choices[below(choices.len())]
}

/// Two different colours.
fn two_colours() -> (&'static [u8], &'static [u8]) {
    let first = below(COLOURS.len());
    (COLOURS[first], COLOURS[(first + 1 + below(COLOURS.len() - 1)) % COLOURS.len()])
}

/// A whole number below `n`, as text needs it.
fn small(n: usize) -> i32 {
    below(n) as i32
}

/// A whole number from `low` up to `high`, either way round.
fn signed(low: usize, high: usize) -> i32 {
    let value = (low + below(high - low + 1)) as i32;
    if next() & 1 == 0 { value } else { -value }
}

/// An element's start tag: `<`, the end of its name, and the closing `>`.
#[derive(Clone, Copy)]
struct Tag {
    start: usize,
    name_end: usize,
    close: usize,
}

impl Tag {
    /// Whether the tag closes itself, as in `<path … />`.
    fn empty(self) -> bool {
        byte(self.close - 1) == b'/'
    }
}

/// Where the name ends, if a drawing element's start tag begins at `i`.
fn element_at(i: usize) -> Option<usize> {
    let n = len();
    if byte(i) != b'<' {
        return None;
    }
    let mut end = i + 1;
    while end < n && (byte(end).is_ascii_alphanumeric() || matches!(byte(end), b':' | b'_' | b'-')) {
        end += 1;
    }
    let named = ELEMENTS.iter().any(|name| (i + 1..end).map(byte).eq(name.iter().copied()));
    (named && end < n && (byte(end).is_ascii_whitespace() || matches!(byte(end), b'/' | b'>'))).then_some(end)
}

fn tag_at(start: usize) -> Option<Tag> {
    close_of(start, element_at(start)?)
}

/// The tag whose name runs from `start` to `name_end`, up to its closing `>`.
fn close_of(start: usize, name_end: usize) -> Option<Tag> {
    let mut quote = 0;
    for i in name_end..len() {
        match byte(i) {
            b if quote != 0 => {
                if b == quote {
                    quote = 0;
                }
            }
            b'"' | b'\'' => quote = byte(i),
            b'>' => return Some(Tag { start, name_end, close: i }),
            b'<' => return None,
            _ => {}
        }
    }
    None
}

/// One of the drawing's elements, each as likely as any other, found in one pass over the document.
fn find_tag() -> Option<Tag> {
    let text = document();
    let (mut seen, mut chosen) = (0, None);
    let mut from = 0;
    while let Some(offset) = text[from..].iter().position(|&b| b == b'<') {
        let at = from + offset;
        if element_at(at).is_some() {
            seen += 1;
            // Reservoir sampling: the element found k-th takes the place of the choice with a chance of 1 in k.
            if below(seen) == 0 {
                chosen = Some(at);
            }
        }
        from = at + 1;
    }
    tag_at(chosen?)
}

/// The start tag of the root `<svg>` element.
fn root_tag() -> Option<Tag> {
    let start = document()
        .windows(5)
        .position(|w| w[..4] == *b"<svg" && (w[4].is_ascii_whitespace() || w[4] == b'>'))?;
    close_of(start, start + 4)
}

/// The value of attribute `name`, between its quotes.
fn attribute(tag: Tag, name: &[u8]) -> Option<(usize, usize)> {
    let mut quote = 0;
    for i in tag.name_end..tag.close {
        let b = byte(i);
        if quote != 0 {
            if b == quote {
                quote = 0;
            }
        } else if b == b'"' || b == b'\'' {
            quote = b;
        } else if byte(i - 1).is_ascii_whitespace()
            && let Some(suffix) = document()[i..tag.close].strip_prefix(name)
            && let Some(value) = suffix.trim_ascii_start().strip_prefix(b"=")
            && let Some((&delimiter, rest)) = value.trim_ascii_start().split_first()
            && matches!(delimiter, b'"' | b'\'')
        {
            let start = tag.close - rest.len();
            let length = rest.iter().position(|&b| b == delimiter)?;
            return Some((start, start + length));
        }
    }
    None
}

/// Replaces an attribute's value, or prepares a new attribute after the element's name.
fn attribute_edit(tag: Tag, name: &[u8], value: impl FnOnce(&mut Text)) -> Edit {
    let mut text = Text::new();
    if let Some((start, end)) = attribute(tag, name) {
        value(&mut text);
        return Edit { range: start..end, text };
    }
    text.push(b" ").push(name).push(b"=\"");
    value(&mut text);
    text.push(b"\"");
    Edit { range: tag.name_end..tag.name_end, text }
}

fn set_attribute(tag: Tag, name: &[u8], value: impl FnOnce(&mut Text)) -> bool {
    attribute_edit(tag, name, value).apply()
}

/// Reads one SVG number, including its optional sign, fraction and exponent.
fn svg_number(input: &[u8]) -> Option<(f64, &[u8])> {
    let digits = |s: &[u8]| s.iter().take_while(|b| b.is_ascii_digit()).count();
    let mut i = usize::from(matches!(input.first(), Some(b'+' | b'-')));
    i += digits(&input[i..]);
    if input.get(i) == Some(&b'.') {
        i += 1;
        i += digits(&input[i..]);
    }
    if matches!(input.get(i), Some(b'e' | b'E')) {
        i += 1;
        i += usize::from(matches!(input.get(i), Some(b'+' | b'-')));
        i += digits(&input[i..]);
    }
    let value = core::str::from_utf8(&input[..i]).ok()?.parse::<f64>().ok()?;
    value.is_finite().then_some((value, &input[i..]))
}

fn skip_separator(input: &[u8]) -> &[u8] {
    let trimmed = input.trim_ascii_start();
    trimmed.strip_prefix(b",").map_or(trimmed, |rest| rest.trim_ascii_start())
}

/// A point to turn or stretch the element around, in its own coordinates: where its outline starts, or
/// its position.
fn pivot(tag: Tag) -> (f64, f64) {
    let value = |name: &[u8]| {
        let (start, end) = attribute(tag, name)?;
        Some(document()[start..end].trim_ascii_start())
    };
    let pair = |x: &[u8], y: &[u8]| {
        let (x, _) = svg_number(value(x)?)?;
        let (y, _) = svg_number(value(y)?)?;
        Some((x, y))
    };
    value(b"d")
        .and_then(|path| {
            let (&(b'M' | b'm'), coords) = path.split_first()? else { return None };
            let (x, rest) = svg_number(coords.trim_ascii_start())?;
            let (y, _) = svg_number(skip_separator(rest))?;
            Some((x, y))
        })
        .or_else(|| pair(b"cx", b"cy"))
        .or_else(|| pair(b"x", b"y"))
        .unwrap_or((0.0, 0.0))
}

/// Adds to the element's transform. The addition comes last in the list, so it applies first, in the
/// element's own coordinates.
fn transform(build: impl Fn(&mut Text, f64, f64)) -> bool {
    let Some(tag) = find_tag() else { return false };
    let (x, y) = pivot(tag);
    if let Some((_, end)) = attribute(tag, b"transform") {
        let mut text = Text::new();
        text.push(b" ");
        build(&mut text, x, y);
        return text.write(end, end);
    }
    set_attribute(tag, b"transform", |text| build(text, x, y))
}

/// `inner` applied around the point (x, y).
fn around(text: &mut Text, x: f64, y: f64, inner: impl Fn(&mut Text)) {
    text.push(b"translate(").coordinate(x).push(b" ").coordinate(y).push(b") ");
    inner(text);
    text.push(b" translate(").coordinate(-x).push(b" ").coordinate(-y).push(b")");
}

fn rotate() -> bool {
    let angle = signed(15, 165);
    transform(|text, x, y| {
        text.push(b"rotate(").number(angle).push(b" ").coordinate(x).push(b" ").coordinate(y).push(b")");
    })
}

fn scale() -> bool {
    let factor = pick(&[&b"0.4"[..], b"0.7", b"1.5", b"2.2", b"3"]);
    transform(|text, x, y| around(text, x, y, |text| {
        text.push(b"scale(").push(factor).push(b")");
    }))
}

fn skew() -> bool {
    let angle = signed(15, 50);
    let axis = pick(&[&b"skewX("[..], b"skewY("]);
    transform(|text, x, y| around(text, x, y, |text| {
        text.push(axis).number(angle).push(b")");
    }))
}

fn mirror() -> bool {
    let flip = pick(&[&b"scale(-1 1)"[..], b"scale(1 -1)"]);
    transform(|text, x, y| around(text, x, y, |text| {
        text.push(flip);
    }))
}

fn translate() -> bool {
    let Some(root) = root_tag() else { return false };
    let extent = |name, default| {
        attribute(root, name)
            .and_then(|(start, end)| svg_number(document()[start..end].trim_ascii()))
            .filter(|(n, unit)| *n > 0.0 && (unit.is_empty() || *unit == b"px"))
            .map_or(default, |(n, _)| n)
    };
    let [_, _, w, h] = view_box(root).unwrap_or([0.0; 4]);
    let width = if w > 0.0 { w } else { extent(b"width", 300.0) };
    let height = if h > 0.0 { h } else { extent(b"height", 150.0) };
    let dx = width * (f64::from(signed(6, 18)) / 100.0);
    let dy = height * (f64::from(signed(6, 18)) / 100.0);
    transform(|text, _, _| {
        text.push(b"translate(").coordinate(dx).push(b" ").coordinate(dy).push(b")");
    })
}

fn recolour() -> bool {
    let Some(tag) = find_tag() else { return false };
    let colour = pick(&COLOURS);
    set_attribute(tag, b"fill", |text| {
        text.push(colour);
    })
}

/// A literal colour, as opposed to a paint server, an inherited value, or no fill.
fn solid_colour(value: &[u8]) -> bool {
    if let Some(hex) = value.strip_prefix(b"#") {
        return matches!(hex.len(), 3 | 4 | 6 | 8) && hex.iter().all(u8::is_ascii_hexdigit);
    }
    if value.is_empty() || value.len() > 64 { return false; }
    if value.iter().all(u8::is_ascii_alphabetic) {
        return ![&b"none"[..], b"currentColor", b"inherit", b"initial", b"unset", b"revert", b"transparent"]
            .iter().any(|keyword| value.eq_ignore_ascii_case(keyword));
    }
    [b"rgb(".as_slice(), b"rgba(", b"hsl(", b"hsla(", b"hwb(", b"lab(", b"lch(", b"oklab(", b"oklch(", b"color("]
        .iter().any(|prefix| value.starts_with(prefix))
        && value.ends_with(b")")
        && value[..value.len() - 1].iter().all(|b| b.is_ascii_alphanumeric() || b"( .,%/+-".contains(b))
}

fn next_fill(mut from: usize, root: Tag) -> Option<Range<usize>> {
    let svg = document();
    while let Some(offset) = svg[from..].iter().position(|&b| b == b'<') {
        let at = from + offset;
        from = at + 1;
        let tag = if at == root.start { Some(root) } else { tag_at(at) };
        let Some(tag) = tag else { continue };
        from = tag.close + 1;
        if let Some((start, end)) = attribute(tag, b"fill") {
            let value = svg[start..end].trim_ascii_start();
            let start = end - value.len();
            if solid_colour(value.trim_ascii_end()) {
                return Some(start..start + value.trim_ascii_end().len());
            }
        }
    }
    None
}

fn pick_fill(root: Tag, except: &[u8]) -> Option<Text> {
    let (mut from, mut seen, mut chosen) = (0, 0, None);
    while let Some(range) = next_fill(from, root) {
        from = range.end;
        if document()[range.clone()].eq_ignore_ascii_case(except) { continue; }
        seen += 1;
        if below(seen) == 0 { chosen = Some(range); }
    }
    let range = chosen?;
    let mut colour = Text::new();
    colour.copy(range.start, range.end);
    Some(colour)
}

/// Exchange the actual fill values so a second swap can restore the original palette.
fn swap_fills() -> bool {
    let Some(root) = root_tag() else { return false };
    let Some(a) = pick_fill(root, &[]) else { return false };
    let a = &a.bytes[..a.len];
    let Some(b) = pick_fill(root, a) else { return false };
    let b = &b.bytes[..b.len];
    let replacement = |value: &[u8]| {
        if value.eq_ignore_ascii_case(a) { Some(b) }
        else if value.eq_ignore_ascii_case(b) { Some(a) }
        else { None }
    };
    // Check every intermediate length before touching the document.
    let (mut from, mut size) = (0, len());
    while let Some(range) = next_fill(from, root) {
        from = range.end;
        if let Some(colour) = replacement(&document()[range.clone()]) {
            size = size - range.len() + colour.len();
            if size > CAP { return false; }
        }
    }
    from = 0;
    while let Some(range) = next_fill(from, root) {
        from = range.end;
        if let Some(colour) = replacement(&document()[range.clone()]) {
            replace(range.start, range.end, colour);
            from = range.start + colour.len();
        }
    }
    true
}

fn hide() -> bool {
    let Some(tag) = find_tag() else { return false };
    set_attribute(tag, b"display", |text| {
        text.push(b"none");
    })
}

fn fade() -> bool {
    let Some(tag) = find_tag() else { return false };
    let opacity = pick(&[&b"0.15"[..], b"0.35", b"0.6"]);
    set_attribute(tag, b"opacity", |text| {
        text.push(opacity);
    })
}

fn outline() -> bool {
    let Some(tag) = find_tag() else { return false };
    let width = pick(&[&b"4"[..], b"10", b"24"]);
    let colour = pick(&COLOURS);
    apply_edits([
        attribute_edit(tag, b"stroke-width", |text| { text.push(width); }),
        attribute_edit(tag, b"stroke", |text| { text.push(colour); }),
    ])
}

/// A swing around the pivot or a cycle of colours, as a child of the element. Each starts part-way, so
/// that the first frame already differs from the seed, and stops after ten seconds on its last frame, so
/// that a mutant on show does not keep the browser drawing.
fn animate() -> bool {
    if !unsafe { MOTION } {
        return false;
    }
    let Some(tag) = find_tag() else { return false };
    let (x, y) = pivot(tag);
    let mut text = Text::new();
    if tag.empty() {
        text.push(b">");
    }
    if next() & 1 == 0 {
        let angle = signed(20, 70);
        let point = |text: &mut Text, angle: i32| {
            text.number(angle).push(b" ").coordinate(x).push(b" ").coordinate(y);
        };
        text.push(b"<animateTransform attributeName=\"transform\" type=\"rotate\" additive=\"sum\" values=\"");
        point(&mut text, angle);
        text.push(b";");
        point(&mut text, -angle);
        text.push(b";");
        point(&mut text, angle);
        text.push(b"\" dur=\"").number(signed(1, 4).abs()).push(b"s\" repeatDur=\"10s\" fill=\"freeze\"/>");
    } else {
        // Two different colours, or the cycle would not move.
        let (from, to) = two_colours();
        text.push(b"<animate attributeName=\"fill\" values=\"").push(from).push(b";").push(to).push(b";").push(from);
        text.push(b"\" dur=\"2s\" repeatDur=\"10s\" fill=\"freeze\"/>");
    }
    if tag.empty() {
        // `<path … />` becomes `<path …>…</path>`.
        text.push(b"</").copy(tag.start + 1, tag.name_end).push(b">");
        return text.write(tag.close - 1, tag.close + 1);
    }
    text.write(tag.close + 1, tag.close + 1)
}

/// A copy of the element, moved aside, drawn by a `<use>` that refers to its id.
fn copy_part() -> bool {
    let Some(tag) = find_tag() else { return false };
    let Some((start, end)) = attribute(tag, b"id") else { return false };
    let mut text = Text::new();
    text.push(b"<use href=\"#").copy(start, end).push(b"\" transform=\"translate(");
    text.number(signed(40, 160)).push(b" ").number(signed(40, 160)).push(b")\"/>");
    // After an element that closes itself, so the copy is drawn on top.
    let at = if tag.empty() { tag.close + 1 } else { tag.start };
    text.write(at, at)
}

/// A dashed outline with round ends.
fn dash() -> bool {
    let Some(tag) = find_tag() else { return false };
    let colour = pick(&COLOURS);
    let width = pick(&[&b"3"[..], b"6", b"12"]);
    let (on, off) = (1 + small(20), 4 + small(30));
    apply_edits([
        attribute_edit(tag, b"stroke", |text| { text.push(colour); }),
        attribute_edit(tag, b"stroke-width", |text| { text.push(width); }),
        attribute_edit(tag, b"stroke-linecap", |text| { text.push(b"round"); }),
        attribute_edit(tag, b"stroke-dasharray", |text| {
            text.number(on).push(b" ").number(off);
        }),
    ])
}

/// The other rule for which parts of a shape that crosses itself are inside it.
fn fill_rule() -> bool {
    let Some(tag) = find_tag() else { return false };
    let even = attribute(tag, b"fill-rule").is_some_and(|(start, end)| (start..end).map(byte).eq(b"evenodd".iter().copied()));
    set_attribute(tag, b"fill-rule", |text| {
        text.push(if even { &b"nonzero"[..] } else { b"evenodd" });
    })
}

/// Points an attribute of an element at a new definition, then puts the definition just before the element,
/// so that the change on show is the definition. Definitions draw nothing themselves, wherever they are.
fn define(name: &[u8], definition: impl Fn(&mut Text, i32)) -> bool {
    let Some(tag) = find_tag() else { return false };
    let id = small(1_000_000);
    let reference = attribute_edit(tag, name, |text| {
        text.push(b"url(#fz").number(id).push(b")");
    });
    let mut text = Text::new();
    definition(&mut text, id);
    apply_edits([reference, Edit { range: tag.start..tag.start, text }])
}

/// A gradient that repeats or reflects, in stripes or rings.
fn gradient() -> bool {
    let (from, to) = two_colours();
    let spread = pick(&[&b"pad"[..], b"reflect", b"repeat"]);
    let size = pick(&[&b"0.15"[..], b"0.3", b"0.6"]);
    let radial = next() & 1 == 0;
    define(b"fill", |text, id| {
        if radial {
            text.push(b"<radialGradient id=\"fz").number(id).push(b"\" r=\"").push(size);
        } else {
            text.push(b"<linearGradient id=\"fz").number(id).push(b"\" x2=\"").push(size).push(b"\" y2=\"").push(size);
        }
        text.push(b"\" spreadMethod=\"").push(spread).push(b"\"><stop stop-color=\"").push(from);
        text.push(b"\"/><stop offset=\"1\" stop-color=\"").push(to).push(b"\"/></");
        text.push(if radial { &b"radialGradient>"[..] } else { b"linearGradient>" });
    })
}

/// Turned stripes, as a pattern that tiles the shape.
fn pattern() -> bool {
    let (back, stripe) = two_colours();
    let size = 6 + 6 * small(4);
    let angle = signed(0, 80);
    define(b"fill", |text, id| {
        text.push(b"<pattern id=\"fz").number(id).push(b"\" width=\"").number(size).push(b"\" height=\"").number(size);
        text.push(b"\" patternUnits=\"userSpaceOnUse\" patternTransform=\"rotate(").number(angle).push(b")\">");
        text.push(b"<rect width=\"").number(size).push(b"\" height=\"").number(size).push(b"\" fill=\"").push(back).push(b"\"/>");
        text.push(b"<rect width=\"").number(size / 2).push(b"\" height=\"").number(size).push(b"\" fill=\"").push(stripe);
        text.push(b"\"/></pattern>");
    })
}

/// A reference to something that is not there, or to an element that cannot do the job, such as a path
/// used as a fill. Sometimes with a colour to fall back on.
fn broken_reference() -> bool {
    let Some(tag) = find_tag() else { return false };
    let which = below(5);
    let name = [&b"fill"[..], b"stroke", b"filter", b"clip-path", b"mask"][which];
    let other = if next() & 1 == 0 { find_tag().and_then(|other| attribute(other, b"id")) } else { None };
    let fallback = which < 2 && next() & 1 == 0;
    let colour = pick(&COLOURS);
    set_attribute(tag, name, |text| {
        text.push(b"url(#");
        if let Some((start, end)) = other {
            text.copy(start, end);
        } else {
            text.push(b"missing");
        }
        text.push(b")");
        if fallback {
            text.push(b" ").push(colour);
        }
    })
}

fn blur() -> bool {
    let deviation = 2 + small(10);
    define(b"filter", |text, id| {
        text.push(b"<filter id=\"fz").number(id).push(b"\"><feGaussianBlur stdDeviation=\"").number(deviation);
        text.push(b"\"/></filter>");
    })
}

/// Fractions of the shape's own bounds keep the shadow in proportion at any drawing scale.
fn drop_shadow() -> bool {
    let offset = pick(&[&b".04"[..], b".08", b".12"]);
    define(b"filter", |text, id| {
        text.push(b"<filter id=\"fz").number(id);
        text.push(b"\" x=\"-50%\" y=\"-50%\" width=\"200%\" height=\"200%\" primitiveUnits=\"objectBoundingBox\">");
        text.push(b"<feDropShadow dx=\"").push(offset).push(b"\" dy=\"").push(offset);
        text.push(b"\" stdDeviation=\".035\" flood-opacity=\".65\"/></filter>");
    })
}

/// Noise that pushes the element's pixels aside.
fn distort() -> bool {
    let frequency = pick(&[&b"0.01"[..], b"0.03", b"0.08"]);
    let scale = 10 + small(40);
    define(b"filter", |text, id| {
        text.push(b"<filter id=\"fz").number(id).push(b"\"><feTurbulence baseFrequency=\"").push(frequency);
        text.push(b"\" numOctaves=\"2\" result=\"noise\"/><feDisplacementMap in=\"SourceGraphic\" in2=\"noise\" scale=\"");
        text.number(scale).push(b"\" xChannelSelector=\"R\" yChannelSelector=\"G\"/></filter>");
    })
}

/// Keeps a circle or the top of the element, measured on the element itself.
fn clip() -> bool {
    let part = pick(&[&b"0.3"[..], b"0.5", b"0.7"]);
    let circle = next() & 1 == 0;
    define(b"clip-path", |text, id| {
        text.push(b"<clipPath id=\"fz").number(id).push(b"\" clipPathUnits=\"objectBoundingBox\">");
        if circle {
            text.push(b"<circle cx=\"").push(part).push(b"\" cy=\"0.5\" r=\"0.35\"/>");
        } else {
            text.push(b"<rect width=\"1\" height=\"").push(part).push(b"\"/>");
        }
        text.push(b"</clipPath>");
    })
}

/// One of the commands in path data from `start` on, each as likely as any other.
fn command_in(start: usize, end: usize) -> Option<usize> {
    let (mut seen, mut chosen) = (0, None);
    for i in start..end {
        if COMMANDS.contains(&byte(i).to_ascii_uppercase()) {
            seen += 1;
            if below(seen) == 0 {
                chosen = Some(i);
            }
        }
    }
    chosen
}

/// An absolute command for a relative one or the other way round, or a command that reads a different
/// number of values, so the rest of the outline is read differently.
fn path_command() -> bool {
    let Some(tag) = find_tag() else { return false };
    let Some((start, end)) = attribute(tag, b"d") else { return false };
    let Some(at) = command_in(start, end) else { return false };
    let letter = byte(at);
    let upper = letter.to_ascii_uppercase();
    let swapped = if upper != b'Z' && next() & 1 == 0 {
        letter ^ 0x20
    } else {
        let own = COMMANDS.iter().position(|&c| c == upper).unwrap_or(0);
        let other = COMMANDS[(own + 1 + below(COMMANDS.len() - 1)) % COMMANDS.len()];
        if letter.is_ascii_lowercase() { other.to_ascii_lowercase() } else { other }
    };
    replace(at, at + 1, &[swapped])
}

/// An arc inserted in the outline, before a command other than the first.
fn arc() -> bool {
    let Some(tag) = find_tag() else { return false };
    let Some((start, end)) = attribute(tag, b"d") else { return false };
    let Some(at) = command_in(start + 1, end) else { return false };
    let radius = 10 + small(90);
    let mut text = Text::new();
    text.push(b"a").number(radius).push(b" ").number(radius).push(b" 0 ").number(small(2)).push(b" ").number(small(2));
    text.push(b" ").number(signed(10, 80)).push(b" ").number(signed(10, 80));
    text.write(at, at)
}

/// Moves an element to the end of the drawing, on top of the rest, or to its start, under the rest.
fn reorder() -> bool {
    let Some(tag) = find_tag() else { return false };
    if !tag.empty() {
        return false;
    }
    let (start, end) = (tag.start, tag.close + 1);
    let to = if next() & 1 == 0 {
        document().windows(6).rposition(|w| w == b"</svg>")
    } else {
        (0..len()).find(|&i| element_at(i).is_some())
    };
    let Some(to) = to else { return false };
    let size = end - start;
    let (range, split, at) = if to > end {
        (start..to, size, to - size)
    } else if to < start {
        (to..end, start - to, to)
    } else {
        return false;
    };
    unsafe {
        let text = core::slice::from_raw_parts_mut(doc(), len());
        let moving = &mut text[range];
        let (left, right) = moving.split_at(split);
        if moving.starts_with(right) && moving.ends_with(left) {
            return false;
        }
        moving.rotate_left(split);
        AT = at;
        SPAN = size;
    }
    true
}

/// The four numbers of the root's view box.
fn view_box(root: Tag) -> Option<[f64; 4]> {
    let (start, end) = attribute(root, b"viewBox")?;
    let mut values = [0.0; 4];
    let mut rest = document()[start..end].trim_ascii_start();
    for (i, value) in values.iter_mut().enumerate() {
        if i > 0 {
            let separated = skip_separator(rest);
            if separated.len() == rest.len() { return None; }
            rest = separated;
        }
        (*value, rest) = svg_number(rest)?;
    }
    rest.trim_ascii_start().is_empty().then_some(values)
}

/// A new view box for the whole drawing, in on a part of it or out, with the same shape. It is measured from
/// the seed file's view box, so that zooms in a chain replace each other instead of wandering off the drawing.
fn zoom() -> bool {
    let [x, y, width, height] = unsafe { VIEW };
    let limit = f64::from(1 << 20);
    if width <= 0.0 || height <= 0.0 || width > limit || height > limit {
        return false;
    }
    let Some(root) = root_tag() else { return false };
    let inward = next() & 1 == 0;
    let k = f64::from(2 + small(2));
    let (w, h) = if inward { (width / k, height / k) } else { (width * k, height * k) };
    if w == 0.0 || h == 0.0 {
        return false;
    }
    let fraction = || f64::from(next()) / (f64::from(u32::MAX) + 1.0);
    let left = x + (width - w) * fraction();
    let top = y + (height - h) * fraction();
    set_attribute(root, b"viewBox", |text| {
        text.coordinate(left).push(b" ").coordinate(top).push(b" ").coordinate(w).push(b" ").coordinate(h);
    })
}

/// Words that follow the element's outline.
fn text_on_path() -> bool {
    let Some(tag) = find_tag() else { return false };
    if attribute(tag, b"d").is_none() {
        return false;
    }
    let Some((start, end)) = attribute(tag, b"id") else { return false };
    let mut text = Text::new();
    text.push(b"<text font-family=\"sans-serif\" font-size=\"").number(32 + 16 * small(4)).push(b"\" fill=\"");
    text.push(pick(&COLOURS)).push(b"\"><textPath href=\"#").copy(start, end).push(b"\" startOffset=\"").number(small(50));
    text.push(b"%\">").push(pick(&[&b"OUSPG"[..], b"PROTOS", b"fuzz fuzz fuzz fuzz"])).push(b"</textPath></text>");
    let at = if tag.empty() { tag.close + 1 } else { tag.start };
    text.write(at, at)
}

/// A style sheet rule, which outranks the attributes of every element it selects.
fn style_rule() -> bool {
    let Some(root) = root_tag() else { return false };
    let mut text = Text::new();
    text.push(b"<style>");
    match below(4) {
        0 => {
            text.push(b"path:nth-of-type(").number(2 + small(3)).push(b"n+").number(small(3)).push(b"){fill:");
            text.push(pick(&COLOURS)).push(b"}");
        }
        1 => {
            text.push(b"*{stroke:").push(pick(&COLOURS)).push(b";stroke-width:").number(2 + small(6)).push(b"px}");
        }
        2 => {
            text.push(b"path:nth-of-type(").push(pick(&[&b"odd"[..], b"even"])).push(b"){opacity:0.2}");
        }
        _ => {
            text.push(b"path{transform:rotate(").number(signed(5, 30));
            text.push(b"deg);transform-box:fill-box;transform-origin:center}");
        }
    }
    text.push(b"</style>");
    text.write(root.close + 1, root.close + 1)
}

// Exports for JavaScript.

#[unsafe(no_mangle)]
pub extern "C" fn buffer() -> *mut u8 {
    doc()
}

#[unsafe(no_mangle)]
pub extern "C" fn capacity() -> usize {
    CAP
}

#[unsafe(no_mangle)]
pub extern "C" fn length() -> usize {
    len()
}

/// Sets the length after JavaScript has written a document into `buffer()`.
#[unsafe(no_mangle)]
pub extern "C" fn set_length(n: usize) {
    unsafe { LEN = n.min(CAP) }
}

/// Starts the random choices from a seed. The seed is mixed first (lowbias32, by Chris Wellons), so that
/// nearby seeds such as 4 and 5 differ from the first choice on.
#[unsafe(no_mangle)]
pub extern "C" fn seed(value: u32) {
    let mut x = value;
    x ^= x >> 16;
    x = x.wrapping_mul(0x7feb_352d);
    x ^= x >> 15;
    x = x.wrapping_mul(0x846c_a68b);
    x ^= x >> 16;
    set_state(x);
}

/// Where the random choices are, to return to with `set_state()` after choices that should not count.
#[unsafe(no_mangle)]
pub extern "C" fn state() -> u32 {
    unsafe { STATE }
}

#[unsafe(no_mangle)]
pub extern "C" fn set_state(value: u32) {
    // xorshift32 never leaves 0, so 0 is taken as another value.
    unsafe { STATE = if value == 0 { 0x9e37_79b9 } else { value } }
}

/// Copies `from` to `to` and returns the length copied.
fn duplicate(from: *const [u8; CAP], to: *mut [u8; CAP], n: usize) -> usize {
    unsafe { copy_nonoverlapping(from.cast::<u8>(), to.cast::<u8>(), n) };
    n
}

#[unsafe(no_mangle)]
pub extern "C" fn keep_original() {
    unsafe {
        ORIGINAL_LEN = duplicate(addr_of!(DOC), addr_of_mut!(ORIGINAL), LEN);
        VIEW = root_tag().and_then(view_box).unwrap_or([0.0; 4]);
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn reset() {
    unsafe { LEN = duplicate(addr_of!(ORIGINAL), addr_of_mut!(DOC), ORIGINAL_LEN) }
}

#[unsafe(no_mangle)]
pub extern "C" fn commit() {
    unsafe { BACK_LEN = duplicate(addr_of!(DOC), addr_of_mut!(BACK), LEN) }
}

#[unsafe(no_mangle)]
pub extern "C" fn rollback() {
    unsafe { LEN = duplicate(addr_of!(BACK), addr_of_mut!(DOC), BACK_LEN) }
}

/// Allows SVG effects alongside blind mutations (1), or blind mutations alone (0).
#[unsafe(no_mangle)]
pub extern "C" fn set_aware(on: i32) {
    unsafe { AWARE = on != 0 }
}

/// Allows animation among the SVG-aware changes (1), or leaves it out (0).
#[unsafe(no_mangle)]
pub extern "C" fn set_motion(on: i32) {
    unsafe { MOTION = on != 0 }
}

// The indices are the published kind numbers, including the original blind kinds at 0..5.
const KINDS: [fn() -> bool; 35] = [
    boundary_value, repetition, special_characters, bit_flip, overlong_field,
    rotate, scale, skew, mirror, recolour, hide, fade, outline, animate, copy_part, dash, fill_rule, gradient,
    pattern, broken_reference, blur, distort, clip, path_command, arc, reorder, zoom, text_on_path, style_rule,
    translate, swap_fills, drop_shadow, delete_byte, repeat_byte, delete_sequence,
];
const SVG_KINDS: u64 = (1_u64 << 32) - (1 << 5);
const ALL_KINDS: u64 = (1_u64 << KINDS.len()) - 1;

/// Enable or disable a kind independently of the current mode.
#[unsafe(no_mangle)]
pub extern "C" fn set_enabled(kind: usize, on: i32) {
    if kind >= KINDS.len() { return; }
    let bit = 1_u64 << kind;
    unsafe {
        if on != 0 { ENABLED |= bit; } else { ENABLED &= !bit; }
    }
}

/// Makes one change of a random kind and returns the kind, or -1 if no kind applied.
#[unsafe(no_mangle)]
pub extern "C" fn mutate() -> i32 {
    let mode = if unsafe { AWARE } { ALL_KINDS } else { ALL_KINDS & !SVG_KINDS };
    let mut remaining = unsafe { ENABLED } & mode;
    while remaining != 0 {
        // Pick uniformly from the enabled kinds. An inapplicable kind is tried only once.
        let mut choices = remaining;
        for _ in 0..below(choices.count_ones() as usize) { choices &= choices - 1; }
        let kind = choices.trailing_zeros() as usize;
        if KINDS[kind]() { return kind as i32; }
        remaining &= !(1 << kind);
    }
    -1
}

/// Where the last change starts in the document, in bytes.
#[unsafe(no_mangle)]
pub extern "C" fn change_at() -> usize {
    unsafe { AT }
}

/// How many bytes the last change wrote.
#[unsafe(no_mangle)]
pub extern "C" fn change_length() -> usize {
    unsafe { SPAN }
}
