import Foundation

/// A compiled pattern. `NSRegularExpression` never changes once it is made, so
/// one can be shared by every thread.
struct Pattern: @unchecked Sendable {
    private let regex: NSRegularExpression

    init(_ pattern: String) {
        // The patterns are constants below; a typo should fail the first time it runs.
        regex = try! NSRegularExpression(pattern: pattern, options: [.caseInsensitive])
    }

    private func whole(_ text: String) -> NSRange {
        NSRange(text.startIndex..<text.endIndex, in: text)
    }

    func ranges(in text: String) -> [NSRange] {
        regex.matches(in: text, options: [], range: whole(text)).map { $0.range }
    }

    func matches(in text: String) -> [String] {
        let source = text as NSString
        return ranges(in: text).map { source.substring(with: $0) }
    }

    func isFound(in text: String) -> Bool {
        regex.firstMatch(in: text, options: [], range: whole(text)) != nil
    }

    func replacing(in text: String, with template: String) -> String {
        regex.stringByReplacingMatches(in: text, options: [], range: whole(text), withTemplate: template)
    }

    /// What the first bracket of each match held.
    func firstGroups(in text: String) -> [String] {
        let source = text as NSString
        return regex.matches(in: text, options: [], range: whole(text)).compactMap { match in
            guard match.numberOfRanges > 1 else { return nil }
            let range = match.range(at: 1)
            return range.location == NSNotFound ? nil : source.substring(with: range)
        }
    }
}

extension String {
    var trimmed: String { trimmingCharacters(in: .whitespacesAndNewlines) }
}
