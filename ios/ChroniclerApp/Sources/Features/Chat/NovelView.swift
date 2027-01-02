import SwiftUI
import UIKit

/// One line at a time, over the picture of whoever is speaking.
struct NovelView: View {
    let chat: ChatModel
    @Binding var drawer: DrawerTab?
    @Binding var isFinding: Bool
    @Environment(Prefs.self) private var prefs
    @Environment(Router.self) private var router

    private struct Place: Equatable {
        var scene: String
        var at: Int
    }

    /// The line being read, in the scene it belongs to.
    @State private var place: Place?
    /// Only the picture.
    @State private var isBare = false

    var body: some View {
        let scene = SceneLines(turns: chat.turns, streaming: chat.streaming)
        let now = Moment(chat: chat, scene: scene, asked: place.flatMap { $0.scene == scene.id ? $0.at : nil })
        ZStack {
            StageView(card: now.speaker, mood: now.mood, cast: chat.cast)
                .ignoresSafeArea()
            Color.clear
                .contentShape(Rectangle())
                .onTapGesture { touch(now) }
                .accessibilityHidden(true)
            if isBare {
                bareButton
            } else {
                VStack(spacing: 0) {
                    hud
                    Spacer(minLength: 0)
                    // All the room there is goes to the words before the gap above them.
                    talk(now).layoutPriority(1)
                }
                .padding(.horizontal, 10)
                .padding(.top, 6)
                .padding(.bottom, 10)
            }
        }
        .onAppear { settle(scene) }
        .task(id: Playing(on: isPlaying(now), at: now.at, scene: scene.id)) { await play(now) }
    }

    // MARK: - Turning lines

    /// A story is opened at its last line, a new one at its first.
    private func settle(_ scene: SceneLines) {
        guard place == nil else { return }
        place = Place(scene: scene.id, at: chat.turns.count <= 1 ? 0 : max(0, scene.lines.count - 1))
    }

    private func go(_ to: Int, in now: Moment) {
        place = Place(scene: now.scene.id, at: max(0, to))
    }

    private func touch(_ now: Moment) {
        if isBare {
            isBare = false
        } else if now.line != nil, !now.isUnfinished {
            go(now.at + 1, in: now)
        } else {
            UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
        }
    }

    private struct Playing: Equatable {
        let on: Bool
        let at: Int
        let scene: String
    }

    private func isPlaying(_ now: Moment) -> Bool {
        prefs.auto && now.line != nil && !now.isUnfinished && drawer == nil && !isBare && !isFinding
    }

    private func play(_ now: Moment) async {
        guard isPlaying(now), let line = now.line else { return }
        try? await Task.sleep(for: .seconds(Beat.delay(for: line.beat.text) * prefs.slowness))
        guard !Task.isCancelled else { return }
        go(now.at + 1, in: now)
    }

    // MARK: - Over the stage

    private var hud: some View {
        HStack(spacing: 6) {
            HudButton(icon: "chevron.left", label: "返回角色") { router.back() }
            Button { toggle(.scene) } label: {
                HStack(spacing: 7) {
                    Image(systemName: "mappin.and.ellipse").font(.text(15, .bold))
                    Text(chat.scene?.place ?? chat.cast.map { $0.name }.joined(separator: "、"))
                        .font(.text(14, .bold))
                        .lineLimit(1)
                }
                .foregroundStyle(.white)
                .padding(.horizontal, 12)
                .frame(minHeight: 44)
                .background(Tint.night, in: RoundedRectangle(cornerRadius: 10))
            }
            .buttonStyle(PressButton())
            .accessibilityHint("场景")
            Spacer(minLength: 0)
            HudButton(icon: "text.alignleft", label: "回看", on: drawer == .log) { toggle(.log) }
            HudButton(icon: "brain", label: "记忆", on: drawer == .memory) { toggle(.memory) }
            HudButton(icon: "magnifyingglass", label: "找一句话") { isFinding = true }
            HudButton(icon: "eye.slash", label: "只看画面") { isBare = true }
        }
    }

