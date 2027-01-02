import Foundation
import Observation
import SwiftUI

/// What the whole app knows: the server, and what is on it.
@Observable
@MainActor
final class AppState {
    enum Door: Equatable {
        /// No server yet.
        case out
        case opening
        /// There is a server, but it doesn't answer.
        case away(String)
        case open
    }

    private(set) var door = Door.out
    private(set) var server: Server?
    private(set) var cards: [Card] = []
    private(set) var worlds: [World] = []
    private(set) var saves: [Save] = []
    private(set) var settings = Settings()
    private(set) var health: Health?

    let overlays = Overlays()
    let router = Router()
    let prefs = Prefs()

    /// Edits to a character that are not saved yet, kept while the player looks
    /// at another page.
    var drafts: [String: CardDraft] = [:]

    /// Settings being saved, one after another.
    private var saving: Task<Void, Never>?
    private var waiting = 0

    init() {
        guard let kept = KeychainStore.load(), let server = try? Server(address: kept.serverURL, token: kept.apiToken) else { return }
        self.server = server
        door = .opening
        Task { await open() }
    }

    // MARK: - The server

    var address: String { server?.url.absoluteString ?? "" }

    /// Goes to a new server. Throws when it isn't there or doesn't let us in.
    func connect(_ address: String, token: String) async throws {
        let next = try Server(address: address, token: token)
        let health = try await next.health()
        // The health check says hello to anyone; the settings don't.
        let settings = try await next.settings()
        KeychainStore.save(serverURL: next.url.absoluteString, apiToken: next.token)
        Pictures.shared.forget()
        server = next
        self.health = health
        self.settings = settings
        door = .opening
        await open()
    }

    /// Fetches everything and lets the player in.
    func open() async {
        guard server != nil else { return }
        if door != .open { door = .opening }
        do {
            try await fetch()
            door = .open
        } catch {
            door = .away(error.localizedDescription)
        }
    }

    func leave() {
        KeychainStore.clear()
        Pictures.shared.forget()
        server = nil
        health = nil
        cards = []
        worlds = []
        saves = []
        settings = Settings()
        drafts = [:]
        door = .out
        router.reset()
    }

    private func fetch() async throws {
        guard let server else { throw ServerError.notConnected }
        async let health = server.health()
        async let cards = server.cards()
        async let worlds = server.worlds()
        async let saves = server.saves()
        async let settings = server.settings()
        self.health = try await health
        self.cards = try await cards
        self.worlds = try await worlds
        self.saves = Self.sorted(try await saves)
        let fetched = try await settings
        if waiting == 0 { self.settings = fetched }
    }

    /// Pulled down, or back from another app. Says so only when asked to.
    @discardableResult
    func refresh(quietly: Bool = false) async -> Bool {
        guard door == .open else { return false }
        do {
            try await fetch()
            return true
        } catch is CancellationError {
            return false
        } catch let error as URLError where error.code == .cancelled {
            return false
        } catch {
            if !quietly { overlays.say(error) }
            return false
        }
    }

    private static func sorted(_ saves: [Save]) -> [Save] {
        saves.sorted { $0.lastAt > $1.lastAt }
    }

    // MARK: - Settings

    /// Nobody can answer yet.
    var isMute: Bool { settings.talking == nil }

    var me: Persona { settings.me ?? Persona(id: "default", name: "你", description: "") }

    /// Changes the settings here at once, and on the server as soon as it can.
    func change(_ edit: (inout Settings) -> Void) {
        let before = settings
        var next = settings
        edit(&next)
        let changes = next.changes(since: before)
        guard !changes.isEmpty, let server else { return }
        settings = next
        waiting += 1
        let previous = saving
        saving = Task {
            await previous?.value
            do {
                let saved = try await server.save(changes)
                waiting -= 1
                if waiting == 0 { settings = saved }
            } catch {
                waiting -= 1
                overlays.say("没存上：\(error.localizedDescription)")
                if waiting == 0, let kept = try? await server.settings() { settings = kept }
            }
        }
    }

    // MARK: - Characters

    func card(_ id: String?) -> Card? {
        cards.first { $0.id == id }
    }

    /// Everyone who can be talked to, most recent first. Narrators of free
    /// stories belong to their save.
    var people: [Card] {
        var last: [String: String] = [:]
        for save in saves {
            for id in save.characterIds where last[id] == nil { last[id] = save.lastAt }
        }
        return cards.filter { !$0.isStory || last[$0.id] != nil }
            .enumerated()
            .sorted { a, b in
                let (x, y) = (last[a.element.id] ?? "", last[b.element.id] ?? "")
                return x == y ? a.offset < b.offset : x > y
            }
            .map { $0.element }
    }

    func saves(with card: String) -> [Save] {
        saves.filter { $0.characterIds.contains(card) }
    }

    func worldNames(_ ids: [String]?) -> [World] {
        (ids ?? []).compactMap { id in worlds.first { $0.id == id } }
    }

    func put(_ card: Card) {
        if let at = cards.firstIndex(where: { $0.id == card.id }) {
            cards[at] = card
        } else {
            cards.insert(card, at: 0)
        }
    }

    /// Brings a built-in character into the library.
    func meet(_ key: String) async throws -> Card {
        guard let server else { throw ServerError.notConnected }
        let card = try await server.addBuiltin(key)
        put(card)
        return card
    }

    /// Picks up the last story with someone, or opens a new one.
    func talk(to card: Card) {
        if let save = saves(with: card.id).first {
            enter(save)
        } else {
            router.open(.start(card: card.id, story: false), color: Color(hex: card.colorHex))
        }
    }

    func edit(_ card: Card, _ edits: [String: JSONValue]) async throws -> Card {
        guard let server else { throw ServerError.notConnected }
        let next = try await server.edit(card: card.id, edits)
        put(next)
        return next
    }

    func remove(_ card: Card) async throws {
        guard let server else { throw ServerError.notConnected }
        try await server.remove(card: card.id)
        cards.removeAll { $0.id == card.id }
    }

    // MARK: - Saves

    func put(_ save: Save) {
        saves = Self.sorted(saves.filter { $0.id != save.id } + [save])
    }

    /// Starts a new game and walks in.
    func start(_ game: [String: JSONValue]) async throws {
        guard let server else { throw ServerError.notConnected }
        let answer = try await server.start(game)
        // A free story brings its own narrator.
        if answer.session.characterIds.contains(where: { card($0) == nil }) { cards = try await server.cards() }
        put(answer.session)
        enter(answer.session, turns: answer.turns)
    }

    /// Walks into a save, if need be to one line of it.
    func enter(_ save: Save, turns: [ChatTurn]? = nil, at line: String? = nil) {
        let chat = ChatModel(save: save, app: self, turns: turns, looking: line)
        router.enter(chat, cast: chat.cast)
    }

    func rename(_ save: Save, to title: String) async {
        guard let server else { return }
        do {
            put(try await server.update(save: save.id, ["title": .string(title)]))
        } catch {
            overlays.say(error)
        }
    }

    func remove(_ save: Save) async {
        guard let server else { return }
        do {
            try await server.remove(save: save.id)
            saves.removeAll { $0.id == save.id }
        } catch {
            overlays.say(error)
        }
    }
}
