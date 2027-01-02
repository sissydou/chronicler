import SwiftUI
import UIKit

/// Something said, with everything that can be done to it.
struct TurnCard: View {
    let chat: ChatModel
    let turn: ChatTurn
    /// The newest reply: it can be continued, and shows its versions.
    var isLast = false
    @State private var isOpen = false
    /// What the player is changing the line to.
    @State private var edit: String?

    private enum Kind { case mine, theirs, aside }

    var body: some View {
        let said: (spoken: String, asides: [String]) = turn.role == "user" ? Words.splitAsides(turn.content) : (spoken: turn.content, asides: [])
        let kind = self.kind(said.spoken)
        VStack(alignment: .leading, spacing: -12) {
            if kind == .theirs {
                NameTag(name: chat.name(of: turn), color: Color(hex: chat.app.card(turn.speaker)?.colorHex ?? "#C9C6DA"), size: 18)
                    .padding(.leading, 14)
                    .zIndex(1)
            }
            VStack(alignment: .leading, spacing: 10) {
                ForEach(turn.attachments ?? []) { SharedPicture(picture: $0) }
                if edit == nil {
                    words(said, kind)
                    if isLast, turn.versions > 1 { versions }
                    if isOpen { actions(kind) }
                } else {
                    editor
                }
            }
            .padding(EdgeInsets(top: kind == .theirs ? 24 : 14, leading: 16, bottom: 12, trailing: 16))
            .frame(maxWidth: .infinity, alignment: .leading)
            .foregroundStyle(front(kind))
            .background(back(kind), in: RoundedRectangle(cornerRadius: 18))
            .overlay {
                if chat.found == turn.id { RoundedRectangle(cornerRadius: 18).strokeBorder(Tint.hot, lineWidth: 4) }
            }
        }
        .padding(.leading, kind == .mine ? 30 : 0)
    }

    private func kind(_ spoken: String) -> Kind {
        switch turn.role {
        case "assistant": return .theirs
        case "user": return spoken.isEmpty && (turn.attachments ?? []).isEmpty ? .aside : .mine
        default: return .aside
        }
    }

    private func front(_ kind: Kind) -> Color {
        switch kind {
        case .mine: return .white
        case .theirs: return Tint.ink
        case .aside: return Tint.muted
        }
    }

    private func back(_ kind: Kind) -> Color {
        switch kind {
        case .mine: return Tint.box
        case .theirs: return Tint.panel
        case .aside: return Tint.line.opacity(0.5)
        }
    }

    @ViewBuilder private func words(_ said: (spoken: String, asides: [String]), _ kind: Kind) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            if !said.spoken.isEmpty {
                Spoken(text: said.spoken, size: 17, action: kind == .mine ? Tint.boxMuted : Tint.muted)
            }
            if !said.asides.isEmpty {
                Text("跟导演说：\(said.asides.map { Directive.label(for: $0) }.joined(separator: " · "))")
                    .font(.text(14, .medium))
                    .opacity(0.86)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .contentShape(Rectangle())
        .onTapGesture { toggle() }
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isButton)
        .accessibilityHint("对这句做点什么")
        .accessibilityAction { toggle() }
    }

    private func toggle() {
        guard turn.id != "unsent" else { return }
        withAnimation(.easeOut(duration: 0.16)) { isOpen.toggle() }
    }

    private var versions: some View {
        HStack(spacing: 4) {
            step("chevron.left", "上一种说法", to: turn.version - 1)
            Text("\(turn.version + 1) / \(turn.versions)").font(.text(14, .bold).monospacedDigit())
            step("chevron.right", "下一种说法", to: turn.version + 1)
        }
        .padding(.leading, -12)
    }

    private func step(_ icon: String, _ label: String, to version: Int) -> some View {
        let isThere = (0..<turn.versions).contains(version)
        return Button {
            Task { await chat.show(turn, version: version) }
        } label: {
            Image(systemName: icon).font(.text(15, .bold)).frame(width: 44, height: 44).contentShape(Rectangle())
        }
        .buttonStyle(PressButton())
        .disabled(!isThere || chat.isThinking)
        .opacity(isThere ? 1 : 0.35)
        .accessibilityLabel(label)
    }

    private func actions(_ kind: Kind) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Rectangle().fill(.foreground).opacity(0.22).frame(height: 1)
            Flow(spacing: 2) {
                if kind != .aside {
                    act("改一改", "pencil") { edit = turn.content }
                }
                if kind == .theirs {
                    act("重新说", "arrow.clockwise") { chat.redo(turn) }
                    if isLast { act("接着说", "ellipsis") { chat.goOn(turn) } }
                }
                act("从这里另开一条", "arrow.triangle.branch") {
                    Task { await chat.fork(turn) }
                }
                act("复制", "doc.on.doc") {
                    UIPasteboard.general.string = Words.plain(turn.content)
                    chat.app.overlays.say("复制好了。")
                }
                act("删掉", "trash") { chat.remove(turn) }
            }
            .padding(.horizontal, -10)
        }
        .disabled(chat.isThinking)
    }

    private func act(_ text: String, _ icon: String, _ run: @escaping () -> Void) -> some View {
        Button {
            isOpen = false
            run()
        } label: {
            Label(text, systemImage: icon)
                .font(.text(14, .bold))
                .padding(.horizontal, 10)
                .frame(minHeight: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(PressButton())
    }

    private var editor: some View {
        VStack(alignment: .leading, spacing: 10) {
            Field(label: "", text: Binding(get: { edit ?? "" }, set: { edit = $0 }), placeholder: "改这句", lines: 4)
            HStack(spacing: 10) {
                Button("取消") { edit = nil }
                    .buttonStyle(InkButton(height: 46))
                Button("改好了") {
                    let text = (edit ?? "").trimmed
                    edit = nil
                    guard !text.isEmpty, text != turn.content else { return }
                    Task { await chat.rewrite(turn, as: text) }
                }
                .buttonStyle(InkButton(kind: .hot, height: 46))
            }
        }
    }
}

/// A picture the player shared, with what the model saw in it.
private struct SharedPicture: View {
    let picture: ChatTurn.Attachment

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            RemotePicture(address: "/api/attachments/\(picture.id)")
                .frame(height: 180)
                .frame(maxWidth: 260)
                .background(Tint.boxRaise)
                .clipShape(RoundedRectangle(cornerRadius: 12))
                .accessibilityLabel(picture.description ?? "图片")
            if let seen = picture.description, !seen.isEmpty, seen != "[shared image]" {
                Text("模型看到的：\(seen)").font(.text(13)).opacity(0.8).lineLimit(3)
            }
        }
    }
}
