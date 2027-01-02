import SwiftUI

// The web's building blocks (src/components/ui/kit.tsx), drawn for touch.

// MARK: - Buttons

struct InkButton: ButtonStyle {
    enum Kind { case plain, solid, hot, danger, paper }

    var kind: Kind = .plain
    var wide = false
    var height: CGFloat = 50

    func makeBody(configuration: Configuration) -> some View {
        Look(configuration: configuration, style: self)
    }

    private struct Look: View {
        let configuration: Configuration
        let style: InkButton
        @Environment(\.isEnabled) private var isEnabled

        var body: some View {
            configuration.label
                .font(.text(style.kind == .plain || style.kind == .paper ? 16 : 17, .bold))
                .multilineTextAlignment(.center)
                .foregroundStyle(front)
                .padding(.horizontal, 18)
                .frame(maxWidth: style.wide ? .infinity : nil, minHeight: style.height)
                .background(back, in: RoundedRectangle(cornerRadius: 10))
                .overlay { RoundedRectangle(cornerRadius: 10).strokeBorder(edge, lineWidth: 2) }
                .scaleEffect(configuration.isPressed ? 0.96 : 1)
                .opacity(isEnabled ? 1 : 0.5)
                .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
                .contentShape(Rectangle())
        }

        private var front: Color {
            switch style.kind {
            case .plain: return Tint.ink
            case .solid: return Tint.onSolid
            case .hot, .paper: return Tint.night
            case .danger: return .white
            }
        }

        private var back: Color {
            switch style.kind {
            case .plain: return Tint.panel
            case .solid: return Tint.solid
            case .hot: return Tint.hot
            case .danger: return Color(rgb: 0xA8112A)
            case .paper: return .white
            }
        }

        private var edge: Color {
            switch style.kind {
            case .plain: return Tint.ink
            case .paper: return Tint.night
            default: return back
            }
        }
    }
}

/// Underlined words that do something.
struct LinkButton: ButtonStyle {
    var color: Color = Tint.ink

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.text(15, .bold))
            .underline()
            .foregroundStyle(color)
            .frame(minHeight: 44)
            .opacity(configuration.isPressed ? 0.55 : 1)
            .contentShape(Rectangle())
    }
}

/// Anything that only needs to answer to a finger.
struct PressButton: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
    }
}

struct IconButton: View {
    let icon: String
    let label: String
    var color: Color = Tint.ink
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: icon)
                .font(.text(19, .bold))
                .foregroundStyle(color)
                .frame(width: 46, height: 46)
                .contentShape(Rectangle())
        }
        .buttonStyle(PressButton())
        .accessibilityLabel(label)
    }
}

// MARK: - Words on shapes

/// The slanted tag with a name, sitting on the edge of a dialogue box.
struct NameTag: View {
    let name: String
    var color: Color = Tint.hot
    var size: CGFloat = 21

    var body: some View {
        Text(name)
            .font(.text(size, .black))
            .lineLimit(1)
            .foregroundStyle(Tint.night)
            .padding(.leading, 24)
            .padding(.trailing, 28)
            .padding(.vertical, 5)
            .background(color, in: Slant(lean: 12))
    }
}

/// A dark dialogue box under a name tag.
struct TalkBox<Content: View>: View {
    let name: String
    var color: Color = Tint.hot
    var tagSize: CGFloat = 21
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: -12) {
            NameTag(name: name, color: color, size: tagSize)
                .padding(.leading, 16)
                .zIndex(1)
            VStack(alignment: .leading, spacing: 8) { content }
                .foregroundStyle(.white)
                .padding(EdgeInsets(top: 24, leading: 16, bottom: 12, trailing: 16))
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Tint.box, in: RoundedRectangle(cornerRadius: 18))
        }
    }
}

/// Text with its stage directions in a softer colour.
struct Spoken: View {
    let text: String
    var size: CGFloat = 18
    var action: Color = Tint.boxMuted

    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            ForEach(Array(Beat.paragraphs(text).enumerated()), id: \.offset) { _, beat in
                Self.line(beat, action: action)
                    .font(.text(size, .medium))
                    .lineSpacing(size * 0.4)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    static func line(_ beat: Beat, action: Color) -> Text {
        var whole = AttributedString()
        for part in beat.parts {
            var piece = AttributedString(part.text + " ")
            if part.action { piece.foregroundColor = action }
            whole.append(piece)
        }
        return Text(whole)
    }
}

struct Heading: View {
    let text: String
    var size: CGFloat = 34

    var body: some View {
        Text(text)
            .font(.poster(size))
            .foregroundStyle(Tint.ink)
            .accessibilityAddTraits(.isHeader)
    }
}

struct Hint: View {
    let text: String
    var color: Color = Tint.muted

    init(_ text: String, color: Color = Tint.muted) {
        self.text = text
        self.color = color
    }