    private func toggle(_ tab: DrawerTab) {
        drawer = drawer == tab ? nil : tab
    }

    private var bareButton: some View {
        Button("显示对话") { isBare = false }
            .buttonStyle(InkButton(kind: .paper))
            .frame(maxHeight: .infinity, alignment: .bottom)
            .padding(.bottom, 24)
    }

    @ViewBuilder private func talk(_ now: Moment) -> some View {
        if chat.isUnanswered {
            UnansweredBox(chat: chat)
        } else if now.isMine {
            VStack(alignment: .trailing, spacing: 12) {
                if offered.isEmpty, !now.scene.lines.isEmpty, let last = chat.lastReply {
                    LastWords(name: chat.name(of: last), text: last.content).id(last.id)
                }
                Picks(lines: offered) { chat.say($0) }
                TalkBox(name: "你", color: .white) {
                    ComposerView(chat: chat, again: now.scene.lines.isEmpty ? nil : { go(0, in: now) })
                }
                .layoutPriority(1)
            }
        } else {
            LineBox(chat: chat, now: now, remember: { drawer = .memory }, go: { go($0, in: now) })
        }
    }

    private var offered: [String] {
        if !chat.ideas.isEmpty { return chat.ideas }
        return chat.turns.isEmpty ? Directive.openers : []
    }
}

/// The newest reply, to have in sight while answering it. A long one scrolls.
private struct LastWords: View {
    let name: String
    let text: String
    @State private var tall: CGFloat = 120

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(name)
                .font(.text(13, .black))
                .foregroundStyle(Tint.muted)
            ScrollView {
                Spoken(text: text, size: 16, action: Tint.muted)
                    .foregroundStyle(Tint.ink)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { tall = $0 }
            }
            .defaultScrollAnchor(.bottom)
            .scrollBounceBehavior(.basedOnSize)
            .frame(maxHeight: min(tall, 120))
        }
        .padding(EdgeInsets(top: 10, leading: 14, bottom: 12, trailing: 14))
        .background(Tint.panel.opacity(0.95), in: RoundedRectangle(cornerRadius: 14))
    }
}

/// What the novel shows at one moment, worked out once.
struct Moment {
    let scene: SceneLines
    let at: Int
    let line: SceneLines.Line?
    /// Everything was read: the player may speak.
    let isMine: Bool
    /// The line is still being written.
    let isUnfinished: Bool
    let speaker: Card?
    let mood: Mood

    @MainActor
    init(chat: ChatModel, scene: SceneLines, asked: Int?) {
        let lines = scene.lines
        let at = min(asked ?? 0, chat.isThinking ? max(0, lines.count - 1) : lines.count)
        let line = lines.indices.contains(at) ? lines[at] : nil
        let shown = line ?? lines.last
        let cast = chat.cast
        let id = chat.isThinking && line == nil ? chat.talker : shown?.turnSpeaker

        self.scene = scene
        self.at = at
        self.line = line
        isMine = !chat.isThinking && line == nil
        isUnfinished = chat.isThinking && line != nil && at == lines.count - 1
        speaker = cast.first { $0.id == id } ?? cast.first { $0.id == chat.lastReply?.speaker } ?? chat.answering

        var mood = shown.map { Mood.of($0.beat.text) } ?? .calm
        // The first line may have been given a face.
        if mood == .calm, chat.isUntouched, let moods = speaker?.greetingMoods, moods.indices.contains(chat.greeting) {
            mood = Mood(rawValue: moods[chat.greeting]) ?? .calm
        }
        self.mood = mood
    }
}

/// The dialogue box with one line in it.
private struct LineBox: View {
    let chat: ChatModel
    let now: Moment
    let remember: () -> Void
    let go: (Int) -> Void
    @Environment(Prefs.self) private var prefs

