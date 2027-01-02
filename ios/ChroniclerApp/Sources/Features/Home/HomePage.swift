import SwiftUI

/// Everyone who can be talked to.
struct HomePage: View {
    @Environment(AppState.self) private var app
    @Environment(Router.self) private var router
    @State private var open: String?
    @State private var text = ""
    @State private var tag = ""
    /// The built-in character on the way into the library.
    @State private var coming: String?

    var body: some View {
        let people = app.people
        Screen(title: "角色", isPlace: true) {
            IconButton(icon: "plus", label: "导入角色卡") { router.open(.importCards) }
        } content: {
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    MuteNotice()
                    if people.isEmpty {
                        EmptyHome(story: story)
                        section("现成的七位") { builtins(Builtin.all, start: true) }
                    } else {
                        if text.trimmed.isEmpty { HomeStage(cards: Array(people.prefix(5)), open: $open) }
                        library(people)
                    }
                }
                .padding(.bottom, 32)
            }
            .refreshable { await app.refresh() }
            .scrollDismissesKeyboard(.immediately)
        }
    }

    private func story() { router.open(.start(card: nil, story: true), color: Tint.grass) }

    private func section<Inside: View>(_ title: String, @ViewBuilder _ inside: () -> Inside) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            Heading(text: title, size: 30)
            inside()
        }
        .padding(.horizontal, 14)
        .padding(.top, 30)
    }

    // MARK: - The library

    private func library(_ people: [Card]) -> some View {
        let tags = self.tags(people)
        let found = people.filter(matches)
        let isFiltered = !tag.isEmpty || !text.trimmed.isEmpty
        let missing = Builtin.all.filter { builtin in !app.cards.contains { $0.builtin == builtin.id } }
        return VStack(alignment: .leading, spacing: 0) {
            section("全部角色") {
                SearchField(placeholder: "搜索角色", text: $text)
                if tags.count > 1 {
                    ScrollView(.horizontal) {
                        Chips(options: [Option("", "全部")] + tags.map { Option($0, $0) }, value: tag) { tag = $0 }
                    }
                    .scrollIndicators(.hidden)
                }
                LazyVGrid(columns: Self.columns, spacing: 14) {
                    ForEach(found) { CharacterTile(card: $0) }
                    if !isFiltered {
                        DashedTile(icon: "plus", title: "导入角色卡", hint: "一张 PNG 或 JSON") { router.open(.importCards) }
                        DashedTile(icon: "text.alignleft", title: "写个自由故事", hint: "不选角色，由旁白带着走", action: story)
                    }
                }
                if found.isEmpty { Text("没找到。换个词，或者导入一张新的角色卡。").font(.text(16)).foregroundStyle(Tint.ink) }
            }
            if !missing.isEmpty, !isFiltered {
                section("还可以认识") { builtins(missing, start: false) }
            }
        }
    }

    private static let columns = [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)]

    private func tags(_ people: [Card]) -> [String] {
        var count: [String: Int] = [:]
        for card in people { for tag in card.shownTags { count[tag, default: 0] += 1 } }
        return count.sorted { $0.value == $1.value ? $0.key < $1.key : $0.value > $1.value }.prefix(8).map { $0.key }
    }

    private func matches(_ card: Card) -> Bool {
        if !tag.isEmpty, !card.shownTags.contains(tag) { return false }
        let term = text.trimmed
        guard !term.isEmpty else { return true }
        let words = ([card.name, card.description ?? "", card.line] + card.shownTags).joined(separator: " ")
        return words.localizedCaseInsensitiveContains(term)
    }

    // MARK: - Characters that come with the app

    private func builtins(_ list: [Builtin], start: Bool) -> some View {
        LazyVGrid(columns: Self.columns, spacing: 14) {
            ForEach(list) { builtin in
                Button {
                    Task { await meet(builtin, start: start) }
                } label: {
                    TileFace(card: builtin.card)
                        .background(Tint.panel, in: RoundedRectangle(cornerRadius: 16))
                        .overlay { if coming == builtin.id { BusyDots().padding(12).background(Tint.night, in: RoundedRectangle(cornerRadius: 8)) } }
                }
                .buttonStyle(PressButton())
                .disabled(coming != nil)
            }
        }
    }

    private func meet(_ builtin: Builtin, start: Bool) async {
        coming = builtin.id
        defer { coming = nil }
        do {
            let card = try await app.meet(builtin.id)
            if start {
                try await app.start(["character_ids": .array([.string(card.id)]), "preset_id": .string(builtin.pace)])
            } else {
                router.open(.start(card: card.id, story: false), color: Color(hex: card.colorHex))
            }
        } catch {
            app.overlays.say(error)
        }
    }
}

