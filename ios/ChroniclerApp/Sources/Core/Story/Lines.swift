import Foundation

/// What the visual-novel view reads out: everything said since the player last
/// spoke, cut into lines, including the reply being written right now
/// (src/lib/chat/lines.ts).
struct SceneLines: Equatable, Sendable {
    struct Line: Equatable, Sendable {
        var turnId: String
        /// Who says it. Missing when the narrator does.
        var speaker: String?
        /// Whose reply the line is part of, so their picture stays during actions.
        var turnSpeaker: String?
        var beat: Beat
    }

    struct Streaming: Equatable, Sendable {
        var text: String
        var speaker: String
        /// The turn it is another version of.
        var replaces: String?
        /// The turn it continues.
        var extends: String?
    }

    static let streamId = "streaming"

    /// Changes when the player speaks.
    var id: String
    var lines: [Line]

    private static func cut(_ id: String, role: String, speaker: String, content: String) -> [Line] {
        let cast = role == "assistant"
        return Beat.split(content).map { beat in
            Line(turnId: id, speaker: cast && !beat.narration ? speaker : nil, turnSpeaker: cast ? speaker : nil, beat: beat)
        }
    }

    init(turns: [ChatTurn], streaming: Streaming? = nil) {
        let from = (turns.lastIndex { $0.role == "user" } ?? -1) + 1
        var out: [Line] = []
        let live = streaming.flatMap { $0.text.isEmpty ? nil : $0 }
        func write(_ s: Streaming) {
            out += Self.cut(Self.streamId, role: "assistant", speaker: s.speaker, content: s.text)
        }
        var placed = false
        for turn in turns[from...] {
            if let live, live.replaces == turn.id {
                write(live)
                placed = true
                continue
            }
            out += Self.cut(turn.id, role: turn.role, speaker: turn.speaker, content: turn.content)
            if let live, live.extends == turn.id {
                write(live)
                placed = true
            }
        }
        if let live, !placed { write(live) }
        id = from > 0 ? turns[from - 1].id : turns.first?.sessionId ?? ""
        lines = out
    }
}
