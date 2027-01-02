import Foundation
import Observation
import SwiftUI
import UIKit

/// One save being played: what was said, the reply on its way, and what the
/// player is about to say.
@Observable
@MainActor
final class ChatModel {
    /// A picture about to be shown to the character.
    struct Photo {
        let id = UUID()
        let image: UIImage
        var file: String?
        /// What the model saw, which the player may correct.
        var words = ""
        var warning: String?

        var isReady: Bool { file != nil }
    }

    private enum Way {
        case send(String, Photo?)
        case speak
        case redo(ChatTurn)
        case goOn(ChatTurn)
    }

    let app: AppState
    private(set) var save: Save
    private(set) var turns: [ChatTurn] = []
    private(set) var isReady = false
    /// Why the save couldn't be opened.
    private(set) var missing: String?

    private(set) var isThinking = false
    private(set) var began = Date()
    private(set) var streaming: SceneLines.Streaming?
    /// Who is answering.
    private(set) var talker: String?
    /// Why the last words got no answer.
    private(set) var problem: String?
    private(set) var recalled: [Recalled] = []

    private(set) var scene: SceneBoard?
    private(set) var chapters: [String] = []
    /// Which first line an untouched story opened with.
    private(set) var greeting = 0

    /// A line to be shown, because it was searched for.
    var found: String?
    /// Who answers next.
    var next: String?
    var draft: String { didSet { Self.drafts[save.id] = draft } }
    /// The director's word that goes with the next line.
    var director = ""
    private(set) var ideas: [String] = []
    private(set) var isThinkingUp = false
    var photo: Photo?

    /// What was typed and not sent, kept while the player is elsewhere.
    private static var drafts: [String: String] = [:]
    private var pieces = ""
    private var flushing: Task<Void, Never>?

    init(save: Save, app: AppState, turns: [ChatTurn]? = nil, looking: String? = nil) {
        self.save = save
        self.app = app
        draft = Self.drafts[save.id] ?? ""
        found = looking
        if let turns {
            self.turns = turns
            isReady = true
            greeting = firstGreeting()
        }
        Task { await load() }
    }

    // MARK: - Who

    var cast: [Card] { save.characterIds.compactMap { app.card($0) } }

    /// Who answers next.
    var answering: Card? { cast.first { $0.id == next } ?? cast.first }

    func name(of turn: ChatTurn) -> String {
        app.card(turn.speaker)?.name ?? "某人"
    }

    var me: Persona {
        app.settings.personas.first { $0.id == save.personaId } ?? app.me
    }

    var lastReply: ChatTurn? { turns.last { $0.role == "assistant" } }

    /// The player spoke last, and nobody is answering.
    var isUnanswered: Bool { !isThinking && turns.last?.role == "user" }

    /// Nothing happened yet but the first line.
    var isUntouched: Bool { turns.count == 1 && turns[0].role == "assistant" }

    private func firstGreeting() -> Int {
        guard isUntouched, let who = app.card(turns[0].speaker) else { return 0 }
        let said = turns[0].content
        return (who.greetings ?? []).firstIndex { Words.named($0, char: who.name, user: me.name) == said } ?? 0
    }

    // MARK: - Opening

    func load() async {
        guard let server = app.server else { return }
        missing = nil
        if !isReady {
            do {
                let answer = try await server.turns(of: save.id)
                take(answer)
                greeting = firstGreeting()
                isReady = true
                if answer.generating { await settle(nil) }
            } catch {
                missing = error.localizedDescription
                return
            }
        }
        await loadScene()
    }

    func loadScene() async {
        guard let answer = try? await app.server?.scene(of: save.id) else { return }
        scene = answer.scene
        chapters = answer.chapters
    }

    private func take(_ answer: TurnsAnswer) {
        save = answer.session
        turns = answer.turns
        app.put(answer.session)
        pickNext()
    }

    /// In a group, the one after whoever spoke last.
    private func pickNext() {
        let ids = cast.map { $0.id }
        guard ids.count > 1, let last = lastReply, let at = ids.firstIndex(of: last.speaker) else { return }
        next = ids[(at + 1) % ids.count]
    }

