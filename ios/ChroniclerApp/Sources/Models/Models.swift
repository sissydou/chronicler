import Foundation

// MARK: - Error Envelope

struct APIErrorEnvelope: Decodable {
    struct Detail: Decodable {
        let code: String
        let message: String
    }
    let error: Detail
}

enum ChroniclerError: LocalizedError {
    case notConfigured
    case invalidURL
    case unauthorized
    case server(code: String, message: String)
    case httpStatus(Int, String)
    case decoding(String)

    var errorDescription: String? {
        switch self {
        case .notConfigured:
            return "尚未配置服务器地址"
        case .invalidURL:
            return "服务器地址格式无效"
        case .unauthorized:
            return "认证失败：请检查 Bearer Token 是否正确"
        case .server(_, let message):
            return message
        case .httpStatus(let status, let message):
            return "HTTP \(status): \(message)"
        case .decoding(let detail):
            return "数据解析失败：\(detail)"
        }
    }
}

// MARK: - Health

struct HealthResponse: Decodable, Sendable {
    struct YantrikStatus: Decodable, Sendable {
        let connected: Bool
        let mode: String
    }
    struct ActiveProviderSummary: Decodable, Sendable {
        let id: String
        let label: String
        let kind: String?
        let model: String
        let supportsVision: Bool

        enum CodingKeys: String, CodingKey {
            case id, label, kind, model
            case supportsVision = "supports_vision"
        }
    }

    let ok: Bool
    let version: String
    let yantrikdb: YantrikStatus
    let activeProvider: ActiveProviderSummary?

    enum CodingKeys: String, CodingKey {
        case ok, version, yantrikdb
        case activeProvider = "active_provider"
    }
}

// MARK: - Server Config

struct UserPersona: Codable, Identifiable, Hashable, Sendable {
    var id: String
    var name: String
    var description: String?
}

struct ProviderEntry: Codable, Identifiable, Hashable, Sendable {
    var id: String
    var kind: String
    var label: String
    var baseUrl: String?
    /// Write-only when sending updates; omitted by server GET responses.
    var apiKey: String?
    var hasApiKey: Bool?
    var apiKeyLast4: String?
    var model: String
    var disableThinking: Bool?
    var temperature: Double?
    var topP: Double?
    var maxResponseTokens: Int?
    var supportsVision: Bool?

    enum CodingKeys: String, CodingKey {
        case id, kind, label, model, temperature
        case baseUrl = "base_url"
        case apiKey = "api_key"
        case hasApiKey = "has_api_key"
        case apiKeyLast4 = "api_key_last4"
        case disableThinking = "disable_thinking"
        case topP = "top_p"
        case maxResponseTokens = "max_response_tokens"
        case supportsVision = "supports_vision"
    }
}

struct ServerConfig: Codable, Sendable {
    var activeProviderId: String?
    var extractionProviderId: String?
    var providers: [ProviderEntry]
    var userPersonas: [UserPersona]?
    var activePersonaId: String?
    var sceneTracking: Bool?
    var pacing: String?
    var consequences: Bool?
    var storySummary: Bool?
    var enactTraits: Bool?
    var proactiveMode: String?
    var proactiveIdleSeconds: Int?
    var defaultPresetId: String?
    var defaultIntensityId: String?

    enum CodingKeys: String, CodingKey {
        case providers, pacing, consequences
        case activeProviderId = "active_provider_id"
        case extractionProviderId = "extraction_provider_id"
        case userPersonas = "user_personas"
        case activePersonaId = "active_persona_id"
        case sceneTracking = "scene_tracking"
        case storySummary = "story_summary"
        case enactTraits = "enact_traits"
        case proactiveMode = "proactive_mode"
        case proactiveIdleSeconds = "proactive_idle_seconds"
        case defaultPresetId = "default_preset_id"
        case defaultIntensityId = "default_intensity_id"
    }
}

// MARK: - Character

struct Character: Codable, Identifiable, Hashable, Sendable {
    let id: String
    var name: String
    var worldId: String?
    var worldIds: [String]?
    var avatarUrl: String?
    var description: String?
    var personality: String?
    var scenario: String?
    var greetings: [String]?
    var tags: [String]?
    var color: String?

    enum CodingKeys: String, CodingKey {
        case id, name, description, personality, scenario, greetings, tags, color
        case worldId = "world_id"
        case worldIds = "world_ids"
        case avatarUrl = "avatar_url"
    }
}

struct CharacterListResponse: Decodable {
    let characters: [Character]
}

struct CharacterEnvelope: Decodable {
    let character: Character
}

// MARK: - Session & Turns

struct SessionMeta: Codable, Identifiable, Hashable, Sendable {
    let id: String
    var title: String
    var characterIds: [String]
    var createdAt: String
    var lastAt: String
    var preview: String
    var turnCount: Int
    var greetingIndex: Int?
    var authorNote: String?
    var authorNoteDepth: Int?
    var sceneKind: String
    var personaId: String?
    var presetId: String?
    var intensityId: String?

    enum CodingKeys: String, CodingKey {
        case id, title, preview
        case characterIds = "character_ids"
        case createdAt = "created_at"
        case lastAt = "last_at"
        case turnCount = "turn_count"
        case greetingIndex = "greeting_index"
        case authorNote = "author_note"
        case authorNoteDepth = "author_note_depth"
        case sceneKind = "scene_kind"
        case personaId = "persona_id"
        case presetId = "preset_id"
        case intensityId = "intensity_id"
    }
}

struct TurnAttachment: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let kind: String
    let mime: String
    let width: Int
    let height: Int
    var description: String
}

struct ChatTurn: Codable, Identifiable, Hashable, Sendable {
    let id: String
    var role: String // "user" | "assistant" | "system"
    var speaker: String
    var content: String
    var createdAt: String
    var sessionId: String
    var inReplyTo: String?
    var swipes: [String]?
    var swipeIndex: Int?
    var attachments: [TurnAttachment]?

    enum CodingKeys: String, CodingKey {
        case id, role, speaker, content, swipes, attachments
        case createdAt = "created_at"
        case sessionId = "session_id"
        case inReplyTo = "in_reply_to"
        case swipeIndex = "swipe_index"
    }

    var effectiveSwipeIndex: Int {
        swipeIndex ?? max(0, (swipes?.count ?? 1) - 1)
    }

    var swipeCount: Int {
        max(1, swipes?.count ?? 1)
    }
}

struct SessionListResponse: Decodable {
    let sessions: [SessionMeta]
}

struct SessionCreateResponse: Decodable {
    let session: SessionMeta
    let turns: [ChatTurn]
}

struct SessionEnvelope: Decodable {
    let session: SessionMeta
}

struct TurnsResponse: Decodable {
    let session: SessionMeta
    let turns: [ChatTurn]
    let generating: Bool
}

struct TurnUpdateResponse: Decodable {
    let turn: ChatTurn
    let session: SessionMeta
}

struct TurnDeleteResponse: Decodable {
    let ok: Bool
    let session: SessionMeta
    let remaining: Int
}

struct AttachmentUploadResponse: Decodable, Sendable {
    let id: String
    let mime: String
    let bytes: Int
}

struct AbortResponse: Decodable {
    let ok: Bool
    let aborted: Bool
}

// MARK: - SSE Stream Events

enum StreamEvent: Sendable {
    case turnCreated(userTurn: ChatTurn?, assistantTurnId: String)
    case status(phase: String)
    case thinking(String)
    case delta(String)
    case tool(name: String, state: String, summary: String?)
    case done(assistantTurn: ChatTurn, session: SessionMeta)
    case error(code: String, message: String)
}
