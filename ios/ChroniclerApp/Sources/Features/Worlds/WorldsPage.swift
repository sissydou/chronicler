import SwiftUI

/// The places characters share.
struct WorldsPage: View {
    @Environment(AppState.self) private var app
    @State private var open: String?

    private var shown: World? { app.worlds.first { $0.id == open } ?? app.worlds.first }

    var body: some View {
        Screen(title: "世界", isPlace: true) {
            EmptyView()
        } content: {
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    Text("住在同一个世界的角色，知道同一批事。").font(.text(16, .medium)).foregroundStyle(Tint.ink)
                    if let shown {
                        tiles
                        WorldPanel(world: shown).id(shown.id)
                    } else {
                        nothing
                    }
                    Hint("新建世界，还有写「大家都知道的事」，要在网页上做。写好以后这里就会出现。")
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 18)
            }
            .refreshable { await app.refresh() }
        }
    }

    private static func color(_ world: World) -> Color {
        Color(hex: CardColor.picked(for: world.id, name: world.name))
    }

    private var tiles: some View {
        LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)], spacing: 10) {
            ForEach(app.worlds) { world in
                let on = world.id == shown?.id
                Button {
                    Feel.tap()
                    open = world.id
                } label: {
                    Text(world.name.isEmpty ? "没有名字" : world.name)
                        .font(.text(18, .black))
                        .lineLimit(2)
                        .multilineTextAlignment(.leading)
                        .foregroundStyle(Tint.night)
                        .padding(14)
                        .frame(maxWidth: .infinity, minHeight: 92, alignment: .bottomLeading)
                        .background {
                            ZStack {
                                Self.color(world)
                                Dots()
                            }
                        }
                        .clipShape(RoundedRectangle(cornerRadius: 14))
                        .overlay { if on { RoundedRectangle(cornerRadius: 14).strokeBorder(Tint.ink, lineWidth: 4) } }
                }
                .buttonStyle(PressButton())
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
    }

    private var nothing: some View {
        Panel(spacing: 14) {
            HStack(spacing: -18) {
                ForEach(["w-rain", "w-fair", "w-salt"], id: \.self) { name in
                    Image(name)
                        .resizable()
                        .scaledToFill()
                        .frame(height: 150)
                        .frame(minWidth: 0, maxWidth: .infinity)
                        .clipShape(Slant(lean: 24))
                }
            }
            .accessibilityHidden(true)
            Heading(text: "还没有世界")
            Text("写下一个地方，和那里人人都知道的事，几个角色就能共用。").font(.text(16)).lineSpacing(5).foregroundStyle(Tint.ink)
        }
    }
}

private struct WorldPanel: View {
    let world: World
    @Environment(AppState.self) private var app
    /// Whose card is being changed right now.
    @State private var busy: String?

    private var folk: [Card] { app.cards.filter { !$0.isStory } }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            ZStack {
                Color(hex: CardColor.picked(for: world.id, name: world.name))
                Dots()
                Text(world.name)
                    .font(.poster(52))
                    .multilineTextAlignment(.center)
                    .minimumScaleFactor(0.4)
                    .foregroundStyle(Tint.night)
                    .padding(20)
            }
            .frame(height: 170)
            .clipShape(Foot(drop: 20))
            VStack(alignment: .leading, spacing: 20) {
                if let about = world.description, !about.trimmed.isEmpty {
                    VStack(alignment: .leading, spacing: 6) {
                        Caption("这是个什么地方")
                        Text(about).font(.text(16)).lineSpacing(5).foregroundStyle(Tint.ink)
                    }
                }
                VStack(alignment: .leading, spacing: 12) {
                    Heading(text: "谁住在这里", size: 24)
                    if folk.isEmpty { Hint("还没有角色。") }
                    Flow { ForEach(folk) { person($0) } }
                    Hint("点一下就搬进来，再点一下搬走。")
                }
            }
            .padding(EdgeInsets(top: 10, leading: 16, bottom: 20, trailing: 16))
        }
        .background(Tint.panel)
        .clipShape(RoundedRectangle(cornerRadius: 18))
    }

    private func person(_ card: Card) -> some View {
        let on = card.worldIds?.contains(world.id) == true
        return Button {
            Task { await move(card, isHere: on) }
        } label: {
            HStack(spacing: 10) {
                FaceTile(card: card, size: 34)
                Text(card.name).font(.text(15, .bold))
            }
            .foregroundStyle(on ? Tint.onSolid : Tint.ink)
            .padding(.leading, 6)
            .padding(.trailing, 14)
            .frame(minHeight: 46)
            .background(on ? Tint.solid : Tint.panel, in: RoundedRectangle(cornerRadius: 10))
            .overlay { RoundedRectangle(cornerRadius: 10).strokeBorder(Tint.solid, lineWidth: 2) }
            .opacity(busy == card.id ? 0.5 : 1)
        }
        .buttonStyle(PressButton())
        .disabled(busy != nil)
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    private func move(_ card: Card, isHere: Bool) async {
        busy = card.id
        defer { busy = nil }
        let now = card.worldIds ?? []
        let next = isHere ? now.filter { $0 != world.id } : now + [world.id]
        do {
            _ = try await app.edit(card, ["world_ids": .array(next.map { .string($0) })])
            Feel.tap()
        } catch {
            app.overlays.say(error)
        }
    }
}
