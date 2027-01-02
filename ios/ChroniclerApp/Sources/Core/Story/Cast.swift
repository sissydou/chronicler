import Foundation

/// The seven characters that come with Chronicler.
struct Builtin: Identifiable, Sendable {
    let id: String
    let name: String
    let line: String
    let tag: String
    let color: String
    let pace: String

    static let all: [Builtin] = [
        Builtin(id: "ren", name: "Ren", line: "沉稳的书店老板", tag: "陪伴", color: "#FFCB45", pace: "slow_burn"),
        Builtin(id: "adira", name: "Adira", line: "走港口的流浪乐手", tag: "恋爱", color: "#45CDB4", pace: "high_heat"),
        Builtin(id: "vex", name: "Vex Volkov", line: "雨城里的私家侦探", tag: "侦探", color: "#FF86AC", pace: "canon_keeper"),
        Builtin(id: "mei", name: "Mei", line: "四处走的记者", tag: "陪伴", color: "#5DB9FF", pace: "slow_burn"),
        Builtin(id: "brennan", name: "Brennan", line: "跑团主持，掷骰算数", tag: "跑团", color: "#9AD65A", pace: "game_master"),
        Builtin(id: "whitstable", name: "Whitstable", line: "退休编辑，陪你写长篇", tag: "写作", color: "#C9A8FF", pace: "storyteller"),
        Builtin(id: "marcus", name: "Marcus", line: "面试和棘手谈话的陪练", tag: "陪练", color: "#FF9E62", pace: "companion"),
    ]

    static func find(_ id: String?) -> Builtin? {
        all.first { $0.id == id }
    }

    /// The same character before they are in the library.
    var card: Card {
        Card(id: "builtin-\(id)", name: name, description: line, color: color, builtin: id, asShipped: true)
    }
}

enum CardColor {
    static let all: [(hex: String, name: String)] = [
        ("#FFCB45", "芥黄"), ("#45CDB4", "薄荷"), ("#FF86AC", "桃粉"), ("#5DB9FF", "晴蓝"),
        ("#9AD65A", "草绿"), ("#C9A8FF", "藤紫"), ("#FF9E62", "橘"),
    ]

    /// One of the seven, picked from the id so that it never changes
    /// (src/lib/art/palette.ts).
    static func picked(for id: String, name: String) -> String {
        var seed: UInt32 = 7
        for scalar in (id + name).unicodeScalars {
            let unit = scalar.value > 0xFFFF ? 0xD800 + ((scalar.value - 0x10000) >> 10) : scalar.value
            seed = seed &* 31 &+ unit
        }
        return all[Int(seed % UInt32(all.count))].hex
    }
}

extension Card {
    var colorHex: String {
        if let color, !color.isEmpty { return color }
        return Builtin.find(builtin)?.color ?? CardColor.picked(for: id, name: name)
    }

    var isStory: Bool { tags?.contains("story") == true }

    /// One line about them.
    var line: String {
        if asShipped == true, let own = Builtin.find(builtin) { return own.line }
        if isStory { return "自由故事，由旁白讲述" }
        return Words.headline(description ?? personality ?? "")
    }

    var shownTags: [String] {
        if isStory { return ["自由故事"] }
        let own = (tags ?? []).map { $0.trimmed }.filter { !$0.isEmpty }
        if own.isEmpty, let builtin = Builtin.find(builtin) { return [builtin.tag] }
        return own
    }

    /// The picture behind them, for the two who have one.
    var backdrop: String? { builtin == "ren" || builtin == "mei" ? "bookstore" : nil }
}
