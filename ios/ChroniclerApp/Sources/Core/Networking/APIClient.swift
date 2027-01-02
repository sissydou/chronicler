import Foundation

final class APIClient: Sendable {
    let baseURL: URL
    let apiToken: String
    let session: URLSession
    let sse: SSEClient

    init(baseURLString: String, apiToken: String) throws {
        let trimmed = baseURLString.trimmingCharacters(in: .whitespacesAndNewlines)
            .trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        guard let url = URL(string: trimmed),
              let scheme = url.scheme?.lowercased(),
              (scheme == "http" || scheme == "https"),
              url.host != nil else {
            throw ChroniclerError.invalidURL
        }
        let cfg = URLSessionConfiguration.default
        cfg.timeoutIntervalForRequest = 60
        cfg.timeoutIntervalForResource = 600
        let urlSession = URLSession(configuration: cfg)

        self.baseURL = url
        self.apiToken = apiToken.trimmingCharacters(in: .whitespacesAndNewlines)
        self.session = urlSession
        self.sse = SSEClient(baseURL: url, apiToken: self.apiToken, session: urlSession)
    }

    // MARK: - Health & Config

    func health() async throws -> HealthResponse {
        try await requestJSON(method: "GET", path: "/api/v1/health")
    }

    func getConfig() async throws -> ServerConfig {
        try await requestJSON(method: "GET", path: "/api/v1/config")
    }

    func updateConfig(_ config: ServerConfig) async throws -> ServerConfig {
        let body = try JSONEncoder().encode(config)
        return try await requestJSON(method: "PUT", path: "/api/v1/config", body: body)
    }

    // MARK: - Characters

    func listCharacters() async throws -> [Character] {
        let res: CharacterListResponse = try await requestJSON(method: "GET", path: "/api/v1/characters")
        return res.characters
    }

    func importCharacterCard(data: Data, filename: String, mimeType: String) async throws -> Character {
        let boundary = "ChroniclerBoundary-\(UUID().uuidString)"
        var body = Data()
        body.append("--\(boundary)\r\n".data(using: .utf8)!)
        body.append("Content-Disposition: form-data; name=\"file\"; filename=\"\(filename)\"\r\n".data(using: .utf8)!)
        body.append("Content-Type: \(mimeType)\r\n\r\n".data(using: .utf8)!)
        body.append(data)
        body.append("\r\n--\(boundary)--\r\n".data(using: .utf8)!)

        let res: CharacterEnvelope = try await requestJSON(
            method: "POST",
            path: "/api/v1/characters/import",
            body: body,
            contentType: "multipart/form-data; boundary=\(boundary)"
        )
        return res.character
    }

    func deleteCharacter(id: String) async throws {
        let escaped = escapePath(id)
        let _: [String: AnyCodable]? = try? await requestJSON(method: "DELETE", path: "/api/v1/characters/\(escaped)")
    }

    // MARK: - Sessions

    func listSessions() async throws -> [SessionMeta] {
        let res: SessionListResponse = try await requestJSON(method: "GET", path: "/api/v1/sessions")
        return res.sessions
    }

    func createSession(
        characterIds: [String],
        greetingIndex: Int = 0,
        personaId: String? = nil,
        title: String? = nil
    ) async throws -> SessionCreateResponse {
        var payload: [String: Any] = [
            "character_ids": characterIds,
            "greeting_index": greetingIndex,
        ]
        if let personaId { payload["persona_id"] = personaId }
        if let title, !title.isEmpty { payload["title"] = title }
        let body = try JSONSerialization.data(withJSONObject: payload)
        return try await requestJSON(method: "POST", path: "/api/v1/sessions", body: body)
    }

    func updateSession(
        id: String,
        title: String? = nil,
        authorNote: String? = nil,
        authorNoteDepth: Int? = nil,
        personaId: String? = nil,
        presetId: String? = nil,
        intensityId: String? = nil
    ) async throws -> SessionMeta {
        var payload: [String: Any] = [:]
        if let title { payload["title"] = title }
        if let authorNote { payload["author_note"] = authorNote }
        if let authorNoteDepth { payload["author_note_depth"] = authorNoteDepth }
        if let personaId { payload["persona_id"] = personaId }
        if let presetId { payload["preset_id"] = presetId }
        if let intensityId { payload["intensity_id"] = intensityId }
        let body = try JSONSerialization.data(withJSONObject: payload)
        let res: SessionEnvelope = try await requestJSON(
            method: "PATCH",
            path: "/api/v1/sessions/\(escapePath(id))",
            body: body
        )
        return res.session
    }

