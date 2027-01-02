import SwiftUI

// MARK: - Chronicler Web Card Design System (ported from src/card.css & src/lib/art/palette.ts)

enum ChroniclerTheme {
    // 7-colour character palette matching src/lib/art/palette.ts exactly
    static let cardPaletteHex: [String] = [
        "#FFCB45", // mustard
        "#45CDB4", // mint
        "#FF86AC", // peach
        "#5DB9FF", // sky
        "#9AD65A", // grass
        "#C9A8FF", // wisteria
        "#FF9E62", // orange
    ]

    static let cardInk = Color(hex: "#1D1A33")
    static let mustardHot = Color(hex: "#FFCB45")
    static let boxDark = Color(hex: "#1D1A33")
    static let boxRaise = Color(hex: "#39345A")
    static let boxMuted = Color(hex: "#D9D6EA")

    static func pageBackground(for scheme: ColorScheme) -> Color {
        scheme == .dark ? Color(hex: "#14121F") : Color(hex: "#F2F4FB")
    }

    static func panelBackground(for scheme: ColorScheme) -> Color {
        scheme == .dark ? Color(hex: "#1E1B2E") : Color.white
    }

    static func primaryInk(for scheme: ColorScheme) -> Color {
        scheme == .dark ? Color(hex: "#F4F2FA") : cardInk
    }

    static func mutedInk(for scheme: ColorScheme) -> Color {
        scheme == .dark ? Color(hex: "#A8A3C2") : Color(hex: "#57536F")
    }

    static func lineColor(for scheme: ColorScheme) -> Color {
        scheme == .dark ? Color.white.opacity(0.10) : Color(hex: "#D5D3E2")
    }

    /// Deterministic colour matching `colorFor()` in src/lib/art/palette.ts
    /// so every character gets the exact same signature colour on Web and iOS.
    static func color(for character: Character?) -> Color {
        guard let character else { return Color(hex: "#C9C6DA") }
        if let hex = character.color, !hex.isEmpty {
            return Color(hex: hex)
        }
        var seed: UInt32 = 7
        for scalar in (character.id + character.name).unicodeScalars {
            seed = seed &* 31 &+ scalar.value
        }
        let idx = Int(seed % UInt32(cardPaletteHex.count))
        return Color(hex: cardPaletteHex[idx])
    }
}

// MARK: - Hex Color Helper

extension Color {
    init(hex: String) {
        let cleaned = hex.trimmingCharacters(in: CharacterSet.alphanumerics.inverted)
        var int: UInt64 = 0
        Scanner(string: cleaned).scanHexInt64(&int)
        let r, g, b: Double
        switch cleaned.count {
        case 6:
            r = Double((int >> 16) & 0xFF) / 255.0
            g = Double((int >> 8) & 0xFF) / 255.0
            b = Double(int & 0xFF) / 255.0
        default:
            r = 0.06; g = 0.72; b = 0.51
        }
        self.init(red: r, green: g, blue: b)
    }
}

// MARK: - Signature Chronicler Shapes & Components

/// Slanted parallelogram used for character name tags (`.c-tag`).
struct SlantedTagShape: Shape {
    var skew: CGFloat = 10

    func path(in rect: CGRect) -> Path {
        var path = Path()
        path.move(to: CGPoint(x: rect.minX + skew, y: rect.minY))
        path.addLine(to: CGPoint(x: rect.maxX, y: rect.minY))
        path.addLine(to: CGPoint(x: rect.maxX - skew, y: rect.maxY))
        path.addLine(to: CGPoint(x: rect.minX, y: rect.maxY))
        path.closeSubpath()
        return path
    }
}

/// Stage banner with the signature angled bottom cut (`.v-side` on mobile).
struct SlantedBottomShape: Shape {
    var drop: CGFloat = 18

    func path(in rect: CGRect) -> Path {
        var path = Path()
        path.move(to: CGPoint(x: rect.minX, y: rect.minY))
        path.addLine(to: CGPoint(x: rect.maxX, y: rect.minY))
        path.addLine(to: CGPoint(x: rect.maxX, y: rect.maxY - drop))
        path.addLine(to: CGPoint(x: rect.minX, y: rect.maxY))
        path.closeSubpath()
        return path
    }
}

/// Signature slanted character name badge (`.c-tag`).
struct SlantedNameTag: View {
    let name: String
    let color: Color
    var fontSize: CGFloat = 15

    var body: some View {
        Text(name)
            .font(.system(size: fontSize, weight: .heavy))
            .foregroundStyle(ChroniclerTheme.cardInk)
            .lineLimit(1)
            .padding(.horizontal, 18)
            .padding(.vertical, 5)
            .background(color, in: SlantedTagShape(skew: 9))
            .shadow(color: .black.opacity(0.12), radius: 4, y: 2)
    }
}

/// Subtle comic-halftone dot backdrop (`.c-dots` in card.css).
struct HalftoneDotOverlay: View {
    var dotColor: Color = .black.opacity(0.08)
    var spacing: CGFloat = 16
    var dotRadius: CGFloat = 1.6

    var body: some View {
        Canvas { context, size in
            var y: CGFloat = spacing * 0.5
            while y < size.height {
                var x: CGFloat = spacing * 0.5
                while x < size.width {
                    let rect = CGRect(
                        x: x - dotRadius,
                        y: y - dotRadius,
                        width: dotRadius * 2,
                        height: dotRadius * 2
                    )
                    context.fill(Path(ellipseIn: rect), with: .color(dotColor))
                    x += spacing
                }
                y += spacing
            }
        }
        .allowsHitTesting(false)
    }
}

/// Floating dark-ink HUD pill button used atop the character stage (`.v-hud > button`).
struct StageHudButton: View {
    let icon: String
    var label: String? = nil
    var highlighted: Bool = false
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 6) {
                Image(systemName: icon)
                    .font(.system(size: 15, weight: .bold))
                if let label {
                    Text(label)
                        .font(.caption.weight(.bold))
                }
            }
            .foregroundStyle(highlighted ? ChroniclerTheme.cardInk : .white)
            .padding(.horizontal, label == nil ? 12 : 13)
            .frame(minHeight: 38)
            .background(
                highlighted ? ChroniclerTheme.mustardHot : ChroniclerTheme.boxDark.opacity(0.92),
                in: RoundedRectangle(cornerRadius: 11)
            )
            .shadow(color: .black.opacity(0.18), radius: 6, y: 2)
        }
        .buttonStyle(.plain)
    }
}
