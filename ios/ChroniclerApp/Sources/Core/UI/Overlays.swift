import SwiftUI
import UIKit

/// Everything that can lie over a page: a list to choose from, a question, a
/// short word. All of it is drawn, so nothing looks borrowed from the system.
@Observable
@MainActor
final class Overlays {
    struct Choice: Identifiable {
        let id = UUID()
        let title: String
        let options: [Option]
        let value: String?
        let pick: @MainActor (String) -> Void
    }

    struct Question: Identifiable {
        let id = UUID()
        let title: String
        var body = ""
        let action: String
        var danger = false
        /// What the answer starts as, when words are asked for.
        var words: String?
        let run: @MainActor (String) -> Void
    }

    var choice: Choice?
    var question: Question?
    private(set) var word: String?
    private var clearing: Task<Void, Never>?

    func choose(_ title: String, from options: [Option], value: String? = nil, pick: @escaping @MainActor (String) -> Void) {
        UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
        Feel.tap()
        withAnimation(.spring(duration: 0.3, bounce: 0.15)) {
            choice = Choice(title: title, options: options, value: value, pick: pick)
        }
    }

    func confirm(_ title: String, body: String, action: String, danger: Bool = true, run: @escaping @MainActor () -> Void) {
        withAnimation(.spring(duration: 0.3, bounce: 0.15)) {
            question = Question(title: title, body: body, action: action, danger: danger) { _ in run() }
        }
    }

    func ask(_ title: String, words: String, action: String, run: @escaping @MainActor (String) -> Void) {
        withAnimation(.spring(duration: 0.3, bounce: 0.15)) {
            question = Question(title: title, action: action, words: words, run: run)
        }
    }

    func say(_ text: String) {
        withAnimation(.easeOut(duration: 0.18)) { word = text }
        UIAccessibility.post(notification: .announcement, argument: text)
        clearing?.cancel()
        clearing = Task {
            try? await Task.sleep(for: .seconds(2.6))
            guard !Task.isCancelled else { return }
            withAnimation(.easeIn(duration: 0.18)) { word = nil }
        }
    }

    func say(_ error: Error) {
        Feel.wrong()
        say(error.localizedDescription)
    }

    func close() {
        withAnimation(.easeOut(duration: 0.18)) {
            choice = nil
            question = nil
        }
    }
}

/// The small knocks of the phone.
@MainActor
enum Feel {
    static func tap() { UIImpactFeedbackGenerator(style: .light).impactOccurred() }
    static func good() { UINotificationFeedbackGenerator().notificationOccurred(.success) }
    static func wrong() { UINotificationFeedbackGenerator().notificationOccurred(.error) }
}

/// A drawn menu: shows what is chosen, and opens the list.
struct Picker: View {
    let title: String
    let options: [Option]
    let value: String
    /// Said before the value, for instance "我是".
    var prefix = ""
    /// Shown instead of the value.
    var shown: String?
    var dark = false
    let pick: @MainActor (String) -> Void
    @Environment(Overlays.self) private var overlays

    var body: some View {
        Button { overlays.choose(title, from: options, value: value, pick: pick) } label: {
            HStack(spacing: 8) {
                Text(prefix + (shown ?? options.first { $0.id == value }?.label ?? "选一个"))
                    .font(.text(dark ? 14 : 15, .medium))
                    .lineLimit(1)
                if !dark { Spacer(minLength: 0) }
                Image(systemName: "chevron.down").font(.text(11, .black)).accessibilityHidden(true)
            }
            .foregroundStyle(dark ? .white : Tint.ink)
            .padding(.horizontal, dark ? 12 : 14)
            .frame(maxWidth: dark ? nil : .infinity, minHeight: dark ? 44 : 48)
            .background(dark ? Tint.boxRaise : Tint.panel, in: RoundedRectangle(cornerRadius: dark ? 8 : 10))
            .overlay {
                if !dark { RoundedRectangle(cornerRadius: 10).strokeBorder(Tint.ink, lineWidth: 2) }
            }
        }
        .buttonStyle(PressButton())
        .accessibilityLabel(title)
        .accessibilityValue(shown ?? options.first { $0.id == value }?.label ?? "")
    }
}

/// Draws whatever `Overlays` holds. There is one, over everything.
struct OverlayLayer: View {
    @Environment(Overlays.self) private var overlays