    /// Back from another app: the story may have gone on without us.
    func catchUp() async {
        guard isReady, !isThinking, let server = app.server else { return }
        // The player may have said something while we asked.
        guard let answer = try? await server.turns(of: save.id), !isThinking else { return }
        if answer.generating {
            await settle(nil, quietly: true)
        } else {
            take(answer)
            if turns.last?.role != "user" { problem = nil }
        }
    }

    /// Asks the server how things stand, and waits for a reply it is still
    /// writing. It goes on writing when the phone is put away.
    private func settle(_ error: Error?, quietly: Bool = false) async {
        guard let server = app.server else { return }
        do {
            var answer = try await server.turns(of: save.id)
            while answer.generating {
                if !isThinking { began = Date() }
                isThinking = true
                clearStream()
                turns = answer.turns
                try await Task.sleep(for: .seconds(1.5))
                answer = try await server.turns(of: save.id)
            }
            clearStream()
            take(answer)
            isThinking = false
            if turns.last?.role != "user" { problem = nil } else if let error { problem = error.localizedDescription }
        } catch {
            clearStream()
            isThinking = false
            if !quietly { problem = error.localizedDescription }
        }
    }

    // MARK: - Talking

    var canSend: Bool {
        guard isReady, !isThinking else { return false }
        if let photo { return photo.isReady && !photo.words.trimmed.isEmpty }
        return !draft.trimmed.isEmpty || !director.isEmpty
    }

    func send() {
        guard canSend, canBeAnswered() else { return }
        var words = draft.trimmed
        if let aside = Directive.all.first(where: { $0.id == director }) {
            words = (words + " ((\(aside.text)))").trimmed
        }
        let shown = photo
        draft = ""
        director = ""
        photo = nil
        run(.send(words, shown))
    }

    /// Says one of the lines that were offered.
    func say(_ line: String) {
        guard !isThinking, canBeAnswered() else { return }
        run(.send(line, nil))
    }

    /// Answers the player's last words, or lets someone go on.
    func speak(_ card: Card? = nil) {
        guard !isThinking, canBeAnswered() else { return }
        if let card { next = card.id }
        run(.speak)
    }

    func goOn(_ turn: ChatTurn) {
        guard !isThinking, canBeAnswered() else { return }
        run(.goOn(turn))
    }

    /// Says a line again. Whatever came after it is taken back first.
    func redo(_ turn: ChatTurn) {
        guard !isThinking, canBeAnswered(), let at = turns.firstIndex(where: { $0.id == turn.id }) else { return }
        let after = turns.count - 1 - at
        guard after > 0 else {
            run(.redo(turn))
            return
        }
        app.overlays.confirm("把这句重新说一遍？", body: "它后面的 \(after) 句会被删掉。想留着，就先「从这里另开一条」。", action: "重新说") { [self] in
            guard let server = app.server, !isThinking, turns.indices.contains(at + 1) else { return }
            let first = turns[at + 1].id
            isThinking = true
            began = Date()
            Task {
                do {
                    try await server.remove(turn: first, of: save.id, andAfter: true)
                    turns = Array(turns.prefix(at + 1))
                    isThinking = false
                    run(.redo(turn))
                } catch {
                    isThinking = false
                    app.overlays.say(error)
                }
            }
        }
    }

    func stop() {
        guard let server = app.server, isThinking else { return }
        let id = save.id
        Task {
            do { try await server.stop(save: id) } catch { app.overlays.say(error) }
        }
    }

    private func canBeAnswered() -> Bool {
        guard app.isMute else { return true }
        Feel.wrong()
        app.overlays.say("还没接上模型，角色现在说不了话。")
        return false
    }

    private func run(_ way: Way) {
        guard let server = app.server else { return }
        var message: [String: JSONValue] = [:]
        isThinking = true
        began = Date()
        problem = nil
        ideas = []
        recalled = []
        clearStream()
        talker = answering?.id
        switch way {
        case .send(let words, let photo):
            message["mode"] = .string("send")
            message["content"] = .string(words)
            if let file = photo?.file {
                message["attachments"] = .array([.object(["id": .string(file), "description": .string(photo?.words.trimmed ?? "")])])
            }
            if let talker { message["speaker_id"] = .string(talker) }
            // Shown at once; the server sends the real one back.
            var mine = ChatTurn(id: Self.unsent, role: "user", speaker: "user", content: words)
            if let file = photo?.file { mine.attachments = [ChatTurn.Attachment(id: file, description: photo?.words)] }
            turns.append(mine)
            Feel.tap()
        case .speak:
            message["mode"] = .string("speak")
            if let talker { message["speaker_id"] = .string(talker) }
        case .redo(let turn):
            message["mode"] = .string("regenerate")
            message["target_turn_id"] = .string(turn.id)
            talker = turn.speaker
        case .goOn(let turn):
            message["mode"] = .string("continue")
            message["target_turn_id"] = .string(turn.id)
            talker = turn.speaker
        }
        let words = server.talk(in: save.id, message)
        Task { await listen(words, way) }
    }

