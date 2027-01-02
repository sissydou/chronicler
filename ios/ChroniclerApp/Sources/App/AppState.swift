import Foundation
import Observation

@Observable
@MainActor
final class AppState {
    var serverURL: String = ""
    var apiToken: String = ""
    var client: APIClient?
    var health: HealthResponse?
    var config: ServerConfig?
    var characters: [Character] = []
    var sessions: [SessionMeta] = []

    var isConnecting: Bool = false
    var isRefreshing: Bool = false
    var connectionError: String?

    var selectedTab: Int = 0
    var activeSessionToOpen: SessionMeta?
    /// "system" | "dark" | "light"
    var appearanceMode: String = UserDefaults.standard.string(forKey: "chronicler.appearance") ?? "system" {
        didSet {
            UserDefaults.standard.set(appearanceMode, forKey: "chronicler.appearance")
        }
    }
    /// "scroll" | "novel" (mirrors Web's chat-view preference)
    var chatViewMode: String = UserDefaults.standard.string(forKey: "chronicler.chatViewMode") ?? "scroll" {
        didSet {
            UserDefaults.standard.set(chatViewMode, forKey: "chronicler.chatViewMode")
        }
    }

    var isConnected: Bool {
        client != nil && health?.ok == true
    }

    init() {
        if let saved = KeychainStore.load() {
            self.serverURL = saved.serverURL
            self.apiToken = saved.apiToken
            Task {
                await connect(url: saved.serverURL, token: saved.apiToken, persist: false)
            }
        }
    }

    func connect(url: String, token: String, persist: Bool = true) async {
        isConnecting = true
        connectionError = nil
        defer { isConnecting = false }

        do {
            let apiClient = try APIClient(baseURLString: url, apiToken: token)
            let h = try await apiClient.health()
            self.serverURL = apiClient.baseURL.absoluteString
            self.apiToken = apiClient.apiToken
            self.client = apiClient
            self.health = h
            if persist {
                KeychainStore.save(serverURL: self.serverURL, apiToken: self.apiToken)
            }
            Haptics.success()
            await refreshAll()
        } catch {
            self.connectionError = error.localizedDescription
            self.health = nil
            Haptics.error()
        }
    }

    func disconnect() {
        KeychainStore.clear()
        client = nil
        health = nil
        config = nil
        characters = []
        sessions = []
        activeSessionToOpen = nil
    }

    func refreshAll() async {
        guard let client else { return }
        isRefreshing = true
        defer { isRefreshing = false }

        async let h = try? client.health()
        async let c = try? client.getConfig()
        async let chars = try? client.listCharacters()
        async let sess = try? client.listSessions()

        if let healthVal = await h { self.health = healthVal }
        if let cfgVal = await c { self.config = cfgVal }
        if let charList = await chars { self.characters = charList }
        if let sessList = await sess { self.sessions = sessList }
    }

    func character(for id: String) -> Character? {
        characters.first(where: { $0.id == id })
    }

    func upsertSession(_ meta: SessionMeta) {
        if let idx = sessions.firstIndex(where: { $0.id == meta.id }) {
            sessions[idx] = meta
        } else {
            sessions.insert(meta, at: 0)
        }
        sessions.sort { $0.lastAt > $1.lastAt }
    }

    func removeSession(id: String) {
        sessions.removeAll { $0.id == id }
    }

    func startNewSession(character: Character, greetingIndex: Int = 0) async throws -> SessionMeta {
        guard let client else { throw ChroniclerError.notConfigured }
        let created = try await client.createSession(
            characterIds: [character.id],
            greetingIndex: greetingIndex,
            personaId: config?.activePersonaId
        )
        upsertSession(created.session)
        return created.session
    }
}
