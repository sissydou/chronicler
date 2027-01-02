import PhotosUI
import SwiftUI

/// The box the player writes in, with who they are, who answers and how.
struct ComposerView: View {
    @Bindable var chat: ChatModel
    /// Whether to offer who answers next.
    var choosesNext = true
    /// Goes back to the first line of the scene.
    var again: (() -> Void)?
    @State private var picked: PhotosPickerItem?
    @FocusState private var focused: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if chat.photo != nil { PhotoStrip(chat: chat) }
            TextField("", text: $chat.draft, prompt: hint, axis: .vertical)
                .font(.text(18))
                .lineSpacing(5)
                .lineLimit(1...6)
                .foregroundStyle(.white)
                .tint(Tint.hot)
                .focused($focused)
                .frame(minHeight: 44, alignment: .topLeading)
                .contentShape(Rectangle())
                .onTapGesture { focused = true }
                .accessibilityLabel("你说")
            HStack(alignment: .bottom, spacing: 8) {
                Flow(spacing: 6) { tools }
                    .frame(maxWidth: .infinity, alignment: .leading)
                sendButton
            }
        }
        .onChange(of: picked) { _, item in
            guard let item else { return }
            picked = nil
            Task {
                if let data = try? await item.loadTransferable(type: Data.self) { chat.attach(data) }
            }
        }
    }

    private var hint: Text {
        Text("说点什么。用 (( )) 括起来，就是跟导演说话").foregroundStyle(Tint.boxMuted)
    }

    @ViewBuilder private var tools: some View {
        if chat.app.settings.personas.count > 1 {
            Picker(title: "以谁的身份说话", options: personas, value: chat.me.id, prefix: "我是", dark: true) { id in
                Task { await chat.shape(["persona_id": .string(id)]) }
            }
        }
        if choosesNext, chat.cast.count > 1 {
            Picker(title: "下一个谁说", options: people, value: chat.answering?.id ?? "", prefix: "下一个：", dark: true) { chat.next = $0 }
        }
        Picker(title: "要不要导演插手", options: Self.directions, value: chat.director, prefix: "导演：", dark: true) { chat.director = $0 }
        if chat.app.settings.canSee {
            // The label is made off the main actor, so the font is made outside it.
            let font = Font.text(16, .bold)
            PhotosPicker(selection: $picked, matching: .images) {
                Image(systemName: "photo")
                    .font(font)
                    .foregroundStyle(.white)
                    .frame(width: 44, height: 44)
                    .contentShape(Rectangle())
            }
            .accessibilityLabel("加一张图")
        }
        ToolButton(text: chat.isThinkingUp ? "正在想…" : "帮我想一句") {
            Task { await chat.thinkUp() }
        }
        .disabled(chat.isThinkingUp || chat.isThinking)
        if let again { ToolButton(text: "再看一遍", action: again) }
    }

    private var personas: [Option] {
        chat.app.settings.personas.map { Option($0.id, $0.name, String($0.description.prefix(60))) }
    }

    private var people: [Option] {
        chat.cast.map { Option($0.id, $0.name) }
    }

    private static let directions = [Option("", "不插手", "照着你写的往下走")] + Directive.all.map { Option($0.id, $0.label, $0.hint) }

    @ViewBuilder private var sendButton: some View {
        if chat.isThinking {
            Button("别说了") { chat.stop() }
                .buttonStyle(SendLook(color: .white))
        } else {
            Button("发送") {
                focused = false
                chat.send()
            }
            .buttonStyle(SendLook(color: Tint.hot))
            .disabled(!chat.canSend)
        }
    }
}

private struct SendLook: ButtonStyle {
    let color: Color

    func makeBody(configuration: Configuration) -> some View {
        Look(configuration: configuration, color: color)
    }

    private struct Look: View {
        let configuration: Configuration
        let color: Color
        @Environment(\.isEnabled) private var isEnabled

        var body: some View {
            configuration.label
                .font(.text(17, .black))
                .foregroundStyle(Tint.night)
                .padding(.horizontal, 20)
                .frame(minHeight: 48)
                .background(color, in: RoundedRectangle(cornerRadius: 10))
                .opacity(isEnabled ? 1 : 0.4)
                .scaleEffect(configuration.isPressed ? 0.95 : 1)
                .contentShape(Rectangle())
        }
    }
}

/// The picture about to be shown, and what the model saw in it.
private struct PhotoStrip: View {
    @Bindable var chat: ChatModel

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            if let photo = chat.photo {
                Image(uiImage: photo.image)
                    .resizable()
                    .scaledToFill()
                    .frame(width: 64, height: 64)
                    .clipShape(RoundedRectangle(cornerRadius: 8))
                    .accessibilityLabel("已附加的图片")
                VStack(alignment: .leading, spacing: 4) {
                    if photo.isReady {
                        Text("模型看到的，可以改").font(.text(13, .bold)).foregroundStyle(Tint.boxMuted)
                        TextField("", text: words, axis: .vertical)
                            .font(.text(15))
                            .lineLimit(2...5)
                            .tint(Tint.hot)
                            .padding(8)
                            .background(Tint.boxRaise, in: RoundedRectangle(cornerRadius: 8))
                            .accessibilityLabel("模型看到的，可以改")
                        if let warning = photo.warning {
                            Text(warning).font(.text(13)).foregroundStyle(Tint.hot)
                        }
                    } else {
                        Text("正在看这张图…").font(.text(15))
                        BusyDots()
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                IconButton(icon: "xmark", label: "移除图片", color: .white) { chat.photo = nil }
            }
        }
        .foregroundStyle(.white)
    }

    private var words: Binding<String> {
        Binding(get: { chat.photo?.words ?? "" }, set: { chat.photo?.words = $0 })
    }
}