    private static let unsent = "unsent"

    private func listen(_ events: AsyncThrowingStream<StreamEvent, Error>, _ way: Way) async {
        var isHeard = false
        do {
            for try await event in events {
                switch event {
                case .created(let made):
                    isHeard = true
                    begin(made, way)
                case .piece(let text):
                    add(text)
                case .finished(let end):
                    finish(end)
                    return
                case .failed(let code, let message):
                    throw ServerError.said(code: code, message: message)
                case .other:
                    break
                }
            }
            // The line went quiet without an ending.
            await settle(nil)
        } catch let error as ServerError {
            clearStream()
            isThinking = false
            if !isHeard { takeBack(way) }
            if case .said("ABORTED", _) = error { return }
            Feel.wrong()
            // With the player's words left unanswered, the chat itself says why.
            if isUnanswered { problem = error.localizedDescription } else { app.overlays.say(error) }
        } catch {
            if isHeard {
                await settle(error)
            } else if await hasArrived() {
                // Only the answer was lost on the way.
                await settle(error)
            } else {
                clearStream()
                isThinking = false
                takeBack(way)
                app.overlays.say(error)
            }
        }
    }

    /// The server has more lines than we knew of, or is writing one.
    private func hasArrived() async -> Bool {
        let known = turns.filter { $0.id != Self.unsent }.count
        guard let answer = try? await app.server?.turns(of: save.id) else { return false }
        return answer.generating || answer.turns.count > known
    }

    private func begin(_ made: StreamEvent.Created, _ way: Way) {
        talker = made.speaker ?? talker
        var live = SceneLines.Streaming(text: "", speaker: talker ?? "")
        switch way {
        case .send:
            if let mine = made.userTurn, let at = turns.firstIndex(where: { $0.id == Self.unsent }) { turns[at] = mine }
        case .redo(let turn): live.replaces = turn.id
        case .goOn(let turn): live.extends = turn.id
        case .speak: break
        }
        streaming = live
    }

    /// The server never got the words: they go back where they were typed.
    private func takeBack(_ way: Way) {
        guard case .send(let words, let shown) = way else { return }
        turns.removeAll { $0.id == Self.unsent }
        if draft.isEmpty { draft = Words.splitAsides(words).spoken }
        photo = shown
    }

    /// Words come by the syllable. Showing them a few times a second is enough.
    private func add(_ text: String) {
        pieces += text
        guard flushing == nil else { return }
        flushing = Task {
            try? await Task.sleep(for: .milliseconds(70))
            guard !Task.isCancelled else { return }
            streaming?.text += pieces
            pieces = ""
            flushing = nil
        }
    }

    private func clearStream() {
        flushing?.cancel()
        flushing = nil
        pieces = ""
        streaming = nil
    }

    private func finish(_ end: StreamEvent.Finished) {
        clearStream()
        if let at = turns.firstIndex(where: { $0.id == end.assistantTurn.id }) {
            turns[at] = end.assistantTurn
        } else {
            turns.append(end.assistantTurn)
        }
        save = end.session
        app.put(end.session)
        recalled = end.recalled ?? []
        isThinking = false
        pickNext()
        Task {
            // The server writes the scene down after the reply.
            try? await Task.sleep(for: .seconds(6))
            await loadScene()
        }
    }

    // MARK: - Changing what was said

    private func change(_ turn: ChatTurn, _ changes: [String: JSONValue]) async {
        guard let server = app.server, !isThinking else { return }
        do {
            let answer = try await server.edit(turn: turn.id, of: save.id, changes)
            if let at = turns.firstIndex(where: { $0.id == turn.id }) { turns[at] = answer.turn }
            save = answer.session
            app.put(answer.session)
        } catch {
            app.overlays.say(error)
        }
    }

