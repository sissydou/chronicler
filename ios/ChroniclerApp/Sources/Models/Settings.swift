import Foundation

/// One model service. Reads and writes the settings' own JSON.
struct Provider: Equatable, Identifiable, Sendable {
    var fields: [String: JSONValue]

    var id: String { fields["id"]?.text ?? "" }
    var kind: String { fields["kind"]?.text ?? "" }

    subscript(key: String) -> String {
        get { fields[key]?.text ?? "" }
        set { fields[key] = .string(newValue) }
    }

    func number(_ key: String) -> Double? { fields[key]?.amount }
    mutating func setNumber(_ key: String, _ value: Double?) { fields[key] = value.map { .number($0) } }

    func flag(_ key: String) -> Bool { fields[key]?.flag ?? false }
    mutating func setFlag(_ key: String, _ value: Bool) { fields[key] = .bool(value) }

    var label: String { self["label"].isEmpty ? self["model"] : self["label"] }
    var isReal: Bool { kind != "mock" }

    var hasKey: Bool { flag("has_api_key") || !self["api_key"].isEmpty }

    var address: String {
        let own = self["base_url"].trimmed
        if !own.isEmpty { return own }
        switch kind {
        case "ollama": return "http://host.docker.internal:11434"
        case "anthropic": return "https://api.anthropic.com"
        case "gemini": return "https://generativelanguage.googleapis.com/v1beta"
        default: return "https://api.openai.com/v1"
        }
    }

    var host: String { URL(string: address)?.host() ?? label }

    /// On the player's own machine or network, so nothing leaves the house.
    var isAtHome: Bool {
        let host = self.host.lowercased()
        if host == "localhost" || host.hasSuffix(".local") || host.hasSuffix(".internal") || !host.contains(".") { return true }
        let parts = host.split(separator: ".").compactMap { Int($0) }
        guard parts.count == 4 else { return false }
        return parts[0] == 127 || parts[0] == 10 || (parts[0] == 192 && parts[1] == 168) || (parts[0] == 172 && (16...31).contains(parts[1]))
    }

    var needsKey: Bool {
        guard !hasKey else { return false }
        return kind == "anthropic" || kind == "gemini" || (kind == "openai-compat" && !isAtHome)
    }

    static let templates: [Template] = [
        Template(option: Option("ollama", "Ollama，本机", "在自己电脑上跑开源模型，不用密钥"), kind: "ollama", address: "http://host.docker.internal:11434", model: "qwen3:4b"),
        Template(option: Option("openai", "OpenAI", "GPT 系列"), kind: "openai-compat", address: "https://api.openai.com/v1", model: "gpt-4o-mini"),
        Template(option: Option("anthropic", "Anthropic", "Claude 系列"), kind: "anthropic", address: "", model: "claude-sonnet-5-5"),
        Template(option: Option("gemini", "Google Gemini", "Gemini 系列"), kind: "gemini", address: "https://generativelanguage.googleapis.com/v1beta", model: "gemini-2.5-pro"),
        Template(option: Option("openrouter", "OpenRouter", "一个密钥用很多家的模型"), kind: "openai-compat", address: "https://openrouter.ai/api/v1", model: "anthropic/claude-sonnet-4-6"),
        Template(option: Option("mistral", "Mistral", "Mistral 官方服务"), kind: "openai-compat", address: "https://api.mistral.ai/v1", model: "mistral-large-latest"),
        Template(option: Option("groq", "Groq", "开源模型，速度很快"), kind: "openai-compat", address: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile"),
        Template(option: Option("lmstudio", "LM Studio", "在自己电脑上跑，先打开它的服务"), kind: "openai-compat", address: "http://host.docker.internal:1234/v1", model: ""),
        Template(option: Option("openai-compat", "其他", "任何兼容 OpenAI 格式的服务"), kind: "openai-compat", address: "", model: ""),
    ]

    struct Template: Sendable {
        let option: Option
        let kind: String
        let address: String
        let model: String

        func make() -> Provider {
            var fields: [String: JSONValue] = [
                "id": .string("\(option.id)-\(UUID().uuidString.prefix(8).lowercased())"),
                "kind": .string(kind),
                "label": .string(option.id == "openai-compat" ? "自己的服务" : option.label),
                "api_key": .string(""),
                "model": .string(model),
            ]
            if !address.isEmpty { fields["base_url"] = .string(address) }
            return Provider(fields: fields)
        }
    }
}

/// Who the player is in a story.
struct Persona: Equatable, Identifiable, Sendable {
    var id: String
    var name: String
    var description: String
}

/// The settings on the server, shared with the web.
struct Settings: Equatable, Sendable {
    var fields: [String: JSONValue] = [:]