    var body: some View {
        Text(text)
            .font(.text(14))
            .lineSpacing(4)
            .foregroundStyle(color)
            .fixedSize(horizontal: false, vertical: true)
    }
}

struct Caption: View {
    let text: String

    init(_ text: String) { self.text = text }

    var body: some View {
        Text(text).font(.text(16, .bold)).foregroundStyle(Tint.ink)
    }
}

struct Badge: View {
    let text: String
    var color: Color = Tint.hot
    var front: Color = Tint.night

    var body: some View {
        Text(text)
            .font(.text(12, .bold))
            .foregroundStyle(front)
            .padding(.horizontal, 9)
            .padding(.vertical, 3)
            .background(color, in: RoundedRectangle(cornerRadius: 6))
    }
}

/// Something the player should know, on warm paper.
struct Note: View {
    let text: String

    var body: some View {
        Text(text)
            .font(.text(15))
            .lineSpacing(4)
            .foregroundStyle(Tint.ink)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Tint.warn, in: RoundedRectangle(cornerRadius: 12))
    }
}

// MARK: - Panels and rows

struct Panel<Content: View>: View {
    var spacing: CGFloat = 20
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: spacing) { content }
            .padding(.horizontal, 16)
            .padding(.vertical, 20)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Tint.panel, in: RoundedRectangle(cornerRadius: 18))
    }
}

struct Rule: View {
    var body: some View {
        Rectangle().fill(Tint.line).frame(height: 1)
    }
}

/// Lets its children run on to the next line, like words.
struct Flow: Layout {
    var spacing: CGFloat = 8

    private struct Rows {
        var places: [CGPoint] = []
        var sizes: [CGSize] = []
        var size = CGSize.zero
    }

    private func arrange(_ subviews: Subviews, in width: CGFloat) -> Rows {
        var out = Rows()
        var x: CGFloat = 0
        var y: CGFloat = 0
        var tallest: CGFloat = 0
        for view in subviews {
            var size = view.sizeThatFits(.unspecified)
            if size.width > width { size = view.sizeThatFits(ProposedViewSize(width: width, height: nil)) }
            if x > 0, x + size.width > width + 0.5 {
                x = 0
                y += tallest + spacing
                tallest = 0
            }
            out.places.append(CGPoint(x: x, y: y))
            out.sizes.append(size)
            x += size.width + spacing
            tallest = max(tallest, size.height)
            out.size.width = max(out.size.width, x - spacing)
        }
        out.size.height = y + tallest
        return out
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        arrange(subviews, in: proposal.width ?? .infinity).size
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let rows = arrange(subviews, in: bounds.width)
        for (i, view) in subviews.enumerated() {
            let place = rows.places[i]
            view.place(at: CGPoint(x: bounds.minX + place.x, y: bounds.minY + place.y), proposal: ProposedViewSize(rows.sizes[i]))
        }
    }
}

struct Chip: View {
    let text: String
    let on: Bool
    var bordered = true
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text(text)
                .font(.text(15, .bold))
                .foregroundStyle(on ? Tint.onSolid : Tint.ink)
                .padding(.horizontal, 16)
                .frame(minHeight: 44)
                .background(on ? Tint.solid : Tint.panel, in: RoundedRectangle(cornerRadius: 10))
                .overlay {
                    if bordered { RoundedRectangle(cornerRadius: 10).strokeBorder(Tint.solid, lineWidth: 2) }
                }
        }
        .buttonStyle(PressButton())
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

struct Chips: View {
    let options: [Option]
    let value: String
    let pick: (String) -> Void

    var body: some View {
        Flow {
            ForEach(options) { option in
                Chip(text: option.label, on: option.id == value) { pick(option.id) }
            }
        }
    }
}

/// Slanted tabs.
struct Tabs: View {
    let options: [Option]
    let value: String
    var back: Color = Tint.panel
    let pick: (String) -> Void

