import SwiftUI
import UniformTypeIdentifiers

/// Brings cards in from files.
struct ImportPage: View {
    private enum Outcome {
        case new(Card)
        case known(Card)
        /// What to say, and what to try.
        case bad(title: String, body: String)
    }

    private struct Arrival: Identifiable {
        let id = UUID()
        let file: String
        let outcome: Outcome
    }

    @Environment(AppState.self) private var app
    @Environment(Router.self) private var router
    @State private var isChoosing = false
    @State private var reading = 0
    @State private var arrivals: [Arrival] = []

    var body: some View {
        Screen(title: "导入角色卡") {
            EmptyView()
        } content: {
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    hero
                    VStack(alignment: .leading, spacing: 16) {
                        if reading > 0 { BusyLine(text: "正在读 \(reading) 个文件…") }
                        ForEach(arrivals) { arrived($0) }
                        if arrivals.isEmpty, reading == 0 { facts }
                    }
                    .padding(.horizontal, 14)
                }
                .padding(.bottom, 32)
            }
        }
        .fileImporter(isPresented: $isChoosing, allowedContentTypes: [.png, .json], allowsMultipleSelection: true) { result in
            switch result {
            case .success(let files): Task { await read(files) }
            case .failure(let error): app.overlays.say(error)
            }
        }
    }

    // MARK: - Choosing

    private var hero: some View {
        VStack(alignment: .leading, spacing: 18) {
            Text("选一张角色卡，也可以一次选好几张。").font(.text(17, .bold)).foregroundStyle(Tint.night)
            Button { isChoosing = true } label: {
                ZStack {
                    fan.padding(.bottom, 70)
                    VStack(spacing: 4) {
                        Spacer()
                        Text("点这里选").font(.poster(34))
                        Text("PNG 或 JSON").font(.text(15, .bold))
                    }
                    .foregroundStyle(Tint.night)
                    .padding(.bottom, 20)
                }
                .frame(maxWidth: .infinity)
                .frame(height: 280)
                .overlay { RoundedRectangle(cornerRadius: 20).strokeBorder(Tint.night, style: StrokeStyle(lineWidth: 4, dash: [14, 10])) }
                .contentShape(Rectangle())
            }
            .buttonStyle(PressButton())
            .disabled(reading > 0)
        }
        .padding(EdgeInsets(top: 22, leading: 14, bottom: 48, trailing: 14))
        .background {
            ZStack {
                Tint.mint
                Dots(strength: 0.35)
            }
            .clipShape(Foot(drop: 26))
        }
    }

    /// Three cards held in one hand.
    private var fan: some View {
        ZStack {
            held("adira").rotationEffect(.degrees(-15)).offset(x: -66, y: 14)
            held("mei").rotationEffect(.degrees(15)).offset(x: 66, y: 14)
            held("ren")
        }
        .accessibilityHidden(true)
    }

    private func held(_ id: String) -> some View {
        Portrait(card: (Builtin.find(id) ?? Builtin.all[0]).card, mood: .smile)
            .frame(width: 104, height: 150)
            .clipShape(RoundedRectangle(cornerRadius: 12))
            .overlay { RoundedRectangle(cornerRadius: 12).strokeBorder(.white, lineWidth: 5) }
            .shadow(color: .black.opacity(0.22), radius: 8, y: 5)
    }

    private var facts: some View {
        VStack(alignment: .leading, spacing: 18) {
            fact("能读两种文件", "PNG 角色卡，图和设定在同一个文件里。或者 JSON，只有设定没有图。")
            fact("一定要原图", "设定藏在 PNG 里。截图，或者聊天软件压缩过的图，里面就空了。先存到「文件」里再选。")
            fact("去哪里找", "chub.ai 这类角色卡网站，下载时选 PNG。v2 和 v3 格式都能读。")
        }
    }

    private func fact(_ title: String, _ text: String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title).font(.text(18, .black)).foregroundStyle(Tint.ink)
            Text(text).font(.text(15)).lineSpacing(5).foregroundStyle(Tint.muted)
        }
    }

    // MARK: - Reading

    private func read(_ files: [URL]) async {
        reading = files.count
        for file in files {
            let arrival = Arrival(file: file.lastPathComponent, outcome: await bring(file))
            withAnimation(.spring(duration: 0.4, bounce: 0.25)) { arrivals.insert(arrival, at: 0) }
            reading -= 1
        }
        Feel.good()
    }

    private func bring(_ file: URL) async -> Outcome {
        guard let server = app.server else { return .bad(title: "还没连上服务器", body: "") }
        guard let data = await Self.contents(of: file) else {
            return .bad(title: "这个文件打不开", body: "先把它存到「文件」里，再选一次。")
        }
        do {
            let card = try await server.importCard(data, name: file.lastPathComponent)
            let wasHere = app.card(card.id) != nil
            app.put(card)
            return wasHere ? .known(card) : .new(card)
        } catch ServerError.said(_, let message) {
            if message.contains("PNG has no") {
                return .bad(title: "这张图里没有角色", body: "这是一张普通图片，里面没有写设定。角色卡看上去也是图，但设定藏在文件里。回原来的网站下载文件，别用截图。")
            }
            guard message.contains("card format") || message.contains("JSON") else { return .bad(title: "没存进去", body: message) }
            return .bad(title: "这个文件里读不出角色", body: "它可能是别的 JSON，也可能没下载完。回原来的地方重新下载一次。")
        } catch {
            return .bad(title: "没送到服务器", body: error.localizedDescription)
        }
    }

    /// Files outside the app are lent for as long as they are being read.
    nonisolated private static func contents(of file: URL) async -> Data? {
        let isLent = file.startAccessingSecurityScopedResource()
        defer { if isLent { file.stopAccessingSecurityScopedResource() } }
        return try? Data(contentsOf: file)
    }

    // MARK: - What came of it

    @ViewBuilder private func arrived(_ arrival: Arrival) -> some View {
        switch arrival.outcome {
        case .new(let card): poster(card, title: "\(card.name)来了", body: "已经在角色库里了。开场白和世界书都带过来了。")
        case .known(let card): poster(card, title: "\(card.name)已经在角色库里了", body: "内容一模一样，不用再加一次。")
        case .bad(let title, let body): bad(title, body, file: arrival.file)
        }
    }

    private func poster(_ card: Card, title: String, body: String) -> some View {
        HStack(alignment: .top, spacing: 14) {
            Portrait(card: card, mood: .smile)
                .frame(width: 112, height: 160)
                .clipShape(RoundedRectangle(cornerRadius: 12))
            VStack(alignment: .leading, spacing: 8) {
                Text(title).font(.text(20, .black)).foregroundStyle(Tint.ink)
                Hint(body)
                Button("开始聊") { router.open(.start(card: card.id, story: false), color: Color(hex: card.colorHex)) }
                    .buttonStyle(InkButton(kind: .solid, height: 46))
                Button("打开角色卡") { router.open(.character(card.id), color: Color(hex: card.colorHex)) }
                    .buttonStyle(LinkButton())
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(14)
        .background(Tint.panel, in: RoundedRectangle(cornerRadius: 18))
        .transition(.scale(scale: 0.7).combined(with: .opacity))
    }

    private func bad(_ title: String, _ body: String, file: String) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(file).font(.text(13)).lineLimit(1).truncationMode(.middle)
            Text(title).font(.text(18, .black))
            Text(body).font(.text(15)).lineSpacing(4)
        }
        .foregroundStyle(Tint.ink)
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Tint.warn, in: RoundedRectangle(cornerRadius: 18))
    }
}
