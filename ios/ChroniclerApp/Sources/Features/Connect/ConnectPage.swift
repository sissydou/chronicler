import SwiftUI

/// The first thing there is: where the server lives.
struct ConnectPage: View {
    @Environment(AppState.self) private var app
    @State private var address = ""
    @State private var token = ""
    @State private var isTrying = false
    @State private var problem: String?

    var body: some View {
        ZStack {
            StageView(card: Self.host, mood: problem == nil ? (isTrying ? .wow : .smile) : .sad, cast: [Self.host])
                .ignoresSafeArea()
            ScrollView {
                VStack(spacing: 14) {
                    Color.clear.frame(height: 300)
                    TalkBox(name: "Ren") {
                        Text(problem ?? "书店开在你自己的服务器上。把地址告诉我，我来开门。")
                            .font(.text(18, .medium))
                            .lineSpacing(6)
                            .textSelection(.enabled)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    Panel(spacing: 16) {
                        Field(label: "服务器地址", text: $address, placeholder: "http://192.168.1.20:3001", hint: "就是你在浏览器里打开 Chronicler 的那个地址。手机和它要在同一个网络里。", exact: true)
                            .keyboardType(.URL)
                            .textContentType(.URL)
                        Field(label: "令牌", text: $token, placeholder: "没设就空着", hint: "服务器上 CHRONICLER_API_TOKEN 的值，只存在这台手机的钥匙串里。", secret: true, exact: true)
                        Button {
                            Task { await connect() }
                        } label: {
                            HStack(spacing: 12) {
                                if isTrying { BusyDots() }
                                Text(isTrying ? "正在敲门…" : "进去")
                            }
                        }
                        .buttonStyle(InkButton(kind: .solid, wide: true, height: 54))
                        .disabled(isTrying || address.trimmed.isEmpty)
                    }
                }
                .padding(.horizontal, 12)
                .padding(.bottom, 24)
            }
            .scrollDismissesKeyboard(.interactively)
            .scrollIndicators(.hidden)
        }
    }

    private static let host = Builtin.all[0].card

    private func connect() async {
        isTrying = true
        problem = nil
        do {
            try await app.connect(address, token: token)
            Feel.good()
        } catch {
            Feel.wrong()
            problem = error.localizedDescription
        }
        isTrying = false
    }
}

/// There is a server, but it doesn't answer.
struct AwayPage: View {
    let why: String
    @Environment(AppState.self) private var app

    var body: some View {
        ZStack {
            StageView(card: Builtin.all[0].card, mood: .sad, cast: [Builtin.all[0].card])
                .ignoresSafeArea()
            VStack(spacing: 14) {
                Spacer()
                TalkBox(name: "Ren") {
                    Text("敲了半天，没人开门。").font(.text(19, .medium))
                    Text("\(app.address)\n\(why)")
                        .font(.text(14))
                        .lineSpacing(3)
                        .foregroundStyle(Tint.boxMuted)
                        .textSelection(.enabled)
                }
                HStack(spacing: 10) {
                    Button("换个地址") { app.leave() }.buttonStyle(InkButton(kind: .paper, wide: true))
                    Button("再敲一次") {
                        Task { await app.open() }
                    }
                    .buttonStyle(InkButton(kind: .hot, wide: true))
                }
            }
            .padding(12)
        }
    }
}
