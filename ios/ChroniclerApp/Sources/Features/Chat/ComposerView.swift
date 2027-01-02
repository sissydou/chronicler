import PhotosUI
import SwiftUI

/// Where the player writes: one row, with everything else behind the plus.
struct ComposerView: View {
    @Bindable var chat: ChatModel
    /// Whether to offer who answers next.
    var choosesNext = true
    /// Goes back to the first line of the scene.
    var again: (() -> Void)?
    /// Told when the player starts and stops writing.
    var onWriting: (Bool) -> Void = { _ in }
    @State private var picked: PhotosPickerItem?
    /// The tools are out.
    @State private var isOpen = false
    @FocusState private var focused: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if chat.photo != nil { PhotoStrip(chat: chat) }
            if isOpen {
                tray
            } else if !chat.director.isEmpty {
                // It goes along with the next line, so it has to be seen.
                directing
            }
            HStack(alignment: .bottom, spacing: 8) {
                more
                field
                action
            }
        }
        .animation(.easeOut(duration: 0.18), value: isOpen)
        .onChange(of: focused) { _, now in onWriting(now) }
        .onChange(of: picked) { _, item in
            guard let item else { return }
            picked = nil
            isOpen = false
            Task {
                if let data = try? await item.loadTransferable(type: Data.self) { chat.attach(data) }
            }
        }
    }

    // MARK: - The row

    private var more: some View {
        Button { isOpen.toggle() } label: {
            Image(systemName: "plus")
                .font(.text(20, .black))
                .rotationEffect(.degrees(isOpen ? 45 : 0))
                .foregroundStyle(.white)
                .frame(width: 40, height: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(PressButton())
        // The cross lines up with what is above it.
        .padding(.leading, -8)
        .accessibilityLabel(isOpen ? "收起工具" : "更多工具")
    }

    private var field: some View {
        TextField("", text: $chat.draft, prompt: hint, axis: .vertical)
            .font(.text(17))
            .lineSpacing(4)
            .lineLimit(1...5)
            .foregroundStyle(.white)
            .tint(Tint.hot)
            .focused($focused)
            .padding(.horizontal, 14)
            .padding(.vertical, 10)
            .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
            .background {
                RoundedRectangle(cornerRadius: 12)
                    .fill(Tint.boxRaise)
                    .onTapGesture { focused = true }
            }
            .accessibilityLabel("你说")
    }

    private var hint: Text {
        Text(chat.isThinkingUp ? "正在帮你想…" : "说点什么…").foregroundStyle(Tint.boxMuted)
    }

    private var isBlank: Bool { chat.photo == nil && chat.director.isEmpty && chat.draft.trimmed.isEmpty }

    /// Stops the reply, sends the line, or thinks of one when there is none.
    @ViewBuilder private var action: some View {
        if chat.isThinking {
            RowButton(icon: "stop.fill", label: "别说了", back: .white) { chat.stop() }
        } else if isBlank {
            RowButton(icon: "lightbulb.fill", label: "帮我想一句", back: Tint.boxRaise, front: .white) {
                Task { await chat.thinkUp() }
            }
            .disabled(chat.isThinkingUp)
        } else {
            RowButton(icon: "arrow.up", label: "发送", back: Tint.hot) {
                focused = false
                isOpen = false
                chat.send()
            }
            .disabled(!chat.canSend)
        }
    }

    // MARK: - Behind the plus

    private var tray: some View {
        VStack(alignment: .leading, spacing: 6) {
            Flow(spacing: 6) { tools }
            Hint("写在 (( )) 里的话，只说给导演听。", color: Tint.boxMuted)
        }
        .transition(.opacity)
    }

    private var directing: some View {
        Picker(title: "要不要导演插手", options: Self.directions, value: chat.director, prefix: "导演：", dark: true) { chat.director = $0 }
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
        directing
        if chat.app.settings.canSee {
            // The label is made off the main actor, so the font is made outside it.
            let font = Font.text(14, .bold)
            PhotosPicker(selection: $picked, matching: .images) {
                Label("发图", systemImage: "photo")
                    .font(font)
                    .foregroundStyle(.white)
                    .padding(.horizontal, 10)
                    .frame(minHeight: 44)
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
}

/// The slanted button at the end of the row.
private struct RowButton: View {
    let icon: String
    let label: String
    let back: Color
    var front: Color = Tint.night
    let action: () -> Void
    @Environment(\.isEnabled) private var isEnabled

    var body: some View {
        Button(action: action) {
            Image(systemName: icon)
                .font(.text(19, .black))
                .foregroundStyle(isEnabled ? front : Tint.boxMuted.opacity(0.5))
                .frame(width: 58, height: 44)
                .background(isEnabled ? back : Tint.boxRaise, in: Slant(lean: 10))
                .contentShape(Rectangle())
        }
        .buttonStyle(PressButton())
        .accessibilityLabel(label)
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