    var body: some View {
        HStack(spacing: -4) {
            ForEach(options) { option in
                let on = option.id == value
                Button { pick(option.id) } label: {
                    Text(option.label)
                        .font(.text(16, .black))
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                        .foregroundStyle(on ? Tint.onSolid : Tint.ink)
                        .frame(maxWidth: .infinity, minHeight: 50)
                        .background(on ? Tint.solid : back, in: Slant(lean: 9))
                }
                .buttonStyle(PressButton())
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
    }
}

// MARK: - Fields

private struct FieldLook: ViewModifier {
    let focused: Bool

    func body(content: Content) -> some View {
        content
            .font(.text(16))
            .foregroundStyle(Tint.ink)
            .tint(Tint.ink)
            .padding(.horizontal, 14)
            .padding(.vertical, 11)
            .frame(maxWidth: .infinity, minHeight: 48, alignment: .leading)
            .background(Tint.panel, in: RoundedRectangle(cornerRadius: 10))
            .overlay { RoundedRectangle(cornerRadius: 10).strokeBorder(focused ? Tint.ink : Tint.edge, lineWidth: 2) }
    }
}

struct Field: View {
    let label: String
    @Binding var text: String
    var placeholder = ""
    var hint: String?
    /// More than one line to begin with.
    var lines = 1
    var secret = false
    /// An address, a key or a model: nothing for the keyboard to correct.
    var exact = false
    /// Called when the player is done with the field.
    var left: (() -> Void)?
    @FocusState private var focused: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            if !label.isEmpty { Caption(label) }
            input
                .focused($focused)
                .autocorrectionDisabled(exact)
                .textInputAutocapitalization(exact ? .never : .sentences)
                .modifier(FieldLook(focused: focused))
                .onChange(of: focused) { _, now in
                    if !now { left?() }
                }
                .accessibilityLabel(label.isEmpty ? placeholder : label)
            if let hint { Hint(hint) }
        }
    }

    @ViewBuilder private var input: some View {
        let prompt: Text = Text(placeholder).foregroundStyle(Tint.muted)
        if secret {
            SecureField("", text: $text, prompt: prompt)
        } else if lines > 1 {
            TextField("", text: $text, prompt: prompt, axis: .vertical).lineLimit(lines...max(lines, 12))
        } else {
            TextField("", text: $text, prompt: prompt)
        }
    }
}

struct SearchField: View {
    let placeholder: String
    @Binding var text: String
    @FocusState private var focused: Bool

    var body: some View {
        HStack(spacing: 10) {
            Image(systemName: "magnifyingglass").font(.text(16, .bold)).accessibilityHidden(true)
            TextField("", text: $text, prompt: Text(placeholder).foregroundStyle(Tint.muted))
                .font(.text(16))
                .focused($focused)
                .submitLabel(.search)
                .autocorrectionDisabled()
                .accessibilityLabel(placeholder)
            if !text.isEmpty {
                Button { text = "" } label: {
                    Image(systemName: "xmark").font(.text(14, .bold)).frame(width: 36, height: 44).contentShape(Rectangle())
                }
                .accessibilityLabel("清空")
            }
        }
        .foregroundStyle(Tint.ink)
        .padding(.horizontal, 14)
        .frame(minHeight: 48)
        .background(Tint.panel, in: RoundedRectangle(cornerRadius: 10))
    }
}

/// The web's switch: ink when on, with a mustard knob.
struct Switch: View {
    let label: String
    let on: Bool
    let change: (Bool) -> Void

    var body: some View {
        Button { change(!on) } label: {
            ZStack(alignment: on ? .trailing : .leading) {
                Capsule().fill(on ? Tint.solid : Tint.edge)
                Circle().fill(on ? Tint.hot : .white).padding(4)
            }
            .frame(width: 58, height: 34)
            .animation(.easeOut(duration: 0.16), value: on)
            .frame(minHeight: 44)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
        .accessibilityValue(on ? "开" : "关")
        .accessibilityAddTraits(.isToggle)
    }
}

/// A setting: what it is, what it means, and the thing that changes it.
struct SettingRow<Control: View>: View {
    let title: String
    var hint: String?
    /// The control goes underneath when it is wide.
    var stacked = false
    @ViewBuilder var control: Control

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .center, spacing: 16) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(title).font(.text(17, .bold)).foregroundStyle(Tint.ink)
                    if let hint { Hint(hint) }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if !stacked { control }
            }
            if stacked { control }
        }
        .padding(.vertical, 14)
    }
}

// MARK: - Waiting

/// Three leaning blocks that take turns hopping.
struct BusyDots: View {
    @Environment(\.accessibilityReduceMotion) private var calm

    var body: some View {
        TimelineView(.animation(minimumInterval: 1 / 30, paused: calm)) { context in
            let now = context.date.timeIntervalSinceReferenceDate
            HStack(spacing: 5) {
                dot(now)
                dot(now - 0.15)
                dot(now - 0.3)
            }
        }
        .accessibilityHidden(true)
    }

    private func dot(_ time: Double) -> some View {
        let phase = time.truncatingRemainder(dividingBy: 1)
        let up = calm ? 0 : max(0, 1 - abs(phase - 0.3) / 0.3)
        return Slant(lean: 2)
            .fill(Tint.hot)
            .frame(width: 12, height: 11)
            .offset(y: -7 * up)
            .opacity(calm ? 1 : 0.35 + 0.65 * up)
    }
}

struct BusyLine: View {
    let text: String

    var body: some View {
        HStack(spacing: 12) {
            BusyDots()
            Text(text).font(.text(16, .bold)).foregroundStyle(Tint.ink)
        }
        .padding(.vertical, 14)
        .accessibilityElement(children: .combine)
    }
}
