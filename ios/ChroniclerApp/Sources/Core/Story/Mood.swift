import Foundation

/// Which face a line calls for. The same rule of thumb as the web
/// (src/lib/art/moods.ts): a wrong guess only costs a smile.
enum Mood: String, CaseIterable, Sendable {
    case calm, smile, wow, sad, angry, shy

    var label: String {
        switch self {
        case .calm: return "平静"
        case .smile: return "微笑"
        case .wow: return "惊讶"
        case .sad: return "难过"
        case .angry: return "生气"
        case .shy: return "害羞"
        }
    }

    private static let cues: [(mood: Mood, pattern: Pattern)] = [
        (.shy, Pattern("脸红|脸上?发烫|耳[根朵尖]红|红了脸|害羞|别过脸|低下头.{0,6}(笑|小声)|小声(说|嘟囔)|blush|flush(es|ed)|shy|sheepish|bashful|looks? away|stammer")),
        (.angry, Pattern("怒|生气|皱(起|着|了)?眉|咬牙|瞪|冷冷|吼|摔(上|了|下)|拍(了)?桌|angr|furious|glare|scowl|frown|snap(s|ped)|slam|growl|hiss")),
        (.sad, Pattern("难过|眼眶|眼泪|落泪|哽咽|哭|叹(了)?(口)?气|沉默(了)?很久|苦笑|对不起|tear|sob|cries|cried|weep|sigh|sorrow|grief|voice (breaks|cracks)|sad(ly|ness)?(?![A-Za-z0-9_])")),
        (.wow, Pattern("惊讶|愣(住|了)|睁大|瞪大|吃(了一)?惊|倒吸|猛地|等等|什么？|怎么会|？！|！？|gasp|startl|surpris|eyes widen|wide-eyed|stunned|blinks?(?![A-Za-z0-9_])|wait[,—\\-]|what\\?!|\\?!|!\\?")),
        (.smile, Pattern("笑|莞尔|弯起(嘴角|眼睛)|嘴角(上扬|一弯)|眨(了)?眨眼|smil|grin|laugh|chuckl|giggl|smirk|beam(s|ed|ing)|wink")),
    ]

    /// "doesn't smile", "没有笑": the cue is there, the mood is not.
    private static let denied = Pattern("(没有?|不|别|从不|未)(再|曾|会|能)?(笑|哭|生气|难过|惊讶|害羞|脸红|皱眉)|((?<![A-Za-z0-9_])(no|not|never|without|hardly|barely)|n['’]t)\\s+([A-Za-z0-9_]+\\s+)?(smil|grin|laugh|chuckl|cry|cri|sob|blush|angr|surpris|frown)[A-Za-z0-9_]*")

    static func of(_ text: String) -> Mood {
        let line = denied.replacing(in: text, with: " ").replacingOccurrences(of: "苦笑", with: "难过")
        var best = Mood.calm
        var bestAt = -1
        var bestCount = 0
        for cue in cues {
            let hits = cue.pattern.ranges(in: line)
            guard let last = hits.last else { continue }
            // More cues win; on a tie, the face the line ends on.
            if hits.count > bestCount || (hits.count == bestCount && last.location > bestAt) {
                best = cue.mood
                bestCount = hits.count
                bestAt = last.location
            }
        }
        return best
    }
}