// MARK: - Tiles

/// The art and the slanted name panel of a character.
struct TileFace: View {
    let card: Card
    var badge: String?

    var body: some View {
        VStack(alignment: .leading, spacing: -26) {
            Portrait(card: card)
                .aspectRatio(0.8, contentMode: .fit)
                .overlay(alignment: .topLeading) {
                    if let badge { Badge(text: badge, color: Tint.alarm, front: .white).padding(8) }
                }
            VStack(alignment: .leading, spacing: 3) {
                Text(card.name)
                    .font(.text(21, .black))
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
                Text(card.line)
                    .font(.text(14))
                    .lineLimit(2, reservesSpace: true)
                    .multilineTextAlignment(.leading)
                    .foregroundStyle(Tint.muted)
            }
            .foregroundStyle(Tint.ink)
            .padding(EdgeInsets(top: 22, leading: 12, bottom: 10, trailing: 12))
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Tint.panel, in: Brow(drop: 16))
        }
        .clipShape(RoundedRectangle(cornerRadius: 16))
    }
}

private struct CharacterTile: View {
    let card: Card
    @Environment(AppState.self) private var app
    @Environment(Router.self) private var router

    var body: some View {
        let times = app.saves(with: card.id).count
        VStack(spacing: 0) {
            Button { app.talk(to: card) } label: { TileFace(card: card) }
                .buttonStyle(PressButton())
            HStack(spacing: 4) {
                Text([card.shownTags.first ?? "", times > 0 ? "聊过 \(times) 次" : "还没聊过"].filter { !$0.isEmpty }.joined(separator: "，"))
                    .font(.text(13))
                    .foregroundStyle(Tint.muted)
                    .lineLimit(1)
                Spacer(minLength: 0)
                Button("编辑") { router.open(.character(card.id), color: Color(hex: card.colorHex)) }
                    .buttonStyle(LinkButton())
                    .accessibilityLabel("编辑\(card.name)")
            }
            .padding(.horizontal, 12)
        }
        .background(Tint.panel, in: RoundedRectangle(cornerRadius: 16))
    }
}

struct DashedTile: View {
    let icon: String
    let title: String
    var hint = ""
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(spacing: 8) {
                Image(systemName: icon).font(.text(30, .bold))
                Text(title).font(.text(17, .black))
                if !hint.isEmpty { Text(hint).font(.text(13)).foregroundStyle(Tint.muted) }
            }
            .multilineTextAlignment(.center)
            .foregroundStyle(Tint.ink)
            .padding(14)
            .frame(maxWidth: .infinity, minHeight: 150, maxHeight: .infinity)
            .overlay {
                RoundedRectangle(cornerRadius: 16).strokeBorder(Tint.edge, style: StrokeStyle(lineWidth: 3, dash: [9, 7]))
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(PressButton())
    }
}

/// Nobody has come yet.
private struct EmptyHome: View {
    let story: () -> Void
    @Environment(Router.self) private var router

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("还没有人来").font(.poster(48)).accessibilityAddTraits(.isHeader)
            Text("带一张角色卡来，或者先请下面这几位。聊过的事他们都会记得。").font(.text(17, .medium)).lineSpacing(6)
            HStack(spacing: 10) {
                Button("导入角色卡") { router.open(.importCards) }.buttonStyle(InkButton(kind: .hot))
                Button("写个自由故事", action: story).buttonStyle(InkButton(kind: .paper))
            }
        }
        .foregroundStyle(Tint.night)
        .padding(EdgeInsets(top: 40, leading: 18, bottom: 60, trailing: 18))
        .frame(maxWidth: .infinity, alignment: .leading)
        .background {
            ZStack {
                Tint.wisteria
                Dots(strength: 0.35)
            }
            .clipShape(Foot(drop: 26))
        }
    }
}
