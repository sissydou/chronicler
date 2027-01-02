import SwiftUI

/// Something to look at while waiting, and someone to poke.
struct LoadingPage: View {
    let note: String
    var card: Card?
    @Environment(\.accessibilityReduceMotion) private var calm
    /// Short waits show nothing at all.
    @State private var isShown = false
    @State private var tip = Int.random(in: 0..<LoadingPage.tips.count)
    @State private var hops = 0

    private static let tips = [
        "让角色换个说法，原来那句不会丢，用箭头就能翻回去。",
        "从任何一句都能分出一个新存档，原来的不会动。",
        "想让故事往哪边走，写在“场景”里的那句提醒就行。",
        "腾不出手的时候，可以让台词自己往下放。",
        "一个世界可以让好几个角色一起用。",
        "把话写进 (( )) 里，只有导演听得见。",
        "手机收起来也没关系，回复会在服务器上写完。",
    ]

    private var who: Card { card ?? Builtin.all[0].card }

    var body: some View {
        GeometryReader { box in
            ZStack {
                Color(hex: who.colorHex)
                Dots(strength: 0.4)
                title(box.size)
                stand(box.size)
                Ground().fill(Tint.night).allowsHitTesting(false)
                foot
            }
        }
        .ignoresSafeArea()
        .opacity(isShown ? 1 : 0)
        .task {
            try? await Task.sleep(for: .milliseconds(280))
            withAnimation(.easeOut(duration: 0.2)) { isShown = true }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(note)
    }

    private func title(_ size: CGSize) -> some View {
        Text("LOADING")
            .font(.system(size: size.width * 0.235, weight: .black))
            .italic()
            .foregroundStyle(.white)
            .fixedSize()
            .rotationEffect(.degrees(-7))
            .position(x: size.width / 2, y: size.height * 0.17)
    }

    private func stand(_ size: CGSize) -> some View {
        TimelineView(.animation(minimumInterval: 1 / 30, paused: calm)) { context in
            let time = context.date.timeIntervalSinceReferenceDate
            Standing(card: who, mood: hops > 0 ? .wow : .smile, height: 0.6, top: 0.24)
                .offset(y: calm ? 0 : CGFloat(sin(time * 2.6)) * 7)
        }
        .keyframeAnimator(initialValue: CGFloat.zero, trigger: hops) { view, up in
            view.offset(y: up)
        } keyframes: { _ in
            CubicKeyframe(-46, duration: 0.18)
            CubicKeyframe(0, duration: 0.24)
        }
        .contentShape(Rectangle())
        .onTapGesture {
            Feel.tap()
            hops += 1
        }
    }

    private var foot: some View {
        VStack(alignment: .leading, spacing: 14) {
            Spacer()
            Text(note).font(.text(18, .black)).foregroundStyle(.white)
            LoadingBlocks()
            Button {
                tip = (tip + 1) % Self.tips.count
            } label: {
                VStack(alignment: .leading, spacing: 4) {
                    Text("小提示").font(.text(13, .black)).foregroundStyle(Tint.hot)
                    Text(Self.tips[tip])
                        .font(.text(15))
                        .lineSpacing(4)
                        .foregroundStyle(.white)
                        .multilineTextAlignment(.leading)
                }
                .frame(maxWidth: .infinity, minHeight: 64, alignment: .topLeading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        }
        .padding(.horizontal, 24)
        .padding(.bottom, 54)
    }
}

/// The dark ground, from well below the middle, climbing to the right.
private struct Ground: Shape {
    nonisolated func path(in rect: CGRect) -> Path {
        var path = Path()
        path.move(to: CGPoint(x: rect.minX, y: rect.minY + rect.height * 0.72))
        path.addLine(to: CGPoint(x: rect.maxX, y: rect.minY + rect.height * 0.6))
        path.addLine(to: CGPoint(x: rect.maxX, y: rect.maxY))
        path.addLine(to: CGPoint(x: rect.minX, y: rect.maxY))
        path.closeSubpath()
        return path
    }
}

/// Six leaning blocks that light up one by one.
private struct LoadingBlocks: View {
    @Environment(\.accessibilityReduceMotion) private var calm

    var body: some View {
        TimelineView(.animation(minimumInterval: 1 / 20, paused: calm)) { context in
            let step = Int(context.date.timeIntervalSinceReferenceDate / 0.22) % 7
            HStack(spacing: 4) {
                ForEach(0..<6, id: \.self) { i in
                    Slant(lean: 6)
                        .fill(calm || i < step ? Tint.hot : Color.white.opacity(0.2))
                        .frame(height: 16)
                }
            }
        }
    }
}