    var body: some View {
        ZStack(alignment: .topTrailing) {
            TalkBox(name: name, color: color) {
                if let line = now.line {
                    words(line)
                    HStack(alignment: .bottom, spacing: 8) {
                        Flow(spacing: 0) { tools }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(.leading, -10)
                        count
                    }
                } else {
                    WaitingLine(chat: chat)
                }
            }
            if !chat.recalled.isEmpty, now.line?.turnSpeaker != nil, now.line?.turnId == chat.lastReply?.id { memories }
        }
    }

    private var isNarrated: Bool { now.line != nil && now.line?.speaker == nil }
    private var name: String { isNarrated ? "旁白" : now.speaker?.name ?? "旁白" }
    private var color: Color { isNarrated ? Tint.narrator : Color(hex: now.speaker?.colorHex ?? "#C9C6DA") }

    private func words(_ line: SceneLines.Line) -> some View {
        Button { if !now.isUnfinished { go(now.at + 1) } } label: {
            text(line)
                .font(.text(19, .medium))
                .lineSpacing(9)
                .multilineTextAlignment(.leading)
                .frame(maxWidth: .infinity, minHeight: 76, alignment: .topLeading)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityHint(now.isUnfinished ? "" : "下一句")
    }

    private func text(_ line: SceneLines.Line) -> Text {
        // A beat that is all narration is read as plain text.
        let words = Spoken.line(line.beat, action: isNarrated ? .white : Tint.boxMuted)
        guard now.isUnfinished else { return words }
        return Text("\(words)\(Text("▍").foregroundStyle(Tint.hot))")
    }

    @ViewBuilder private var tools: some View {
        ToolButton(text: "上一句") { go(now.at - 1) }
            .disabled(now.at == 0)
        ToolButton(text: "自动播放", on: prefs.auto) { prefs.auto.toggle() }
        if chat.isThinking {
            ToolButton(text: "别说了") { chat.stop() }
        } else {
            ToolButton(text: "跳到我说") { go(now.scene.lines.count) }
        }
        if let last = swappable {
            if last.version > 0 {
                ToolButton(text: "换回上一种") {
                    Task { await chat.show(last, version: last.version - 1) }
                }
            }
            ToolButton(text: last.versions > 1 ? "换个说法 \(last.version + 1)/\(last.versions)" : "换个说法") {
                go(now.scene.lines.firstIndex { $0.turnId == last.id } ?? 0)
                Task { await chat.sayDifferently() }
            }
        }
    }

    /// The newest reply, when this line is part of it.
    private var swappable: ChatTurn? {
        guard !chat.isThinking, let last = chat.turns.last, last.role == "assistant", now.line?.turnId == last.id else { return nil }
        return last
    }

    private var count: some View {
        HStack(spacing: 10) {
            Text("\(now.at + 1) / \(now.scene.lines.count)\(chat.isThinking ? "+" : "")")
                .font(.text(14, .bold).monospacedDigit())
                .foregroundStyle(Tint.boxMuted)
            Button { go(now.at + 1) } label: {
                Image(systemName: "chevron.right.2")
                    .font(.text(18, .black))
                    .foregroundStyle(Tint.night)
                    .frame(width: 50, height: 48)
                    .background(Tint.hot, in: RoundedRectangle(cornerRadius: 10))
                    .opacity(now.isUnfinished ? 0.4 : 1)
            }
            .buttonStyle(PressButton())
            .disabled(now.isUnfinished)
            .accessibilityLabel("下一句")
        }
        .fixedSize()
    }

    private var memories: some View {
        Button(action: remember) {
            Label("想起了 \(chat.recalled.count) 件事", systemImage: "brain")
                .font(.text(13, .bold))
                .foregroundStyle(.white)
                .padding(.horizontal, 12)
                .frame(minHeight: 32)
                .background(Tint.night, in: RoundedRectangle(cornerRadius: 8))
                .frame(minHeight: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(PressButton())
        .offset(y: -14)
    }
}