    func deleteSession(id: String) async throws {
        _ = try await requestRaw(method: "DELETE", path: "/api/v1/sessions/\(escapePath(id))")
    }

    // MARK: - Turns & Generation Control

    func getTurns(sessionId: String) async throws -> TurnsResponse {
        try await requestJSON(method: "GET", path: "/api/v1/sessions/\(escapePath(sessionId))/turns")
    }

    func updateTurn(
        sessionId: String,
        turnId: String,
        content: String? = nil,
        swipeIndex: Int? = nil
    ) async throws -> TurnUpdateResponse {
        var payload: [String: Any] = [:]
        if let content { payload["content"] = content }
        if let swipeIndex { payload["swipe_index"] = swipeIndex }
        let body = try JSONSerialization.data(withJSONObject: payload)
        return try await requestJSON(
            method: "PATCH",
            path: "/api/v1/sessions/\(escapePath(sessionId))/turns/\(escapePath(turnId))",
            body: body
        )
    }

    func deleteTurn(
        sessionId: String,
        turnId: String,
        truncateAfter: Bool = false
    ) async throws -> TurnDeleteResponse {
        let query = truncateAfter ? "?truncate_after=true" : ""
        return try await requestJSON(
            method: "DELETE",
            path: "/api/v1/sessions/\(escapePath(sessionId))/turns/\(escapePath(turnId))\(query)"
        )
    }

    func abortGeneration(sessionId: String) async throws -> Bool {
        let res: AbortResponse = try await requestJSON(
            method: "POST",
            path: "/api/v1/sessions/\(escapePath(sessionId))/abort"
        )
        return res.aborted
    }

    // MARK: - Attachments

    func uploadAttachment(data: Data, mimeType: String = "image/jpeg") async throws -> AttachmentUploadResponse {
        try await requestJSON(
            method: "POST",
            path: "/api/v1/attachments",
            body: data,
            contentType: mimeType
        )
    }

    func fetchBinary(pathOrURL: String) async throws -> Data {
        let url: URL
        if pathOrURL.hasPrefix("http://") || pathOrURL.hasPrefix("https://"),
           let direct = URL(string: pathOrURL) {
            url = direct
        } else if let rel = URL(string: pathOrURL, relativeTo: baseURL) {
            url = rel
        } else {
            throw ChroniclerError.invalidURL
        }
        var req = URLRequest(url: url)
        if !apiToken.isEmpty {
            req.setValue("Bearer \(apiToken)", forHTTPHeaderField: "Authorization")
        }
        let (data, response) = try await session.data(for: req)
        guard let http = response as? HTTPURLResponse, (200...299).contains(http.statusCode) else {
            throw ChroniclerError.httpStatus((response as? HTTPURLResponse)?.statusCode ?? 0, "图片加载失败")
        }
        return data
    }

    // MARK: - Internal HTTP

    private func escapePath(_ segment: String) -> String {
        segment.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? segment
    }

    private func requestRaw(
        method: String,
        path: String,
        body: Data? = nil,
        contentType: String = "application/json"
    ) async throws -> Data {
        guard let url = URL(string: path, relativeTo: baseURL) else {
            throw ChroniclerError.invalidURL
        }
        var req = URLRequest(url: url)
        req.httpMethod = method
        if !apiToken.isEmpty {
            req.setValue("Bearer \(apiToken)", forHTTPHeaderField: "Authorization")
        }
        if let body {
            req.httpBody = body
            req.setValue(contentType, forHTTPHeaderField: "Content-Type")
        }

        let (data, response) = try await session.data(for: req)
        guard let http = response as? HTTPURLResponse else {
            throw ChroniclerError.httpStatus(0, "无有效响应")
        }
        if http.statusCode == 401 {
            throw ChroniclerError.unauthorized
        }
        if !(200...299).contains(http.statusCode) {
            if let env = try? JSONDecoder().decode(APIErrorEnvelope.self, from: data) {
                throw ChroniclerError.server(code: env.error.code, message: env.error.message)
            }
            let text = String(data: data, encoding: .utf8) ?? ""
            throw ChroniclerError.httpStatus(http.statusCode, text)
        }
        return data
    }

    private func requestJSON<T: Decodable>(
        method: String,
        path: String,
        body: Data? = nil,
        contentType: String = "application/json"
    ) async throws -> T {
        let data = try await requestRaw(method: method, path: path, body: body, contentType: contentType)
        do {
            return try JSONDecoder().decode(T.self, from: data)
        } catch {
            throw ChroniclerError.decoding(error.localizedDescription)
        }
    }
}

private struct AnyCodable: Decodable {}
