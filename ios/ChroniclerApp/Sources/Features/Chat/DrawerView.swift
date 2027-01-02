import SwiftUI

enum DrawerTab: String {
    case log, memory, scene
}

/// A panel over the chat: what was said, what they remember, the scene.
struct DrawerView: View {
    let chat: ChatModel
    @Binding var tab: DrawerTab?
    /// The log is the page itself in the other view.
    let hasLog: Bool

    private var tabs: [Option] {
        (hasLog ? [Option("log", "回看")] : []) + [Option("memory", "记忆"), Option("scene", "场景")]
    }

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 6) {
                Tabs(options: tabs, value: tab?.rawValue ?? "", back: Tint.page) { tab = DrawerTab(rawValue: $0) }
                IconButton(icon: "xmark", label: "关闭") { close() }
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            Rule()
            switch tab {
            case .log: LogList(chat: chat, close: close)
            case .memory: sheet { MemorySheet(chat: chat) }
            case .scene: sheet { SceneSheet(chat: chat) }
            case nil: Spacer()
            }
        }
        .background(Tint.panel.ignoresSafeArea())
        .accessibilityAddTraits(.isModal)
    }

    private func close() {
        tab = nil
        chat.found = nil
    }

    private func sheet<Inside: View>(@ViewBuilder _ inside: () -> Inside) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 30) { inside() }
                .padding(.horizontal, 18)
                .padding(.vertical, 22)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .scrollDismissesKeyboard(.interactively)
    }
}

private struct LogList: View {
    let chat: ChatModel
    let close: () -> Void
    @Environment(Prefs.self) private var prefs

    var body: some View {
        ScrollViewReader { reader in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 16) {
                    ForEach(chat.turns) { turn in
                        TurnCard(chat: chat, turn: turn, isLast: turn.id == chat.turns.last?.id && turn.role == "assistant" && !chat.isThinking)
                            .id(turn.id)
                    }
                    Button("换成整段滚动") {
                        close()
                        prefs.scroll = true
                    }
                    .buttonStyle(InkButton(wide: true))
                    .id("end")
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 16)
            }
            .scrollDismissesKeyboard(.interactively)
            .onAppear { go(reader) }
            .onChange(of: chat.found) { _, _ in go(reader) }
        }
        .background(Tint.page)
    }

    private func go(_ reader: ScrollViewProxy) {
        if let found = chat.found {
            reader.scrollTo(found, anchor: .center)
        } else {
            reader.scrollTo("end", anchor: .bottom)
        }
    }
}

private struct MemorySheet: View {
    let chat: ChatModel

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Heading(text: "这次想起来的", size: 24)
            if chat.recalled.isEmpty { Hint("还没有。回你话时想起了什么，会列在这里。") }
            ForEach(chat.recalled) { memory in
                VStack(alignment: .leading, spacing: 3) {
                    Text(memory.text).font(.text(16, .bold)).lineSpacing(4)
                    Text(memory.origin).font(.text(13)).foregroundStyle(Tint.muted)
                }
                .foregroundStyle(Tint.ink)
                .padding(.vertical, 12)
                .frame(maxWidth: .infinity, alignment: .leading)
                Rule()
            }
        }
        Hint("故事手册和全部记忆要在网页上翻看和修改。")
    }
}

private struct SceneSheet: View {
    let chat: ChatModel
    @State private var note = ""
    @Environment(Overlays.self) private var overlays

    var body: some View {
        VStack(alignment: .leading, spacing: 30) {
            now
            cast
            shape
        }
        .task { await chat.loadScene() }
        .onAppear { note = chat.save.authorNote ?? "" }
        .onDisappear { keepNote() }
    }

    // MARK: - Now

    private var facts: [Option] {
        guard let scene = chat.scene else { return [] }
        let rows: [(String, String?)] = [
            ("地点", scene.location), ("时间", scene.time), ("氛围", scene.mood),
            ("在场", scene.present?.joined(separator: "、")), ("眼下要做的", scene.goals?.joined(separator: "、")), ("你带着", scene.inventory?.joined(separator: "、")),
        ]
        return rows.compactMap { row in
            guard let value = row.1, !value.isEmpty else { return nil }
            return Option(row.0, value)
        }
    }

    private var now: some View {
        VStack(alignment: .leading, spacing: 4) {
            Heading(text: "眼前这一幕", size: 24)
            if facts.isEmpty { Hint("还没记下什么，边聊会边记。") }
            ForEach(facts) { fact in
                HStack(alignment: .top, spacing: 16) {
                    Text(fact.id).font(.text(14)).foregroundStyle(Tint.muted).frame(width: 78, alignment: .leading)
                    Text(fact.label).font(.text(16, .medium)).foregroundStyle(Tint.ink).frame(maxWidth: .infinity, alignment: .leading)
                }
                .padding(.vertical, 11)
                Rule()
            }
        }
    }

    // MARK: - Who

    private var cast: some View {
        VStack(alignment: .leading, spacing: 6) {
            Heading(text: "在场的人", size: 24)
            ForEach(chat.cast) { card in
                HStack(spacing: 14) {
                    FaceTile(card: card)
                    Text(card.name).font(.text(17, .bold)).foregroundStyle(Tint.ink)
                    Spacer()
                    Button("让 TA 说") { chat.speak(card) }
                        .buttonStyle(LinkButton())
                        .disabled(chat.isThinking)
                }
                .padding(.vertical, 5)
            }
        }
    }

    // MARK: - How

    private var openings: [Option] {
        guard chat.isUntouched, let lines = chat.cast.first?.greetings, lines.count > 1 else { return [] }
        return lines.enumerated().map { Option(String($0.offset), "第 \($0.offset + 1) 句", String(Words.plain($0.element).prefix(44))) }
    }

    private var shape: some View {
        VStack(alignment: .leading, spacing: 16) {
            Heading(text: "这一局怎么写", size: 24)
            if !openings.isEmpty {
                row("开场白", openings, String(chat.greeting)) { id in await chat.open(with: Int(id) ?? 0) }
            }
            if people.count > 1 {
                row("以谁的身份说话", people, chat.me.id) { id in await chat.shape(["persona_id": .string(id)]) }
            }
            row("这段对话的节奏", Choices.paces, chat.save.presetId ?? "slow_burn") { id in await chat.shape(["preset_id": .string(id)]) }
            row("亲密戏写到哪一步", Choices.heats, chat.save.intensityId ?? "neutral") { id in await chat.shape(["intensity_id": .string(id)]) }
            Field(label: "一直提醒模型的话", text: $note, placeholder: "比如：回得短一点，别替我写心理活动", lines: 3, left: keepNote)
            if !note.trimmed.isEmpty {
                row("提醒放在哪里", Choices.depths, String(chat.save.authorNoteDepth ?? 0)) { id in
                    await chat.shape(["author_note_depth": .number(Double(id) ?? 0)])
                }
            }
        }
    }

    private var people: [Option] {
        chat.app.settings.personas.map { Option($0.id, $0.name, String($0.description.prefix(60))) }
    }

    private func row(_ title: String, _ options: [Option], _ value: String, pick: @escaping @MainActor (String) async -> Void) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Caption(title)
            Picker(title: title, options: options, value: value) { id in
                Task { await pick(id) }
            }
        }
    }

    private func keepNote() {
        let words = note.trimmed
        guard words != (chat.save.authorNote ?? "") else { return }
        Task { await chat.shape(["author_note": .string(words)]) }
    }
}
