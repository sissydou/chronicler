import Foundation

/// A reply cut into the lines a visual novel shows one at a time
/// (src/lib/art/beats.ts). Nothing in the text is dropped.
struct Beat: Equatable, Sendable {
    struct Part: Equatable, Sendable {
        var text: String
        /// Narration or stage direction, as opposed to something said aloud.
        var action: Bool
    }

    var parts: [Part]

    /// Nobody speaks in this beat, so it carries the narrator's name.
    var narration: Bool { parts.allSatisfy { $0.action } }
    var text: String { parts.map { $0.text }.joined() }

    /// About three lines of the dialogue box. A Chinese character counts double.
    private static let maxWidth = 170

    private static let sentence = Pattern("[\\s\\S]+?(?:[。！？…]+[”\"』」）)]*|[.!?]+[”\"')]*(?=\\s)\\s*|\\z)")
    private static let bold = Pattern("\\*\\*(.+?)\\*\\*")
    private static let underlined = Pattern("__(.+?)__")
    private static let quoted = Pattern("[“「『][^”」』]*|(^|\\s)\"[^\"]+\"")
    private static let quote = Pattern("“[^”]*”?|「[^」]*」?|『[^』]*』?|\"[^\"]*\"?")
    private static let space = Pattern("\\s+")

    private static func isWide(_ unit: UInt16) -> Bool {
        (0x2E80...0x9FFF).contains(unit) || (0xAC00...0xD7AF).contains(unit)
            || (0xF900...0xFAFF).contains(unit) || (0xFF00...0xFFEF).contains(unit)
    }

    private static func width(_ text: String) -> Int {
        text.utf16.reduce(0) { $0 + (isWide($1) ? 2 : 1) }
    }

    private static func parts(of paragraph: String) -> [Part] {
        let text = underlined.replacing(in: bold.replacing(in: paragraph, with: "$1"), with: "$1")
        var out: [Part] = []
        if text.contains("*") {
            // Odd pieces were between asterisks; an unclosed one is still streaming in.
            for (i, piece) in text.components(separatedBy: "*").enumerated() {
                out.append(Part(text: piece, action: i % 2 == 1))
            }
        } else if quoted.isFound(in: text) {
            let source = text as NSString
            var last = 0
            for range in quote.ranges(in: text) {
                out.append(Part(text: source.substring(with: NSRange(location: last, length: range.location - last)), action: true))
                out.append(Part(text: source.substring(with: range), action: false))
                last = range.location + range.length
            }
            out.append(Part(text: source.substring(from: last), action: true))
        } else {
            out.append(Part(text: text, action: false))
        }
        return out.filter { !$0.text.trimmed.isEmpty }
    }

    static func split(_ content: String) -> [Beat] {
        var beats: [Beat] = []
        for paragraph in content.replacingOccurrences(of: "\r\n", with: "\n").components(separatedBy: "\n") {
            var current: [Part] = []
            var size = 0
            func flush() {
                if !current.isEmpty {
                    beats.append(Beat(parts: current.map { Part(text: space.replacing(in: $0.text, with: " ").trimmed, action: $0.action) }))
                }
                current = []
                size = 0
            }
            for part in parts(of: paragraph) {
                for piece in sentence.matches(in: part.text) where !piece.isEmpty {
                    let w = width(piece)
                    if size > 0 && size + w > maxWidth { flush() }
                    if let tail = current.last, tail.action == part.action {
                        current[current.count - 1].text += piece
                    } else {
                        current.append(Part(text: piece, action: part.action))
                    }
                    size += w
                }
            }
            flush()
        }
        return beats
    }

    /// The same text by paragraph, for reading it all at once.
    static func paragraphs(_ content: String) -> [Beat] {
        content.replacingOccurrences(of: "\r\n", with: "\n").components(separatedBy: "\n").compactMap { paragraph in
            let found = parts(of: paragraph).map { Part(text: space.replacing(in: $0.text, with: " ").trimmed, action: $0.action) }
            return found.isEmpty ? nil : Beat(parts: found)
        }
    }

    /// Seconds a line stays when lines play by themselves.
    static func delay(for text: String) -> Double {
        let units = Array(text.utf16)
        let wide = units.filter { (0x2E80...0x9FFF).contains($0) || (0xAC00...0xD7AF).contains($0) }.count
        return Double(min(12_000, 1_500 + wide * 130 + (units.count - wide) * 45)) / 1_000
    }
}
