import Foundation

/// Small text rules shared with the web.
enum Words {
    private static let asides = [
        Pattern("\\(\\(([\\s\\S]*?)\\)\\)"),
        Pattern("\\[\\s*OOC\\s*:\\s*([\\s\\S]*?)\\]"),
        Pattern("\\(\\s*OOC\\s*:\\s*([\\s\\S]*?)\\)"),
    ]
    private static let openAside = Pattern("\\(\\([\\s\\S]*?(\\)\\)|\\z)")
    private static let marks = Pattern("[*_`#>]+")
    private static let space = Pattern("\\s+")
    private static let gaps = Pattern("[ \\t]{2,}")
    private static let emptyLines = Pattern("\\n{3,}")
    private static let firstSentence = Pattern("\\A[^\\n。！？!?]*?(?:[。！？!?]|\\.(?=\\s|\\z)|\\n|\\z)")
    private static let char = Pattern("\\{\\{\\s*char\\s*\\}\\}|<BOT>")
    private static let user = Pattern("\\{\\{\\s*user\\s*\\}\\}|<USER>")

    /// What was said, and what was whispered to the model ((like this)).
    static func splitAsides(_ text: String) -> (spoken: String, asides: [String]) {
        var spoken = text
        var found: [String] = []
        for pattern in asides {
            found += pattern.firstGroups(in: spoken).map { $0.trimmed }.filter { !$0.isEmpty }
            spoken = pattern.replacing(in: spoken, with: " ")
        }
        let even = emptyLines.replacing(in: gaps.replacing(in: spoken, with: " "), with: "\n\n")
        return (even.trimmed, found)
    }

    /// A line of chat without its *action* marks, for previews.
    static func plain(_ text: String) -> String {
        let bare = marks.replacing(in: openAside.replacing(in: text, with: ""), with: "")
        return space.replacing(in: bare, with: " ").trimmed
    }

    /// The first sentence of a description, for a card.
    static func headline(_ text: String) -> String {
        let first = firstSentence.matches(in: text.trimmed).first?.trimmed ?? ""
        return first.hasSuffix("。") || first.hasSuffix(".") ? String(first.dropLast()) : first
    }

    /// Puts the two names where a card wrote {{char}} and {{user}}.
    static func named(_ text: String, char name: String, user me: String) -> String {
        let withChar = char.replacing(in: text, with: NSRegularExpression.escapedTemplate(for: name))
        return user.replacing(in: withChar, with: NSRegularExpression.escapedTemplate(for: me))
    }

    private static func moment(_ iso: String) -> Date? {
        (try? Date.ISO8601FormatStyle(includingFractionalSeconds: true).parse(iso))
            ?? (try? Date.ISO8601FormatStyle().parse(iso))
    }

    /// "今天 14:05", "昨天", "3月2日".
    static func when(_ iso: String, now: Date = Date()) -> String {
        guard let day = moment(iso) else { return "" }
        let calendar = Calendar.current
        let c = calendar.dateComponents([.year, .month, .day, .hour, .minute], from: day)
        guard let year = c.year, let month = c.month, let number = c.day, let hour = c.hour, let minute = c.minute else { return "" }
        if calendar.isDate(day, inSameDayAs: now) { return "今天 \(hour):\(minute < 10 ? "0" : "")\(minute)" }
        if let yesterday = calendar.date(byAdding: .day, value: -1, to: now), calendar.isDate(day, inSameDayAs: yesterday) { return "昨天" }
        return year == calendar.component(.year, from: now) ? "\(month)月\(number)日" : "\(year)年\(month)月\(number)日"
    }
}

/// Ways to steer the story. Each is sent as an aside: the model is told what to
/// do next, and nobody in the story hears it (chat/directives.ts).
struct Directive: Identifiable, Sendable {
    let id: String
    let label: String
    let hint: String
    let text: String

    static let all: [Directive] = [
        Directive(id: "plot", label: "推动剧情", hint: "让故事往前走一步", text: "Move the story forward: bring in a development, decision or discovery that changes the situation. Don't wait for me to drive."),
        Directive(id: "friction", label: "增加冲突", hint: "让他们别太顺着你", text: "Let there be real friction: characters may disagree, refuse or push back. Don't smooth things over or agree too quickly."),
        Directive(id: "trouble", label: "制造波折", hint: "来一点意外", text: "Introduce a believable complication or obstacle that raises the stakes, consistent with what is already established."),
        Directive(id: "slow", label: "放慢节奏", hint: "多停在眼前这一刻", text: "Slow the pace: linger on this moment, on sensory detail and the characters' inner reactions, before moving on."),
        Directive(id: "skip", label: "时间跳跃", hint: "直接到下一段时间", text: "Skip ahead a short while to the next meaningful moment, summarising what passes in a line or two."),
    ]

    static func label(for text: String) -> String {
        all.first { $0.text == text }?.label ?? text
    }

    /// First words for a story nobody has started.
    static let openers = ["*我走进来，四处看了看。*", "你好。你是谁，怎么会在这里？", "*我在门口犹豫了一下。*能问你件事吗？", "说说你最近在想什么。"]
}

/// The choices that shape a save, with the words the web uses for them.
enum Choices {
    static let paces: [Option] = [
        Option("slow_burn", "慢热", "扎实对话，留足暧昧空间"),
        Option("high_heat", "高热", "生动、冲动、有表现力"),
        Option("companion", "陪伴", "温暖、支持、情绪稳定"),
        Option("storyteller", "讲故事", "合作写作与长篇场景"),
        Option("game_master", "跑团主持", "结构化冒险、后果与 NPC 行动"),
        Option("canon_keeper", "设定守护", "更收紧的声音，尊重设定的聊天"),
    ]
    static let heats: [Option] = [
        Option("neutral", "中性", "不加要求，模型自己把握。"),
        Option("fade_to_black", "淡出", "写到亲密处就转场，不描写过程。"),
        Option("tasteful", "含蓄", "点到为止，多用暗示。"),
        Option("explicit", "直白", "直接写，不回避。模型自己的规矩仍然管用。"),
    ]
    static let depths: [Option] = [
        Option("0", "和角色设定放在一起", "比较温和，整局都在"),
        Option("1", "倒数第 1 句的位置", "提醒得最重"),
        Option("2", "倒数第 2 句的位置"),
        Option("3", "倒数第 3 句的位置"),
        Option("4", "倒数第 4 句的位置"),
        Option("5", "倒数第 5 句的位置"),
    ]
}

struct Option: Identifiable, Hashable, Sendable {
    let id: String
    let label: String
    var hint: String?

    init(_ id: String, _ label: String, _ hint: String? = nil) {
        self.id = id
        self.label = label
        self.hint = hint
    }
}
