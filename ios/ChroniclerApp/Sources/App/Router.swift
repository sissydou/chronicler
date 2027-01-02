import SwiftUI
import UIKit

enum Page: Equatable {
    case home, worlds, saves, settings
    case start(card: String?, story: Bool)
    case character(String)
    case chat(ChatModel)
    case importCards

    static func == (a: Page, b: Page) -> Bool {
        switch (a, b) {
        case (.home, .home), (.worlds, .worlds), (.saves, .saves), (.settings, .settings), (.importCards, .importCards): return true
        case (.start(let c, let s), .start(let d, let t)): return c == d && s == t
        case (.character(let c), .character(let d)): return c == d
        case (.chat(let c), .chat(let d)): return c === d
        default: return false
        }
    }

    /// The four places of the bar at the bottom.
    static let places: [Page] = [.home, .worlds, .saves, .settings]

    var isPlace: Bool { Page.places.contains(self) }
}

/// Which pages are open, and the page that is being turned. Lower pages stay
/// alive, so going back finds them as they were.
@Observable
@MainActor
final class Router {
    struct Entry: Identifiable {
        let id: Int
        let page: Page
        /// Opened over another page, to go back to. Even one of the four places can be.
        var isOver = false
    }

    struct Turn {
        enum Kind { case on, back, stage }

        let kind: Kind
        /// The entry that is uncovered, or taken away.
        let moving: Int
        let color: Color
        /// Who walks on when a story opens.
        var cast: [Card] = []
        let began = Date()
    }

    private(set) var entries = [Entry(id: 0, page: .home)]
    private(set) var turn: Turn?
    /// How far the page has turned, 0 to 1.
    private(set) var progress: CGFloat = 1
    private var count = 0

    static let stageTime = 0.9
    private static let turnTime = 0.46

    var page: Page { entries.last?.page ?? .home }

    /// The place the open pages belong to.
    var place: Page { entries.last { $0.page.isPlace && !$0.isOver }?.page ?? .home }

    private func make(_ page: Page, isOver: Bool = false) -> Entry {
        count += 1
        return Entry(id: count, page: page, isOver: isOver)
    }

    private var still: Bool { UIAccessibility.isReduceMotionEnabled }

    /// Opens a page over this one.
    func open(_ page: Page, color: Color = Tint.mint) {
        guard turn == nil, page != self.page else { return }
        let entry = make(page, isOver: true)
        move(.on, entry.id, color, before: { self.entries.append(entry) }, after: {})
    }

    /// Goes to one of the four places.
    func visit(_ page: Page) {
        guard turn == nil, page != self.page else { return }
        let entry = make(page)
        let order = Page.places.firstIndex(of: page) ?? 0
        let colors = [Tint.hot, Tint.mint, Tint.peach, Color(rgb: 0x5DB9FF)]
        move(.on, entry.id, colors[order], before: { self.entries.append(entry) }, after: { self.entries = [entry] })
    }

    func reset() {
        entries = [make(.home)]
        turn = nil
        progress = 1
    }

    func back() {
        guard turn == nil, entries.count > 1, let top = entries.last else { return }
        move(.back, top.id, Tint.mint, before: {}, after: { self.entries.removeLast() })
    }

    /// The curtain closes, says who is waiting, and opens on the story.
    func enter(_ chat: ChatModel, cast: [Card]) {
        guard turn == nil else { return }
        let entry = make(.chat(chat), isOver: true)
        // Pages that only led here are left behind.
        let under = entries.filter { $0.page.isPlace && !$0.isOver }
        guard !still else {
            entries = under + [entry]
            return
        }
        turn = Turn(kind: .stage, moving: entry.id, color: Color(hex: cast.first?.colorHex ?? "#C9C6DA"), cast: cast)
        Feel.tap()
        Task {
            try? await Task.sleep(for: .seconds(Self.stageTime * 0.5))
            entries = under + [entry]
            try? await Task.sleep(for: .seconds(Self.stageTime * 0.5))
            turn = nil
        }
    }

    private func move(_ kind: Turn.Kind, _ id: Int, _ color: Color, before: @escaping @MainActor () -> Void, after: @escaping @MainActor () -> Void) {
        UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
        guard !still else {
            before()
            after()
            return
        }
        progress = 0
        turn = Turn(kind: kind, moving: id, color: color)
        before()
        Feel.tap()
        Task {
            // One frame for the new page to be laid out, so the turn starts clean.
            try? await Task.sleep(for: .milliseconds(30))
            withAnimation(.timingCurve(0.5, 0, 0.25, 1, duration: Self.turnTime)) { progress = 1 }
            try? await Task.sleep(for: .seconds(Self.turnTime + 0.02))
            after()
            turn = nil
        }
    }
}
