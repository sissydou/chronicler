import SwiftUI

/// Every story so far.
struct SavesPage: View {
    @Environment(AppState.self) private var app
    @Environment(Router.self) private var router
    @State private var text = ""
    @State private var who = ""
    @State private var found: SearchAnswer?

    var body: some View {
        Screen(title: "存档", isPlace: true) {
            IconButton(icon: "plus", label: "开一局新的") { router.open(.start(card: nil, story: false)) }
        } content: {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    if app.saves.isEmpty {
                        nothing
                    } else {
                        SearchField(placeholder: "找一句话，比如：钥匙", text: $text)
                        if text.trimmed.isEmpty { slots } else { hits }
                    }
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 16)
            }
            .refreshable { await app.refresh() }
            .scrollDismissesKeyboard(.immediately)
        }
        .task(id: text) { await look() }
    }

    private var nothing: some View {
        Panel(spacing: 14) {
            Heading(text: "还没聊过")
            Text("聊过的故事都会存在这里，不用自己保存。").font(.text(16)).foregroundStyle(Tint.ink)
            Button("开一局") { router.open(.start(card: nil, story: false)) }.buttonStyle(InkButton(kind: .solid))
        }
    }

    // MARK: - Slots

    private var people: [Option] {
        let used = Set(app.saves.flatMap { $0.characterIds })
        return app.people.filter { used.contains($0.id) }.map { Option($0.id, $0.name) }
    }

    private var slots: some View {
        LazyVStack(spacing: 16) {
            if people.count > 1 {
                Picker(title: "谁的存档", options: [Option("", "所有人")] + people, value: who) { who = $0 }
            }
            ForEach(app.saves.filter { who.isEmpty || $0.characterIds.contains(who) }) { SaveSlot(save: $0) }
            DashedTile(icon: "plus", title: "开一局新的") { router.open(.start(card: who.isEmpty ? nil : who, story: false)) }
        }
    }

    // MARK: - Search

    private func look() async {
        let term = text.trimmed
        found = nil
        guard !term.isEmpty else { return }
        // Wait for the typing to stop.
        try? await Task.sleep(for: .milliseconds(350))
        guard !Task.isCancelled, let server = app.server else { return }
        do {
            let answer = try await server.search(term)
            if !Task.isCancelled { found = answer }
        } catch {
            if !Task.isCancelled { app.overlays.say(error) }
        }
    }

    @ViewBuilder private var hits: some View {
        if let found {
            Hint(found.hits.isEmpty ? "没人说过这个。" : found.more ? "先列出前 \(found.hits.count) 句，多打几个字会更准。" : "找到 \(found.hits.count) 句")
            LazyVStack(spacing: 10) {
                ForEach(found.hits) { hit in
                    HitRow(hit: hit, name: hit.role == "user" ? "你" : app.card(hit.speaker)?.name ?? "旁白", term: text.trimmed) {
                        if let save = app.saves.first(where: { $0.id == hit.sessionId }) { app.enter(save, at: hit.turnId) }
                    }
                }
            }
        } else {
            BusyLine(text: "正在找…")
        }
    }
}

private struct SaveSlot: View {
    let save: Save
    @Environment(AppState.self) private var app

    private var cast: [Card] { save.characterIds.compactMap { app.card($0) } }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Button { app.enter(save) } label: { picture }
                .buttonStyle(PressButton())
                .accessibilityLabel("接着聊\(save.title)")
            VStack(alignment: .leading, spacing: 5) {
                Text(save.title).font(.text(20, .black)).lineLimit(2)
                if let words = save.preview, !words.isEmpty {
                    Text(Words.plain(words)).font(.text(15)).lineSpacing(4).lineLimit(2)
                }
                Hint(about)
                if let parent = app.saves.first(where: { $0.id == save.parentSessionId }) { Hint("从「\(parent.title)」分出来的") }
                HStack(spacing: 22) {
                    Button("改名") {
                        app.overlays.ask("新名字", words: save.title, action: "好") { name in
                            Task { await app.rename(save, to: name) }
                        }
                    }
                    .buttonStyle(LinkButton())
                    Button("删掉") {
                        app.overlays.confirm("删掉「\(save.title)」？", body: "整段对话都会删掉，找不回来。角色记住的事还留着。", action: "删掉") {
                            Task { await app.remove(save) }
                        }
                    }
                    .buttonStyle(LinkButton(color: Tint.danger))
                }
            }
            .foregroundStyle(Tint.ink)
            .padding(EdgeInsets(top: 12, leading: 16, bottom: 6, trailing: 16))
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Tint.panel, in: RoundedRectangle(cornerRadius: 18))
    }

    private var about: String {
        let names = cast.map { $0.name }.joined(separator: "、")
        return [names.isEmpty ? "已经离开的角色" : names, "\(save.turnCount) 句", Words.when(save.lastAt)].filter { !$0.isEmpty }.joined(separator: "，")
    }

    private var picture: some View {
        ZStack {
            StageView(card: nil, mood: .calm, cast: cast)
            if cast.isEmpty { Tint.narrator } else if cast.allSatisfy({ $0.backdrop == nil }) {
                Color(hex: cast[0].colorHex)
                Dots()
            }
            ForEach(Array(cast.prefix(2).enumerated()), id: \.element.id) { i, card in
                Standing(card: card, mood: .calm, height: 1.9, top: 0.06, center: cast.count > 1 ? 0.32 + CGFloat(i) * 0.36 : 0.5, poster: 0.82)
            }
        }
        .frame(height: 168)
        .clipShape(UnevenRoundedRectangle(topLeadingRadius: 18, topTrailingRadius: 18))
        .contentShape(Rectangle())
    }
}
