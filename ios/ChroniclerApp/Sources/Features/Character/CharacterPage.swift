import SwiftUI

/// What the character page edits.
struct CardDraft: Equatable, Sendable {
    struct Line: Equatable, Sendable {
        var text: String
        var mood: Mood
    }

    /// The card these edits began from.
    let origin: Card
    var name: String
    var tags: String
    var description: String
    var personality: String
    var scenario: String
    var example: String
    var lines: [Line]
    var worlds: [String]
    var color: String

    init(_ card: Card) {
        origin = card
        name = card.name
        tags = (card.tags ?? []).joined(separator: "，")
        description = card.description ?? ""
        personality = card.personality ?? ""
        scenario = card.scenario ?? ""
        example = card.mesExample ?? ""
        let moods = card.greetingMoods ?? []
        lines = (card.greetings ?? []).enumerated().map { i, text in
            let mood = moods.indices.contains(i) ? Mood(rawValue: moods[i]) : nil
            return Line(text: text, mood: mood ?? Mood.of(text))
        }
        worlds = card.worldIds ?? []
        color = card.colorHex
    }

    var tagList: [String] {
        tags.components(separatedBy: CharacterSet(charactersIn: ",，、\n")).map { $0.trimmed }.filter { !$0.isEmpty }
    }

    /// Only what was changed here, so nothing else is touched.
    var edits: [String: JSONValue] {
        let before = CardDraft(origin)
        var out: [String: JSONValue] = [:]
        if name.trimmed != before.name, !name.trimmed.isEmpty { out["name"] = .string(name.trimmed) }
        if tagList != before.tagList { out["tags"] = .array(tagList.map { .string($0) }) }
        if description != before.description { out["description"] = .string(description) }
        if personality != before.personality { out["personality"] = .string(personality) }
        if scenario != before.scenario { out["scenario"] = .string(scenario) }
        if example != before.example { out["mes_example"] = .string(example) }
        if worlds != before.worlds { out["world_ids"] = .array(worlds.map { .string($0) }) }
        if color != before.color { out["color"] = .string(color) }
        let written = lines.filter { !$0.text.trimmed.isEmpty }
        if written.map({ $0.text }) != before.lines.map({ $0.text }) || written.map({ $0.mood }) != before.lines.map({ $0.mood }) {
            out["greetings"] = .array(written.map { .string($0.text) })
            out["greeting_moods"] = .array(written.map { .string($0.mood.rawValue) })
        }
        return out
    }
}

struct CharacterPage: View {
    let id: String
    @Environment(AppState.self) private var app
    @Environment(Router.self) private var router

    var body: some View {
        if let card = app.card(id) {
            CharacterSheet(card: card)
        } else {
            Screen(title: "角色卡") {
                EmptyView()
            } content: {
                VStack(spacing: 14) {
                    Heading(text: "找不到这个角色")
                    Text("可能已经移出角色库了。").font(.text(16)).foregroundStyle(Tint.ink)
                    Button("返回") { router.back() }.buttonStyle(InkButton(kind: .solid))
                }
            }
        }
    }
}

private struct CharacterSheet: View {
    let card: Card
    @Environment(AppState.self) private var app
    @Environment(Router.self) private var router
    @State private var tab = "about"
    @State private var line = 0
    @State private var isSaving = false

    private static let tabs = [Option("about", "设定"), Option("lines", "台词"), Option("bond", "相处")]

    private var draft: CardDraft { app.drafts[card.id] ?? CardDraft(card) }
    private var edits: [String: JSONValue] { app.drafts[card.id]?.edits ?? [:] }
    private var saves: [Save] { app.saves(with: card.id) }

    /// One field of the draft, which begins as soon as something is changed.
    private func field<Value: Sendable>(_ path: WritableKeyPath<CardDraft, Value> & Sendable) -> Binding<Value> {
        Binding(
            get: { draft[keyPath: path] },
            set: { value in
                var next = draft
                next[keyPath: path] = value
                app.drafts[card.id] = next
            }
        )
    }

    var body: some View {
        Screen(title: card.name) {
            EmptyView()
        } content: {
            VStack(spacing: 0) {
                ScrollView {
                    VStack(spacing: 0) {
                        poster
                        VStack(alignment: .leading, spacing: 14) {
                            Tabs(options: Self.tabs, value: tab) { tab = $0 }
                            Panel(spacing: 24) {
                                switch tab {
                                case "lines": lines
                                case "bond": bond
                                default: about
                                }
                            }
                        }
                        .padding(.horizontal, 12)
                        .padding(.vertical, 20)
                    }
                }
                .scrollDismissesKeyboard(.interactively)
                if !edits.isEmpty { saveBar }
            }
            .animation(.easeOut(duration: 0.18), value: edits.isEmpty)
        }
    }

