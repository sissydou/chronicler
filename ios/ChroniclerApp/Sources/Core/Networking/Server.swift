import Foundation

/// Talks to the player's own Chronicler server.
struct Server: Sendable {
    let url: URL
    let token: String
    private let session: URLSession
    /// For what waits on a model, which may run on a slow machine at home.
    private static let long: TimeInterval = 300

    init(address: String, token: String) throws {
        var text = address.trimmed
        while text.hasSuffix("/") { text.removeLast() }
        if !text.isEmpty, !text.contains("://") { text = "http://" + text }
        guard let url = URL(string: text), url.scheme == "http" || url.scheme == "https", url.host() != nil else {
            throw ServerError.badAddress
        }
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = 60
        config.timeoutIntervalForResource = 900
        self.url = url
        self.token = token.trimmed
        session = URLSession(configuration: config)
    }

    // MARK: - Settings

    func health() async throws -> Health {
        try await get("/health", timeout: 12)
    }

    func settings() async throws -> Settings {
        Settings(fields: try Self.plain(try await send("GET", "/config")))
    }

    func save(_ changes: [String: JSONValue]) async throws -> Settings {
        Settings(fields: try Self.plain(try await send("PUT", "/config", json: .object(changes))))
    }

    // MARK: - Characters and worlds

    func cards() async throws -> [Card] {
        let answer: CardsAnswer = try await get("/characters")
        return answer.characters
    }

    func addBuiltin(_ key: String) async throws -> Card {
        let answer: CardAnswer = try await call("POST", "/characters/builtin", ["key": .string(key), "locale": .string("zh-CN")], timeout: Self.long)
        return answer.character
    }

    func edit(card id: String, _ edits: [String: JSONValue]) async throws -> Card {
        let answer: CardAnswer = try await call("PATCH", "/characters/\(Self.part(id))", edits, timeout: Self.long)
        return answer.character
    }

    func importCard(_ data: Data, name: String) async throws -> Card {
        let mark = "chronicler-\(UUID().uuidString)"
        // The name goes into a header line, so nothing in it may end that line.
        let safe = name.filter { $0 != "\"" && !$0.isNewline }
        let type = name.lowercased().hasSuffix(".json") ? "application/json" : "image/png"
        var body = Data("--\(mark)\r\nContent-Disposition: form-data; name=\"file\"; filename=\"\(safe)\"\r\nContent-Type: \(type)\r\n\r\n".utf8)
        body.append(data)
        body.append(Data("\r\n--\(mark)--\r\n".utf8))
        let answer = try await send("POST", "/characters/import", body: body, type: "multipart/form-data; boundary=\(mark)", timeout: Self.long)
        return try Self.read(CardAnswer.self, from: answer).character
    }

    func remove(card id: String) async throws {
        _ = try await send("DELETE", "/characters/\(Self.part(id))")
    }

    func worlds() async throws -> [World] {
        let answer: WorldsAnswer = try await get("/worlds")
        return answer.worlds
    }

    // MARK: - Saves

    func saves() async throws -> [Save] {
        let answer: SavesAnswer = try await get("/sessions")
        return answer.sessions
    }

    func start(_ game: [String: JSONValue]) async throws -> GameAnswer {
        try await call("POST", "/sessions", game, timeout: Self.long)
    }

    func update(save id: String, _ changes: [String: JSONValue]) async throws -> Save {
        let answer: SaveAnswer = try await call("PATCH", "/sessions/\(Self.part(id))", changes)
        return answer.session
    }

    func remove(save id: String) async throws {
        _ = try await send("DELETE", "/sessions/\(Self.part(id))")
    }

    func fork(save id: String, at turn: String, title: String) async throws -> GameAnswer {
        try await call("POST", "/sessions/\(Self.part(id))/fork", ["turn_id": .string(turn), "title": .string(title)])
    }

    func search(_ text: String) async throws -> SearchAnswer {
        let asked = text.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? ""
        return try await get("/search?q=\(asked)")
    }

    // MARK: - A chat

    func turns(of save: String) async throws -> TurnsAnswer {
        try await get("/sessions/\(Self.part(save))/turns")
    }

    func scene(of save: String) async throws -> SceneAnswer {
        try await get("/sessions/\(Self.part(save))/scene")
    }

    func ideas(for save: String, draft: String) async throws -> [String] {
        let answer: LinesAnswer = try await call("POST", "/sessions/\(Self.part(save))/suggestions", ["draft": .string(draft)], timeout: Self.long)
        return answer.lines
    }

    func edit(turn: String, of save: String, _ changes: [String: JSONValue]) async throws -> TurnAnswer {
        try await call("PATCH", "/sessions/\(Self.part(save))/turns/\(Self.part(turn))", changes)
    }

    /// Takes one line away, or that line and everything after it.
    func remove(turn: String, of save: String, andAfter: Bool = false) async throws {
        _ = try await send("DELETE", "/sessions/\(Self.part(save))/turns/\(Self.part(turn))\(andAfter ? "?truncate_after=true" : "")")
    }

    func stop(save: String) async throws {
        _ = try await send("POST", "/sessions/\(Self.part(save))/abort")
    }

    func upload(_ picture: Data) async throws -> String {
        try Self.read(UploadAnswer.self, from: try await send("POST", "/attachments", body: picture, type: "image/jpeg")).id
    }