    var body: some View {
        ZStack(alignment: .bottom) {
            if overlays.choice != nil || overlays.question != nil {
                Color(rgb: 0x14121F).opacity(0.6)
                    .ignoresSafeArea()
                    .onTapGesture { overlays.close() }
                    .transition(.opacity)
                    .accessibilityLabel("关闭")
                    .accessibilityAddTraits(.isButton)
            }
            if let choice = overlays.choice {
                ChoiceList(choice: choice)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
            }
            if let question = overlays.question {
                QuestionCard(question: question)
                    .id(question.id)
                    .frame(maxHeight: .infinity)
                    .transition(.scale(scale: 0.92).combined(with: .opacity))
            }
            if let word = overlays.word {
                Text(word)
                    .font(.text(15, .bold))
                    .foregroundStyle(.white)
                    .padding(.horizontal, 20)
                    .padding(.vertical, 12)
                    .background(Tint.night, in: RoundedRectangle(cornerRadius: 12))
                    .overlay { RoundedRectangle(cornerRadius: 12).strokeBorder(.white.opacity(0.25), lineWidth: 1) }
                    .padding(.horizontal, 24)
                    .padding(.bottom, 92)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
                    .allowsHitTesting(false)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottom)
    }
}

private struct ChoiceList: View {
    let choice: Overlays.Choice
    @Environment(Overlays.self) private var overlays
    @State private var tall: CGFloat = 200

    var body: some View {
        VStack(alignment: .leading, spacing: -10) {
            NameTag(name: choice.title, size: 18)
                .padding(.leading, 16)
                .zIndex(1)
            ScrollViewReader { reader in
                ScrollView {
                    VStack(spacing: 4) {
                        ForEach(choice.options) { option in
                            row(option).id(option.id)
                        }
                    }
                    .padding(EdgeInsets(top: 20, leading: 8, bottom: 8, trailing: 8))
                    .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { tall = $0 }
                }
                .scrollBounceBehavior(.basedOnSize)
                .frame(maxHeight: min(tall, 440))
                .onAppear {
                    if let value = choice.value { reader.scrollTo(value, anchor: .center) }
                }
            }
            .background(Tint.panel, in: RoundedRectangle(cornerRadius: 18))
        }
        .frame(maxWidth: 560)
        .padding(.horizontal, 12)
        .padding(.bottom, 8)
        .accessibilityAddTraits(.isModal)
    }

    private func row(_ option: Option) -> some View {
        let on = option.id == choice.value
        return Button {
            Feel.tap()
            overlays.close()
            choice.pick(option.id)
        } label: {
            HStack(spacing: 14) {
                VStack(alignment: .leading, spacing: 1) {
                    Text(option.label).font(.text(16, .bold))
                    if let hint = option.hint, !hint.isEmpty {
                        Text(hint)
                            .font(.text(13))
                            .foregroundStyle(on ? Tint.night : Tint.muted)
                            .multilineTextAlignment(.leading)
                    }
                }
                Spacer(minLength: 0)
                if on { Image(systemName: "checkmark").font(.text(15, .black)) }
            }
            .foregroundStyle(on ? Tint.night : Tint.ink)
            .padding(.horizontal, 14)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: 50, alignment: .leading)
            .background(on ? Tint.hot : Color.clear, in: RoundedRectangle(cornerRadius: 10))
            .contentShape(Rectangle())
        }
        .buttonStyle(PressButton())
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

private struct QuestionCard: View {
    let question: Overlays.Question
    @Environment(Overlays.self) private var overlays
    @State private var words = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(question.title)
                .font(.text(21, .black))
                .foregroundStyle(Tint.ink)
                .accessibilityAddTraits(.isHeader)
            if !question.body.isEmpty {
                Text(question.body).font(.text(16)).lineSpacing(5).foregroundStyle(Tint.ink)
            }
            if question.words != nil {
                Field(label: "", text: $words, placeholder: question.title)
            }
            HStack(spacing: 10) {
                Button("取消") { overlays.close() }
                    .buttonStyle(InkButton(wide: true))
                Button(question.action) { answer() }
                    .buttonStyle(InkButton(kind: question.danger ? .danger : .solid, wide: true))
                    .disabled(question.words != nil && words.trimmed.isEmpty)
            }
            .padding(.top, 8)
        }
        .padding(22)
        .background(Tint.panel, in: RoundedRectangle(cornerRadius: 20))
        .frame(maxWidth: 460)
        .padding(.horizontal, 20)
        .onAppear { words = question.words ?? "" }
        .accessibilityAddTraits(.isModal)
    }

    private func answer() {
        overlays.close()
        question.run(words.trimmed)
    }
}
