import SwiftUI

/// Looks for something that was said, here or in every save.
struct FindView: View {
    let chat: ChatModel
    let close: () -> Void
    @State private var text = ""
    @State private var isEverywhere = false
    @State private var hits: [SearchHit] = []
    @State private var hasMore = false
    @State private var isLooking = false

    private static let most = 80

    var body: some View {
        VStack(spacing: 0) {
            VStack(spacing: 12) {
                HStack {
                    Heading(text: "找一句话", size: 28)
                    Spacer()
                    IconButton(icon: "xmark", label: "关闭", action: close)
                }
                SearchField(placeholder: "对话里说过的词", text: $text)
                Tabs(options: [Option("here", "只找这一份"), Option("all", "所有存档")], value: isEverywhere ? "all" : "here") { isEverywhere = $0 == "all" }
            }
            .padding(.horizontal, 14)
            .padding(.bottom, 12)
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 10) {
                    if isLooking { BusyLine(text: "正在找…") } else if !text.trimmed.isEmpty { Hint(count) }
                    ForEach(hits) { hit in
                        HitRow(hit: hit, name: name(hit), term: text.trimmed) { open(hit) }
                    }
                }
                .padding(.horizontal, 14)
                .padding(.bottom, 24)
            }
            .scrollDismissesKeyboard(.immediately)
        }
        .background(Tint.page.ignoresSafeArea())
        .task(id: "\(isEverywhere) \(text)") { await look() }
        .accessibilityAddTraits(.isModal)
    }

    private var count: String {
        if hits.isEmpty { return "没人说过这个。" }
        return hasMore ? "先列出前 \(hits.count) 句，多打几个字会更准。" : "找到 \(hits.count) 句"
    }

    private func name(_ hit: SearchHit) -> String {
        hit.role == "user" ? "你" : chat.app.card(hit.speaker)?.name ?? "旁白"
    }

    private func look() async {
        let term = text.trimmed
        guard !term.isEmpty else {
            hits = []
            return
        }
        if !isEverywhere {
            let found = chat.turns.filter { $0.content.localizedCaseInsensitiveContains(term) }
            hasMore = found.count > Self.most
            hits = found.prefix(Self.most).map {
                SearchHit(sessionId: chat.save.id, title: chat.save.title, turnId: $0.id, role: $0.role, speaker: $0.speaker, content: $0.content)
            }
            return
        }
        // Wait for the typing to stop.
        try? await Task.sleep(for: .milliseconds(350))
        guard !Task.isCancelled, let server = chat.app.server else { return }
        isLooking = true
        defer { isLooking = false }
        guard let answer = try? await server.search(term), !Task.isCancelled else { return }
        hits = answer.hits
        hasMore = answer.more
    }

    private func open(_ hit: SearchHit) {
        close()
        if hit.sessionId == chat.save.id {
            chat.found = hit.turnId
        } else if let save = chat.app.saves.first(where: { $0.id == hit.sessionId }) {
            chat.app.enter(save, at: hit.turnId)
        }
    }
}

/// One line that was found, with the words that matched marked.
struct HitRow: View {
    let hit: SearchHit
    let name: String
    let term: String
    let open: () -> Void

    var body: some View {
        Button(action: open) {
            VStack(alignment: .leading, spacing: 4) {
                Text("\(hit.title) · \(name)").font(.text(13)).foregroundStyle(Tint.muted).lineLimit(1)
                Text(snippet).font(.text(16)).lineSpacing(4).foregroundStyle(Tint.ink).lineLimit(3).multilineTextAlignment(.leading)
            }
            .padding(14)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Tint.panel, in: RoundedRectangle(cornerRadius: 14))
        }
        .buttonStyle(PressButton())
    }

    private var snippet: AttributedString {
        var text = Words.plain(hit.content)
        // Long lines start shortly before the match.
        if let at = text.range(of: term, options: .caseInsensitive), text.distance(from: text.startIndex, to: at.lowerBound) > 24 {
            text = "…" + String(text[text.index(at.lowerBound, offsetBy: -18)...])
        }
        var marked = AttributedString(text)
        if let at = marked.range(of: term, options: .caseInsensitive) {
            marked[at].backgroundColor = Tint.hot
            marked[at].foregroundColor = Tint.night
        }
        return marked
    }
}
