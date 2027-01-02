import Foundation

// The server writes snake_case; the decoder turns it into these names.

enum ServerError: LocalizedError, Equatable {
    case notConnected
    case badAddress
    case refused
    case said(code: String, message: String)
    case status(Int)
    case unreadable(String)

    var errorDescription: String? {
        switch self {
        case .notConnected: return "还没连上服务器。"
        case .badAddress: return "这个地址看不懂。要像 http://192.168.1.20:3001 这样写。"
        case .refused: return "令牌不对。看看服务器上 CHRONICLER_API_TOKEN 是怎么写的。"
        case .said(_, let message): return message
        case .status(let code): return "服务器回了 \(code)，不知道怎么了。"
        case .unreadable(let detail): return "服务器的回答读不懂：\(detail)"
        }
    }
}

struct Health: Decodable, Equatable, Sendable {
    struct Memory: Decodable, Equatable, Sendable {
        let connected: Bool
        let mode: String
    }

    let ok: Bool
    let version: String
    let yantrikdb: Memory
}

/// A character. "Character" is already the name of a letter in Swift.
struct Card: Decodable, Identifiable, Hashable, Sendable {
    var id: String
    var name: String
    var avatarUrl: String?
    var description: String?
    var personality: String?
    var scenario: String?
    var mesExample: String?
    var greetings: [String]?
    var greetingMoods: [String]?
    var tags: [String]?
    var worldIds: [String]?
    var color: String?
    /// Which of the seven that come with Chronicler, if any.
    var builtin: String?
    /// Nobody has rewritten them yet.
    var asShipped: Bool?
}

struct World: Decodable, Identifiable, Hashable, Sendable {
    let id: String
    let name: String
    var description: String?
}

struct Save: Decodable, Identifiable, Hashable, Sendable {
    let id: String
    var title: String
    var characterIds: [String]
    var createdAt: String?
    var lastAt: String
    var preview: String?
    var turnCount: Int
    var authorNote: String?
    var authorNoteDepth: Int?
    var personaId: String?
    var presetId: String?
    var intensityId: String?
    var worldIds: [String]?
    var parentSessionId: String?
}

struct ChatTurn: Decodable, Identifiable, Hashable, Sendable {
    struct Attachment: Decodable, Identifiable, Hashable, Sendable {
        let id: String
        var description: String?
    }

    let id: String
    /// "user", "assistant" or "system"
    var role: String
    var speaker: String
    var content: String
    var sessionId: String?
    var swipes: [String]?
    var swipeIndex: Int?
    var attachments: [Attachment]?

    var versions: Int { max(1, swipes?.count ?? 1) }
    var version: Int { min(versions - 1, max(0, swipeIndex ?? versions - 1)) }
}

/// Where the story is right now.
struct SceneBoard: Decodable, Equatable, Sendable {
    var location: String?
    var time: String?
    var mood: String?
    var present: [String]?
    var goals: [String]?
    var inventory: [String]?

    var place: String? {
        guard let location, !location.isEmpty else { return nil }
        return [location, time ?? ""].filter { !$0.isEmpty }.joined(separator: "，")
    }
}

/// Something that came back to a character while answering.
struct Recalled: Decodable, Identifiable, Hashable, Sendable {
    let rid: String
    let text: String
    let from: String

    var id: String { rid }

    var origin: String {
        switch from {
        case "past": return "已经不算数了"
        case "lore": return "世界书里写的"
        case "card": return "角色卡里写的"
        case "scene": return "只管这一幕"
        case "sure": return "记准了"
        default: return "猜的，还没确认"
        }
    }
}

struct SearchHit: Decodable, Identifiable, Hashable, Sendable {
    let sessionId: String
    let title: String
    let turnId: String
    let role: String
    let speaker: String
    let content: String

    var id: String { turnId }
}

// MARK: - Answers

struct CardsAnswer: Decodable, Sendable { let characters: [Card] }
struct CardAnswer: Decodable, Sendable { let character: Card }
struct WorldsAnswer: Decodable, Sendable { let worlds: [World] }
struct SavesAnswer: Decodable, Sendable { let sessions: [Save] }
struct SaveAnswer: Decodable, Sendable { let session: Save }
struct GameAnswer: Decodable, Sendable { let session: Save; let turns: [ChatTurn] }
struct TurnsAnswer: Decodable, Sendable { let session: Save; let turns: [ChatTurn]; let generating: Bool }
struct TurnAnswer: Decodable, Sendable { let turn: ChatTurn; let session: Save }
struct SceneAnswer: Decodable, Sendable { let scene: SceneBoard?; let chapters: [String] }
struct LinesAnswer: Decodable, Sendable { let lines: [String] }
struct SearchAnswer: Decodable, Sendable { let hits: [SearchHit]; let more: Bool }
struct UploadAnswer: Decodable, Sendable { let id: String }
struct SightAnswer: Decodable, Sendable { let description: String; var problem: String?; var detail: String? }
struct ErrorAnswer: Decodable, Sendable {
    struct Detail: Decodable, Sendable { let code: String; let message: String }
    let error: Detail
}

// MARK: - A reply on its way

enum StreamEvent: Sendable {
    struct Created: Decodable, Sendable { let userTurn: ChatTurn?; let assistantTurnId: String; let speaker: String? }
    struct Piece: Decodable, Sendable { let text: String }
    struct Finished: Decodable, Sendable { let assistantTurn: ChatTurn; let session: Save; let recalled: [Recalled]? }

    case created(Created)
    case piece(String)
    case finished(Finished)
    case failed(code: String, message: String)
    /// Thinking, tools, progress: nothing to show, but the server is alive.
    case other
}