    func text(_ key: String) -> String? { fields[key]?.text }
    func flag(_ key: String, default fallback: Bool) -> Bool { fields[key]?.flag ?? fallback }
    func number(_ key: String) -> Double? { fields[key]?.amount }

    var providers: [Provider] {
        get { (fields["providers"]?.list ?? []).compactMap { $0.fields.map { Provider(fields: $0) } } }
        set { fields["providers"] = .array(newValue.map { .object($0.fields) }) }
    }

    var realProviders: [Provider] { providers.filter { $0.isReal } }

    private var roles: [String: JSONValue] { fields["roles"]?.fields ?? [:] }

    /// Who speaks.
    var talking: Provider? {
        let id = roles["chat"]?.text ?? text("active_provider_id")
        let found = providers.first { $0.id == id } ?? providers.first
        return found?.isReal == true ? found : nil
    }

    /// Who keeps the notes, when it isn't the one who speaks.
    var writing: Provider? {
        guard let id = text("extraction_provider_id"), id != talking?.id else { return nil }
        return realProviders.first { $0.id == id }
    }

    /// Who looks at pictures, when it isn't the one who speaks.
    var looking: Provider? {
        guard let id = roles["vision"]?.text else { return nil }
        return realProviders.first { $0.id == id }
    }

    var canSee: Bool { looking != nil || talking?.flag("supports_vision") == true }

    mutating func setRole(_ role: String, _ id: String?) {
        var next = roles
        next[role] = id.map { .string($0) }
        fields["roles"] = .object(next)
    }

    mutating func setTalking(_ id: String) {
        fields["active_provider_id"] = .string(id)
        if roles["chat"] != nil { setRole("chat", id) }
    }

    mutating func removeProvider(_ id: String) {
        let talked = talking?.id == id
        providers = providers.filter { $0.id != id }
        for role in roles.keys where roles[role]?.text == id { setRole(role, nil) }
        if text("extraction_provider_id") == id { fields["extraction_provider_id"] = .null }
        if talked, let next = realProviders.first ?? providers.first { fields["active_provider_id"] = .string(next.id) }
    }

    var personas: [Persona] {
        get {
            (fields["user_personas"]?.list ?? []).compactMap { item in
                guard let p = item.fields, let id = p["id"]?.text else { return nil }
                return Persona(id: id, name: p["name"]?.text ?? "", description: p["description"]?.text ?? "")
            }
        }
        set {
            let before = fields["user_personas"]?.list ?? []
            fields["user_personas"] = .array(newValue.map { persona in
                var own = before.first { $0.fields?["id"]?.text == persona.id }?.fields ?? [:]
                own["id"] = .string(persona.id)
                own["name"] = .string(persona.name)
                own["description"] = .string(persona.description)
                return .object(own)
            })
        }
    }

    /// Keeps the list, and who the player is when nobody says otherwise. The
    /// web reads that one from a place of its own as well.
    mutating func setPersonas(_ list: [Persona], main: String) {
        personas = list
        fields["active_persona_id"] = .string(main)
        let all = fields["user_personas"]?.list ?? []
        if let own = all.first(where: { $0.fields?["id"]?.text == main }) ?? all.first { fields["user_persona"] = own }
    }

    var me: Persona? { personas.first { $0.id == text("active_persona_id") } ?? personas.first }

    /// What changed since `other`, which is all that is sent when saving.
    func changes(since other: Settings) -> [String: JSONValue] {
        var out: [String: JSONValue] = [:]
        for (key, value) in fields where other.fields[key] != value { out[key] = value }
        return out
    }
}
