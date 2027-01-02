import SwiftUI

/// The latest five, in slanted slices. The open one says where you were.
struct HomeStage: View {
    let cards: [Card]
    @Binding var open: String?
    @Environment(AppState.self) private var app
    @Environment(Router.self) private var router

    private static let lean: CGFloat = 44
    private static let tall: CGFloat = 500

    private var shown: Card? { cards.first { $0.id == open } ?? cards.first }

    var body: some View {
        GeometryReader { box in
            ScrollViewReader { reader in
                ScrollView(.horizontal) {
                    HStack(spacing: 6 - Self.lean) {
                        ForEach(cards) { card in
                            slice(card, in: box.size.width).id(card.id)
                        }
                    }
                }
                .scrollIndicators(.hidden)
                .scrollBounceBehavior(.basedOnSize, axes: .horizontal)
                .onChange(of: open) { _, now in
                    guard let now else { return }
                    withAnimation(.timingCurve(0.3, 0, 0.1, 1, duration: 0.34)) { reader.scrollTo(now, anchor: .center) }
                }
            }
        }
        .frame(height: Self.tall)
        .accessibilityLabel("最近聊过")
    }

    private func slice(_ card: Card, in width: CGFloat) -> some View {
        let isOpen = card.id == shown?.id
        let wide = cards.count == 1 ? width : isOpen ? width * 0.88 : 78 + Self.lean
        return ZStack(alignment: .bottom) {
            Portrait(card: card, width: isOpen ? 1.16 : 2.9, top: isOpen ? 0.03 : 0.1)
            if isOpen { info(card) } else { band(card) }
        }
        .frame(width: wide, height: Self.tall)
        .clipShape(Slant(lean: Self.lean, left: card.id != cards.first?.id, right: card.id != cards.last?.id))
        .contentShape(Slant(lean: Self.lean))
        .onTapGesture {
            if isOpen {
                app.talk(to: card)
            } else {
                Feel.tap()
                withAnimation(.timingCurve(0.3, 0, 0.1, 1, duration: 0.34)) { open = card.id }
            }
        }
        .accessibilityElement(children: isOpen ? .contain : .ignore)
        .accessibilityLabel(isOpen ? card.name : "看看\(card.name)")
        .accessibilityAddTraits(isOpen ? [] : .isButton)
    }

    private func band(_ card: Card) -> some View {
        Text(card.name)
            .font(.text(18, .black))
            .lineLimit(1)
            .minimumScaleFactor(0.5)
            .foregroundStyle(.white)
            .padding(.horizontal, 6)
            .frame(width: 84, height: 40)
            .background(Tint.night, in: Slant(lean: 6))
            .padding(.trailing, Self.lean * 0.6)
            .padding(.bottom, 30)
    }

    private func info(_ card: Card) -> some View {
        let last = app.saves(with: card.id).first
        let words = Words.plain(last?.preview ?? card.greetings?.first ?? "")
        return VStack(alignment: .leading, spacing: 8) {
            Text(card.name)
                .font(.poster(42))
                .lineLimit(1)
                .minimumScaleFactor(0.5)
                .accessibilityAddTraits(.isHeader)
            Text(card.line).font(.text(15, .medium)).lineLimit(2)
            if !words.isEmpty {
                VStack(alignment: .leading, spacing: 2) {
                    Text(last.map { "上次聊到，\(Words.when($0.lastAt))" } ?? "第一句话").font(.text(13)).foregroundStyle(Tint.muted)
                    Text("「\(words)」").font(.text(15)).lineLimit(2).lineSpacing(3)
                }
                .padding(.leading, 10)
                .overlay(alignment: .leading) { Rectangle().fill(Color(hex: card.colorHex)).frame(width: 4) }
            }
            HStack(spacing: 8) {
                Button(last == nil ? "开始聊" : "接着聊") { app.talk(to: card) }
                    .buttonStyle(InkButton(kind: .solid, height: 48))
                if last != nil {
                    Button("新对话") { router.open(.start(card: card.id, story: false), color: Color(hex: card.colorHex)) }
                        .buttonStyle(InkButton(height: 48))
                }
            }
            .padding(.top, 4)
        }
        .foregroundStyle(Tint.ink)
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Tint.panel, in: RoundedRectangle(cornerRadius: 14))
        .padding(.leading, 12)
        .padding(.trailing, Self.lean + 8)
        .padding(.bottom, 16)
    }
}