    func rewrite(_ turn: ChatTurn, as text: String) async {
        await change(turn, ["content": .string(text)])
    }

    func show(_ turn: ChatTurn, version: Int) async {
        await change(turn, ["swipe_index": .number(Double(version))])
    }

    /// Opens an untouched story with another of the character's first lines.
    func open(with index: Int) async {
        guard isUntouched, let who = app.card(turns[0].speaker), let lines = who.greetings, lines.indices.contains(index) else { return }
        greeting = index
        await change(turns[0], ["content": .string(Words.named(lines[index], char: who.name, user: me.name))])
    }

    /// Another way to say the last line: the next opening, the next version,
    /// or a new one.
    func sayDifferently() async {
        guard let last = turns.last, last.role == "assistant" else { return }
        let openings = isUntouched ? app.card(last.speaker)?.greetings ?? [] : []
        if openings.count > 1 {
            await open(with: (greeting + 1) % openings.count)
        } else if last.version < last.versions - 1 {
            await show(last, version: last.version + 1)
        } else {
            redo(last)
        }
    }

    func remove(_ turn: ChatTurn) {
        app.overlays.confirm("删掉这句？", body: "删了就找不回来。他们已经记住的部分还留在记忆里。", action: "删掉") { [self] in
            guard let server = app.server, !isThinking else { return }
            Task {
                do {
                    try await server.remove(turn: turn.id, of: save.id)
                    turns.removeAll { $0.id == turn.id }
                } catch {
                    app.overlays.say(error)
                }
            }
        }
    }

    func fork(_ turn: ChatTurn) async {
        guard let server = app.server else { return }
        do {
            let answer = try await server.fork(save: save.id, at: turn.id, title: save.title)
            app.put(answer.session)
            app.enter(answer.session, turns: answer.turns)
            app.overlays.say("从这里另开了一条，原来的没动。")
        } catch {
            app.overlays.say(error)
        }
    }

    /// Who the player is, the pace, the note: what shapes this save.
    func shape(_ changes: [String: JSONValue]) async {
        guard let server = app.server else { return }
        do {
            save = try await server.update(save: save.id, changes)
            app.put(save)
        } catch {
            app.overlays.say(error)
        }
    }

    // MARK: - Help with the next line

    func thinkUp() async {
        guard let server = app.server, !isThinkingUp, !isThinking, canBeAnswered() else { return }
        isThinkingUp = true
        defer { isThinkingUp = false }
        do {
            let lines = try await server.ideas(for: save.id, draft: draft.trimmed)
            guard !isThinking else { return }
            ideas = lines
            if lines.isEmpty { app.overlays.say("这次没想出来，再试一次。") }
        } catch {
            app.overlays.say(error)
        }
    }

    /// Shows the model a picture, after asking when it leaves the house.
    func attach(_ data: Data) {
        guard let eyes = app.settings.looking ?? app.settings.talking else { return }
        let key = "chronicler.seen.\(eyes.id)"
        if eyes.isAtHome || UserDefaults.standard.bool(forKey: key) {
            Task { await look(at: data) }
            return
        }
        app.overlays.confirm("把这张图发给模型？", body: "这张图会发给“\(eyes.label)”（\(eyes["model"])），它不在你自己的机器上。\n\n只发你愿意给它看的。", action: "发送", danger: false) { [self] in
            UserDefaults.standard.set(true, forKey: key)
            Task { await look(at: data) }
        }
    }

    private func look(at data: Data) async {
        guard let server = app.server else { return }
        guard let jpeg = await Pictures.jpeg(data), let image = UIImage(data: jpeg) else {
            app.overlays.say("这张图打不开，换一张试试。")
            return
        }
        let mine = Photo(image: image)
        photo = mine
        do {
            let file = try await server.upload(jpeg)
            let seen = try await server.look(at: file, in: save.id)
            guard photo?.id == mine.id else { return }
            photo?.words = seen.description
            switch seen.problem {
            case nil: photo?.warning = nil
            case "refused": photo?.warning = "模型不肯描述这张图，自己写两句吧。"
            case "empty": photo?.warning = "模型没说出图里有什么，自己写两句吧。"
            default: photo?.warning = "连不上看图的模型，自己写两句吧。"
            }
            photo?.file = file
        } catch {
            guard photo?.id == mine.id else { return }
            photo = nil
            app.overlays.say(error)
        }
    }
}
