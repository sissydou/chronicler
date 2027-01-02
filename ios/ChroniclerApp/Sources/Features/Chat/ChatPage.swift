import SwiftUI

/// A story being played, in either of its two views.
struct ChatPage: View {
    let chat: ChatModel
    @Environment(AppState.self) private var app
    @Environment(Prefs.self) private var prefs
    @Environment(Router.self) private var router
    @State private var drawer: DrawerTab?
    @State private var isFinding = false

    var body: some View {
        ZStack {
            if let why = chat.missing {
                gone(why)
            } else if chat.cast.isEmpty {
                gone("这份存档里的角色已经不在角色库里了。重新导入那张卡，就能接着聊。")
            } else if !chat.isReady {
                LoadingPage(note: "正在回到《\(chat.save.title)》", card: chat.cast.first)
            } else {
                if prefs.scroll {
                    ScrollLogView(chat: chat, drawer: $drawer, isFinding: $isFinding)
                } else {
                    NovelView(chat: chat, drawer: $drawer, isFinding: $isFinding)
                }
                if drawer != nil {
                    DrawerView(chat: chat, tab: $drawer, hasLog: !prefs.scroll)
                        .transition(.move(edge: .trailing))
                        .zIndex(1)
                }
                if isFinding {
                    FindView(chat: chat) { isFinding = false }
                        .transition(.move(edge: .bottom))
                        .zIndex(2)
                }
            }
        }
        .animation(.timingCurve(0.3, 0, 0.1, 1, duration: 0.28), value: drawer == nil)
        .animation(.timingCurve(0.3, 0, 0.1, 1, duration: 0.28), value: isFinding)
        // A line that was searched for has to be on screen to be shown.
        .onAppear { showFound() }
        .onChange(of: chat.found) { _, _ in showFound() }
        .onChange(of: chat.isReady) { _, _ in showFound() }
    }

    private func showFound() {
        if chat.found != nil, !prefs.scroll { drawer = .log }
    }

    private func gone(_ why: String) -> some View {
        VStack(spacing: 18) {
            Heading(text: "这份存档打不开", size: 30)
            Text(why).font(.text(16)).lineSpacing(5).multilineTextAlignment(.center).foregroundStyle(Tint.ink)
            HStack(spacing: 10) {
                Button("返回") { router.back() }.buttonStyle(InkButton())
                Button("再试一次") {
                    Task { await chat.load() }
                }
                .buttonStyle(InkButton(kind: .solid))
            }
        }
        .padding(28)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
