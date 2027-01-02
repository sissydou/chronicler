import Combine
import SwiftUI
import UIKit

/// Everything said, top to bottom, with the speaker above it.
struct ScrollLogView: View {
    let chat: ChatModel
    @Binding var drawer: DrawerTab?
    @Binding var isFinding: Bool
    @Environment(Prefs.self) private var prefs
    @Environment(Router.self) private var router

    private static let end = "end"

    /// Stay at the newest line, unless the player scrolled up to read.
    @State private var follows = true
    @State private var isAtEnd = true
    /// The keyboard is up, so the stage makes room for what was said.
    @State private var isTight = false
    /// The player is writing the next line, not changing an old one.
    @State private var isWriting = false

    var body: some View {
        VStack(spacing: 0) {
            stage
            ScrollViewReader { reader in
                log
                    .overlay(alignment: .bottom) {
                        if !follows, !isAtEnd { newest(reader) }
                    }
                    .onAppear { start(reader) }
                    .onChange(of: chat.turns.count) { _, _ in
                        if chat.turns.last?.role == "user" { follows = true }
                        keepUp(reader)
                    }
                    .onChange(of: chat.streaming) { _, _ in keepUp(reader) }
                    .onChange(of: chat.isThinking) { _, _ in keepUp(reader) }
                    .onChange(of: chat.ideas) { _, _ in keepUp(reader) }
                    .onChange(of: chat.found) { _, _ in start(reader) }
                    // The keyboard, a longer draft or a picture took room away.
                    .onScrollGeometryChange(for: CGFloat.self) { $0.containerSize.height } action: { _, _ in
                        // An old line that is being changed has to stay in sight.
                        guard isWriting || !isTight else { return }
                        withAnimation(.easeOut(duration: 0.25)) { keepUp(reader) }
                    }
            }
            foot
        }
        .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillShowNotification)) { _ in tighten(true) }
        .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillHideNotification)) { _ in tighten(false) }
    }

    private func tighten(_ now: Bool) {
        guard isTight != now else { return }
        withAnimation(.easeOut(duration: 0.25)) { isTight = now }
    }

    // MARK: - Following along

    private func start(_ reader: ScrollViewProxy) {
        if let found = chat.found {
            follows = false
            reader.scrollTo(found, anchor: .center)
        } else {
            keepUp(reader)
        }
    }

    private func keepUp(_ reader: ScrollViewProxy) {
        guard follows else { return }
        reader.scrollTo(Self.end, anchor: .bottom)
    }

    private func newest(_ reader: ScrollViewProxy) -> some View {
        Button {
            follows = true
            chat.found = nil
            withAnimation(.easeOut(duration: 0.3)) { reader.scrollTo(Self.end, anchor: .bottom) }
        } label: {
            Label("回到最新", systemImage: "arrow.down")
                .font(.text(14, .bold))
                .foregroundStyle(Tint.night)
                .padding(.horizontal, 16)
                .frame(minHeight: 44)
                .background(Tint.hot, in: RoundedRectangle(cornerRadius: 10))
        }
        .buttonStyle(PressButton())
        .padding(.bottom, 10)
    }

    // MARK: - Pieces

    private var talker: Card? {
        let id = chat.talker ?? chat.lastReply?.speaker
        return chat.cast.first { $0.id == id } ?? chat.cast.first
    }

    private var mood: Mood {
        let words = chat.streaming?.text ?? chat.lastReply?.content ?? ""
        return Mood.of(words.trimmed.components(separatedBy: "\n").last ?? "")
    }

    private var stage: some View {
        ZStack(alignment: .top) {
            // They stand between the buttons, so that none covers the face.
            StageView(card: talker, mood: mood, cast: chat.cast, height: 1.35, top: 0.16, center: 0.31, poster: 0.62, isEmpty: isTight)
                .clipShape(Foot(drop: isTight ? 8 : 20))
                .ignoresSafeArea(edges: .top)
            HStack(spacing: 6) {
                HudButton(icon: "chevron.left", label: "返回角色") { router.back() }
                if isTight, let talker { nameplate(talker) }
                Spacer(minLength: 0)
                if !isTight {
                    HudButton(icon: "rectangle.portrait.on.rectangle.portrait", label: "一句一句") {
                        drawer = nil
                        prefs.scroll = false
                    }
                }
                HudButton(icon: "brain", label: "记忆", on: drawer == .memory) { drawer = drawer == .memory ? nil : .memory }
                HudButton(icon: "mappin.and.ellipse", label: "场景", on: drawer == .scene) { drawer = drawer == .scene ? nil : .scene }
                HudButton(icon: "magnifyingglass", label: "找一句话") { isFinding = true }
            }
            .padding(.horizontal, 10)
            .padding(.top, 6)
        }
        .frame(height: isTight ? 60 : 150)
    }

    /// Who the player is talking to, while there is no room for all of them.
    private func nameplate(_ card: Card) -> some View {
        HStack(spacing: 8) {
            FaceTile(card: card, size: 32)
            Text(card.name)
                .font(.text(15, .bold))
                .lineLimit(1)
                .foregroundStyle(.white)
        }
        .padding(.leading, 6)
        .padding(.trailing, 12)
        .frame(height: 44)
        .background(Tint.night, in: RoundedRectangle(cornerRadius: 10))
        .transition(.opacity)
    }

    /// The reply being rewritten is shown in its old place.
    private var shown: [ChatTurn] {
        guard let live = chat.streaming, !live.text.isEmpty, let old = live.replaces else { return chat.turns }
        return chat.turns.filter { $0.id != old }
    }

    private var log: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 16) {
                if let recap = chat.chapters.last, chat.turns.count > 1 { Recap(text: recap, count: chat.chapters.count) }
                ForEach(shown) { turn in
                    TurnCard(chat: chat, turn: turn, isLast: turn.id == shown.last?.id && turn.role == "assistant" && !chat.isThinking)
                        .id(turn.id)
                }
                live
                if chat.isUnanswered { UnansweredBox(chat: chat) }
                Color.clear.frame(height: 1).id(Self.end)
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 14)
        }
        .scrollDismissesKeyboard(.interactively)
        .onScrollPhaseChange { _, phase in
            if phase == .interacting { follows = false }
            if phase == .idle, isAtEnd { follows = true }
        }
        .onScrollGeometryChange(for: Bool.self) { view in
            view.contentOffset.y + view.containerSize.height >= view.contentSize.height - 80
        } action: { _, now in
            isAtEnd = now
        }
    }

    @ViewBuilder private var live: some View {
        if let streaming = chat.streaming, !streaming.text.isEmpty {
            VStack(alignment: .leading, spacing: -12) {
                NameTag(name: talker?.name ?? "旁白", color: Color(hex: talker?.colorHex ?? "#C9C6DA"), size: 18)
                    .padding(.leading, 14)
                    .zIndex(1)
                Spoken(text: streaming.text + " ▍", size: 17, action: Tint.muted)
                    .foregroundStyle(Tint.ink)
                    .padding(EdgeInsets(top: 24, leading: 16, bottom: 14, trailing: 16))
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Tint.panel, in: RoundedRectangle(cornerRadius: 18))
            }
        } else if chat.isThinking {
            WaitingLine(chat: chat, name: talker?.name, onPage: true)
        }
    }

    private var foot: some View {
        VStack(spacing: 0) {
            if chat.cast.count > 1 { turns.padding(EdgeInsets(top: 6, leading: 12, bottom: 8, trailing: 12)) }
            if !offered.isEmpty {
                Picks(lines: offered) { chat.say($0) }.padding(EdgeInsets(top: 6, leading: 12, bottom: 10, trailing: 12))
            }
            ComposerView(chat: chat, choosesNext: false, onWriting: { isWriting = $0 })
                .padding(EdgeInsets(top: 8, leading: 14, bottom: 8, trailing: 12))
                .background(Tint.box.ignoresSafeArea(edges: .bottom))
        }
    }

    /// Who speaks next, within reach.
    private var turns: some View {
        ScrollView(.horizontal) {
            HStack(spacing: 8) {
                Text("下一个谁说").font(.text(14, .bold)).foregroundStyle(Tint.muted)
                ForEach(chat.cast) { card in
                    Chip(text: card.name, on: card.id == chat.answering?.id) { chat.next = card.id }
                }
            }
        }
        .scrollIndicators(.hidden)
    }

    private var offered: [String] {
        if !chat.ideas.isEmpty { return chat.ideas }
        return chat.isReady && chat.turns.isEmpty ? Directive.openers : []
    }
}

/// What happened so far, folded away at the top.
private struct Recap: View {
    let text: String
    let count: Int
    @State private var isOpen = false

    var body: some View {
        Button { withAnimation(.easeOut(duration: 0.18)) { isOpen.toggle() } } label: {
            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    Text("前情提要，\(count) 章").font(.text(15, .bold))
                    Spacer()
                    Image(systemName: isOpen ? "chevron.up" : "chevron.down").font(.text(13, .black))
                }
                Text(Words.plain(text))
                    .font(.text(14))
                    .lineSpacing(4)
                    .lineLimit(isOpen ? nil : 2)
                    .multilineTextAlignment(.leading)
            }
            .foregroundStyle(Tint.ink)
            .padding(14)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Tint.warn, in: RoundedRectangle(cornerRadius: 14))
        }
        .buttonStyle(.plain)
    }
}
