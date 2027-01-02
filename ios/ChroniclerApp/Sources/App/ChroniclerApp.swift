import SwiftUI

@main
struct ChroniclerApp: App {
    @State private var app: AppState
    @Environment(\.scenePhase) private var phase

    init() {
        Lettering.load()
        _app = State(initialValue: AppState())
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(app)
                .environment(app.overlays)
                .environment(app.router)
                .environment(app.prefs)
                .tint(Tint.ink)
        }
        .onChange(of: phase) { _, now in
            guard now == .active else { return }
            Task {
                await app.refresh(quietly: true)
                if case .chat(let chat) = app.router.page { await chat.catchUp() }
            }
        }
    }
}

struct RootView: View {
    @Environment(AppState.self) private var app
    @Environment(Prefs.self) private var prefs

    var body: some View {
        ZStack {
            Tint.page.ignoresSafeArea()
            switch app.door {
            case .out: ConnectPage()
            case .opening: LoadingPage(note: "正在打开 Chronicler")
            case .away(let why): AwayPage(why: why)
            case .open: OpenPages()
            }
            OverlayLayer()
        }
        .preferredColorScheme(prefs.scheme)
    }
}

/// The open pages, one over the other, and the one being turned.
private struct OpenPages: View {
    @Environment(Router.self) private var router

    var body: some View {
        ZStack {
            ForEach(router.entries) { entry in
                leaf(entry)
            }
            if let turn = router.turn {
                switch turn.kind {
                case .stage: Curtain(turn: turn).zIndex(99)
                case .on: Bands(color: turn.color, back: false, progress: router.progress).zIndex(99)
                case .back: Bands(color: turn.color, back: true, progress: router.progress).zIndex(99)
                }
            }
        }
        .overlay(alignment: .leading) {
            if router.entries.count > 1 { edge }
        }
    }

    private func leaf(_ entry: Router.Entry) -> some View {
        let order = router.entries.firstIndex { $0.id == entry.id } ?? 0
        let isTop = order == router.entries.count - 1
        return PageView(page: entry.page)
            .environment(\.isOver, entry.isOver)
            .background(Tint.page.ignoresSafeArea())
            .clipShape(TurnClip(side: side(entry), progress: router.progress))
            .opacity(isSeen(order) ? 1 : 0)
            .allowsHitTesting(isTop && router.turn == nil)
            .accessibilityHidden(!isTop)
            .zIndex(Double(order))
    }

    private func side(_ entry: Router.Entry) -> TurnClip.Side {
        guard let turn = router.turn, turn.moving == entry.id else { return .whole }
        switch turn.kind {
        case .on: return .arriving
        case .back: return .leaving
        case .stage: return .whole
        }
    }

    /// The top page, and the one below while it is being uncovered or covered.
    private func isSeen(_ order: Int) -> Bool {
        let top = router.entries.count - 1
        if order == top { return true }
        return order == top - 1 && router.turn != nil && router.turn?.kind != .stage
    }

    /// Swiping in from the left edge goes back.
    private var edge: some View {
        Color.clear
            .frame(width: 14)
            .frame(maxHeight: .infinity)
            .contentShape(Rectangle())
            .gesture(
                DragGesture(minimumDistance: 24)
                    .onEnded { drag in
                        if drag.translation.width > 60, abs(drag.translation.height) < 120 { router.back() }
                    }
            )
            .accessibilityHidden(true)
    }
}

private struct PageView: View {
    let page: Page

    var body: some View {
        switch page {
        case .home: HomePage()
        case .worlds: WorldsPage()
        case .saves: SavesPage()
        case .settings: SettingsPage()
        case .start(let card, let story): StartPage(first: card, story: story)
        case .character(let id): CharacterPage(id: id)
        case .chat(let chat): ChatPage(chat: chat)
        case .importCards: ImportPage()
        }
    }
}
