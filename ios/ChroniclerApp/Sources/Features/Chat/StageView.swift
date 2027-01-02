import SwiftUI

/// Where the scene plays and who is speaking.
struct StageView: View {
    let card: Card?
    let mood: Mood
    let cast: [Card]
    var height: CGFloat = 0.8
    var top: CGFloat = 0.08
    var center: CGFloat = 0.5
    var poster: CGFloat = 0.46
    /// Only the place, with nobody in it.
    var isEmpty = false
    @Environment(Prefs.self) private var prefs

    var body: some View {
        ZStack {
            back
            if let card, !isEmpty {
                Standing(card: card, mood: prefs.faces ? mood : .calm, height: height, top: top, center: center, poster: poster, signOnly: prefs.stand == "sign")
                    .id(card.id)
                    .transition(.opacity)
            }
        }
        .animation(.easeOut(duration: 0.24), value: card?.id)
        .clipped()
        .accessibilityHidden(true)
    }

    private var back: some View {
        GeometryReader { box in
            if let backdrop = cast.compactMap({ $0.backdrop }).first {
                Image(backdrop)
                    .resizable()
                    .scaledToFill()
                    .frame(width: box.size.width, height: box.size.height)
                    .clipped()
            } else {
                ZStack {
                    Color(hex: card?.colorHex ?? "#C9C6DA")
                    Dots()
                }
            }
        }
    }
}

/// The dark square buttons over the stage.
struct HudButton: View {
    let icon: String
    let label: String
    var on = false
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: icon)
                .font(.text(17, .bold))
                .foregroundStyle(on ? Tint.night : .white)
                .frame(width: 44, height: 44)
                .background(on ? Tint.hot : Tint.night, in: RoundedRectangle(cornerRadius: 10))
        }
        .buttonStyle(PressButton())
        .accessibilityLabel(label)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// A small word in the dialogue box that does something.
struct ToolButton: View {
    let text: String
    var icon: String?
    var on = false
    let action: () -> Void
    @Environment(\.isEnabled) private var isEnabled

    var body: some View {
        Button(action: action) {
            HStack(spacing: 6) {
                if let icon { Image(systemName: icon) }
                if !text.isEmpty { Text(text).lineLimit(1) }
            }
            .font(.text(14, .bold))
            .foregroundStyle(on ? Tint.hot : .white)
            .padding(.horizontal, 10)
            .frame(minWidth: 44, minHeight: 44)
            .opacity(isEnabled ? 1 : 0.4)
            .contentShape(Rectangle())
        }
        .buttonStyle(PressButton())
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// While there is nothing to read yet.
struct WaitingLine: View {
    let chat: ChatModel
    var name: String?
    /// On the page instead of in the dark box.
    var onPage = false

    var body: some View {
        HStack(spacing: 14) {
            BusyDots()
            TimelineView(.periodic(from: .now, by: 1)) { context in
                words(Int(context.date.timeIntervalSince(chat.began)))
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Button("别说了") { chat.stop() }
                .buttonStyle(LinkButton(color: front))
        }
        .frame(minHeight: 60)
    }

    private var front: Color { onPage ? Tint.ink : .white }

    private func words(_ seconds: Int) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text("\(name ?? "")在想怎么说")
                .font(.text(17, .medium))
                .foregroundStyle(front)
            if seconds >= 10 {
                Text("已经等了 \(seconds) 秒。\(isAtHome ? "自己电脑上的模型要先装进内存，第一句会慢一些。" : "")")
                    .font(.text(14))
                    .foregroundStyle(onPage ? Tint.muted : Tint.boxMuted)
            }
        }
    }

    private var isAtHome: Bool { chat.app.settings.talking?.isAtHome == true }
}

/// The player's last words got no answer.
struct UnansweredBox: View {
    let chat: ChatModel
    @Environment(Router.self) private var router

    var body: some View {
        TalkBox(name: chat.answering?.name ?? "旁白", color: Color(hex: chat.answering?.colorHex ?? "#C9C6DA")) {
            Text(chat.problem == nil ? "你让我停下了。" : "我刚才走神了，没接上话。")
                .font(.text(19, .medium))
            Text(chat.problem ?? "你写的那句还在。可以让 TA 再说一次，也可以在回看里改掉它。")
                .font(.text(14))
                .foregroundStyle(Tint.boxMuted)
                .textSelection(.enabled)
            HStack(spacing: 22) {
                Button("再说一次") { chat.speak() }
                if chat.problem != nil {
                    Button("看看设置") { router.open(.settings) }
                }
            }
            .buttonStyle(LinkButton(color: .white))
        }
    }
}

/// Lines the player can say with one touch.
struct Picks: View {
    let lines: [String]
    let pick: (String) -> Void

    var body: some View {
        VStack(alignment: .trailing, spacing: 8) {
            ForEach(lines, id: \.self) { line in
                Button { pick(line) } label: {
                    Text(line.replacingOccurrences(of: "*", with: ""))
                        .font(.text(16, .bold))
                        .multilineTextAlignment(.leading)
                        .foregroundStyle(Tint.night)
                        .padding(.horizontal, 24)
                        .padding(.vertical, 9)
                        .frame(maxWidth: .infinity, minHeight: 48, alignment: .leading)
                        .background(.white, in: Slant(lean: 14))
                }
                .buttonStyle(PressButton())
            }
        }
        .frame(maxWidth: 440)
        .accessibilityLabel("可以说的话")
    }
}