    /// Puts a picture into words, which is all of it that enters the story.
    func look(at picture: String, in save: String) async throws -> SightAnswer {
        try await call("POST", "/sessions/\(Self.part(save))/describe", ["attachment_id": .string(picture)], timeout: Self.long)
    }

    /// Sends a message and hands over the reply while it is being written.
    func talk(in save: String, _ message: [String: JSONValue]) -> AsyncThrowingStream<StreamEvent, Error> {
        AsyncThrowingStream { stream in
            let task = Task {
                do {
                    var request = try self.request("POST", "/sessions/\(Self.part(save))/messages", body: JSONEncoder().encode(JSONValue.object(message)), type: "application/json")
                    // The server writes at least every 15 seconds, so after a silent
                    // minute the line is dead.
                    request.timeoutInterval = 60
                    request.setValue("text/event-stream", forHTTPHeaderField: "Accept")
                    let (bytes, response) = try await session.bytes(for: request)
                    let status = (response as? HTTPURLResponse)?.statusCode ?? 0
                    guard (200...299).contains(status) else {
                        var body = Data()
                        for try await byte in bytes where body.count < 20_000 { body.append(byte) }
                        throw Self.problem(status, body)
                    }
                    var reader = EventReader()
                    for try await byte in bytes {
                        guard let event = reader.take(byte) else { continue }
                        stream.yield(try Self.understand(event))
                    }
                    stream.finish()
                } catch {
                    stream.finish(throwing: error)
                }
            }
            stream.onTermination = { _ in task.cancel() }
        }
    }

    private static func understand(_ event: EventReader.Event) throws -> StreamEvent {
        let data = Data(event.data.utf8)
        switch event.name {
        case "turn_created": return .created(try read(StreamEvent.Created.self, from: data))
        case "delta": return .piece(try read(StreamEvent.Piece.self, from: data).text)
        case "done": return .finished(try read(StreamEvent.Finished.self, from: data))
        case "error":
            let detail = try read(ErrorAnswer.Detail.self, from: data)
            return .failed(code: detail.code, message: detail.message)
        default: return .other
        }
    }

    // MARK: - Pictures

    /// A picture from the server, or from wherever a card says it is. The token
    /// only ever goes to the player's own server.
    func picture(_ address: String) async throws -> Data {
        guard let target = URL(string: address, relativeTo: url)?.absoluteURL else { throw ServerError.badAddress }
        var request = URLRequest(url: target)
        if target.scheme == url.scheme, target.host() == url.host(), target.port == url.port { authorize(&request) }
        let (data, response) = try await session.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200...299).contains(status) else { throw ServerError.status(status) }
        return data
    }

    // MARK: - Requests

    private static func part(_ id: String) -> String {
        id.addingPercentEncoding(withAllowedCharacters: .alphanumerics.union(CharacterSet(charactersIn: "-_."))) ?? id
    }

    private func authorize(_ request: inout URLRequest) {
        if !token.isEmpty { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
    }

    private func request(_ method: String, _ path: String, body: Data?, type: String) throws -> URLRequest {
        guard let target = URL(string: url.absoluteString + "/api/v1" + path) else { throw ServerError.badAddress }
        var request = URLRequest(url: target)
        request.httpMethod = method
        authorize(&request)
        if let body {
            request.httpBody = body
            request.setValue(type, forHTTPHeaderField: "Content-Type")
        }
        return request
    }

    private func send(_ method: String, _ path: String, body: Data? = nil, type: String = "application/json", timeout: TimeInterval? = nil) async throws -> Data {
        var request = try self.request(method, path, body: body, type: type)
        if let timeout { request.timeoutInterval = timeout }
        let (data, response) = try await session.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200...299).contains(status) else { throw Self.problem(status, data) }
        return data
    }

    private func send(_ method: String, _ path: String, json: JSONValue, timeout: TimeInterval? = nil) async throws -> Data {
        try await send(method, path, body: try JSONEncoder().encode(json), timeout: timeout)
    }

    private func get<Answer: Decodable>(_ path: String, timeout: TimeInterval? = nil) async throws -> Answer {
        try Self.read(Answer.self, from: try await send("GET", path, timeout: timeout))
    }

    private func call<Answer: Decodable>(_ method: String, _ path: String, _ fields: [String: JSONValue], timeout: TimeInterval? = nil) async throws -> Answer {
        try Self.read(Answer.self, from: try await send(method, path, json: .object(fields), timeout: timeout))
    }

    private static func problem(_ status: Int, _ body: Data) -> ServerError {
        if status == 401 { return .refused }
        if let answer = try? read(ErrorAnswer.self, from: body) { return .said(code: answer.error.code, message: answer.error.message) }
        return .status(status)
    }

    private static func read<Answer: Decodable>(_ type: Answer.Type, from data: Data) throws -> Answer {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        do {
            return try decoder.decode(type, from: data)
        } catch {
            throw ServerError.unreadable(String(describing: error).prefix(160).description)
        }
    }

    /// The settings keep the server's own key names.
    private static func plain(_ data: Data) throws -> [String: JSONValue] {
        do {
            return try JSONDecoder().decode([String: JSONValue].self, from: data)
        } catch {
            throw ServerError.unreadable(String(describing: error).prefix(160).description)
        }
    }
}
