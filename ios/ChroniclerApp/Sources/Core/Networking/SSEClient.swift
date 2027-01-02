import Foundation

struct SSEClient: Sendable {
    let baseURL: URL
    let apiToken: String
    let session: URLSession

    init(baseURL: URL, apiToken: String, session: URLSession = .shared) {
        self.baseURL = baseURL
        self.apiToken = apiToken
        self.session = session
    }

    func streamMessage(
        sessionId: String,
        mode: String = "send",
        content: String? = nil,
        attachmentIds: [String]? = nil,
        targetTurnId: String? = nil,
        speakerId: String? = nil,
        ooc: Bool = false
    ) -> AsyncThrowingStream<StreamEvent, Error> {
        AsyncThrowingStream { continuation in
            let task = Task {
                do {
                    guard let url = URL(string: "/api/v1/sessions/\(sessionId.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? sessionId)/messages", relativeTo: baseURL) else {
                        throw ChroniclerError.invalidURL
                    }

                    var payload: [String: Any] = ["mode": mode, "ooc": ooc]
                    if let content { payload["content"] = content }
                    if let attachmentIds, !attachmentIds.isEmpty { payload["attachment_ids"] = attachmentIds }
                    if let targetTurnId { payload["target_turn_id"] = targetTurnId }
                    if let speakerId { payload["speaker_id"] = speakerId }

                    var request = URLRequest(url: url)
                    request.httpMethod = "POST"
                    request.timeoutInterval = 600
                    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
                    request.setValue("text/event-stream", forHTTPHeaderField: "Accept")
                    if !apiToken.isEmpty {
                        request.setValue("Bearer \(apiToken)", forHTTPHeaderField: "Authorization")
                    }
                    request.httpBody = try JSONSerialization.data(withJSONObject: payload)

                    let (bytes, response) = try await session.bytes(for: request)
                    guard let http = response as? HTTPURLResponse else {
                        throw ChroniclerError.httpStatus(0, "无效的服务器响应")
                    }
                    if http.statusCode == 401 {
                        throw ChroniclerError.unauthorized
                    }
                    if !(200...299).contains(http.statusCode) {
                        var errText = ""
                        for try await line in bytes.lines { errText += line }
                        if let data = errText.data(using: .utf8),
                           let env = try? JSONDecoder().decode(APIErrorEnvelope.self, from: data) {
                            throw ChroniclerError.server(code: env.error.code, message: env.error.message)
                        }
                        throw ChroniclerError.httpStatus(http.statusCode, errText)
                    }

                    var currentEvent = "message"
                    var dataLines: [String] = []

                    for try await line in bytes.lines {
                        if Task.isCancelled { break }
                        if line.isEmpty {
                            if !dataLines.isEmpty {
                                let rawData = dataLines.joined(separator: "\n")
                                if let parsed = Self.decodeEvent(name: currentEvent, rawJSON: rawData) {
                                    continuation.yield(parsed)
                                }
                                dataLines.removeAll(keepingCapacity: true)
                            }
                            currentEvent = "message"
                            continue
                        }
                        if line.hasPrefix(":") {
                            // Heartbeat ping comment
                            continue
                        }
                        if line.hasPrefix("event:") {
                            currentEvent = line.dropFirst(6).trimmingCharacters(in: .whitespaces)
                        } else if line.hasPrefix("data:") {
                            dataLines.append(line.dropFirst(5).trimmingCharacters(in: .whitespaces))
                        }
                    }

                    if !dataLines.isEmpty {
                        let rawData = dataLines.joined(separator: "\n")
                        if let parsed = Self.decodeEvent(name: currentEvent, rawJSON: rawData) {
                            continuation.yield(parsed)
                        }
                    }

                    continuation.finish()
                } catch is CancellationError {
                    continuation.finish()
                } catch {
                    continuation.finish(throwing: error)
                }
            }

            continuation.onTermination = { _ in
                task.cancel()
            }
        }
    }

    private static func decodeEvent(name: String, rawJSON: String) -> StreamEvent? {
        guard let data = rawJSON.data(using: .utf8) else { return nil }
        let decoder = JSONDecoder()

        switch name {
        case "turn_created":
            struct Payload: Decodable {
                let userTurn: ChatTurn?
                let assistantTurnId: String
                enum CodingKeys: String, CodingKey {
                    case userTurn = "user_turn"
                    case assistantTurnId = "assistant_turn_id"
                }
            }
            guard let p = try? decoder.decode(Payload.self, from: data) else { return nil }
            return .turnCreated(userTurn: p.userTurn, assistantTurnId: p.assistantTurnId)

        case "status":
            struct Payload: Decodable { let phase: String }
            guard let p = try? decoder.decode(Payload.self, from: data) else { return nil }
            return .status(phase: p.phase)

        case "thinking":
            struct Payload: Decodable { let text: String }
            guard let p = try? decoder.decode(Payload.self, from: data) else { return nil }
            return .thinking(p.text)

        case "delta":
            struct Payload: Decodable { let text: String }
            guard let p = try? decoder.decode(Payload.self, from: data) else { return nil }
            return .delta(p.text)

        case "tool":
            struct Payload: Decodable {
                let name: String
                let state: String
                let summary: String?
            }
            guard let p = try? decoder.decode(Payload.self, from: data) else { return nil }
            return .tool(name: p.name, state: p.state, summary: p.summary)

        case "done":
            struct Payload: Decodable {
                let assistantTurn: ChatTurn
                let session: SessionMeta
                enum CodingKeys: String, CodingKey {
                    case assistantTurn = "assistant_turn"
                    case session
                }
            }
            guard let p = try? decoder.decode(Payload.self, from: data) else { return nil }
            return .done(assistantTurn: p.assistantTurn, session: p.session)

        case "error":
            struct Payload: Decodable {
                let code: String
                let message: String
            }
            guard let p = try? decoder.decode(Payload.self, from: data) else { return nil }
            return .error(code: p.code, message: p.message)

        default:
            return nil
        }
    }
}
