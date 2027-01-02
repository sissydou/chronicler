import SwiftUI

/// A slanted strip from one edge to another, given where they cross the top.
/// It reaches past the screen, for what runs under the status bar.
private func strip(_ rect: CGRect, from a: CGFloat, to b: CGFloat) -> Path {
    let more: CGFloat = 240
    let lean = rect.width * 0.2
    let extra = lean * more / max(rect.height, 1)
    var path = Path()
    path.move(to: CGPoint(x: a + extra, y: rect.minY - more))
    path.addLine(to: CGPoint(x: b + extra, y: rect.minY - more))
    path.addLine(to: CGPoint(x: b - lean - extra, y: rect.maxY + more))
    path.addLine(to: CGPoint(x: a - lean - extra, y: rect.maxY + more))
    path.closeSubpath()
    return path
}

/// What shows of a page while it turns (`p-on` and `p-back` in src/card.css).
struct TurnClip: Shape {
    enum Side: Sendable { case whole, arriving, leaving }

    var side: Side
    var progress: CGFloat

    nonisolated var animatableData: CGFloat {
        get { progress }
        set { progress = newValue }
    }

    nonisolated func path(in rect: CGRect) -> Path {
        let w = rect.width
        switch side {
        case .whole:
            return Path(rect.insetBy(dx: -2_000, dy: -2_000))
        case .arriving:
            return strip(rect, from: rect.minX - w, to: rect.minX + w * (-0.3 + 1.55 * progress))
        case .leaving:
            // The page below is uncovered from the right, so what stays is on the left.
            return strip(rect, from: rect.minX - w, to: rect.minX + w * (1.5 - 1.55 * progress))
        }
    }
}

/// One of the three slanted bands that run along the edge of a turning page.
private struct Band: Shape {
    let from: CGFloat
    let to: CGFloat
    var back: Bool
    var progress: CGFloat

    nonisolated var animatableData: CGFloat {
        get { progress }
        set { progress = newValue }
    }

    nonisolated func path(in rect: CGRect) -> Path {
        let w = rect.width
        let edge = back ? 1.5 - 1.55 * progress : -0.3 + 1.55 * progress
        // The bands cover the seam, on the side the page comes from.
        let a = w * (back ? edge - from : edge + from)
        let b = w * (back ? edge - to : edge + to)
        return strip(rect, from: rect.minX + a, to: rect.minX + b)
    }
}

struct Bands: View {
    let color: Color
    let back: Bool
    let progress: CGFloat

    var body: some View {
        ZStack {
            Band(from: -0.01, to: 0.13, back: back, progress: progress).fill(color)
            Band(from: 0.12, to: 0.21, back: back, progress: progress).fill(Tint.night)
            Band(from: 0.2, to: 0.26, back: back, progress: progress).fill(Tint.hot)
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

/// The curtain into a story: closes in the character's colour, shows them and
/// their name, and opens (`p-curtain` and `p-show`).
struct Curtain: View {
    let turn: Router.Turn

    var body: some View {
        TimelineView(.animation) { context in
            let p = min(1, max(0, context.date.timeIntervalSince(turn.began) / Router.stageTime))
            GeometryReader { box in
                ZStack {
                    cloth(Tint.hot, at: p, in: box.size)
                    cloth(turn.color, at: min(1, max(0, (p - 0.07) / 0.87)), in: box.size)
                    who(box.size)
                        .opacity(Self.between(p, 0.16, 0.3) * (1 - Self.between(p, 0.6, 0.74)))
                        .offset(x: box.size.width * shift(p))
                }
            }
        }
        .ignoresSafeArea()
        .accessibilityHidden(true)
    }

    private static func between(_ p: Double, _ from: Double, _ to: Double) -> Double {
        let t = min(1, max(0, (p - from) / (to - from)))
        return t * t * (3 - 2 * t)
    }

    private func shift(_ p: Double) -> CGFloat {
        if p < 0.3 { return -0.16 + 0.148 * Self.between(p, 0.16, 0.3) }
        if p < 0.6 { return -0.012 + 0.024 * (p - 0.3) / 0.3 }
        return 0.012 + 0.208 * Self.between(p, 0.6, 0.74)
    }

    /// Closes until 42 %, opens from 56 %.
    private func cloth(_ color: Color, at p: Double, in size: CGSize) -> some View {
        let right = 1.3 * Self.between(p, 0, 0.42) - 0.3 + 0.5 * Self.between(p, 0.42, 0.56)
        let left = -0.8 + 2.05 * Self.between(p, 0.56, 1)
        return ZStack {
            color
            Dots(strength: 0.4)
        }
        .mask {
            Path { path in
                path.move(to: CGPoint(x: size.width * left, y: 0))
                path.addLine(to: CGPoint(x: size.width * (right + 0.2), y: 0))
                path.addLine(to: CGPoint(x: size.width * right, y: size.height))
                path.addLine(to: CGPoint(x: size.width * (left - 0.2), y: size.height))
                path.closeSubpath()
            }
        }
    }

    private func who(_ size: CGSize) -> some View {
        ZStack(alignment: .bottom) {
            HStack(spacing: 0) {
                ForEach(turn.cast.prefix(3)) { card in
                    Standing(card: card, mood: .smile, height: 0.86, top: 0.1)
                }
            }
            Text(turn.cast.map { $0.name }.joined(separator: "、"))
                .font(.poster(54))
                .lineLimit(2)
                .minimumScaleFactor(0.5)
                .multilineTextAlignment(.center)
                .foregroundStyle(.white)
                .padding(.horizontal, 40)
                .padding(.vertical, 8)
                .background(Tint.night, in: Slant(lean: 18))
                .padding(.horizontal, 12)
                .padding(.bottom, size.height * 0.14)
        }
        .frame(width: size.width, height: size.height)
    }
}