    // MARK: - The card

    /// The card as it will look.
    private var shown: Card {
        var next = card
        next.name = draft.name.trimmed.isEmpty ? card.name : draft.name
        next.description = draft.description
        next.tags = draft.tagList
        next.color = draft.color
        return next
    }

    private var mood: Mood {
        tab == "lines" && draft.lines.indices.contains(line) ? draft.lines[line].mood : .calm
    }

    private var poster: some View {
        VStack(alignment: .leading, spacing: -34) {
            Portrait(card: shown, mood: mood, width: 0.96, top: 0.05)
                .frame(height: 380)
            VStack(alignment: .leading, spacing: 8) {
                Text(shown.name).font(.poster(44)).lineLimit(1).minimumScaleFactor(0.5)
                Text(shown.line).font(.text(16, .medium)).lineSpacing(4)
                Hint((shown.shownTags.prefix(5) + ["聊过 \(saves.count) 次"]).joined(separator: "、"))
                HStack(spacing: 10) {
                    if let last = saves.first {
                        Button("接着聊") { app.enter(last) }.buttonStyle(InkButton(kind: .solid, wide: true))
                        Button("新对话", action: start).buttonStyle(InkButton())
                    } else {
                        Button("开始聊", action: start).buttonStyle(InkButton(kind: .solid, wide: true))
                    }
                }
                .padding(.top, 8)
                Caption("主题色").padding(.top, 10)
                Swatches(value: draft.color) { field(\.color).wrappedValue = $0 }
            }
            .foregroundStyle(Tint.ink)
            .padding(EdgeInsets(top: 38, leading: 18, bottom: 20, trailing: 18))
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Tint.panel, in: Brow(drop: 26))
        }
    }

    private func start() {
        router.open(.start(card: card.id, story: false), color: Color(hex: card.colorHex))
    }

    // MARK: - About

    @ViewBuilder private var about: some View {
        Field(label: "名字", text: field(\.name))
        Field(label: "标签，用逗号隔开", text: field(\.tags))
        Field(label: "简介", text: field(\.description), hint: "第一句会写在卡面上。", lines: 4)
        Field(label: "性格", text: field(\.personality), hint: "说话方式、举止、习惯。每一轮都会带上，写得越具体越像。", lines: 4)
        Field(label: "故事从哪开始", text: field(\.scenario), lines: 3)
        VStack(alignment: .leading, spacing: 8) {
            Caption("在哪些世界里")
            if app.worlds.isEmpty {
                Hint("还没有世界。")
            } else {
                Flow {
                    ForEach(app.worlds) { world in
                        Chip(text: world.name, on: draft.worlds.contains(world.id)) { toggle(world.id) }
                    }
                }
                Hint("选中的世界，里面的设定\(shown.name)也知道。")
            }
        }
        Hint("世界书和立绘要在网页上改。网页里上传的立绘只存在那个浏览器里，手机上看不到。")
        Button("移出角色库", action: remove).buttonStyle(LinkButton(color: Tint.danger))
    }

    private func toggle(_ world: String) {
        let worlds = draft.worlds
        field(\.worlds).wrappedValue = worlds.contains(world) ? worlds.filter { $0 != world } : worlds + [world]
    }

    private func remove() {
        app.overlays.confirm("移出\(card.name)？", body: "这张卡会从服务器上删掉，网页上也不再有。\(saves.count) 份存档还在，但要重新导入这张卡才能接着聊。", action: "移出") {
            Task {
                do {
                    try await app.remove(card)
                    app.drafts[card.id] = nil
                    router.back()
                } catch {
                    app.overlays.say(error)
                }
            }
        }
    }

    // MARK: - Lines

    @ViewBuilder private var lines: some View {
        VStack(alignment: .leading, spacing: 4) {
            Heading(text: "开场白", size: 24)
            Hint("新对话的第一句。星号里的动作会显示成旁白。")
        }
        Flow {
            ForEach(draft.lines.indices, id: \.self) { i in
                Chip(text: "第 \(i + 1) 条\(i == 0 ? "，默认" : "")", on: i == line) { line = i }
            }
            Chip(text: "＋ 再写一条", on: false) {
                let at = draft.lines.count
                field(\.lines).wrappedValue = draft.lines + [CardDraft.Line(text: "", mood: .calm)]
                line = at
            }
        }
        if draft.lines.indices.contains(line) { lineEditor(draft.lines[line]) }
        Field(label: "示例对话", text: field(\.example), hint: "给模型看的样板，定下\(shown.name)怎么说话。不会出现在故事里。", lines: 7)
    }

    private func lineEditor(_ current: CardDraft.Line) -> some View {
        TalkBox(name: shown.name, color: Color(hex: draft.color)) {
            TextField("", text: words, prompt: Text(verbatim: "*动作写在星号里* 台词直接写").foregroundStyle(Tint.boxMuted), axis: .vertical)
                .font(.text(17))
                .lineSpacing(5)
                .lineLimit(5...14)
                .tint(Tint.hot)
                .accessibilityLabel("开场白内容")
            HStack(spacing: 14) {
                Picker(title: "表情", options: Mood.allCases.map { Option($0.rawValue, $0.label) }, value: current.mood.rawValue, dark: true) { id in
                    change { $0.mood = Mood(rawValue: id) ?? .calm }
                }
                if line > 0 {
                    Button("设为默认") {
                        var all = draft.lines
                        all.insert(all.remove(at: line), at: 0)
                        field(\.lines).wrappedValue = all
                        line = 0
                    }
                    .buttonStyle(LinkButton(color: .white))
                }
                Spacer(minLength: 0)
                Button("删掉这条") {
                    var all = draft.lines
                    all.remove(at: line)
                    field(\.lines).wrappedValue = all
                    line = max(0, line - 1)
                }
                .buttonStyle(LinkButton(color: .white))
            }
        }
    }

    private var words: Binding<String> {
        Binding(
            get: { draft.lines.indices.contains(line) ? draft.lines[line].text : "" },
            set: { text in change { $0.text = text } }
        )
    }

    private func change(_ edit: (inout CardDraft.Line) -> Void) {
        var all = draft.lines
        guard all.indices.contains(line) else { return }
        edit(&all[line])
        field(\.lines).wrappedValue = all
    }

    // MARK: - Together

    @ViewBuilder private var bond: some View {
        VStack(alignment: .leading, spacing: 6) {
            Heading(text: "聊过的 \(saves.count) 次", size: 24)
            if saves.isEmpty { Hint("还没聊过") }
            ForEach(saves.prefix(8)) { save in
                Button { app.enter(save) } label: {
                    HStack(spacing: 12) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(save.title).font(.text(16, .bold)).foregroundStyle(Tint.ink).lineLimit(1)
                            Hint("\(Words.when(save.lastAt))，\(save.turnCount) 句")
                        }
                        Spacer(minLength: 0)
                        Image(systemName: "chevron.right").font(.text(14, .black)).foregroundStyle(Tint.ink)
                    }
                    .frame(minHeight: 56)
                    .contentShape(Rectangle())
                }
                .buttonStyle(PressButton())
                Rule()
            }
            if saves.count > 8 {
                Button("还有 \(saves.count - 8) 次更早的") { router.visit(.saves) }.buttonStyle(LinkButton())
            }
        }
        Hint("TA 对你的看法和全部记忆，在网页的角色卡里能翻看和修改。")
    }

    // MARK: - Saving

    private var saveBar: some View {
        HStack(spacing: 16) {
            Text(isSaving ? "正在保存…" : "改动还没保存")
                .font(.text(15, .bold))
                .foregroundStyle(.white)
                .frame(maxWidth: .infinity, alignment: .leading)
            Button("不改了") {
                app.drafts[card.id] = nil
                line = 0
            }
            .buttonStyle(LinkButton(color: .white))
            Button("保存") {
                Task { await save() }
            }
            .buttonStyle(InkButton(kind: .hot, height: 46))
        }
        .disabled(isSaving)
        .padding(.horizontal, 16)
        .padding(.vertical, 8)
        .background(Tint.night.ignoresSafeArea(edges: .bottom))
        .transition(.move(edge: .bottom))
    }

    private func save() async {
        isSaving = true
        defer { isSaving = false }
        do {
            let sent = app.drafts[card.id]
            _ = try await app.edit(card, edits)
            // Whatever was typed meanwhile stays.
            if app.drafts[card.id] == sent {
                app.drafts[card.id] = nil
                line = 0
            }
            Feel.good()
            app.overlays.say("已保存，下一轮就会照着来。")
        } catch {
            app.overlays.say(error)
        }
    }
}

struct Swatches: View {
    let value: String
    let pick: (String) -> Void

    var body: some View {
        HStack(spacing: 8) {
            ForEach(CardColor.all, id: \.hex) { color in
                let on = color.hex.caseInsensitiveCompare(value) == .orderedSame
                Button { pick(color.hex) } label: {
                    Slant(lean: 7)
                        .fill(Color(hex: color.hex))
                        .overlay { if on { Image(systemName: "checkmark").font(.text(16, .black)).foregroundStyle(Tint.night) } }
                        .frame(maxWidth: 52)
                        .frame(height: 44)
                }
                .buttonStyle(PressButton())
                .accessibilityLabel(color.name)
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
    }
}
